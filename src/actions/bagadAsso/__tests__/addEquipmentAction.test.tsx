import { beforeEach, describe, expect, it, vi } from "vitest"

import { validEquipmentInput } from "@/test/factories/bagadAsso"
import { imageFile } from "@/test/factories/files"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    insert: vi.fn(),
    values: vi.fn(),
    getUser: vi.fn(),
    upload: vi.fn(),
    remove: vi.fn(),
    captureActionError: vi.fn()
}))
const from = vi.hoisted(() =>
    vi.fn(() => ({ upload: h.upload, remove: h.remove }))
)

vi.mock("@/db", () => dbModule({ insert: h.insert }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        storage: { from },
        getUserWithPermissions: h.getUser
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { addEquipmentAction } from "../addEquipmentAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["create:bagad-equipment"]))
    h.upload.mockResolvedValue({ path: "equip.png" })
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain({}))
})

describe("addEquipmentAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await addEquipmentAction(validEquipmentInput())).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("requires the create:bagad-equipment permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await addEquipmentAction(validEquipmentInput())
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("rejects an invalid payload", async () => {
        const res = await addEquipmentAction(validEquipmentInput({ name: "" }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("rejects a missing or empty category", async () => {
        const missing = await addEquipmentAction(
            validEquipmentInput({ category: undefined })
        )
        expect(missing).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        const empty = await addEquipmentAction(
            validEquipmentInput({ category: "" })
        )
        expect(empty).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        const spaces = await addEquipmentAction(
            validEquipmentInput({ category: "   " })
        )
        expect(spaces).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("rejects an unsupported image type", async () => {
        const res = await addEquipmentAction(
            validEquipmentInput({
                image: new File([new Uint8Array([1])], "f.txt", {
                    type: "text/plain"
                })
            })
        )
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.upload).not.toHaveBeenCalled()
    })

    it("captures and fails when the upload throws", async () => {
        h.upload.mockRejectedValue(new Error("boom"))
        const res = await addEquipmentAction(
            validEquipmentInput({ image: imageFile("tent.png") })
        )
        expect(res).toEqual({
            success: false,
            error: "Échec de l'upload de l'image."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("cleans up the image and fails when the db insert throws", async () => {
        h.values.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        const res = await addEquipmentAction(
            validEquipmentInput({ image: imageFile("tent.png") })
        )
        expect(res).toEqual({
            success: false,
            error: "Echec de l'ajout de l'équipement. Veuillez réessayer."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.remove).toHaveBeenCalledWith(["equip.png"])
    })

    it("creates the equipment without an image", async () => {
        const res = await addEquipmentAction(validEquipmentInput())
        expect(res).toEqual({ success: true })
        expect(h.upload).not.toHaveBeenCalled()
        expect(h.insert).toHaveBeenCalledOnce()
        expect(h.values).toHaveBeenCalledWith({
            name: "Barnum",
            category: "Sonorisation",
            deposit: 50,
            quantity: 2,
            imagePath: null
        })
    })

    it("trims the category label before saving it", async () => {
        const res = await addEquipmentAction(
            validEquipmentInput({ category: "  Sonorisation  " })
        )
        expect(res).toEqual({ success: true })
        expect(h.values).toHaveBeenCalledWith(
            expect.objectContaining({ category: "Sonorisation" })
        )
    })

    it("uploads the image and stores its path on the happy path", async () => {
        const res = await addEquipmentAction(
            validEquipmentInput({ image: imageFile("tent.png") })
        )
        expect(res).toEqual({ success: true })
        expect(h.upload).toHaveBeenCalledOnce()
        expect(h.values).toHaveBeenCalledWith(
            expect.objectContaining({ imagePath: "equip.png" })
        )
    })
})
