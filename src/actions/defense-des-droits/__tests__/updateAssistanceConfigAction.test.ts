import { beforeEach, describe, expect, it, vi } from "vitest"

import { assistanceConfigRecord } from "@/test/factories/assistance"
import { mockUser } from "@/test/factories/user"
import {
    chain,
    dbModule,
    sentryModule,
    supabaseAstroModule
} from "@/test/mocks"

const h = vi.hoisted(() => ({
    execute: vi.fn(),
    select: vi.fn(),
    update: vi.fn(),
    setConfig: vi.fn(),
    insert: vi.fn(),
    values: vi.fn(),
    getUser: vi.fn(),
    captureActionError: vi.fn()
}))

// Transaction client driving the real `saveAssistanceConfig` helper.
const tx = vi.hoisted(() => ({
    execute: h.execute,
    select: h.select,
    update: h.update,
    insert: h.insert
}))
const transaction = vi.hoisted(() =>
    vi.fn((cb: (client: typeof tx) => Promise<unknown>): Promise<unknown> =>
        cb(tx)
    )
)

vi.mock("@/db", () => dbModule({ transaction }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ getUserWithPermissions: h.getUser })
)
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { updateAssistanceConfig } from "../updateAssistanceConfigAction"

const valid = { recipientEmail: "new@fare-asso.fr", delay: "24h" }

beforeEach(() => {
    h.execute.mockReset()
    h.select.mockReset()
    h.update.mockReset()
    h.setConfig.mockReset()
    h.insert.mockReset()
    h.values.mockReset()
    h.getUser.mockResolvedValue(mockUser(["access:defense-droits"]))
    h.execute.mockResolvedValue(undefined)
    h.select.mockImplementation(() => ({ from: () => chain([]) }))
    h.update.mockImplementation(() => ({ set: h.setConfig }))
    h.setConfig.mockImplementation(() => chain({}))
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain([{}]))
})

describe("updateAssistanceConfig — authorisation", () => {
    it("requires authentication", async () => {
        h.getUser.mockResolvedValue(null)
        const res = await updateAssistanceConfig(valid)
        expect(res).toEqual({
            success: false,
            error: "Authentification requise"
        })
        expect(transaction).not.toHaveBeenCalled()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })

    it("requires the access:defense-droits permission", async () => {
        h.getUser.mockResolvedValue(mockUser([]))
        const res = await updateAssistanceConfig(valid)
        expect(res.success).toBe(false)
        expect(transaction).not.toHaveBeenCalled()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })
})

describe("updateAssistanceConfig — validation", () => {
    it("rejects an invalid recipient email", async () => {
        const res = await updateAssistanceConfig({
            recipientEmail: "not-an-email",
            delay: "24h"
        })
        expect(res.success).toBe(false)
        expect(transaction).not.toHaveBeenCalled()
    })

    it("rejects an empty delay", async () => {
        const res = await updateAssistanceConfig({
            recipientEmail: "ok@fare-asso.fr",
            delay: ""
        })
        expect(res.success).toBe(false)
        expect(transaction).not.toHaveBeenCalled()
    })
})

describe("updateAssistanceConfig — persistence", () => {
    it("updates the existing row", async () => {
        h.select.mockImplementation(() => ({
            from: () => chain([assistanceConfigRecord({ id: 7 })])
        }))
        const res = await updateAssistanceConfig(valid)

        expect(res).toEqual({ success: true })
        expect(h.execute).toHaveBeenCalledOnce()
        expect(h.setConfig).toHaveBeenCalledWith({
            recipientEmail: "new@fare-asso.fr",
            delay: "24h"
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("creates the row when none exists", async () => {
        const res = await updateAssistanceConfig(valid)

        expect(res).toEqual({ success: true })
        expect(h.execute).toHaveBeenCalledOnce()
        expect(h.values).toHaveBeenCalledWith({
            recipientEmail: "new@fare-asso.fr",
            delay: "24h"
        })
        expect(h.update).not.toHaveBeenCalled()
    })

    it("captures and fails when the write throws", async () => {
        h.select.mockImplementation(() => ({
            from: () => chain([assistanceConfigRecord({ id: 7 })])
        }))
        h.setConfig.mockImplementationOnce(() => ({
            where: () => Promise.reject(new Error("db down"))
        }))
        const res = await updateAssistanceConfig(valid)

        expect(res).toEqual({
            success: false,
            error: "Échec de l'enregistrement de la configuration."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })
})
