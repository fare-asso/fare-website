import { beforeEach, describe, expect, it, vi } from "vitest"

import { elu } from "@/db/schema"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    updateElu: vi.fn(),
    setElu: vi.fn(),
    transaction: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ transaction: h.transaction }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { updateEluOrderAction } from "../updateEluOrderAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:elu"]))
    h.transaction.mockImplementation(
        async (cb: (tx: unknown) => Promise<void>) =>
            cb({ update: h.updateElu })
    )
    h.updateElu.mockImplementation(() => ({ set: h.setElu }))
    h.setElu.mockImplementation(() => chain({}))
})

const order = [
    { id: 1, order: 0 },
    { id: 2, order: 1 }
]

describe("updateEluOrderAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await updateEluOrderAction(order)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("requires the edit:elu permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await updateEluOrderAction(order)
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("captures and fails when the transaction throws", async () => {
        h.transaction.mockRejectedValueOnce(new Error("tx failed"))
        const res = await updateEluOrderAction(order)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates every order in a transaction on the happy path", async () => {
        const res = await updateEluOrderAction(order)
        expect(res).toEqual({ success: true })
        expect(h.transaction).toHaveBeenCalledOnce()
        expect(h.updateElu).toHaveBeenCalledWith(elu)
        expect(h.updateElu).toHaveBeenCalledTimes(2)
        expect(h.setElu).toHaveBeenNthCalledWith(1, { order: 0 })
        expect(h.setElu).toHaveBeenNthCalledWith(2, { order: 1 })
    })
})
