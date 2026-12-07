import { beforeEach, describe, expect, it, vi } from "vitest"

import { ticketEquipmentInclude } from "@/helpers/bagadAsso/ticketEquipment"
import type { ActionResult } from "@/lib/action"
import { bagadAssoTicketWithEquipmentsRecord } from "@/test/factories/bagadAsso"
import { mockUser } from "@/test/factories/user"
import { dbModule, sentryModule, supabaseAstroModule } from "@/test/mocks"

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    findTicket: vi.fn(),
    findStock: vi.fn(),
    findAllocations: vi.fn(),
    lock: vi.fn(),
    claim: vi.fn(),
    setClaim: vi.fn(),
    updateLine: vi.fn(),
    setLine: vi.fn(),
    transaction: vi.fn(),
    capture: vi.fn()
}))

// The stock read and the conflicting-allocation join share `tx.select`;
// the claim writes the parent ticket (`equipmentRevision`), the allocation
// edit writes `allocatedQuantity` — dispatch on the selected columns / the
// `set` payload.
const tx = vi.hoisted(() => ({
    execute: h.lock,
    select: vi.fn((fields: Record<string, unknown>) =>
        "ticketId" in fields
            ? {
                  from: () => ({
                      innerJoin: () => ({
                          where: () => Promise.resolve(h.findAllocations())
                      })
                  })
              }
            : { from: () => ({ where: () => Promise.resolve(h.findStock()) }) }
    ),
    update: vi.fn(() => ({
        set: (data: Record<string, unknown>) =>
            "equipmentRevision" in data ? h.setClaim(data) : h.setLine(data)
    }))
}))

vi.mock("@/db", () =>
    dbModule({
        query: { bagadAssoTicket: { findFirst: h.findTicket } },
        transaction: h.transaction
    })
)
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.capture))

import { updateTicketEquipmentQuantityAction } from "../updateTicketEquipmentQuantityAction"

const input = { ticketId: 1, equipmentId: 1, quantity: 1 }

const otherAllocation = (allocatedQuantity: number) => ({
    ticketId: 999,
    equipmentId: 1,
    allocatedQuantity,
    includedInContract: false,
    eventDate: new Date("2026-09-01T00:00:00.000Z"),
    eventEndDate: new Date("2026-09-02T00:00:00.000Z"),
    deleted: null,
    validated: null
})

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:bagad-ticket"]))
    h.findTicket.mockResolvedValue(bagadAssoTicketWithEquipmentsRecord())
    h.findStock.mockResolvedValue([{ id: 1, quantity: 2 }])
    h.findAllocations.mockResolvedValue([])
    h.lock.mockResolvedValue(undefined)
    h.claim.mockResolvedValue([{ id: 1 }])
    h.updateLine.mockResolvedValue([{ equipmentId: 1 }])
    h.setClaim.mockImplementation(() => ({
        where: () => ({ returning: () => Promise.resolve(h.claim()) })
    }))
    h.setLine.mockImplementation(() => ({
        where: () => Promise.resolve(h.updateLine())
    }))
    h.transaction.mockImplementation(
        (
            run: (
                client: typeof tx
            ) => Promise<ActionResult<{ quantity: number }>>
        ) => run(tx)
    )
})

describe("updateTicketEquipmentQuantityAction", () => {
    it("requires authentication and permission", async () => {
        h.getUser.mockResolvedValueOnce(null)
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        h.getUser.mockResolvedValueOnce(mockUser([]))
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.findTicket).not.toHaveBeenCalled()
    })

    it("captures auth exceptions", async () => {
        h.getUser.mockRejectedValueOnce(new Error("auth down"))
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: "Échec de l'authentification"
        })
        expect(h.capture).toHaveBeenCalledOnce()
    })

    it.each([0, -1, 0.5, Number.NaN, Infinity, 2147483648])(
        "rejects invalid integers: %s",
        async (value) => {
            const results = await Promise.all(
                (["ticketId", "equipmentId", "quantity"] as const).map((key) =>
                    updateTicketEquipmentQuantityAction({
                        ...input,
                        [key]: value
                    })
                )
            )
            for (const result of results) {
                expect(result).toEqual({
                    success: false,
                    error: "Un ou plusieurs champs sont invalides."
                })
            }
            expect(h.findTicket).not.toHaveBeenCalled()
        }
    )

    it("reports lookup errors and missing tickets", async () => {
        h.findTicket.mockRejectedValueOnce(new Error("db down"))
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: "Echec de la récupération du ticket"
        })
        expect(h.capture).toHaveBeenCalledOnce()
        h.findTicket.mockResolvedValueOnce(null)
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: "Ticket introuvable"
        })
    })

    it.each(["deleted", "validated"] as const)(
        "rejects %s tickets",
        async (field) => {
            h.findTicket.mockResolvedValueOnce(
                bagadAssoTicketWithEquipmentsRecord({ [field]: new Date() })
            )
            expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
                success: false,
                error: "Ce ticket ne peut plus être modifié"
            })
            expect(h.transaction).not.toHaveBeenCalled()
        }
    )

    it("rejects allocations of soft-deleted equipment without modifying the ticket", async () => {
        const ticket = bagadAssoTicketWithEquipmentsRecord()
        ticket.equipments[0].equipment.deletedAt = new Date()
        h.findTicket.mockResolvedValueOnce(ticket)
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: "Ce matériel a été supprimé"
        })
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("rejects equipment absent from the ticket", async () => {
        expect(
            await updateTicketEquipmentQuantityAction({
                ...input,
                equipmentId: 99
            })
        ).toEqual({ success: false, error: "Matériel absent du ticket" })
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("rejects increases above physical stock inside the transaction", async () => {
        expect(
            await updateTicketEquipmentQuantityAction({ ...input, quantity: 3 })
        ).toEqual({
            success: false,
            error: "La quantité demandée dépasse le stock disponible sur la période de l'évènement"
        })
        expect(h.lock).toHaveBeenCalledOnce()
        expect(h.setLine).not.toHaveBeenCalled()
        expect(h.claim).not.toHaveBeenCalled()
        expect(h.capture).not.toHaveBeenCalled()
    })

    it("rejects increases beyond the period's remaining availability", async () => {
        h.findTicket.mockResolvedValueOnce(
            bagadAssoTicketWithEquipmentsRecord({
                equipments: [
                    {
                        ticketId: 1,
                        equipmentId: 1,
                        requestedQuantity: 1,
                        allocatedQuantity: 1,
                        includedInContract: false,
                        equipment: {
                            id: 1,
                            name: "Barnum",
                            category: null,
                            imagePath: "old.png",
                            deletedAt: null,
                            deposit: 50,
                            quantity: 2
                        }
                    }
                ]
            })
        )
        h.findAllocations.mockResolvedValueOnce([otherAllocation(1)])
        expect(
            await updateTicketEquipmentQuantityAction({ ...input, quantity: 2 })
        ).toEqual({
            success: false,
            error: "La quantité demandée dépasse le stock disponible sur la période de l'évènement"
        })
        expect(h.setLine).not.toHaveBeenCalled()
    })

    it("allows increases within the period's remaining availability", async () => {
        h.findTicket.mockResolvedValueOnce(
            bagadAssoTicketWithEquipmentsRecord({
                equipments: [
                    {
                        ticketId: 1,
                        equipmentId: 1,
                        requestedQuantity: 1,
                        allocatedQuantity: 1,
                        includedInContract: false,
                        equipment: {
                            id: 1,
                            name: "Barnum",
                            category: null,
                            imagePath: "old.png",
                            deletedAt: null,
                            deposit: 50,
                            quantity: 3
                        }
                    }
                ]
            })
        )
        h.findStock.mockResolvedValueOnce([{ id: 1, quantity: 3 }])
        h.findAllocations.mockResolvedValueOnce([otherAllocation(1)])
        expect(
            await updateTicketEquipmentQuantityAction({ ...input, quantity: 2 })
        ).toEqual({ success: true, value: { quantity: 2 } })
        expect(h.setLine).toHaveBeenCalledOnce()
    })

    it("allows decreases even when the ticket is over-allocated", async () => {
        h.findTicket.mockResolvedValueOnce(
            bagadAssoTicketWithEquipmentsRecord({
                equipments: [
                    {
                        ticketId: 1,
                        equipmentId: 1,
                        requestedQuantity: 3,
                        allocatedQuantity: 3,
                        includedInContract: false,
                        equipment: {
                            id: 1,
                            name: "Barnum",
                            category: null,
                            imagePath: "old.png",
                            deletedAt: null,
                            deposit: 50,
                            quantity: 2
                        }
                    }
                ]
            })
        )
        h.findAllocations.mockResolvedValueOnce([otherAllocation(1)])
        expect(
            await updateTicketEquipmentQuantityAction({ ...input, quantity: 2 })
        ).toEqual({ success: true, value: { quantity: 2 } })
        expect(h.setLine).toHaveBeenCalledWith({ allocatedQuantity: 2 })
    })

    it("rejects equipment deleted after the initial lookup", async () => {
        h.findStock.mockResolvedValueOnce([])
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: "Ce matériel a été supprimé"
        })
        expect(h.setLine).not.toHaveBeenCalled()
    })

    it("changes only allocatedQuantity and guards the parent revision", async () => {
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: true,
            value: { quantity: 1 }
        })
        expect(h.findTicket).toHaveBeenCalledWith({
            where: { id: 1 },
            with: ticketEquipmentInclude
        })
        expect(h.setClaim).toHaveBeenCalledWith({ equipmentRevision: 1 })
        expect(h.setLine).toHaveBeenCalledWith({ allocatedQuantity: 1 })
    })

    it("acquires the advisory lock before reading availability", async () => {
        await updateTicketEquipmentQuantityAction(input)
        expect(h.lock.mock.invocationCallOrder[0]).toBeLessThan(
            h.findStock.mock.invocationCallOrder[0]
        )
        expect(h.findStock.mock.invocationCallOrder[0]).toBeLessThan(
            h.findAllocations.mock.invocationCallOrder[0]
        )
        expect(h.findAllocations.mock.invocationCallOrder[0]).toBeLessThan(
            h.updateLine.mock.invocationCallOrder[0]
        )
    })

    it("rejects concurrent changes before updating the allocation", async () => {
        h.claim.mockResolvedValueOnce([])
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: "Ce ticket a été modifié entre-temps. Veuillez le recharger."
        })
        expect(h.setLine).not.toHaveBeenCalled()
        expect(h.capture).not.toHaveBeenCalled()
    })

    it.each([
        "transaction",
        "lock",
        "findStock",
        "findAllocations",
        "claim",
        "updateLine"
    ] as const)("captures %s failures", async (operation) => {
        h[operation].mockRejectedValueOnce(new Error("db down"))
        expect(await updateTicketEquipmentQuantityAction(input)).toEqual({
            success: false,
            error: "Echec de la mise à jour du ticket"
        })
        expect(h.capture).toHaveBeenCalledOnce()
    })
})
