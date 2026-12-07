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

import { restoreEluAction } from "../restoreEluAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:elu"]))
    h.update.mockImplementation(() => ({ set: h.setElu }))
    h.setElu.mockImplementation(() => chain({}))
})

describe("restoreEluAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await restoreEluAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the delete:elu permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await restoreEluAction(1)
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the restore throws", async () => {
        h.setElu.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("update failed"))
        }))
        const res = await restoreEluAction(1)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("restores the elu on the happy path", async () => {
        const res = await restoreEluAction(7)
        expect(res).toEqual({ success: true })
        expect(h.update).toHaveBeenCalledWith(elu)
        expect(h.setElu).toHaveBeenCalledWith({ deletedAt: null })
    })
})
