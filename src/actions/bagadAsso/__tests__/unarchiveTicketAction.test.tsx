import { beforeEach, describe, expect, it, vi } from "vitest"

import { ticketEquipmentInclude } from "@/helpers/bagadAsso/ticketEquipment"
import { bagadAssoTicketWithEquipmentsRecord } from "@/test/factories/bagadAsso"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    update: vi.fn(),
    findTicket: vi.fn(),
    findAllocations: vi.fn(),
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () =>
    dbModule({
        query: { bagadAssoTicket: { findFirst: h.findTicket } },
        update: h.update,
        select: vi.fn(() => ({
            from: () => ({
                innerJoin: () => ({
                    where: () => Promise.resolve(h.findAllocations())
                })
            })
        }))
    })
)
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { unarchiveBagadAssoTicketAction } from "../unarchiveTicketAction"

const archivedTicket = () =>
    bagadAssoTicketWithEquipmentsRecord({ deleted: new Date("2026-08-01") })

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:bagad-ticket"]))
    h.findTicket.mockResolvedValue(archivedTicket())
    h.findAllocations.mockResolvedValue([])
    h.update.mockImplementation(() => ({
        set: () => ({ where: () => chain([{ id: 1 }]) })
    }))
})

describe("unarchiveBagadAssoTicketAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await unarchiveBagadAssoTicketAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the edit:bagad-ticket permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await unarchiveBagadAssoTicketAction(1)
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("reports lookup errors and missing tickets without restoring", async () => {
        h.findTicket.mockRejectedValueOnce(new Error("db down"))
        expect(await unarchiveBagadAssoTicketAction(9)).toEqual({
            success: false,
            error: "Echec de la récupération du ticket"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.update).not.toHaveBeenCalled()

        h.findTicket.mockResolvedValueOnce(null)
        expect(await unarchiveBagadAssoTicketAction(9)).toEqual({
            success: false,
            error: "Ticket introuvable"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("unarchives the ticket without warnings when stock allows it", async () => {
        const res = await unarchiveBagadAssoTicketAction(9)
        expect(res).toEqual({ success: true, value: { warnings: [] } })
        expect(h.findTicket).toHaveBeenCalledWith({
            where: { id: 9 },
            with: ticketEquipmentInclude
        })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })

    it("unarchives anyway but warns when the restore over-allocates stock", async () => {
        h.findTicket.mockResolvedValueOnce(
            bagadAssoTicketWithEquipmentsRecord({
                deleted: new Date("2026-08-01"),
                equipments: [
                    {
                        ticketId: 9,
                        equipmentId: 1,
                        requestedQuantity: 2,
                        allocatedQuantity: 2,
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
        h.findAllocations.mockResolvedValueOnce([
            {
                ticketId: 999,
                equipmentId: 1,
                allocatedQuantity: 1,
                includedInContract: false,
                eventDate: new Date("2026-09-01T00:00:00.000Z"),
                eventEndDate: new Date("2026-09-02T00:00:00.000Z"),
                deleted: null,
                validated: null
            }
        ])
        const res = await unarchiveBagadAssoTicketAction(9)
        expect(res).toEqual({
            success: true,
            value: {
                warnings: [
                    "« Barnum » : stock dépassé de 1 unité(s) pour cette période"
                ]
            }
        })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })

    it("does not warn when the only overlap is a handoff", async () => {
        h.findAllocations.mockResolvedValueOnce([
            {
                ticketId: 999,
                equipmentId: 1,
                allocatedQuantity: 2,
                includedInContract: false,
                eventDate: new Date("2026-08-30T00:00:00.000Z"),
                eventEndDate: new Date("2026-09-01T00:00:00.000Z"),
                deleted: null,
                validated: null
            }
        ])
        const res = await unarchiveBagadAssoTicketAction(9)
        expect(res).toEqual({ success: true, value: { warnings: [] } })
    })

    it("still restores and reports a fallback warning when the stock check fails", async () => {
        h.findAllocations.mockRejectedValueOnce(new Error("db down"))
        const res = await unarchiveBagadAssoTicketAction(9)
        expect(res).toEqual({
            success: true,
            value: {
                warnings: [
                    "Impossible de vérifier l'état des stocks après la restauration."
                ]
            }
        })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("captures and returns an error when the update throws", async () => {
        h.update.mockImplementationOnce(() => ({
            set: () => ({
                where: () => {
                    const c = chain([])
                    c.returning.mockReturnValueOnce(
                        Promise.reject(new Error("db down"))
                    )
                    return c
                }
            })
        }))
        expect(await unarchiveBagadAssoTicketAction(9)).toEqual({
            success: false,
            error: "Echec de la désarchivation du ticket"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
