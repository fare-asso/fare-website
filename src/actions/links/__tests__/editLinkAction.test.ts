import { beforeEach, describe, expect, it, vi } from "vitest"

import { validEditLink } from "@/test/factories/links"
import { mockUser } from "@/test/factories/user"
import { itIsGatedBy } from "@/test/gates"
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
    setLink: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ select: h.select, update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { editLinkAction } from "../editLinkAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:lien"]))
    h.select.mockImplementation(() => ({ from: () => chain([{ id: 1 }]) }))
    h.update.mockImplementation(() => ({ set: h.setLink }))
    h.setLink.mockImplementation(() => chain({}))
})

describe("editLinkAction", () => {
    itIsGatedBy({
        action: () => editLinkAction(validEditLink()),
        permission: "edit:lien",
        getUser: h.getUser,
        writes: [h.update]
    })

    it("rejects an invalid payload", async () => {
        const res = await editLinkAction(validEditLink({ label: "" }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("returns an error when the category is not found", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await editLinkAction(validEditLink())
        expect(res).toEqual({
            success: false,
            error: "Catégorie introuvable."
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the category lookup throws", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => {
                const c = chain([])
                c.limit.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await editLinkAction(validEditLink())
        expect(res).toEqual({
            success: false,
            error: "Échec de la modification du lien."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the update throws", async () => {
        h.setLink.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await editLinkAction(validEditLink())
        expect(res).toEqual({
            success: false,
            error: "Échec de la modification du lien."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates the link on the happy path", async () => {
        const res = await editLinkAction(
            validEditLink({
                id: 7,
                categoryId: 3,
                label: "Discord",
                url: "https://discord.gg/fare"
            })
        )
        expect(res).toEqual({ success: true })
        expect(h.select).toHaveBeenCalledOnce()
        expect(h.setLink).toHaveBeenCalledWith({
            label: "Discord",
            url: "https://discord.gg/fare",
            categoryId: 3
        })
    })
})
