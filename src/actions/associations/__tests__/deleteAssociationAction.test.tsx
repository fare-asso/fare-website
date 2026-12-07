import { beforeEach, describe, expect, it, vi } from "vitest"

import { association } from "@/db/schema"
import { validAssociationRecord } from "@/test/factories/associations"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    select: vi.fn(),
    deleteFn: vi.fn(),
    getUser: vi.fn(),
    remove: vi.fn(),
    deleteUser: vi.fn(),
    captureActionError: vi.fn()
}))
const from = vi.hoisted(() => vi.fn(() => ({ remove: h.remove })))

vi.mock("@/db", () => dbModule({ select: h.select, delete: h.deleteFn }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        storage: { from },
        auth: { admin: { deleteUser: h.deleteUser } },
        getUserWithPermissions: h.getUser
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { deleteAssociationAction } from "../deleteAssociationAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:association"]))
    h.select.mockImplementation(() => ({
        from: () => chain([validAssociationRecord()])
    }))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
    h.remove.mockResolvedValue({ error: null })
    h.deleteUser.mockResolvedValue({ data: {}, error: null })
})

describe("deleteAssociationAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await deleteAssociationAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("requires the delete:association permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await deleteAssociationAction(1)
        if (!res.success) expect(res.error).toMatch(/permission/)
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("errors when the association does not exist", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        expect(await deleteAssociationAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression de l'association"
        })
    })

    it("captures and fails when the lookup throws", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => {
                const c = chain([])
                c.limit.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        expect(await deleteAssociationAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression de l'association"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("captures and fails when removing the representative throws", async () => {
        h.select.mockImplementation(() => ({
            from: () =>
                chain([validAssociationRecord({ representativeId: "rep-1" })])
        }))
        h.deleteUser.mockRejectedValue(new Error("auth down"))
        expect(await deleteAssociationAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression du compte représentant"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("errors when the logo removal fails", async () => {
        h.remove.mockResolvedValue({ error: { message: "storage boom" } })
        expect(await deleteAssociationAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression des images dans la base de données"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("captures and fails when the delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        expect(await deleteAssociationAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression de l'association"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("deletes the association on the happy path", async () => {
        const res = await deleteAssociationAction(8)
        expect(res).toEqual({ success: true })
        expect(h.deleteFn).toHaveBeenCalledWith(association)
    })
})
