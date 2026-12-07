import { beforeEach, describe, expect, it, vi } from "vitest"

import { validAddConseil } from "@/test/factories/conseils"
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
    insert: vi.fn(),
    values: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ select: h.select, insert: h.insert }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { addConseilAction } from "../addConseilAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["create:instance"]))
    h.select.mockImplementation(() => ({ from: () => chain([{ id: 1 }]) }))
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain({}))
})

describe("addConseilAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await addConseilAction(validAddConseil())).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("is gated on the create:instance permission (reused for conseils)", async () => {
        h.getUser.mockResolvedValue(mockUser(["create:elu"]))
        const res = await addConseilAction(validAddConseil())
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("rejects an invalid payload", async () => {
        const res = await addConseilAction(validAddConseil({ name: "" }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("returns an error when the instance is not found", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await addConseilAction(validAddConseil())
        expect(res).toEqual({ success: false, error: "Instance introuvable." })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the insert throws", async () => {
        h.values.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        const res = await addConseilAction(validAddConseil())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("creates the conseil on the happy path", async () => {
        const res = await addConseilAction(
            validAddConseil({ description: "Conseil restreint" })
        )
        expect(res).toEqual({ success: true })
        expect(h.values).toHaveBeenCalledWith({
            name: "Bureau",
            description: "Conseil restreint",
            instanceId: 1
        })
    })
})
