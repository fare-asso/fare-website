import { beforeEach, describe, expect, it, vi } from "vitest"

import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    deleteFn: vi.fn(),
    insert: vi.fn(),
    values: vi.fn(),
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))
type Tx = {
    delete: ReturnType<typeof vi.fn>
    insert: ReturnType<typeof vi.fn>
}
const transaction = vi.hoisted(() =>
    vi.fn((cb: (tx: Tx) => Promise<unknown>): Promise<unknown> =>
        cb({ delete: h.deleteFn, insert: h.insert })
    )
)

vi.mock("@/db", () => dbModule({ transaction }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { updateUserPermissions } from "../updateUserPermissions"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["edit:user-permissions"]))
    h.deleteFn.mockImplementation(() => ({ where: () => chain({}) }))
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain({}))
})

describe("updateUserPermissions", () => {
    it("throws when not authenticated", async () => {
        h.getUser.mockResolvedValue(null)
        await expect(
            updateUserPermissions({ userId: "u2", permissions: [1] })
        ).rejects.toThrow(/Unauthorized/)
    })

    it("throws when lacking the edit:user-permissions permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        await expect(
            updateUserPermissions({ userId: "u2", permissions: [1] })
        ).rejects.toThrow(/Insufficient permissions/)
    })

    it("captures and fails when the transaction throws", async () => {
        transaction.mockRejectedValueOnce(new Error("db down"))
        expect(
            await updateUserPermissions({ userId: "u2", permissions: [1] })
        ).toEqual({
            success: false,
            error: "An error occurred while updating permissions."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("replaces the permissions on the happy path", async () => {
        const res = await updateUserPermissions({
            userId: "u2",
            permissions: [1, 2]
        })
        expect(res).toEqual({ success: true })
        expect(h.deleteFn).toHaveBeenCalledOnce()
        expect(h.insert).toHaveBeenCalledOnce()
        expect(h.values).toHaveBeenCalledWith([
            { userId: "u2", permissionId: 1 },
            { userId: "u2", permissionId: 2 }
        ])
    })

    it("allows removing every permission", async () => {
        const res = await updateUserPermissions({
            userId: "u2",
            permissions: []
        })
        expect(res).toEqual({ success: true })
        expect(h.deleteFn).toHaveBeenCalledOnce()
        expect(h.insert).not.toHaveBeenCalled()
    })
})
