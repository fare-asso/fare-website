import { beforeEach, describe, expect, it, vi } from "vitest"

import { validEditLinkCategory } from "@/test/factories/links"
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
    update: vi.fn(),
    setCategory: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { editLinkCategoryAction } from "../editLinkCategoryAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:lien"]))
    h.update.mockImplementation(() => ({ set: h.setCategory }))
    h.setCategory.mockImplementation(() => chain({}))
})

describe("editLinkCategoryAction", () => {
    itIsGatedBy({
        action: () => editLinkCategoryAction(validEditLinkCategory()),
        permission: "edit:lien",
        getUser: h.getUser,
        writes: [h.update]
    })

    it("rejects an invalid payload", async () => {
        const res = await editLinkCategoryAction(
            validEditLinkCategory({ id: 0 })
        )
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the update throws", async () => {
        h.setCategory.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await editLinkCategoryAction(validEditLinkCategory())
        expect(res).toEqual({
            success: false,
            error: "Échec de la modification de la catégorie."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates the category on the happy path", async () => {
        const res = await editLinkCategoryAction(
            validEditLinkCategory({ id: 4, name: "Projets" })
        )
        expect(res).toEqual({ success: true })
        expect(h.setCategory).toHaveBeenCalledWith({ name: "Projets" })
    })
})
