/**
 * Minimal in-memory fixed-window rate limiter for the public surface.
 *
 * The app runs as a single Node process behind the Dokploy ingress, so a
 * plain Map is a sufficient shared store. The limits are deliberately
 * generous: they exist to blunt floods and scrapers, never to throttle
 * humans.
 */

const WINDOW_MS = 10_000
/** Page loads and other reads per window. */
const READ_LIMIT = 300
/** Action POSTs and other mutations per window. */
const WRITE_LIMIT = 30
/** Upper bound on tracked buckets, swept lazily. */
const MAX_BUCKETS = 10_000

export const RATE_LIMITS = {
    windowMs: WINDOW_MS,
    read: READ_LIMIT,
    write: WRITE_LIMIT,
    maxBuckets: MAX_BUCKETS
} as const

type Bucket = { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()

export type RateLimitResult =
    | { ok: true }
    | { ok: false; retryAfterSec: number }

function sweep(now: number): void {
    if (buckets.size <= MAX_BUCKETS) return
    for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(key)
    }
    // A flood of fresh spoofed keys keeps every bucket alive: drop the lot
    // and start a clean window rather than grow without bound.
    if (buckets.size > MAX_BUCKETS) buckets.clear()
}

/**
 * Count one request from `subject` against its window. Reads and writes get
 * separate buckets, so a browsing burst is never throttled by action calls.
 */
export function consumeRateLimit(
    subject: string,
    kind: "read" | "write",
    now: number = Date.now()
): RateLimitResult {
    const limit = kind === "write" ? WRITE_LIMIT : READ_LIMIT
    const key = `${kind}:${subject}`
    const bucket = buckets.get(key)
    if (bucket === undefined || bucket.resetAt <= now) {
        sweep(now)
        buckets.set(key, { count: 1, resetAt: now + WINDOW_MS })
        return { ok: true }
    }
    bucket.count += 1
    if (bucket.count <= limit) return { ok: true }
    return {
        ok: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
    }
}

/**
 * Best-effort client IP for rate limiting. The first X-Forwarded-For entry
 * is the originating client under both set-style and append-style ingresses;
 * spoofing it only earns the attacker fresh buckets, which the sweep caps.
 * Falls back to the socket address seen by the Node adapter.
 */
export function clientIp(request: Request, clientAddress?: string): string {
    const forwarded = request.headers.get("x-forwarded-for")
    const first = forwarded?.split(",")[0]?.trim()
    if (first !== undefined && first !== "") return first
    return clientAddress ?? "unknown"
}
