import { beforeEach, describe, expect, it, vi } from "vitest"

import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    update: vi.fn(),
    set: vi.fn(),
    where: vi.fn(),
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import {
    generateBagadCalendarTokenAction,
    revokeBagadCalendarTokenAction
} from "../calendarTokenAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["access:bagad-asso"]))
    h.update.mockImplementation(() => ({ set: h.set }))
    h.set.mockImplementation(() => ({ where: h.where }))
    h.where.mockImplementation(() => chain({}))
})

describe("generateBagadCalendarTokenAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await generateBagadCalendarTokenAction(undefined)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the access:bagad-asso permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await generateBagadCalendarTokenAction(undefined)
        expect(res.success).toBe(false)
        if (!res.success) expect(res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("generates a url-safe token and persists it", async () => {
        const res = await generateBagadCalendarTokenAction(undefined)
        if (!res.success) throw new Error("expected success")
        expect(res.value).toMatch(/^[A-Za-z0-9_-]+$/)
        expect(h.set).toHaveBeenCalledWith({ calendarToken: res.value })
    })

    it("captures and returns an error when the update throws", async () => {
        h.where.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        expect(await generateBagadCalendarTokenAction(undefined)).toEqual({
            success: false,
            error: "Echec de la génération du lien"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})

describe("revokeBagadCalendarTokenAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await revokeBagadCalendarTokenAction(undefined)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("clears the token", async () => {
        expect(await revokeBagadCalendarTokenAction(undefined)).toEqual({
            success: true
        })
        expect(h.set).toHaveBeenCalledWith({ calendarToken: null })
    })

    it("captures and returns an error when the update throws", async () => {
        h.where.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        expect(await revokeBagadCalendarTokenAction(undefined)).toEqual({
            success: false,
            error: "Echec de la révocation du lien"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
