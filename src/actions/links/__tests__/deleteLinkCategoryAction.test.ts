import { beforeEach, describe, expect, it, vi } from "vitest"

import { linkCategory } from "@/db/schema"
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
    deleteFn: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ delete: h.deleteFn }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { deleteLinkCategoryAction } from "../deleteLinkCategoryAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:lien"]))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
})

describe("deleteLinkCategoryAction", () => {
    itIsGatedBy({
        action: () => deleteLinkCategoryAction(1),
        permission: "delete:lien",
        getUser: h.getUser,
        writes: [h.deleteFn]
    })

    it("captures and fails when the delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await deleteLinkCategoryAction(1)
        expect(res).toEqual({
            success: false,
            error: "Echec de la suppression de la catégorie"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("deletes the category on the happy path", async () => {
        const res = await deleteLinkCategoryAction(9)
        expect(res).toEqual({ success: true })
        expect(h.deleteFn).toHaveBeenCalledWith(linkCategory)
    })
})
