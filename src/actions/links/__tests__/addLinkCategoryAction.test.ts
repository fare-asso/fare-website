import { beforeEach, describe, expect, it, vi } from "vitest"

import { validAddLinkCategory } from "@/test/factories/links"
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
    insert: vi.fn(),
    values: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ insert: h.insert }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { addLinkCategoryAction } from "../addLinkCategoryAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["create:lien"]))
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain({}))
})

describe("addLinkCategoryAction", () => {
    itIsGatedBy({
        action: () => addLinkCategoryAction(validAddLinkCategory()),
        permission: "create:lien",
        getUser: h.getUser,
        writes: [h.insert]
    })

    it("rejects an invalid payload", async () => {
        const res = await addLinkCategoryAction(
            validAddLinkCategory({ name: "" })
        )
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the insert throws", async () => {
        h.values.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        const res = await addLinkCategoryAction(validAddLinkCategory())
        expect(res).toEqual({
            success: false,
            error: "Échec de la création de la catégorie."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("creates the category on the happy path", async () => {
        const res = await addLinkCategoryAction(
            validAddLinkCategory({ name: "Projets" })
        )
        expect(res).toEqual({ success: true })
        expect(h.values).toHaveBeenCalledWith({ name: "Projets" })
    })
})
