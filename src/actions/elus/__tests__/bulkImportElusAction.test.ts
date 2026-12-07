import { beforeEach, describe, expect, it, vi } from "vitest"

import { conseil } from "@/db/schema"
import { validBulkImportElu } from "@/test/factories/elus"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    select: vi.fn(),
    insert: vi.fn(),
    values: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("@/db", () => dbModule({ select: h.select, insert: h.insert }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { bulkImportElusAction } from "../bulkImportElusAction"

beforeEach(() => {
    h.getUser.mockResolvedValue(mockUser(["create:elu"]))
    h.select.mockReset()
    h.select.mockImplementation(() => ({
        from: (table: unknown) =>
            chain(table === conseil ? [{ id: 1 }] : [{ value: 4 }])
    }))
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockReset()
    h.values.mockImplementation(() => chain([{ id: 11 }, { id: 12 }]))
})

describe("bulkImportElusAction", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        expect(await bulkImportElusAction(validBulkImportElu())).toEqual({
            success: false,
            error: "Authentication requise"
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("requires the create:elu permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await bulkImportElusAction(validBulkImportElu())
        if (res.success) throw new Error("expected failure")
        expect(res.error).toMatch(/permission/)
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("rejects an empty elus list", async () => {
        const res = await bulkImportElusAction(validBulkImportElu({ elus: [] }))
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides"
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("returns an error when the conseil is not found", async () => {
        h.select.mockImplementation(() => ({
            from: (table: unknown) =>
                chain(table === conseil ? [] : [{ value: 4 }])
        }))
        const res = await bulkImportElusAction(validBulkImportElu())
        expect(res).toEqual({ success: false, error: "Conseil non trouvé" })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the conseil lookup throws", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => {
                const c = chain([])
                c.limit.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await bulkImportElusAction(validBulkImportElu())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the max-order lookup throws", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => chain([{ id: 1 }])
        }))
        h.select.mockImplementation(() => ({
            from: () => {
                const c = chain([])
                c.where.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await bulkImportElusAction(validBulkImportElu())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the createMany throws", async () => {
        h.values.mockImplementationOnce(() => {
            const c = chain([])
            c.returning.mockReturnValueOnce(
                Promise.reject(new Error("db down"))
            )
            return c
        })
        const res = await bulkImportElusAction(validBulkImportElu())
        expect(res.success).toBe(false)
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("appends rows after the current max order", async () => {
        const res = await bulkImportElusAction(validBulkImportElu())
        expect(res).toEqual({ success: true, value: { count: 2 } })
        expect(h.values).toHaveBeenCalledWith([
            {
                name: "Jean Dupont",
                position: "Président",
                description: null,
                conseilId: 1,
                order: 5
            },
            {
                name: "Marie Martin",
                position: "Trésorière",
                description: null,
                conseilId: 1,
                order: 6
            }
        ])
    })

    it("starts ordering at 0 when the conseil has no elus", async () => {
        h.select.mockImplementation(() => ({
            from: (table: unknown) =>
                chain(table === conseil ? [{ id: 1 }] : [{ value: null }])
        }))
        await bulkImportElusAction(validBulkImportElu())
        expect(h.values).toHaveBeenCalledWith([
            expect.objectContaining({ order: 0 }),
            expect.objectContaining({ order: 1 })
        ])
    })
})
