import type { ActionAPIContext } from "astro:actions"
import { and, eq, isNotNull } from "drizzle-orm"

import { db } from "@/db"
import { bagadAssoTicket } from "@/db/schema/bagadAssoTicket"
import {
    computeRemainingStock,
    fetchConflictingAllocations
} from "@/helpers/bagadAsso/availability"
import type { TicketWithEquipment } from "@/helpers/bagadAsso/ticketEquipment"
import { ticketEquipmentInclude } from "@/helpers/bagadAsso/ticketEquipment"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

const UNVERIFIED_STOCK_WARNING =
    "Impossible de vérifier l'état des stocks après la restauration."

/**
 * Best-effort over-allocation report for a restored ticket: for each of its
 * lines, by how many units the other conflicting allocations plus this
 * ticket's own allocation exceed the physical stock. The restore itself is
 * never blocked — public availability simply clamps to zero until stock is
 * freed, which rejects further public requests for the affected items.
 */
async function computeRestoreWarnings(
    ticket: TicketWithEquipment
): Promise<string[]> {
    const lines = ticket.equipments.filter(
        (line) => line.allocatedQuantity > 0 && !line.equipment.deletedAt
    )
    if (lines.length === 0) return []

    const checked = await tryCatch(async () => {
        const allocations = await fetchConflictingAllocations(db, {
            period: ticket,
            equipmentIds: lines.map((line) => line.equipmentId)
        })
        const remainingForOthers = computeRemainingStock({
            stock: lines.map((line) => ({
                id: line.equipmentId,
                quantity: line.equipment.quantity
            })),
            allocations,
            period: ticket,
            excludeTicketId: ticket.id
        })
        const warnings: string[] = []
        for (const line of lines) {
            const remaining =
                remainingForOthers.get(line.equipmentId) ??
                line.allocatedQuantity
            const overBy = line.allocatedQuantity - remaining
            if (overBy > 0) {
                warnings.push(
                    `« ${line.equipment.name} » : stock dépassé de ${overBy} unité(s) pour cette période`
                )
            }
        }
        return warnings
    })
    if (!checked.success) {
        captureActionError(checked.error)
        return [UNVERIFIED_STOCK_WARNING]
    }
    return checked.value
}

export async function unarchiveBagadAssoTicketAction(
    ticketId: number,
    context?: ActionAPIContext
): Promise<ActionResult<{ warnings: string[] }>> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "edit:bagad-ticket")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const found = await tryCatch(() =>
        db.query.bagadAssoTicket.findFirst({
            where: { id: ticketId },
            with: ticketEquipmentInclude
        })
    )
    if (!found.success) {
        captureActionError(found.error)
        return { success: false, error: "Echec de la récupération du ticket" }
    }
    const ticket = found.value ?? null
    if (!ticket) return { success: false, error: "Ticket introuvable" }

    // Restore without any availability cap, as designed: staff must always be
    // able to bring a ticket back, even if stock is over-allocated afterwards.
    // The `deleted` guard keeps the find→update pair race-safe: unarchiving a
    // ticket that was restored elsewhere fails cleanly instead of no-oping.
    const result = await tryCatch(
        db
            .update(bagadAssoTicket)
            .set({ deleted: null })
            .where(
                and(
                    eq(bagadAssoTicket.id, ticketId),
                    isNotNull(bagadAssoTicket.deleted)
                )
            )
            .returning({ id: bagadAssoTicket.id })
    )
    if (!result.success) {
        captureActionError(result.error)
        return { success: false, error: "Echec de la désarchivation du ticket" }
    }
    if (result.value.length === 0) {
        return { success: false, error: "Echec de la désarchivation du ticket" }
    }

    return {
        success: true,
        value: { warnings: await computeRestoreWarnings(ticket) }
    }
}
