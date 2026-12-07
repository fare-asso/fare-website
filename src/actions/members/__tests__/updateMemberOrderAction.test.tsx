import { beforeEach, describe, expect, it, vi } from "vitest"

import { member } from "@/db/schema"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    transaction: vi.fn(),
    updateMember: vi.fn(),
    setMember: vi.fn(),
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ transaction: h.transaction }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { updateMemberOrderAction } from "../updateMemberOrderAction"

const order = [
    { id: 1, order: 2 },
    { id: 2, order: 1 }
]

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:member"]))
    h.transaction.mockImplementation(
        async (cb: (tx: unknown) => Promise<void>) =>
            cb({ update: h.updateMember })
    )
    h.updateMember.mockImplementation(() => ({ set: h.setMember }))
    h.setMember.mockImplementation(() => chain({}))
})

describe("updateMemberOrderAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await updateMemberOrderAction(order)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("requires the edit:member permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await updateMemberOrderAction(order)
        if (!res.success) expect(res.error).toMatch(/permission/)
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("captures and fails when the transaction throws", async () => {
        h.transaction.mockRejectedValueOnce(new Error("db down"))
        expect(await updateMemberOrderAction(order)).toEqual({
            success: false,
            error: "La mise à jour de l'ordre des membres a échoué. Veuillez réessayer."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates the order in a transaction", async () => {
        const res = await updateMemberOrderAction(order)
        expect(res).toEqual({ success: true })
        expect(h.transaction).toHaveBeenCalledOnce()
        expect(h.updateMember).toHaveBeenCalledWith(member)
        expect(h.updateMember).toHaveBeenCalledTimes(2)
        expect(h.setMember).toHaveBeenNthCalledWith(1, { order: 2 })
        expect(h.setMember).toHaveBeenNthCalledWith(2, { order: 1 })
    })
})
