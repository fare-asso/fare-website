import { beforeEach, describe, expect, it, vi } from "vitest"

import { validEditEquipmentInput } from "@/test/factories/bagadAsso"
import { imageFile } from "@/test/factories/files"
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
    set: vi.fn(),
    where: vi.fn(),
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

import { editEquipmentAction } from "../editEquipmentAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:bagad-equipment"]))
    h.select.mockImplementation(() => ({
        from: () => chain([{ imagePath: "old.png" }])
    }))
    h.upload.mockResolvedValue({ path: "new.png" })
    h.remove.mockResolvedValue({ error: null })
    h.update.mockImplementation(() => ({ set: h.set }))
    h.set.mockImplementation(() => ({ where: h.where }))
    h.where.mockImplementation(() => chain({}))
})

describe("editEquipmentAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await editEquipmentAction(validEditEquipmentInput())).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("requires the edit:bagad-equipment permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await editEquipmentAction(validEditEquipmentInput())
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("rejects an invalid payload", async () => {
        const res = await editEquipmentAction(
            validEditEquipmentInput({ name: "" })
        )
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("rejects a missing or empty category", async () => {
        const missing = await editEquipmentAction(
            validEditEquipmentInput({ category: undefined })
        )
        expect(missing).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        const empty = await editEquipmentAction(
            validEditEquipmentInput({ category: "" })
        )
        expect(empty).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        const spaces = await editEquipmentAction(
            validEditEquipmentInput({ category: "   " })
        )
        expect(spaces).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("errors when the equipment does not exist", async () => {
        h.select.mockImplementationOnce(() => ({ from: () => chain([]) }))
        expect(await editEquipmentAction(validEditEquipmentInput())).toEqual({
            success: false,
            error: "Équipement non trouvé."
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the db update throws, keeping the old image", async () => {
        h.where.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        const res = await editEquipmentAction(validEditEquipmentInput())
        expect(res).toEqual({
            success: false,
            error: "Echec de la modification de l'équipement. Veuillez réessayer."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        // No new upload and the existing image must stay intact.
        expect(h.remove).not.toHaveBeenCalled()
    })

    it("rolls back the new upload when the db update throws on replace", async () => {
        h.where.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        const res = await editEquipmentAction(
            validEditEquipmentInput({ image: imageFile("tent.png") })
        )
        expect(res).toEqual({
            success: false,
            error: "Echec de la modification de l'équipement. Veuillez réessayer."
        })
        // The orphaned upload is removed; the old image is left untouched.
        expect(h.remove).toHaveBeenCalledWith(["new.png"])
        expect(h.remove).not.toHaveBeenCalledWith(["old.png"])
    })

    it("keeps the current image when none is provided", async () => {
        const res = await editEquipmentAction(validEditEquipmentInput())
        expect(res).toEqual({ success: true })
        expect(h.upload).not.toHaveBeenCalled()
        expect(h.remove).not.toHaveBeenCalled()
        expect(h.set).toHaveBeenCalledWith({
            name: "Barnum",
            category: "Sonorisation",
            deposit: 50,
            quantity: 2,
            imagePath: "old.png"
        })
    })

    it("trims the category label before saving it", async () => {
        const res = await editEquipmentAction(
            validEditEquipmentInput({ category: "  Mobilier  " })
        )
        expect(res).toEqual({ success: true })
        expect(h.set).toHaveBeenCalledWith(
            expect.objectContaining({ category: "Mobilier" })
        )
    })

    it("uploads a new image and removes the old one on replace", async () => {
        const res = await editEquipmentAction(
            validEditEquipmentInput({ image: imageFile("tent.png") })
        )
        expect(res).toEqual({ success: true })
        expect(h.upload).toHaveBeenCalledOnce()
        expect(h.remove).toHaveBeenCalledWith(["old.png"])
        expect(h.set).toHaveBeenCalledWith(
            expect.objectContaining({ imagePath: "new.png" })
        )
    })

    it("removes the current image when removeImage is set", async () => {
        const res = await editEquipmentAction(
            validEditEquipmentInput({ removeImage: true })
        )
        expect(res).toEqual({ success: true })
        expect(h.upload).not.toHaveBeenCalled()
        expect(h.remove).toHaveBeenCalledWith(["old.png"])
        expect(h.set).toHaveBeenCalledWith(
            expect.objectContaining({ imagePath: null })
        )
    })
})
