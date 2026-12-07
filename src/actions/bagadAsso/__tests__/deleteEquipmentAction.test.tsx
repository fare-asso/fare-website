import { beforeEach, describe, expect, it, vi } from "vitest"

import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    update: vi.fn(),
    set: vi.fn(),
    hardDelete: vi.fn(),
    remove: vi.fn(),
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))
vi.mock("@/db", () =>
    dbModule({
        update: h.update,
        delete: h.hardDelete
    })
)
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        getUserWithPermissions: h.getUser,
        storage: {
            from: (): { remove: typeof h.remove } => ({ remove: h.remove })
        }
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { deleteEquipmentAction } from "../deleteEquipmentAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:bagad-equipment"]))
    h.update.mockImplementation(() => ({ set: h.set }))
    h.set.mockImplementation(() => ({ where: () => chain([{ id: 1 }]) }))
})

describe("deleteEquipmentAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValueOnce(null)
        expect(await deleteEquipmentAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires permission", async () => {
        h.getUser.mockResolvedValueOnce(mockUser([]))
        expect(await deleteEquipmentAction(1)).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it.each([0, -1, 1.5, Number.NaN, 2147483648])(
        "rejects invalid id %s",
        async (id) => {
            expect(await deleteEquipmentAction(id)).toEqual({
                success: false,
                error: "Identifiant de matériel invalide"
            })
            expect(h.update).not.toHaveBeenCalled()
        }
    )

    it("soft-deletes without removing the row, image or ticket references", async () => {
        expect(await deleteEquipmentAction(4)).toEqual({ success: true })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.set).toHaveBeenCalledWith({
            deletedAt: expect.any(Date)
        })
        expect(h.hardDelete).not.toHaveBeenCalled()
        expect(h.remove).not.toHaveBeenCalled()
    })

    it("returns an expected error for missing or already deleted equipment", async () => {
        h.set.mockImplementationOnce(() => ({ where: () => chain([]) }))
        expect(await deleteEquipmentAction(1)).toEqual({
            success: false,
            error: "Équipement introuvable ou déjà supprimé."
        })
        expect(h.captureActionError).not.toHaveBeenCalled()
    })

    it("captures database failures", async () => {
        const error = new Error("db down")
        h.set.mockImplementationOnce(() => ({
            where: () => {
                const c = chain([])
                c.returning.mockReturnValueOnce(Promise.reject(error))
                return c
            }
        }))
        expect(await deleteEquipmentAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression de l'équipement"
        })
        expect(h.captureActionError).toHaveBeenCalledWith(error)
    })
})
