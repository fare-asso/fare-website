import { beforeEach, describe, expect, it, vi } from "vitest"

import { validEditConseil } from "@/test/factories/conseils"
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
    setConseil: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ select: h.select, update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { editConseilAction } from "../editConseilAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:instance"]))
    h.select.mockImplementation(() => ({ from: () => chain([{ id: 1 }]) }))
    h.update.mockImplementation(() => ({ set: h.setConseil }))
    h.setConseil.mockImplementation(() => chain({}))
})

describe("editConseilAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await editConseilAction(validEditConseil())).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.setConseil).not.toHaveBeenCalled()
    })

    it("is gated on the edit:instance permission (reused for conseils)", async () => {
        h.getUser.mockResolvedValue(mockUser(["edit:elu"]))
        const res = await editConseilAction(validEditConseil())
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.setConseil).not.toHaveBeenCalled()
    })

    it("rejects an invalid payload", async () => {
        const res = await editConseilAction(validEditConseil({ name: "" }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.setConseil).not.toHaveBeenCalled()
    })

    it("returns an error when the instance is not found", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await editConseilAction(validEditConseil())
        expect(res).toEqual({ success: false, error: "Instance introuvable." })
        expect(h.setConseil).not.toHaveBeenCalled()
    })

    it("captures and fails when the update throws", async () => {
        h.setConseil.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await editConseilAction(validEditConseil())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates the conseil on the happy path", async () => {
        const res = await editConseilAction(validEditConseil())
        expect(res).toEqual({ success: true })
        expect(h.setConseil).toHaveBeenCalledWith({
            name: "Bureau",
            description: null,
            instanceId: 1
        })
    })
})
