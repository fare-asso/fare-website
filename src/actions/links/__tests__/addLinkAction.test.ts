import { beforeEach, describe, expect, it, vi } from "vitest"

import { validAddLink } from "@/test/factories/links"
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
    insert: vi.fn(),
    values: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ select: h.select, insert: h.insert }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { addLinkAction } from "../addLinkAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["create:lien"]))
    h.select.mockImplementation(() => ({ from: () => chain([{ id: 1 }]) }))
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain({}))
})

describe("addLinkAction", () => {
    itIsGatedBy({
        action: () => addLinkAction(validAddLink()),
        permission: "create:lien",
        getUser: h.getUser,
        writes: [h.insert]
    })

    it("rejects an invalid payload", async () => {
        const res = await addLinkAction(validAddLink({ url: "/relatif" }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("returns an error when the category is not found", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        const res = await addLinkAction(validAddLink())
        expect(res).toEqual({
            success: false,
            error: "Catégorie introuvable."
        })
        expect(h.insert).not.toHaveBeenCalled()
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
        const res = await addLinkAction(validAddLink())
        expect(res).toEqual({
            success: false,
            error: "Échec de la création du lien."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the insert throws", async () => {
        h.values.mockImplementationOnce(() =>
            Promise.reject(new Error("db down"))
        )
        const res = await addLinkAction(validAddLink())
        expect(res).toEqual({
            success: false,
            error: "Échec de la création du lien."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("creates the link on the happy path", async () => {
        const res = await addLinkAction(
            validAddLink({
                categoryId: 3,
                label: "Discord",
                url: "https://discord.gg/fare"
            })
        )
        expect(res).toEqual({ success: true })
        expect(h.select).toHaveBeenCalledOnce()
        expect(h.values).toHaveBeenCalledWith({
            label: "Discord",
            url: "https://discord.gg/fare",
            categoryId: 3
        })
    })
})
