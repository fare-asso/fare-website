import { beforeEach, describe, expect, it, vi } from "vitest"

import { member } from "@/db/schema"
import { validMemberRecord } from "@/test/factories/members"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    deleteFn: vi.fn(),
    getUser: vi.fn(),
    remove: vi.fn(),
    captureActionError: vi.fn()
}))
const from = vi.hoisted(() => vi.fn(() => ({ remove: h.remove })))

vi.mock("@/db", () => dbModule({ delete: h.deleteFn }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        storage: { from },
        getUserWithPermissions: h.getUser
    })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { deleteMemberAction } from "../deleteMemberAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["delete:member"]))
    h.deleteFn.mockImplementation(() => ({
        where: () => chain([validMemberRecord()])
    }))
    h.remove.mockResolvedValue({ error: null })
})

describe("deleteMemberAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await deleteMemberAction({ id: 1 })).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("requires the delete:member permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await deleteMemberAction({ id: 1 })
        if (!res.success) expect(res.error).toMatch(/permission/)
        expect(h.deleteFn).not.toHaveBeenCalled()
    })

    it("captures and fails when the db delete throws", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => {
                const c = chain([])
                c.returning.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        expect(await deleteMemberAction({ id: 1 })).toEqual({
            success: false,
            error: "Echec de la suppression du membre"
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("errors when the record is already gone", async () => {
        h.deleteFn.mockImplementationOnce(() => ({
            where: () => chain([])
        }))
        expect(await deleteMemberAction({ id: 1 })).toEqual({
            success: false,
            error: "Membre introuvable."
        })
        expect(h.remove).not.toHaveBeenCalled()
    })

    it("returns an error when the storage removal fails", async () => {
        h.remove.mockResolvedValue({ error: { message: "storage boom" } })
        expect(await deleteMemberAction({ id: 1 })).toEqual({
            success: false,
            error: "storage boom"
        })
    })

    it("deletes the member and removes the picture", async () => {
        const res = await deleteMemberAction({ id: 9 })
        expect(res).toEqual({ success: true })
        expect(h.deleteFn).toHaveBeenCalledWith(member)
        expect(h.remove).toHaveBeenCalledWith(["members/lea.png"])
    })
})
