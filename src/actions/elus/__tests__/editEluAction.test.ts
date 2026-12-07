import { beforeEach, describe, expect, it, vi } from "vitest"

import { validEditElu } from "@/test/factories/elus"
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

import { editEluAction } from "../editEluAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:elu"]))
    h.select.mockImplementation(() => ({ from: () => chain([{ id: 1 }]) }))
    h.update.mockImplementation(() => ({ set: h.setElu }))
    h.setElu.mockImplementation(() => chain({}))
})

describe("editEluAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await editEluAction(validEditElu())).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the edit:elu permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await editEluAction(validEditElu())
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("rejects an invalid payload", async () => {
        const res = await editEluAction(validEditElu({ position: "" }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("returns an error when the conseil is not found", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await editEluAction(validEditElu())
        expect(res).toEqual({ success: false, error: "Conseil introuvable." })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the update throws", async () => {
        h.setElu.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("update failed"))
        }))
        const res = await editEluAction(validEditElu())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates the elu on the happy path", async () => {
        const res = await editEluAction(validEditElu({ description: "Membre" }))
        expect(res).toEqual({ success: true })
        expect(h.setElu).toHaveBeenCalledWith({
            name: "Jean Dupont",
            position: "Président",
            description: "Membre",
            conseilId: 1
        })
    })
})
