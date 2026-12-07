import { beforeEach, describe, expect, it, vi } from "vitest"

import { event } from "@/db/schema"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    select: vi.fn(),
    deleteFn: vi.fn(),
    getUser: vi.fn(),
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

import { deleteEventAction } from "../deleteEventAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:event"]))
    h.select.mockImplementation(() => ({ from: () => chain([{ image: "" }]) }))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
    h.remove.mockResolvedValue({ error: null })
})

describe("deleteEventAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await deleteEventAction({ eventId: 1 })).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("requires the delete:event permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await deleteEventAction({ eventId: 1 })
        if (!res.success) expect(res.error).toMatch(/permission/)
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("deletes the event on the happy path", async () => {
        const res = await deleteEventAction({ eventId: 4 })
        expect(res).toEqual({ success: true })
        expect(h.deleteFn).toHaveBeenCalledWith(event)
    })

    it("removes the stored image before deleting", async () => {
        h.select.mockImplementation(() => ({
            from: () => chain([{ image: "events/pic.png" }])
        }))
        h.remove.mockResolvedValue({ error: null })
        const res = await deleteEventAction({ eventId: 4 })
        expect(res).toEqual({ success: true })
        expect(h.remove).toHaveBeenCalledWith(["events/pic.png"])
        expect(h.deleteFn).toHaveBeenCalledWith(event)
    })

    it("fails when the image removal errors", async () => {
        h.select.mockImplementation(() => ({
            from: () => chain([{ image: "events/pic.png" }])
        }))
        h.remove.mockResolvedValue({ error: { message: "boom" } })
        const res = await deleteEventAction({ eventId: 4 })
        expect(res).toEqual({
            success: false,
            error: "Echec de la suppression de l'image de l'évènement"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("captures when the image fetch throws", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => {
                const c = chain([])
                c.limit.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await deleteEventAction({ eventId: 4 })
        expect(res).toEqual({
            success: false,
            error: "Echec de la suppression de l'évènement"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("captures when the delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await deleteEventAction({ eventId: 4 })
        expect(res).toEqual({
            success: false,
            error: "Echec de la suppression de l'évènement"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
