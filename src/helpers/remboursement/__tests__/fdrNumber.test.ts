import { beforeEach, describe, expect, it, vi } from "vitest"

import { chain, dbModule } from "@/test/mocks"

const h = vi.hoisted(() => ({ select: vi.fn() }))

vi.mock("@/db", () => dbModule({ select: h.select }))

import { buildNumeroFDR, generateNumeroFDR } from "../fdrNumber"

describe("buildNumeroFDR", () => {
    it("formats as FDR-YYMM-XXXX from the given date", () => {
        vi.spyOn(Math, "random").mockReturnValue(0.0421)
        expect(buildNumeroFDR(new Date(2026, 11, 7))).toBe("FDR-2612-0421")
    })

    it("pads the random suffix to four digits", () => {
        vi.spyOn(Math, "random").mockReturnValue(0.0001)
        expect(buildNumeroFDR(new Date(2026, 0, 31))).toBe("FDR-2601-0001")
    })
})

describe("generateNumeroFDR", () => {
    beforeEach(() => {
        vi.spyOn(Math, "random").mockReturnValue(0.0421)
        h.select.mockImplementation(() => ({ from: () => chain([]) }))
    })

    it("returns a free number after checking the database", async () => {
        const numero = await generateNumeroFDR()
        expect(numero).toMatch(/^FDR-\d{4}-0421$/)
        expect(h.select).toHaveBeenCalledOnce()
    })

    it("retries with a new candidate when the first one already exists", async () => {
        h.select.mockImplementationOnce(() => ({
            from: () => chain([{ id: 7 }])
        }))
        const numero = await generateNumeroFDR()
        expect(numero).toMatch(/^FDR-\d{4}-0421$/)
        expect(h.select).toHaveBeenCalledTimes(2)
    })

    it("still returns a well-formed number when every pre-check clashes", async () => {
        h.select.mockImplementation(() => ({ from: () => chain([{ id: 7 }]) }))
        const numero = await generateNumeroFDR()
        expect(numero).toMatch(/^FDR-\d{4}-0421$/)
        expect(h.select).toHaveBeenCalledTimes(5)
    })
})
