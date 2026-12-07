import { beforeEach, describe, expect, it, vi } from "vitest"

import { validAddElu } from "@/test/factories/elus"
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

import { addEluAction } from "../addEluAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["create:elu"]))
    h.select.mockImplementation(() => ({ from: () => chain([{ id: 1 }]) }))
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain({}))
})

describe("addEluAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await addEluAction(validAddElu())).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("requires the create:elu permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await addEluAction(validAddElu())
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("rejects an invalid payload", async () => {
        const res = await addEluAction(validAddElu({ name: "" }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("returns an error when the conseil is not found", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await addEluAction(validAddElu())
        expect(res).toEqual({ success: false, error: "Conseil introuvable." })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the conseil lookup throws", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => {
                const c = chain([])
                c.limit.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await addEluAction(validAddElu())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the insert throws", async () => {
        h.values.mockImplementationOnce(() =>
            Promise.reject(new Error("insert failed"))
        )
        const res = await addEluAction(validAddElu())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("creates the elu on the happy path", async () => {
        const res = await addEluAction(validAddElu({ description: "Membre" }))
        expect(res).toEqual({ success: true })
        expect(h.values).toHaveBeenCalledWith({
            name: "Jean Dupont",
            position: "Président",
            description: "Membre",
            conseilId: 1
        })
    })

    it("defaults description to null when omitted", async () => {
        await addEluAction(validAddElu())
        expect(h.values).toHaveBeenCalledWith(
            expect.objectContaining({ description: null })
        )
    })
})
