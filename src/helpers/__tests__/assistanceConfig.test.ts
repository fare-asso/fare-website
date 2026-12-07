import { beforeEach, describe, expect, it, vi } from "vitest"

import { assistanceConfigRecord } from "@/test/factories/assistance"
import { chain, dbModule } from "@/test/mocks"

const h = vi.hoisted(() => ({
    findFirst: vi.fn(),
    execute: vi.fn(),
    select: vi.fn(),
    insert: vi.fn(),
    values: vi.fn()
}))

// Transaction client used by the locked get-or-create path.
const tx = vi.hoisted(() => ({
    execute: h.execute,
    select: h.select,
    insert: h.insert
}))
const transaction = vi.hoisted(() =>
    vi.fn((cb: (client: typeof tx) => Promise<unknown>): Promise<unknown> =>
        cb(tx)
    )
)

vi.mock("@/db", () =>
    dbModule({
        query: { assistanceConfig: { findFirst: h.findFirst } },
        transaction
    })
)

import { getAssistanceConfig } from "../assistanceConfig"

beforeEach(() => {
    h.findFirst.mockReset()
    h.execute.mockReset()
    h.select.mockReset()
    h.insert.mockReset()
    h.values.mockReset()
    h.execute.mockResolvedValue(undefined)
    h.select.mockImplementation(() => ({ from: () => chain([]) }))
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain([assistanceConfigRecord()]))
})

describe("getAssistanceConfig", () => {
    it("returns the existing config without creating one", async () => {
        h.findFirst.mockResolvedValue(
            assistanceConfigRecord({
                recipientEmail: "team@fare-asso.fr",
                delay: "24h"
            })
        )

        const config = await getAssistanceConfig()

        expect(config).toEqual({
            recipientEmail: "team@fare-asso.fr",
            delay: "24h"
        })
        expect(transaction).not.toHaveBeenCalled()
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("creates a default config when none exists", async () => {
        h.findFirst.mockResolvedValue(null)

        const config = await getAssistanceConfig()

        expect(h.execute).toHaveBeenCalledOnce()
        expect(h.values).toHaveBeenCalledWith({})
        expect(config).toEqual({
            recipientEmail: "defense-des-droits@fare-asso.fr",
            delay: "48h"
        })
    })

    it("reuses a row created concurrently instead of inserting a second one", async () => {
        h.findFirst.mockResolvedValue(null)
        h.select.mockImplementation(() => ({
            from: () =>
                chain([
                    assistanceConfigRecord({
                        recipientEmail: "raced@fare-asso.fr",
                        delay: "12h"
                    })
                ])
        }))

        const config = await getAssistanceConfig()

        expect(h.insert).not.toHaveBeenCalled()
        expect(config).toEqual({
            recipientEmail: "raced@fare-asso.fr",
            delay: "12h"
        })
    })
})
