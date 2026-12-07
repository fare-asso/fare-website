import { beforeEach, describe, expect, it, vi } from "vitest"

import { linkItem } from "@/db/schema"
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

import { deleteLinkAction } from "../deleteLinkAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:lien"]))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
})

describe("deleteLinkAction", () => {
    itIsGatedBy({
        action: () => deleteLinkAction(1),
        permission: "delete:lien",
        getUser: h.getUser,
        writes: [h.deleteFn]
    })

    it("captures and fails when the delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await deleteLinkAction(1)
        expect(res).toEqual({
            success: false,
            error: "Echec de la suppression du lien"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("deletes the link on the happy path", async () => {
        const res = await deleteLinkAction(9)
        expect(res).toEqual({ success: true })
        expect(h.deleteFn).toHaveBeenCalledWith(linkItem)
    })
})
