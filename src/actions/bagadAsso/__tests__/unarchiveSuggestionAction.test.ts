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

import { unarchiveSuggestionAction } from "../unarchiveSuggestionAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:bagad-suggestion"]))
    h.update.mockImplementation(() => ({ set: h.set }))
    h.set.mockImplementation(() => ({ where: h.where }))
    h.where.mockImplementation(() => chain({}))
})

describe("unarchiveSuggestionAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await unarchiveSuggestionAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the edit:bagad-suggestion permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await unarchiveSuggestionAction(1)
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("unarchives the suggestion", async () => {
        const res = await unarchiveSuggestionAction(9)
        expect(res).toEqual({ success: true })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.set).toHaveBeenCalledWith({ archived: null })
    })

    it("captures and returns an error when the update throws", async () => {
        h.where.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        expect(await unarchiveSuggestionAction(9)).toEqual({
            success: false,
            error: "Échec du désarchivage de la suggestion"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
