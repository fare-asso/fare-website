import { sql } from "drizzle-orm"
import { PgDialect } from "drizzle-orm/pg-core"
import { describe, expect, it } from "vitest"

import {
    computeAvailability,
    computeRemainingStock,
    conflictingAllocationsWhere,
    periodsConflict
} from "../availability"

const day = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`)

describe("periodsConflict", () => {
    it.each([
        ["2026-09-01", "2026-09-01", "2026-09-01", "2026-09-01", true],
        ["2026-09-01", "2026-09-01", "2026-08-30", "2026-09-01", false],
        ["2026-09-01", "2026-09-01", "2026-09-01", "2026-09-03", false],
        ["2026-09-01", "2026-09-03", "2026-09-03", "2026-09-05", false],
        ["2026-09-01", "2026-09-03", "2026-09-05", "2026-09-01", false],
        ["2026-09-01", "2026-09-03", "2026-09-01", "2026-09-05", true],
        ["2026-09-01", "2026-09-05", "2026-09-03", "2026-09-05", true],
        ["2026-09-01", "2026-09-05", "2026-09-02", "2026-09-02", true],
        ["2026-09-01", "2026-09-05", "2026-09-01", "2026-09-02", true],
        ["2026-09-01", "2026-09-05", "2026-09-06", "2026-09-08", false],
        ["2026-09-01", "2026-09-05", "2026-08-28", "2026-08-31", false]
    ])(
        "periods [%s..%s] vs [%s..%s] conflict=%s",
        (startA, endA, startB, endB, expected) => {
            expect(
                periodsConflict(
                    { eventDate: day(startA), eventEndDate: day(endA) },
                    { eventDate: day(startB), eventEndDate: day(endB) }
                )
            ).toBe(expected)
        }
    )

    it("treats a missing end date as a one-day event on the start date", () => {
        const historical = {
            eventDate: day("2026-09-01"),
            eventEndDate: null
        }
        expect(
            periodsConflict(historical, {
                eventDate: day("2026-09-01"),
                eventEndDate: day("2026-09-01")
            })
        ).toBe(true)
        expect(
            periodsConflict(historical, {
                eventDate: day("2026-08-30"),
                eventEndDate: day("2026-09-01")
            })
        ).toBe(false)
        expect(
            periodsConflict(historical, {
                eventDate: day("2026-09-01"),
                eventEndDate: day("2026-09-03")
            })
        ).toBe(false)
        expect(
            periodsConflict(historical, {
                eventDate: day("2026-09-02"),
                eventEndDate: day("2026-09-04")
            })
        ).toBe(false)
    })

    it("compares calendar days, not instants", () => {
        expect(
            periodsConflict(
                {
                    eventDate: day("2026-09-01"),
                    eventEndDate: day("2026-09-02")
                },
                { eventDate: "2026-09-02", eventEndDate: "2026-09-04" }
            )
        ).toBe(false)
    })
})

describe("computeAvailability", () => {
    const stock = [
        { id: 1, quantity: 5 },
        { id: 2, quantity: 3 }
    ]
    const period = {
        eventDate: day("2026-09-10"),
        eventEndDate: day("2026-09-12")
    }

    it("returns full stock when nothing conflicts", () => {
        const availability = computeAvailability({
            stock,
            allocations: [],
            period
        })
        expect(Object.fromEntries(availability)).toEqual({ 1: 5, 2: 3 })
    })

    it("subtracts allocations of conflicting unarchived tickets", () => {
        const availability = computeAvailability({
            stock,
            allocations: [
                {
                    ticketId: 10,
                    equipmentId: 1,
                    allocatedQuantity: 2,
                    includedInContract: false,
                    eventDate: day("2026-09-11"),
                    eventEndDate: day("2026-09-13"),
                    deleted: null,
                    validated: null
                },
                {
                    ticketId: 11,
                    equipmentId: 2,
                    allocatedQuantity: 1,
                    includedInContract: false,
                    eventDate: day("2026-09-11"),
                    eventEndDate: null,
                    deleted: null,
                    validated: null
                }
            ],
            period
        })
        expect(Object.fromEntries(availability)).toEqual({ 1: 3, 2: 2 })
    })

    it("ignores archived tickets, handoffs and non-conflicting periods", () => {
        const availability = computeAvailability({
            stock,
            allocations: [
                {
                    ticketId: 20,
                    equipmentId: 1,
                    allocatedQuantity: 4,
                    includedInContract: false,
                    eventDate: day("2026-09-12"),
                    eventEndDate: day("2026-09-14"),
                    deleted: null,
                    validated: null
                },
                {
                    ticketId: 21,
                    equipmentId: 1,
                    allocatedQuantity: 4,
                    includedInContract: false,
                    eventDate: day("2026-09-05"),
                    eventEndDate: day("2026-09-08"),
                    deleted: null,
                    validated: null
                },
                {
                    ticketId: 22,
                    equipmentId: 1,
                    allocatedQuantity: 4,
                    includedInContract: false,
                    eventDate: day("2026-09-11"),
                    eventEndDate: day("2026-09-13"),
                    deleted: day("2026-09-01"),
                    validated: null
                }
            ],
            period
        })
        expect(Object.fromEntries(availability)).toEqual({ 1: 5, 2: 3 })
    })

    it("releases lines excluded from a finalized contract", () => {
        const availability = computeAvailability({
            stock,
            allocations: [
                {
                    ticketId: 23,
                    equipmentId: 1,
                    allocatedQuantity: 4,
                    includedInContract: false,
                    eventDate: day("2026-09-11"),
                    eventEndDate: day("2026-09-13"),
                    deleted: null,
                    validated: day("2026-09-01")
                },
                {
                    // Same exclusion flag, but the ticket is still pending:
                    // the line keeps reserving equipment.
                    ticketId: 24,
                    equipmentId: 2,
                    allocatedQuantity: 1,
                    includedInContract: false,
                    eventDate: day("2026-09-11"),
                    eventEndDate: day("2026-09-13"),
                    deleted: null,
                    validated: null
                },
                {
                    // Included in the finalized contract: still reserves.
                    ticketId: 25,
                    equipmentId: 2,
                    allocatedQuantity: 1,
                    includedInContract: true,
                    eventDate: day("2026-09-11"),
                    eventEndDate: day("2026-09-13"),
                    deleted: null,
                    validated: day("2026-09-01")
                }
            ],
            period
        })
        expect(Object.fromEntries(availability)).toEqual({ 1: 5, 2: 1 })
    })

    it("excludes a chosen ticket's own allocations", () => {
        const own = {
            ticketId: 30,
            equipmentId: 1,
            allocatedQuantity: 5,
            includedInContract: false,
            eventDate: period.eventDate,
            eventEndDate: period.eventEndDate,
            deleted: null,
            validated: null
        }
        const availability = computeAvailability({
            stock,
            allocations: [own],
            period,
            excludeTicketId: 30
        })
        expect(Object.fromEntries(availability)).toEqual({ 1: 5, 2: 3 })
    })

    it("clamps over-allocated equipment to zero", () => {
        const over = {
            ticketId: 40,
            equipmentId: 1,
            allocatedQuantity: 8,
            includedInContract: false,
            eventDate: period.eventDate,
            eventEndDate: period.eventEndDate,
            deleted: null,
            validated: null
        }
        const remaining = computeRemainingStock({
            stock,
            allocations: [over],
            period
        })
        expect(remaining.get(1)).toBe(-3)
        const availability = computeAvailability({
            stock,
            allocations: [over],
            period
        })
        expect(availability.get(1)).toBe(0)
    })

    it("ignores allocations for equipment outside the stock set", () => {
        const availability = computeAvailability({
            stock,
            allocations: [
                {
                    ticketId: 50,
                    equipmentId: 99,
                    allocatedQuantity: 2,
                    includedInContract: false,
                    eventDate: period.eventDate,
                    eventEndDate: period.eventEndDate,
                    deleted: null,
                    validated: null
                }
            ],
            period
        })
        expect(availability.has(99)).toBe(false)
        expect(availability.get(1)).toBe(5)
    })
})

describe("conflictingAllocationsWhere", () => {
    // Compile the Drizzle condition the way the query builder would, so the
    // assertions cover the SQL actually sent rather than builder internals.
    const dialect = new PgDialect()
    const compile = (
        where: ReturnType<typeof conflictingAllocationsWhere>
    ): string => dialect.sqlToQuery(where ?? sql`true`).sql

    it("builds an overlap superset filter with archived tickets excluded", () => {
        const compiled = compile(
            conflictingAllocationsWhere(
                {
                    eventDate: day("2026-09-10"),
                    eventEndDate: day("2026-09-12")
                },
                [1, 2]
            )
        )
        // Only lines of unarchived tickets with allocated stock, on tickets
        // whose period reaches into the requested days (superset — the exact
        // handoff rules are applied in JS by periodsConflict).
        expect(compiled).toContain(
            '"BagadAssoTicketEquipment"."equipmentId" in ('
        )
        expect(compiled).toContain(
            '"BagadAssoTicketEquipment"."allocatedQuantity" > '
        )
        expect(compiled).toContain('"BagadAssoTicket"."deleted" is null')
        expect(compiled).toContain('"BagadAssoTicket"."eventDate" <= ')
        expect(compiled).toContain('"BagadAssoTicket"."eventEndDate" is null')
        expect(compiled).toContain('"BagadAssoTicket"."eventDate" >= ')
        expect(compiled).toContain('"BagadAssoTicket"."eventEndDate" >= ')
        expect(compiled).toMatch(/or/)
    })

    it("omits the equipment filter when no ids are given", () => {
        const compiled = compile(
            conflictingAllocationsWhere({
                eventDate: day("2026-09-10"),
                eventEndDate: null
            })
        )
        expect(compiled).not.toContain(
            '"BagadAssoTicketEquipment"."equipmentId"'
        )
        // A missing end date falls back to the start date as the upper bound.
        expect(compiled).toContain('"BagadAssoTicket"."eventDate" <= ')
        expect(compiled).toContain('"BagadAssoTicket"."eventDate" >= ')
        expect(compiled).toContain('"BagadAssoTicket"."eventEndDate" >= ')
    })
})
