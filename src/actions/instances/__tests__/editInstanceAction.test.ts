import { beforeEach, describe, expect, it, vi } from "vitest"

import { imageFile, validEditInstance } from "@/test/factories/instances"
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
    setInstance: vi.fn(),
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

import { editInstanceAction } from "../editInstanceAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:instance"]))
    h.select.mockImplementation(() => ({
        from: () => chain([{ logoPaths: ["old.png"] }])
    }))
    h.update.mockImplementation(() => ({ set: h.setInstance }))
    h.setInstance.mockImplementation(() => chain({}))
    h.upload.mockResolvedValue({ data: { path: "new.png" }, error: null })
    h.remove.mockResolvedValue({ data: [], error: null })
})

describe("editInstanceAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await editInstanceAction(validEditInstance())).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.setInstance).not.toHaveBeenCalled()
    })

    it("requires the edit:instance permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await editInstanceAction(validEditInstance())
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.setInstance).not.toHaveBeenCalled()
    })

    it("rejects an invalid payload", async () => {
        const res = await editInstanceAction(
            validEditInstance({ contactEmail: "nope" })
        )
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.select).not.toHaveBeenCalled()
    })

    it("returns an error when the instance is not found", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await editInstanceAction(validEditInstance())
        expect(res).toEqual({ success: false, error: "Instance introuvable." })
        expect(h.setInstance).not.toHaveBeenCalled()
    })

    it("captures and fails when the lookup throws", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => {
                const c = chain([])
                c.limit.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await editInstanceAction(validEditInstance())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.setInstance).not.toHaveBeenCalled()
    })

    it("keeps the existing logos when no new ones are uploaded", async () => {
        const res = await editInstanceAction(validEditInstance())
        expect(res).toEqual({ success: true })
        expect(h.upload).not.toHaveBeenCalled()
        expect(h.remove).not.toHaveBeenCalled()
        expect(h.setInstance).toHaveBeenCalledWith({
            name: "Conseil Municipal",
            contactEmail: "contact@example.com",
            description: null,
            logoPaths: ["old.png"]
        })
    })

    it("removes the old logos only after a successful update", async () => {
        const res = await editInstanceAction(
            validEditInstance({ logos: [imageFile()] })
        )
        expect(res).toEqual({ success: true })
        expect(h.setInstance).toHaveBeenCalledWith(
            expect.objectContaining({ logoPaths: ["new.png"] })
        )
        // old set removed, and only after the DB update succeeded
        expect(h.remove).toHaveBeenCalledWith(["old.png"])
        expect(h.setInstance.mock.invocationCallOrder[0]).toBeLessThan(
            h.remove.mock.invocationCallOrder[0]
        )
    })

    it("preserves the old logos and cleans up new ones when the update fails", async () => {
        h.setInstance.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("update failed"))
        }))
        const res = await editInstanceAction(
            validEditInstance({ logos: [imageFile()] })
        )
        expect(res).toEqual({
            success: false,
            error: "Échec de la modification de l'instance."
        })
        // orphaned new upload cleaned up, old logos NOT touched
        expect(h.remove).toHaveBeenCalledWith(["new.png"])
        expect(h.remove).not.toHaveBeenCalledWith(["old.png"])
        expect(h.captureActionError).toHaveBeenCalled()
    })

    it("does not remove anything when the update fails without new logos", async () => {
        h.setInstance.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("update failed"))
        }))
        const res = await editInstanceAction(validEditInstance())
        expect(res.success).toBe(false)
        expect(h.remove).not.toHaveBeenCalled()
    })

    it("cleans up partial uploads and skips the update", async () => {
        h.upload
            .mockResolvedValueOnce({ data: { path: "a.png" }, error: null })
            .mockResolvedValueOnce({ data: null, error: { message: "boom" } })
        const res = await editInstanceAction(
            validEditInstance({
                logos: [imageFile("a.png"), imageFile("b.png")]
            })
        )
        expect(res).toEqual({
            success: false,
            error: "Échec de l'upload des logos."
        })
        expect(h.remove).toHaveBeenCalledWith(["a.png"])
        expect(h.setInstance).not.toHaveBeenCalled()
    })
})
