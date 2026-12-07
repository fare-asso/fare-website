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
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { archiveTutorApplication } from "../archiveTutorApplication"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["access:btp"]))
    h.update.mockImplementation(() => ({ set: h.set }))
    h.set.mockImplementation(() => chain({}))
})

describe("archiveTutorApplication", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await archiveTutorApplication(3)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the access:btp permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await archiveTutorApplication(3)
        expect(res.success).toBe(false)
        expect(res.success === false && res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("archives the application and revalidates", async () => {
        const res = await archiveTutorApplication(3)
        expect(res).toEqual({ success: true })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.set).toHaveBeenCalledWith({ archived: expect.any(Date) })
    })

    it("captures and returns an error when the update throws", async () => {
        h.update.mockImplementationOnce(() => ({
            set: () => {
                const c = chain({})
                c.where.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        expect(await archiveTutorApplication(3)).toEqual({
            success: false,
            error: "Echec de l'archivage de la candidature"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
