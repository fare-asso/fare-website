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

import { declineAssociationAction } from "../declineAssociationAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["approve:association"]))
    h.select.mockImplementation(() => ({
        from: () => chain([validAssociationRecord()])
    }))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
    h.remove.mockResolvedValue({ error: null })
})

describe("declineAssociationAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await declineAssociationAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("requires the approve:association permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await declineAssociationAction(1)
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("errors when the association does not exist", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        expect(await declineAssociationAction(1)).toEqual({
            success: false,
            error: "Association introuvable"
        })
    })

    it("errors when the association is already approved", async () => {
        h.select.mockImplementation(() => ({
            from: () =>
                chain([validAssociationRecord({ approved: new Date() })])
        }))
        expect(await declineAssociationAction(1)).toEqual({
            success: false,
            error: "Impossible de refuser une association déjà approuvée"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("continues deleting even when logo removal fails", async () => {
        h.remove.mockResolvedValue({ error: { message: "storage boom" } })
        const res = await declineAssociationAction(1)
        expect(res).toEqual({ success: true })
        expect(h.deleteFn).toHaveBeenCalledOnce()
    })

    it("removes the logo and deletes on the happy path", async () => {
        const res = await declineAssociationAction(5)
        expect(res).toEqual({ success: true })
        expect(h.remove).toHaveBeenCalledWith(["association-pictures/logo.png"])
        expect(h.deleteFn).toHaveBeenCalledWith(association)
    })

    it("captures and fails when the delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        expect(await declineAssociationAction(1)).toEqual({
            success: false,
            error: "Échec du refus de l'association"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
