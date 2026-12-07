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

import { bulkArchiveTutorApplicationsAction } from "../bulkArchiveTutorApplicationsAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["access:btp"]))
    h.update.mockImplementation(() => ({ set: h.set }))
    h.set.mockImplementation(() => chain([{ id: 1 }, { id: 2 }]))
})

describe("bulkArchiveTutorApplicationsAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        const res = await bulkArchiveTutorApplicationsAction({
            ids: [1],
            archive: true
        })
        expect(res).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the access:btp permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await bulkArchiveTutorApplicationsAction({
            ids: [1],
            archive: true
        })
        expect(res.success).toBe(false)
        expect(res.success === false && res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("rejects an empty selection", async () => {
        const res = await bulkArchiveTutorApplicationsAction({
            ids: [],
            archive: true
        })
        expect(res.success).toBe(false)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and errors when the update fails", async () => {
        h.update.mockImplementationOnce(() => ({
            set: () => {
                const c = chain([])
                c.returning.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await bulkArchiveTutorApplicationsAction({
            ids: [1, 2],
            archive: true
        })
        expect(res.success).toBe(false)
        expect(res.success === false && res.error).toMatch(/archivage/i)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("archives the selected applications and revalidates", async () => {
        const res = await bulkArchiveTutorApplicationsAction({
            ids: [1, 2],
            archive: true
        })
        expect(res).toEqual({ success: true, value: { count: 2 } })
        expect(h.update).toHaveBeenCalledOnce()
        expect(h.set).toHaveBeenCalledWith({ archived: expect.any(Date) })
    })

    it("unarchives by setting archived to null", async () => {
        await bulkArchiveTutorApplicationsAction({ ids: [1], archive: false })
        expect(h.set).toHaveBeenCalledWith({ archived: null })
    })
})
