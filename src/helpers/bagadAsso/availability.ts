import type { Prisma } from "@/generated/prisma/client"

const MS_PER_DAY = 24 * 60 * 60 * 1000

/** A ticket's event period. A missing end date is a one-day event. */
export type EventPeriod = {
    eventDate: Date | string
    eventEndDate?: Date | string | null
}

/** One equipment allocation held by a ticket, archived or not. */
export type AvailabilityAllocation = {
    ticketId: number
    equipmentId: number
    allocatedQuantity: number
    includedInContract: boolean | null
    eventDate: Date | string
    eventEndDate: Date | string | null
    deleted: Date | string | null
    validated: Date | string | null
}

type EquipmentStock = { id: number; quantity: number }

export type AvailabilityInput = {
    stock: readonly EquipmentStock[]
    allocations: readonly AvailabilityAllocation[]
    period: EventPeriod
    /** Skip this ticket's own allocations (staff edits on that ticket). */
    excludeTicketId?: number
}

/**
 * Event dates are calendar days stored as UTC midnights. Reduce an instant to
 * its UTC day number so every comparison below is date-only and never shifts
 * with the viewer's timezone.
 */
function toUtcDayNumber(date: Date | string): number {
    return Math.floor(new Date(date).getTime() / MS_PER_DAY)
}

/** Normalize a period to a closed `[startDay, endDay]` day range. */
function toDayRange(period: EventPeriod): [number, number] {
    const start = toUtcDayNumber(period.eventDate)
    const end = period.eventEndDate
        ? toUtcDayNumber(period.eventEndDate)
        : start
    // Legacy rows may predate the end-after-start validation; clamp.
    return [start, Math.max(start, end)]
}

/**
 * Do two event periods compete for the same equipment on the same days?
 *
 * Periods are closed day ranges. A shared day does not count when it is a
 * single end→start handoff — one event returns the equipment as the other
 * picks it up. When both boundary touches hold at once the periods are
 * identical (including identical one-day events) and occupy the same day
 * rather than handing off, so they conflict. Every other shared day counts.
 */
export function periodsConflict(a: EventPeriod, b: EventPeriod): boolean {
    const [startA, endA] = toDayRange(a)
    const [startB, endB] = toDayRange(b)
    if (startA > endB || startB > endA) return false
    const handoffAtoB = endA === startB
    const handoffBtoA = endB === startA
    return handoffAtoB === handoffBtoA
}

/**
 * Remaining stock per equipment id: physical stock minus every allocation on
 * an unarchived ticket whose period conflicts with the requested one. The
 * result can be negative when active allocations exceed physical stock.
 *
 * Validation status is deliberately not part of the skip rules: pending
 * tickets reserve equipment exactly like validated ones. A line excluded
 * from a finalized contract is the one exception — the equipment will not
 * be lent, so it no longer reserves anything (mirroring the "next booking"
 * projection in `getNextBookingsByEquipment`).
 */
export function computeRemainingStock(
    input: AvailabilityInput
): Map<number, number> {
    const remaining = new Map<number, number>()
    for (const item of input.stock) {
        remaining.set(item.id, item.quantity)
    }
    for (const line of input.allocations) {
        if (line.deleted !== null) continue
        if (line.validated !== null && line.includedInContract === false) {
            continue
        }
        if (
            input.excludeTicketId !== undefined &&
            line.ticketId === input.excludeTicketId
        ) {
            continue
        }
        if (!periodsConflict(line, input.period)) continue
        const current = remaining.get(line.equipmentId)
        if (current === undefined) continue
        remaining.set(line.equipmentId, current - line.allocatedQuantity)
    }
    return remaining
}

/** `computeRemainingStock` clamped at zero: what may still be requested. */
export function computeAvailability(
    input: AvailabilityInput
): Map<number, number> {
    const remaining = computeRemainingStock(input)
    for (const [id, quantity] of remaining) {
        if (quantity < 0) remaining.set(id, 0)
    }
    return remaining
}

/**
 * Prisma filter for allocations that can conflict with `period`: lines of
 * unarchived tickets whose effective period overlaps the requested days. The
 * set is a superset — the precise handoff rules are applied in JS by
 * `periodsConflict` — so the query stays a simple indexed scan.
 */
export function conflictingAllocationsWhere(
    period: EventPeriod,
    equipmentIds?: readonly number[]
): Prisma.BagadAssoTicketEquipmentWhereInput {
    const start = new Date(period.eventDate)
    const end = new Date(period.eventEndDate ?? period.eventDate)
    return {
        ...(equipmentIds ? { equipmentId: { in: [...equipmentIds] } } : {}),
        allocatedQuantity: { gt: 0 },
        ticket: {
            deleted: null,
            eventDate: { lte: end },
            OR: [
                { eventEndDate: null, eventDate: { gte: start } },
                { eventEndDate: { gte: start } }
            ]
        }
    }
}

/**
 * Fetch the candidate allocations for `period` as flat records ready for
 * `computeAvailability`. Accepts the root client or a transaction client so
 * availability checks can run inside the critical section that claims stock.
 */
export async function fetchConflictingAllocations(
    client: Prisma.TransactionClient,
    params: { period: EventPeriod; equipmentIds?: readonly number[] }
): Promise<AvailabilityAllocation[]> {
    const rows = await client.bagadAssoTicketEquipment.findMany({
        where: conflictingAllocationsWhere(params.period, params.equipmentIds),
        select: {
            ticketId: true,
            equipmentId: true,
            allocatedQuantity: true,
            includedInContract: true,
            ticket: {
                select: {
                    eventDate: true,
                    eventEndDate: true,
                    deleted: true,
                    validated: true
                }
            }
        }
    })
    return rows.map((row) => ({
        ticketId: row.ticketId,
        equipmentId: row.equipmentId,
        allocatedQuantity: row.allocatedQuantity,
        includedInContract: row.includedInContract,
        eventDate: row.ticket.eventDate,
        eventEndDate: row.ticket.eventEndDate,
        deleted: row.ticket.deleted,
        validated: row.ticket.validated
    }))
}

/** Name hashed into the advisory-lock key serializing availability checks. */
const AVAILABILITY_LOCK_NAME = "bagadasso:equipment-availability"

/**
 * Take the transaction-scoped Postgres advisory lock serializing availability
 * checks with the writes that claim equipment (public submissions and staff
 * allocation edits). Held until the surrounding transaction commits or rolls
 * back, so the read-check-write sequence is atomic against competitors.
 *
 * Physical stock edits (`addEquipmentAction`/`editEquipmentAction`) run
 * outside this lock on purpose: they are trusted staff operations, and
 * availability simply clamps to zero if stock ever falls below the active
 * allocations.
 */
export async function lockEquipmentAvailability(
    client: Prisma.TransactionClient
): Promise<void> {
    await client.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${AVAILABILITY_LOCK_NAME}))`
}
