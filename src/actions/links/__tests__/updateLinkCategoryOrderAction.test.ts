import { beforeEach, describe, expect, it, vi } from "vitest"

import { linkCategory } from "@/db/schema"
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
    updateCategory: vi.fn(),
    setCategory: vi.fn(),
    transaction: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ transaction: h.transaction }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { updateLinkCategoryOrderAction } from "../updateLinkCategoryOrderAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:lien"]))
    h.transaction.mockImplementation(
        async (cb: (tx: unknown) => Promise<void>) =>
            cb({ update: h.updateCategory })
    )
    h.updateCategory.mockImplementation(() => ({ set: h.setCategory }))
    h.setCategory.mockImplementation(() => chain({}))
})

const order = [
    { id: 1, order: 0 },
    { id: 2, order: 1 }
]

describe("updateLinkCategoryOrderAction", () => {
    itIsGatedBy({
        action: () => updateLinkCategoryOrderAction(order),
        permission: "edit:lien",
        getUser: h.getUser,
        writes: [h.transaction]
    })

    it("rejects an invalid payload", async () => {
        const res = await updateLinkCategoryOrderAction([{ id: 1.5, order: 0 }])
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides"
        })
        expect(h.transaction).not.toHaveBeenCalled()
    })

    it("captures and fails when the transaction throws", async () => {
        h.transaction.mockRejectedValueOnce(new Error("tx failed"))
        const res = await updateLinkCategoryOrderAction(order)
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("updates every order in a transaction on the happy path", async () => {
        const res = await updateLinkCategoryOrderAction(order)
        expect(res).toEqual({ success: true })
        expect(h.transaction).toHaveBeenCalledOnce()
        expect(h.updateCategory).toHaveBeenCalledWith(linkCategory)
        expect(h.updateCategory).toHaveBeenCalledTimes(2)
        expect(h.setCategory).toHaveBeenNthCalledWith(1, { order: 0 })
        expect(h.setCategory).toHaveBeenNthCalledWith(2, { order: 1 })
    })
})
