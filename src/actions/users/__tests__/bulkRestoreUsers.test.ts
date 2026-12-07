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
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { bulkRestoreUsers } from "../bulkRestoreUsers"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:user"]))
    h.update.mockImplementation(() => ({ set: h.set }))
    h.set.mockImplementation(() => chain({}))
})

describe("bulkRestoreUsers", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await bulkRestoreUsers(["u2"])).toEqual({
            success: false,
            error: "Non authentifié"
        })
    })

    it("requires the delete:user permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        expect(await bulkRestoreUsers(["u2"])).toEqual({
            success: false,
            error: "Permission insuffisante"
        })
    })

    it("rejects an empty selection", async () => {
        expect(await bulkRestoreUsers([])).toEqual({
            success: false,
            error: "Aucun utilisateur sélectionné"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the update throws", async () => {
        h.update.mockImplementationOnce(() => ({
            set: () => {
                const c = chain({})
                c.where.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        expect(await bulkRestoreUsers(["u2"])).toEqual({
            success: false,
            error: "Une erreur s'est produite lors de la restauration"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("restores the users", async () => {
        const res = await bulkRestoreUsers(["u2", "u3"])
        expect(res).toEqual({ success: true, restoredCount: 2 })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.set).toHaveBeenCalledWith({ deletedAt: null })
    })
})
