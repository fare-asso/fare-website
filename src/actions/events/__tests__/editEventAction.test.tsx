import { beforeEach, describe, expect, it, vi } from "vitest"

import { validEventFormData } from "@/test/factories/events"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    select: vi.fn(),
    update: vi.fn(),
    setEvent: vi.fn(),
    getUser: vi.fn(),
    upload: vi.fn(),
    remove: vi.fn(),
    captureActionError: vi.fn()
}))
const from = vi.hoisted(() =>
    vi.fn(() => ({ upload: h.upload, remove: h.remove }))
)

vi.mock("@/db", () => dbModule({ select: h.select, update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        storage: { from },
        getUserWithPermissions: h.getUser
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { editEventAction } from "../editEventAction"

const fd = (o: Record<string, string | File> = {}): FormData =>
    validEventFormData({ id: "1", previousPath: "old-path", ...o })

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:event"]))
    h.select.mockImplementation(() => ({
        from: () => chain([{ id: 1, name: "Soiree" }])
    }))
    h.update.mockImplementation(() => ({ set: h.setEvent }))
    h.setEvent.mockImplementation(() => chain({}))
    h.upload.mockResolvedValue({ data: { path: "event-path" }, error: null })
    h.remove.mockResolvedValue({ error: null })
})

describe("editEventAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await editEventAction(fd())).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the edit:event permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await editEventAction(fd())
        if (!res.success) expect(res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("rejects a non-numeric id", async () => {
        const res = await editEventAction(fd({ id: "abc" }))
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/identifiant/i)
        })
    })

    it("rejects a too-short name", async () => {
        const res = await editEventAction(fd({ name: "ab" }))
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/nom/)
        })
    })

    it("rejects an unknown category", async () => {
        h.select.mockImplementationOnce(() => ({ from: () => chain([]) }))
        const res = await editEventAction(fd())
        if (!res.success) expect(res.error).toMatch(/catégorie/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the db update throws", async () => {
        h.setEvent.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        expect(await editEventAction(fd())).toEqual({
            success: false,
            error: "La modification de l'évènement à échoué, veuillez réessayer"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates the event on the happy path", async () => {
        const res = await editEventAction(fd())
        expect(res).toEqual({ success: true })
        expect(h.setEvent).toHaveBeenCalledWith(
            expect.objectContaining({
                name: "Soiree test",
                categoryId: 1
            })
        )
    })
})
