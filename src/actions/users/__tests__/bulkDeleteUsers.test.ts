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

import { bulkDeleteUsers } from "../bulkDeleteUsers"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:user"]))
    h.update.mockImplementation(() => ({ set: h.set }))
    h.set.mockImplementation(() => chain({}))
})

describe("bulkDeleteUsers", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await bulkDeleteUsers(["u2"])).toEqual({
            success: false,
            error: "Non authentifié"
        })
    })

    it("requires the delete:user permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        expect(await bulkDeleteUsers(["u2"])).toEqual({
            success: false,
            error: "Permission insuffisante"
        })
    })

    it("rejects when only the current user would be deleted", async () => {
        const res = await bulkDeleteUsers(["user-1"])
        expect(res.success).toBe(false)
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
        expect(await bulkDeleteUsers(["u2"])).toEqual({
            success: false,
            error: "Une erreur s'est produite lors de la suppression"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("soft-deletes the filtered users", async () => {
        const res = await bulkDeleteUsers(["u2", "user-1"])
        expect(res).toEqual({
            success: true,
            deletedCount: 1,
            skippedSelf: true
        })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.set).toHaveBeenCalledWith({ deletedAt: expect.any(Date) })
    })
})
