import { beforeEach, describe, expect, it, vi } from "vitest"

import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    findMany: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ selectDistinct: h.findMany }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { listEquipmentCategoriesAction } from "../listEquipmentCategoriesAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["access:bagad-asso"]))
})

describe("listEquipmentCategoriesAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValueOnce(null)
        expect(await listEquipmentCategoriesAction(undefined)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.findMany).not.toHaveBeenCalled()
    })

    it("requires the access:bagad-asso permission", async () => {
        h.getUser.mockResolvedValueOnce(mockUser([]))
        expect(await listEquipmentCategoriesAction(undefined)).toEqual({
            success: false,
            error: "Vous n'avez pas la permission"
        })
        expect(h.findMany).not.toHaveBeenCalled()
    })

    it("returns the distinct categories as suggestions", async () => {
        h.findMany.mockImplementationOnce(() => ({
            from: () =>
                chain([{ category: "Mobilier" }, { category: "Sonorisation" }])
        }))
        expect(await listEquipmentCategoriesAction(undefined)).toEqual({
            success: true,
            value: ["Mobilier", "Sonorisation"]
        })
    })

    it("drops blank categories from the suggestions", async () => {
        h.findMany.mockImplementationOnce(() => ({
            from: () =>
                chain([{ category: "Sonorisation" }, { category: "   " }])
        }))
        expect(await listEquipmentCategoriesAction(undefined)).toEqual({
            success: true,
            value: ["Sonorisation"]
        })
    })

    it("merges case variants into a single suggestion", async () => {
        h.findMany.mockImplementationOnce(() => ({
            from: () =>
                chain([
                    { category: "Sonorisation" },
                    { category: "sonorisation" }
                ])
        }))
        expect(await listEquipmentCategoriesAction(undefined)).toEqual({
            success: true,
            value: ["Sonorisation"]
        })
    })

    it("captures and fails when the query throws", async () => {
        h.findMany.mockImplementationOnce(() => ({
            from: () => chain(Promise.reject(new Error("db down")))
        }))
        expect(await listEquipmentCategoriesAction(undefined)).toEqual({
            success: false,
            error: "Échec du chargement des catégories."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
