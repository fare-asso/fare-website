import { describe, expect, it } from "vitest"

import { RATE_LIMITS, clientIp, consumeRateLimit } from "../rateLimit"

describe("consumeRateLimit", () => {
    it("allows requests up to the write limit and blocks the next one", () => {
        const now = 1_000_000
        for (let i = 0; i < RATE_LIMITS.write; i++) {
            expect(consumeRateLimit("writer", "write", now).ok).toBe(true)
        }
        const blocked = consumeRateLimit("writer", "write", now)
        if (blocked.ok) throw new Error("expected to be limited")
        expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1)
        expect(blocked.retryAfterSec).toBeLessThanOrEqual(
            RATE_LIMITS.windowMs / 1000
        )
    })

    it("allows generous read bursts before blocking", () => {
        const now = 2_000_000
        for (let i = 0; i < RATE_LIMITS.read; i++) {
            expect(consumeRateLimit("reader", "read", now).ok).toBe(true)
        }
        expect(consumeRateLimit("reader", "read", now).ok).toBe(false)
    })

    it("tracks reads and writes in separate buckets", () => {
        const now = 3_000_000
        for (let i = 0; i < RATE_LIMITS.write; i++) {
            expect(consumeRateLimit("mixed", "write", now).ok).toBe(true)
        }
        expect(consumeRateLimit("mixed", "write", now).ok).toBe(false)
        expect(consumeRateLimit("mixed", "read", now).ok).toBe(true)
    })

    it("limits subjects independently", () => {
        const now = 4_000_000
        for (let i = 0; i < RATE_LIMITS.write; i++) {
            consumeRateLimit("subject-a", "write", now)
        }
        expect(consumeRateLimit("subject-a", "write", now).ok).toBe(false)
        expect(consumeRateLimit("subject-b", "write", now).ok).toBe(true)
    })

    it("opens a fresh window after the interval", () => {
        const now = 5_000_000
        for (let i = 0; i < RATE_LIMITS.write; i++) {
            consumeRateLimit("resetter", "write", now)
        }
        expect(consumeRateLimit("resetter", "write", now).ok).toBe(false)
        expect(
            consumeRateLimit("resetter", "write", now + RATE_LIMITS.windowMs).ok
        ).toBe(true)
    })

    it("drops every bucket when a flood of fresh keys exceeds the cap", () => {
        const now = 6_000_000
        for (let i = 0; i < RATE_LIMITS.write; i++) {
            consumeRateLimit("victim", "write", now)
        }
        expect(consumeRateLimit("victim", "write", now).ok).toBe(false)

        // More distinct fresh keys than the map cap, all within one window:
        // the sweep clears everything, giving the victim a fresh window.
        for (let i = 0; i < RATE_LIMITS.maxBuckets + 2; i++) {
            consumeRateLimit(`spoof-${i}`, "write", now)
        }
        expect(consumeRateLimit("victim", "write", now).ok).toBe(true)
    })
})

describe("clientIp", () => {
    it("takes the first X-Forwarded-For entry", () => {
        const request = new Request("https://example.org/", {
            headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" }
        })
        expect(clientIp(request, "9.9.9.9")).toBe("1.2.3.4")
    })

    it("falls back to the socket address, then to unknown", () => {
        const request = new Request("https://example.org/")
        expect(clientIp(request, "9.9.9.9")).toBe("9.9.9.9")
        expect(clientIp(request)).toBe("unknown")
    })
})
