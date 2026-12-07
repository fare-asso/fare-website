import { beforeEach, describe, expect, it, vi } from "vitest"

import { dbModule, sentryModule } from "@/test/mocks"

const h = vi.hoisted(() => ({
    findStock: vi.fn(),
    findAllocations: vi.fn(),
    captureActionError: vi.fn()
}))

// The stock read and the conflicting-allocation join go through the same
// mocked `db.select`; dispatch on the selected columns.
vi.mock("@/db", () =>
    dbModule({
        select: vi.fn((fields: Record<string, unknown>) =>
            "ticketId" in fields
                ? {
                      from: () => ({
                          innerJoin: () => ({
                              where: () => Promise.resolve(h.findAllocations())
                          })
                      })
                  }
                : {
                      from: () => ({
                          where: () => Promise.resolve(h.findStock())
                      })
                  }
        )
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { getEquipmentAvailabilityAction } from "../getEquipmentAvailabilityAction"

const period = {
    eventDate: new Date("2026-09-10T00:00:00.000Z"),
    eventEndDate: new Date("2026-09-12T00:00:00.000Z")
}

beforeEach(() => {
    h.findStock.mockResolvedValue([
        { id: 1, quantity: 5 },
        { id: 2, quantity: 3 }
    ])
    h.findAllocations.mockResolvedValue([
        {
            ticketId: 10,
            equipmentId: 1,
            allocatedQuantity: 2,
            includedInContract: false,
            eventDate: new Date("2026-09-11T00:00:00.000Z"),
            eventEndDate: new Date("2026-09-13T00:00:00.000Z"),
            deleted: null,
            validated: null
        }
    ])
})

describe("getEquipmentAvailabilityAction", () => {
    it("rejects invalid date ranges before touching the database", async () => {
        const invalidInputs: unknown[] = [
            {},
            { eventDate: period.eventDate },
            { eventEndDate: period.eventEndDate },
            {
                eventDate: period.eventEndDate,
                eventEndDate: period.eventDate
            },
            { eventDate: "not-a-date", eventEndDate: "not-a-date" }
        ]
        const results = await Promise.all(
            invalidInputs.map((input) =>
                getEquipmentAvailabilityAction(input as never)
            )
        )
        for (const result of results) {
            expect(result).toEqual({
                success: false,
                error: "Les dates de l'évènement sont invalides."
            })
        }
        expect(h.findStock).not.toHaveBeenCalled()
        expect(h.findAllocations).not.toHaveBeenCalled()
    })

    it("accepts ISO string dates from the JSON action payload", async () => {
        const res = await getEquipmentAvailabilityAction({
            eventDate: "2026-09-10T00:00:00.000Z",
            eventEndDate: "2026-09-12T00:00:00.000Z"
        })
        expect(res).toEqual({ success: true, value: { "1": 3, "2": 3 } })
    })

    it("returns only aggregate remaining quantities, never booking data", async () => {
        const res = await getEquipmentAvailabilityAction(period)
        expect(res).toEqual({ success: true, value: { "1": 3, "2": 3 } })
        expect(h.findStock).toHaveBeenCalledOnce()
        expect(h.findAllocations).toHaveBeenCalledOnce()
    })

    it.each(["findStock", "findAllocations"] as const)(
        "captures %s failures with a generic error",
        async (operation) => {
            h[operation].mockRejectedValueOnce(new Error("db down"))
            expect(await getEquipmentAvailabilityAction(period)).toEqual({
                success: false,
                error: "Impossible de vérifier les disponibilités. Veuillez réessayer."
            })
            expect(h.captureActionError).toHaveBeenCalledOnce()
        }
    )

    it("reports zero when active allocations exceed physical stock", async () => {
        h.findAllocations.mockResolvedValueOnce([
            {
                ticketId: 11,
                equipmentId: 2,
                allocatedQuantity: 9,
                includedInContract: false,
                eventDate: period.eventDate,
                eventEndDate: period.eventEndDate,
                deleted: null,
                validated: null
            }
        ])
        expect(await getEquipmentAvailabilityAction(period)).toEqual({
            success: true,
            value: { "1": 5, "2": 0 }
        })
    })

    it("releases lines excluded from a finalized contract", async () => {
        h.findAllocations.mockResolvedValueOnce([
            {
                ticketId: 12,
                equipmentId: 1,
                allocatedQuantity: 5,
                includedInContract: false,
                eventDate: period.eventDate,
                eventEndDate: period.eventEndDate,
                deleted: null,
                validated: new Date("2026-09-01T00:00:00.000Z")
            }
        ])
        expect(await getEquipmentAvailabilityAction(period)).toEqual({
            success: true,
            value: { "1": 5, "2": 3 }
        })
    })
})
