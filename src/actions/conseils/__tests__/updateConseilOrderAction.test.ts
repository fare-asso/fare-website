import { beforeEach, describe, expect, it, vi } from "vitest"

import { conseil } from "@/db/schema"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    updateConseil: vi.fn(),
    setConseil: vi.fn(),
    transaction: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ transaction: h.transaction }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { updateConseilOrderAction } from "../updateConseilOrderAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:instance"]))
    h.transaction.mockImplementation(
        async (cb: (tx: unknown) => Promise<void>) =>
            cb({ update: h.updateConseil })
    )
    h.updateConseil.mockImplementation(() => ({ set: h.setConseil }))
    h.setConseil.mockImplementation(() => chain({}))
})

const order = [
    { id: 1, order: 0 },
    { id: 2, order: 1 }
]

describe("updateConseilOrderAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await updateConseilOrderAction(order)).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("is gated on the edit:instance permission (reused for conseils)", async () => {
        h.getUser.mockResolvedValue(mockUser(["edit:elu"]))
        const res = await updateConseilOrderAction(order)
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("captures and fails when the transaction throws", async () => {
        h.transaction.mockRejectedValueOnce(new Error("tx failed"))
        const res = await updateConseilOrderAction(order)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates every order in a transaction on the happy path", async () => {
        const res = await updateConseilOrderAction(order)
        expect(res).toEqual({ success: true })
        expect(h.transaction).toHaveBeenCalledOnce()
        expect(h.updateConseil).toHaveBeenCalledWith(conseil)
        expect(h.updateConseil).toHaveBeenCalledTimes(2)
        expect(h.setConseil).toHaveBeenNthCalledWith(1, { order: 0 })
        expect(h.setConseil).toHaveBeenNthCalledWith(2, { order: 1 })
    })
})
