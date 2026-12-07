import { beforeEach, describe, expect, it, vi } from "vitest"

import { dbModule, sentryModule, supabaseAstroModule } from "@/test/mocks"

/**
 * The purge queries dispatch on the drizzle table they target; the schema
 * tables are not mocked, so the registered `drizzle:Name` symbol routes each
 * builder chain (same lookup `getTableName` from "drizzle-orm" performs).
 */
type MockTable = Record<symbol, unknown>

const tableNames = vi.hoisted(() => ({
    name: Symbol.for("drizzle:Name"),
    of: (table: MockTable): string => table[tableNames.name] as string
}))

const h = vi.hoisted(() => ({
    qDelete: vi.fn(),
    bagadUpdate: vi.fn(),
    appFind: vi.fn(),
    appUpdate: vi.fn(),
    adhFind: vi.fn(),
    adhDelete: vi.fn(),
    assocUpdate: vi.fn(),
    remove: vi.fn(),
    capture: vi.fn()
}))
const from = vi.hoisted(() => vi.fn(() => ({ remove: h.remove })))

vi.mock("@/db", () =>
    dbModule({
        delete: vi.fn((table: MockTable) => ({
            where: vi.fn(() => ({
                returning: vi.fn(() =>
                    tableNames.of(table) === "Adhesion"
                        ? h.adhDelete()
                        : h.qDelete()
                )
            }))
        })),
        update: vi.fn((table: MockTable) => ({
            set: (data: unknown) => ({
                where: () =>
                    tableNames.of(table) === "Association"
                        ? h.assocUpdate(data)
                        : {
                              returning: () =>
                                  tableNames.of(table) === "BagadAssoTicket"
                                      ? h.bagadUpdate(data)
                                      : h.appUpdate(data)
                          }
            })
        })),
        select: vi.fn(() => ({
            from: (table: MockTable) => ({
                where: () =>
                    tableNames.of(table) === "Adhesion"
                        ? h.adhFind()
                        : h.appFind()
            })
        }))
    })
)
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({ storage: { from } })
)
vi.mock("@/lib/sentry", () => sentryModule(h.capture))

import { runPurge } from "../purge"

beforeEach(() => {
    vi.clearAllMocks()
    h.qDelete.mockResolvedValue([{ id: 1 }, { id: 2 }])
    h.bagadUpdate.mockResolvedValue([{ id: 3 }])
    h.appFind.mockResolvedValue([
        { id: 1, cvPath: "a/cv.pdf", mlPath: "a/ml.pdf" }
    ])
    h.appUpdate.mockResolvedValue([{ id: 1 }])
    h.adhFind.mockResolvedValue([
        {
            id: 5,
            logoPath: "f/logo.png",
            statutsPath: "f/statuts.pdf",
            recepissePath: "",
            extraitPVPath: "f/pv.pdf",
            lettreEngagementPath: null,
            reglementInterieurPath: null,
            bilanFinancierPath: null,
            photosPaths: ["f/p1.jpg", "f/p2.jpg"]
        }
    ])
    h.adhDelete.mockResolvedValue([{ id: 5 }])
    h.assocUpdate.mockResolvedValue({})
    h.remove.mockResolvedValue({ data: [], error: null })
})

describe("runPurge", () => {
    it("returns per-table counts on the happy path", async () => {
        expect(await runPurge()).toEqual({
            btpQuestions: 2,
            btpApplications: 1,
            bagadTickets: 1,
            adhesions: 1
        })
        expect(h.capture).not.toHaveBeenCalled()
    })

    it("anonymises Bagad'Asso tickets, keeping the stats fields", async () => {
        await runPurge()
        expect(h.bagadUpdate).toHaveBeenCalledTimes(1)
        expect(h.bagadUpdate).toHaveBeenCalledWith({
            firstName: "<redacted>",
            lastName: "<redacted>",
            position: "<redacted>",
            phoneNumber: null,
            associationEmail: "<redacted>",
            representativeEmail: "<redacted>",
            eventAddr: "<redacted>"
        })
        // stats kept: no association / equipment / dates in the cleared data
        const data = h.bagadUpdate.mock.calls[0][0] as Record<string, unknown>
        expect(data).not.toHaveProperty("equipments")
        expect(data).not.toHaveProperty("association")
    })

    it("removes BTP files then anonymises the rows (no full delete)", async () => {
        await runPurge()
        expect(from).toHaveBeenCalledWith("btp-tutor-application")
        expect(h.remove).toHaveBeenCalledWith(["a/cv.pdf", "a/ml.pdf"])
        expect(h.appUpdate).toHaveBeenCalledWith({
            firstName: "<redacted>",
            lastName: "<redacted>",
            email: "<redacted>",
            cvPath: "<redacted>",
            mlPath: "<redacted>"
        })
    })

    it("removes only non-empty adhesion files, unlinks the association, then deletes", async () => {
        await runPurge()
        expect(from).toHaveBeenCalledWith("adhesion")
        expect(h.remove).toHaveBeenCalledWith([
            "f/logo.png",
            "f/statuts.pdf",
            "f/pv.pdf",
            "f/p1.jpg",
            "f/p2.jpg"
        ])
        expect(h.assocUpdate).toHaveBeenCalledWith({ adhesionId: null })
        expect(h.assocUpdate.mock.invocationCallOrder[0]).toBeLessThan(
            h.adhDelete.mock.invocationCallOrder[0]
        )
    })

    it("skips storage and updates when nothing is expired", async () => {
        h.appFind.mockResolvedValue([])
        h.adhFind.mockResolvedValue([])
        expect(await runPurge()).toEqual({
            btpQuestions: 2,
            btpApplications: 0,
            bagadTickets: 1,
            adhesions: 0
        })
        expect(h.remove).not.toHaveBeenCalled()
        expect(h.appUpdate).not.toHaveBeenCalled()
        expect(h.adhDelete).not.toHaveBeenCalled()
        expect(h.assocUpdate).not.toHaveBeenCalled()
    })

    it("isolates a table failure and still purges the others", async () => {
        h.adhFind.mockRejectedValue(new Error("db down"))
        expect(await runPurge()).toEqual({
            btpQuestions: 2,
            btpApplications: 1,
            bagadTickets: 1,
            adhesions: 0
        })
        expect(h.capture).toHaveBeenCalledTimes(1)
        expect(h.adhDelete).not.toHaveBeenCalled()
    })

    it("captures a storage error but still anonymises the rows", async () => {
        h.remove.mockRejectedValue(new Error("storage"))
        expect((await runPurge()).btpApplications).toBe(1)
        expect(h.capture).toHaveBeenCalled()
        expect(h.appUpdate).toHaveBeenCalled()
    })
})
