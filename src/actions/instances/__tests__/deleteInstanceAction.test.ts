import { beforeEach, describe, expect, it, vi } from "vitest"

import { instance } from "@/db/schema"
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
    remove: vi.fn(),
    captureActionError: vi.fn()
}))
const from = vi.hoisted(() => vi.fn(() => ({ remove: h.remove })))

vi.mock("@/db", () => dbModule({ select: h.select, delete: h.deleteFn }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        storage: { from },
        getUserWithPermissions: h.getUser
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { deleteInstanceAction } from "../deleteInstanceAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:instance"]))
    h.select.mockImplementation(() => ({
        from: (table: unknown) =>
            chain(
                table === instance ? [{ id: 1, logoPaths: [] }] : [{ value: 0 }]
            )
    }))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
    h.remove.mockResolvedValue({ data: [], error: null })
})

describe("deleteInstanceAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await deleteInstanceAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("requires the delete:instance permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await deleteInstanceAction(1)
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("returns an error when the instance is not found", async () => {
        h.select.mockImplementation(() => ({
            from: (table: unknown) =>
                chain(table === instance ? [] : [{ value: 0 }])
        }))
        const res = await deleteInstanceAction(1)
        expect(res).toEqual({ success: false, error: "Instance introuvable." })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("refuses to delete an instance that still has conseils", async () => {
        h.select.mockImplementation(() => ({
            from: (table: unknown) =>
                chain(
                    table === instance
                        ? [{ id: 1, logoPaths: [] }]
                        : [{ value: 2 }]
                )
        }))
        const res = await deleteInstanceAction(1)
        expect(res).toEqual({
            success: false,
            error: "Supprimez d'abord les conseils de cette instance avant de la supprimer."
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("captures and fails when logo removal rejects", async () => {
        h.select.mockImplementation(() => ({
            from: (table: unknown) =>
                chain(
                    table === instance
                        ? [{ id: 1, logoPaths: ["x.png"] }]
                        : [{ value: 0 }]
                )
        }))
        h.remove.mockRejectedValue(new Error("storage down"))
        const res = await deleteInstanceAction(1)
        expect(res).toEqual({
            success: false,
            error: "Echec de la suppression des logos de l'instance"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("captures and fails when the delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await deleteInstanceAction(1)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("removes logos then deletes the instance on the happy path", async () => {
        h.select.mockImplementation(() => ({
            from: (table: unknown) =>
                chain(
                    table === instance
                        ? [{ id: 5, logoPaths: ["x.png"] }]
                        : [{ value: 0 }]
                )
        }))
        const res = await deleteInstanceAction(5)
        expect(res).toEqual({ success: true })
        expect(h.remove).toHaveBeenCalledWith(["x.png"])
        expect(h.deleteFn).toHaveBeenCalledWith(instance)
    })

    it("skips storage removal when the instance has no logos", async () => {
        const res = await deleteInstanceAction(1)
        expect(res).toEqual({ success: true })
        expect(h.remove).not.toHaveBeenCalled()
        expect(h.deleteFn).toHaveBeenCalledWith(instance)
    })
})
