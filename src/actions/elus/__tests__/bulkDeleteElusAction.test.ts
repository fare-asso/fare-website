import { beforeEach, describe, expect, it, vi } from "vitest"

import { elu } from "@/db/schema"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    update: vi.fn(),
    setElu: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { bulkDeleteElusAction } from "../bulkDeleteElusAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:elu"]))
    h.update.mockImplementation(() => ({ set: h.setElu }))
    h.setElu.mockImplementation(() => chain([{ id: 1 }, { id: 2 }]))
})

describe("bulkDeleteElusAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await bulkDeleteElusAction([1, 2])).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the delete:elu permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await bulkDeleteElusAction([1, 2])
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("rejects an empty id list", async () => {
        const res = await bulkDeleteElusAction([])
        expect(res).toEqual({
            success: false,
            error: "AucunE éluE à supprimer"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the update throws", async () => {
        h.setElu.mockImplementationOnce(() => {
            const c = chain([])
            c.returning.mockReturnValueOnce(
                Promise.reject(new Error("db down"))
            )
            return c
        })
        const res = await bulkDeleteElusAction([1, 2])
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("soft-deletes the elus and returns the count", async () => {
        const res = await bulkDeleteElusAction([1, 2])
        expect(res).toEqual({ success: true, value: { count: 2 } })
        expect(h.update).toHaveBeenCalledWith(elu)
        expect(h.setElu).toHaveBeenCalledWith({
            deletedAt: expect.any(Date)
        })
    })
})
