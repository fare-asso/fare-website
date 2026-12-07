import { beforeEach, describe, expect, it, vi } from "vitest"

import { validEluRecord } from "@/test/factories/elus"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    select: vi.fn(),
    update: vi.fn(),
    setElu: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ select: h.select, update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { deleteEluAction } from "../deleteEluAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:elu"]))
    h.select.mockImplementation(() => ({
        from: () => chain([validEluRecord()])
    }))
    h.update.mockImplementation(() => ({ set: h.setElu }))
    h.setElu.mockImplementation(() => chain({}))
})

describe("deleteEluAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await deleteEluAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the delete:elu permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await deleteEluAction(1)
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("returns an error when the elu is not found", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await deleteEluAction(1)
        expect(res).toEqual({ success: false, error: "Élu·e introuvable." })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the lookup throws", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => {
                const c = chain([])
                c.limit.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await deleteEluAction(1)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the soft delete throws", async () => {
        h.setElu.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("update failed"))
        }))
        const res = await deleteEluAction(1)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("soft-deletes the elu on the happy path", async () => {
        const res = await deleteEluAction(7)
        expect(res).toEqual({ success: true })
        expect(h.setElu).toHaveBeenCalledWith({
            deletedAt: expect.any(Date)
        })
    })
})
