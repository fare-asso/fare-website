import { beforeEach, describe, expect, it, vi } from "vitest"

import { conseil } from "@/db/schema"
import { validConseilRecord } from "@/test/factories/conseils"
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
    deleteFn: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ select: h.select, delete: h.deleteFn }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { deleteConseilAction } from "../deleteConseilAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:instance"]))
    h.select.mockImplementation(() => ({
        from: (table: unknown) =>
            chain(table === conseil ? [validConseilRecord()] : [{ value: 0 }])
    }))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
})

describe("deleteConseilAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await deleteConseilAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("is gated on the delete:instance permission (reused for conseils)", async () => {
        h.getUser.mockResolvedValue(mockUser(["delete:elu"]))
        const res = await deleteConseilAction(1)
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("returns an error when the conseil is not found", async () => {
        h.select.mockImplementation(() => ({
            from: (table: unknown) =>
                chain(table === conseil ? [] : [{ value: 0 }])
        }))
        const res = await deleteConseilAction(1)
        expect(res).toEqual({ success: false, error: "Conseil introuvable." })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("refuses to delete a conseil that still has elus", async () => {
        h.select.mockImplementation(() => ({
            from: (table: unknown) =>
                chain(
                    table === conseil ? [validConseilRecord()] : [{ value: 3 }]
                )
        }))
        const res = await deleteConseilAction(1)
        expect(res).toEqual({
            success: false,
            error: "Supprimez d'abord les éluEs de ce conseil avant de le supprimer."
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("captures and fails when the delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await deleteConseilAction(1)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("deletes the conseil on the happy path", async () => {
        const res = await deleteConseilAction(9)
        expect(res).toEqual({ success: true })
        // conseil lookup, then the elu count
        expect(h.select).toHaveBeenCalledTimes(2)
        expect(h.deleteFn).toHaveBeenCalledWith(conseil)
    })
})
