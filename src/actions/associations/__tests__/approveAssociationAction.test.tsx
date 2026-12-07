import { beforeEach, describe, expect, it, vi } from "vitest"

import { adhesion, association } from "@/db/schema"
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
    update: vi.fn(),
    setAsso: vi.fn(),
    setAdhesion: vi.fn(),
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ select: h.select, update: h.update }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { approveAssociationAction } from "../approveAssociationAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["approve:association"]))
    h.select.mockImplementation(() => ({
        from: () => chain([validAssociationRecord()])
    }))
    h.update.mockImplementation((table: unknown) => ({
        set: table === adhesion ? h.setAdhesion : h.setAsso
    }))
    h.setAsso.mockImplementation(() => chain({}))
    h.setAdhesion.mockImplementation(() => chain({}))
})

describe("approveAssociationAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await approveAssociationAction(1)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.setAsso).not.toHaveBeenCalled()
    })

    it("requires the approve:association permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await approveAssociationAction(1)
        expect(res).toEqual({
            success: false,
            error: expect.stringMatching(/permission/)
        })
        expect(h.setAsso).not.toHaveBeenCalled()
    })

    it("errors when the association does not exist", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
        expect(await approveAssociationAction(1)).toEqual({
            success: false,
            error: "Association introuvable"
        })
    })

    it("errors when the association is already approved", async () => {
        h.select.mockImplementation(() => ({
            from: () =>
                chain([validAssociationRecord({ approved: new Date() })])
        }))
        expect(await approveAssociationAction(1)).toEqual({
            success: false,
            error: "Cette association est déjà approuvée"
        })
        expect(h.setAsso).not.toHaveBeenCalled()
    })

    it("approves without a linked adhesion", async () => {
        const res = await approveAssociationAction(3)
        expect(res).toEqual({ success: true })
        expect(h.update).toHaveBeenCalledWith(association)
        expect(h.setAsso).toHaveBeenCalledWith({
            approved: expect.any(Date)
        })
        expect(h.setAdhesion).not.toHaveBeenCalled()
    })

    it("archives the linked adhesion when present", async () => {
        h.select.mockImplementation(() => ({
            from: () => chain([validAssociationRecord({ adhesionId: 42 })])
        }))
        const res = await approveAssociationAction(3)
        expect(res).toEqual({ success: true })
        expect(h.update).toHaveBeenCalledWith(adhesion)
        expect(h.setAdhesion).toHaveBeenCalledWith({
            archived: expect.any(Date)
        })
    })

    it("captures and fails when the update throws", async () => {
        h.setAsso.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        expect(await approveAssociationAction(1)).toEqual({
            success: false,
            error: "Échec de l'approbation de l'association"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
