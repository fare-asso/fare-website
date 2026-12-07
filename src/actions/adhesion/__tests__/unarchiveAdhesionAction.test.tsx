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
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { unarchiveAdhesionAction } from "../unarchiveAdhesionAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:adhesion"]))
    h.update.mockImplementation(() => ({ set: () => chain({}) }))
})

describe("unarchiveAdhesionAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await unarchiveAdhesionAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the edit:adhesion permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await unarchiveAdhesionAction(1)
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("unarchives the adhesion", async () => {
        const res = await unarchiveAdhesionAction(9)
        expect(res).toEqual({ success: true })
        expect(h.update).toHaveBeenCalledOnce()
    })

    it("captures and returns an error when the update throws", async () => {
        h.update.mockImplementationOnce(() => ({
            set: () => ({ where: () => Promise.reject(new Error("db down")) })
        }))
        expect(await unarchiveAdhesionAction(1)).toEqual({
            success: false,
            error: "Echec de la désarchivation de la demande d'adhésion"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
