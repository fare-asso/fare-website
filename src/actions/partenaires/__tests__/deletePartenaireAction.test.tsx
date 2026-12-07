import { beforeEach, describe, expect, it, vi } from "vitest"

import { partenaire } from "@/db/schema"
import { validPartenaireRecord } from "@/test/factories/partenaires"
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
    captureActionError: vi.fn()
}))
const from = vi.hoisted(() => vi.fn(() => ({ remove: h.remove })))

vi.mock("@/db", () => dbModule({ select: h.select, delete: h.deleteFn }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        storage: { from },
        getUserWithPermissions: h.getUser
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { deletePartenaireAction } from "../deletePartenaireAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:partner"]))
    h.select.mockImplementation(() => ({
        from: () => chain([validPartenaireRecord()])
    }))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
    h.remove.mockResolvedValue({ data: [], error: null })
})

describe("deletePartenaireAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await deletePartenaireAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.select).not.toHaveBeenCalled()
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("requires the delete:partner permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await deletePartenaireAction(1)
        expect(res.success).toBe(false)
        if (!res.success) expect(res.error).toMatch(/permission/)
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("errors when the partenaire does not exist", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        expect(await deletePartenaireAction(1)).toEqual({
            success: false,
            error: "Partenaire introuvable."
        })
        expect(h.remove).not.toHaveBeenCalled()
        expect(h.deleteFn).not.toHaveBeenCalled()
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
        expect(await deletePartenaireAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression du partenaire"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.remove).not.toHaveBeenCalled()
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("captures and fails when the storage remove throws", async () => {
        h.remove.mockRejectedValue(new Error("storage down"))
        expect(await deletePartenaireAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression du logo dans la base de données"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("errors when the logo removal fails", async () => {
        h.remove.mockResolvedValue({
            data: null,
            error: { message: "boom" }
        })
        expect(await deletePartenaireAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression du logo dans la base de données"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("skips the storage removal when logoPath is empty", async () => {
        h.select.mockImplementation(() => ({
            from: () => chain([validPartenaireRecord({ logoPath: "" })])
        }))
        const res = await deletePartenaireAction(4)
        expect(res).toEqual({ success: true })
        expect(h.remove).not.toHaveBeenCalled()
        expect(h.deleteFn).toHaveBeenCalledWith(partenaire)
    })

    it("captures and fails when the delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        expect(await deletePartenaireAction(1)).toEqual({
            success: false,
            error: "Echec de la suppression du partenaire"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("removes the logo and deletes the record on the happy path", async () => {
        h.select.mockImplementation(() => ({
            from: () =>
                chain([
                    validPartenaireRecord({ id: 9, logoPath: "uuid-abc.png" })
                ])
        }))
        const res = await deletePartenaireAction(9)
        expect(res).toEqual({ success: true })
        expect(h.remove).toHaveBeenCalledWith(["uuid-abc.png"])
        expect(h.deleteFn).toHaveBeenCalledWith(partenaire)
        expect(h.captureActionError).not.toHaveBeenCalled()
    })
})
