import { beforeEach, describe, expect, it, vi } from "vitest"

import { linkItem } from "@/db/schema"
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
    updateLink: vi.fn(),
    setLink: vi.fn(),
    transaction: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ transaction: h.transaction }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { updateLinkOrderAction } from "../updateLinkOrderAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:lien"]))
    h.transaction.mockImplementation(
        async (cb: (tx: unknown) => Promise<void>) =>
            cb({ update: h.updateLink })
    )
    h.updateLink.mockImplementation(() => ({ set: h.setLink }))
    h.setLink.mockImplementation(() => chain({}))
})

const order = [
    { id: 1, order: 0 },
    { id: 2, order: 1 }
]

describe("updateLinkOrderAction", () => {
    itIsGatedBy({
        action: () => updateLinkOrderAction(order),
        permission: "edit:lien",
        getUser: h.getUser,
        writes: [h.transaction]
    })

    it("rejects an invalid payload", async () => {
        const res = await updateLinkOrderAction([{ id: 0, order: -1 }])
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides"
        })
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("captures and fails when the transaction throws", async () => {
        h.transaction.mockRejectedValueOnce(new Error("tx failed"))
        const res = await updateLinkOrderAction(order)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates every order in a transaction on the happy path", async () => {
        const res = await updateLinkOrderAction(order)
        expect(res).toEqual({ success: true })
        expect(h.transaction).toHaveBeenCalledOnce()
        expect(h.updateLink).toHaveBeenCalledWith(linkItem)
        expect(h.updateLink).toHaveBeenCalledTimes(2)
        expect(h.setLink).toHaveBeenNthCalledWith(1, { order: 0 })
        expect(h.setLink).toHaveBeenNthCalledWith(2, { order: 1 })
    })
})
