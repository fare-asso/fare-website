import { beforeEach, describe, expect, it, vi } from "vitest"

import { imageFile, pdfFile } from "@/test/factories/files"
import { validEditMember } from "@/test/factories/members"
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
    setMember: vi.fn(),
    getUser: vi.fn(),
    storageUpload: vi.fn(),
    storageRemove: vi.fn(),
    captureActionError: vi.fn()
}))
const from = vi.hoisted(() =>
    vi.fn(() => ({ upload: h.storageUpload, remove: h.storageRemove }))
)

vi.mock("@/db", () => dbModule({ select: h.select, update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        storage: { from },
        getUserWithPermissions: h.getUser
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { editMemberAction } from "../editMemberAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:member"]))
    h.select.mockImplementation(() => ({
        from: () => chain([{ picturePath: "old-uuid.png" }])
    }))
    h.storageUpload.mockImplementation((path: string) =>
        Promise.resolve({ data: { path }, error: null })
    )
    h.storageRemove.mockResolvedValue({ data: [], error: null })
    h.update.mockImplementation(() => ({ set: h.setMember }))
    h.setMember.mockImplementation(() => chain({}))
})

describe("editMemberAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        const res = await editMemberAction(validEditMember())
        expect(res).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the edit:member permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await editMemberAction(validEditMember())
        expect(res.success).toBe(false)
        if (!res.success) expect(res.error).toMatch(/permission/)
        expect(h.update).not.toHaveBeenCalled()
    })

    it("rejects an invalid id", async () => {
        const res = await editMemberAction(validEditMember({ id: 0 }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.select).not.toHaveBeenCalled()
    })

    it("rejects an invalid payload", async () => {
        const res = await editMemberAction(validEditMember({ email: "nope" }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.select).not.toHaveBeenCalled()
    })

    it("rejects a non-image picture", async () => {
        const res = await editMemberAction(
            validEditMember({ picture: pdfFile("x.pdf") })
        )
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.select).not.toHaveBeenCalled()
    })

    it("returns an error when the member does not exist", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await editMemberAction(validEditMember())
        expect(res).toEqual({
            success: false,
            error: "Membre introuvable."
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("skips the storage upload when no picture is provided", async () => {
        const res = await editMemberAction(validEditMember())
        expect(res).toEqual({ success: true })
        expect(h.storageUpload).not.toHaveBeenCalled()
        expect(h.storageRemove).not.toHaveBeenCalled()
        expect(h.setMember).toHaveBeenCalledWith(
            expect.objectContaining({
                firstName: "Lea",
                lastName: "Martin",
                picturePath: "old-uuid.png"
            })
        )
    })

    it("captures and fails when the storage upload throws", async () => {
        h.storageUpload.mockRejectedValue(new Error("storage down"))
        const res = await editMemberAction(
            validEditMember({ picture: imageFile("new.png") })
        )
        expect(res).toEqual({
            success: false,
            error: "Échec de l'upload de la photo."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.update).not.toHaveBeenCalled()
        expect(h.storageRemove).not.toHaveBeenCalled()
    })

    it("captures and fails when the db update throws", async () => {
        h.setMember.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await editMemberAction(validEditMember())
        expect(res).toEqual({
            success: false,
            error: "Échec de la modification du membre."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("uploads a new picture, removes the old one and updates on the happy path", async () => {
        const picture = imageFile("new.png")
        const res = await editMemberAction(
            validEditMember({ id: 7, firstName: "Lou", picture })
        )
        expect(res).toEqual({ success: true })
        expect(h.storageUpload).toHaveBeenCalledTimes(1)
        const [path, file, opts] = h.storageUpload.mock.calls[0]
        expect(path).toMatch(/^new-[0-9a-f]{8}\.png$/)
        expect(file).toBe(picture)
        expect(opts).toEqual({ contentType: picture.type })
        expect(h.storageRemove).toHaveBeenCalledWith(["old-uuid.png"])
        expect(h.setMember).toHaveBeenCalledWith(
            expect.objectContaining({
                firstName: "Lou",
                picturePath: path
            })
        )
    })

    it("skips the remove when the previous picturePath is empty", async () => {
        h.select.mockImplementation(() => ({
            from: () => chain([{ picturePath: "" }])
        }))
        const res = await editMemberAction(
            validEditMember({ picture: imageFile("new.png") })
        )
        expect(res).toEqual({ success: true })
        expect(h.storageUpload).toHaveBeenCalledTimes(1)
        expect(h.storageRemove).not.toHaveBeenCalled()
    })
})
