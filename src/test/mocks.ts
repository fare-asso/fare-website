import { vi } from "vitest"

/**
 * Shared module-shape builders for `vi.mock` factories.
 *
 * Usage in a test file (the handles are created with `vi.hoisted` so they are
 * available to the hoisted `vi.mock` calls; the builders below only describe
 * the module shape and are invoked lazily inside the factory):
 *
 *     const h = vi.hoisted(() => ({
 *         create: vi.fn(),
 *         captureActionError: vi.fn(),
 *         revalidatePath: vi.fn()
 *     }))
 *     vi.mock("@/db", () => dbModule({ insert: h.insert }))
 *     vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))
 *     vi.mock("next/cache", () => cacheModule(h.revalidatePath))
 */

type Fn = ReturnType<typeof vi.fn>

const NEXT_CONTROL_FLOW_DIGESTS = ["NEXT_REDIRECT", "NEXT_NOT_FOUND"]

function isNextControlFlow(error: unknown): boolean {
    if (typeof error !== "object" || error === null) return false
    const digest = (error as { digest?: unknown }).digest
    return (
        typeof digest === "string" &&
        NEXT_CONTROL_FLOW_DIGESTS.some((d) => digest.startsWith(d))
    )
}

/**
 * `@/lib/sentry` mock: `captureActionError` is a spy that still rethrows
 * control-flow errors like the real implementation does.
 */
export function sentryModule(captureActionError?: Fn) {
    const spy =
        captureActionError ??
        vi.fn((error: unknown) => {
            if (isNextControlFlow(error)) throw error
        })
    return { captureActionError: spy }
}

/**
 * `@/db` mock — pass the Drizzle surface (`select`/`insert`/`update`/
 * `delete`/`query`/`transaction`) the action touches. Builder chains are
 * assembled with `chain(rows)`; `db.query.x.findFirst/findMany` entries are
 * plain `vi.fn()`s.
 */
export function dbModule(db: Record<string, unknown>) {
    return { db }
}

export type MockChain = {
    where: Fn
    orderBy: Fn
    limit: Fn
    offset: Fn
    for: Fn
    returning: Fn
    onConflictDoNothing: Fn
    onConflictDoUpdate: Fn
    then: (
        onFulfilled: (value: unknown) => unknown,
        onRejected: (reason: unknown) => unknown
    ) => Promise<unknown>
}

/**
 * A thenable chain covering the Drizzle builder methods the app uses.
 * `where`/`orderBy`/`limit`/`offset`/`for`/`onConflictDoNothing`/
 * `onConflictDoUpdate` return the chain itself and `await chain` resolves
 * to `value` (e.g. the selected rows); `.returning()` resolves to `value`
 * directly. Compose inside `mockImplementation`, e.g.
 *
 *     h.select.mockImplementation(() => ({ from: () => chain(rows) }))
 */
export function chain(value: unknown): MockChain {
    const c = {
        where: vi.fn(() => c),
        orderBy: vi.fn(() => c),
        limit: vi.fn(() => c),
        offset: vi.fn(() => c),
        for: vi.fn(() => c),
        returning: vi.fn(() => Promise.resolve(value)),
        onConflictDoNothing: vi.fn(() => c),

        onConflictDoUpdate: vi.fn(() => c),
        // A thenable by design — mimics Drizzle's awaitable query builders.
        // oxlint-disable-next-line unicorn/no-thenable
        then: (
            onFulfilled: (v: unknown) => unknown,
            onRejected: (r: unknown) => unknown
        ) => Promise.resolve(value).then(onFulfilled, onRejected)
    }
    return c as MockChain
}

/**
 * `@/helpers/supabase/astro` mock. `storage`/`auth`/`from` are the supabase
 * client surface; `getUserWithPermissions` is the auth-check helper actions
 * call with the action context. `createClient(context)` and
 * `createAdminClient()` both return the same client stub.
 */
export function supabaseAstroModule(opts: {
    storage?: unknown
    auth?: unknown
    from?: unknown
    getUserWithPermissions?: Fn
}) {
    const client = { storage: opts.storage, auth: opts.auth, from: opts.from }
    return {
        createClient: vi.fn(() => client),
        createAdminClient: vi.fn(() => client),
        getUserWithPermissions: opts.getUserWithPermissions ?? vi.fn()
    }
}

/** `@/helpers/email` mock. */
export function emailModule(sendEmail: Fn) {
    return { sendEmail }
}

/** `@/helpers/captcha/verify` mock. */
export function captchaModule(verifyCaptcha: Fn) {
    return { verifyCaptcha }
}

/** `next/cache` mock. */
export function cacheModule(revalidatePath: Fn, revalidateTag?: Fn) {
    return {
        revalidatePath,
        revalidateTag: revalidateTag ?? vi.fn()
    }
}

/** `next/navigation` mock — `redirect` throws a real `NEXT_REDIRECT` digest. */
export function navigationModule(redirect?: Fn, notFound?: Fn) {
    return {
        redirect:
            redirect ??
            vi.fn((url: string) => {
                const error = new Error("NEXT_REDIRECT") as Error & {
                    digest: string
                }
                error.digest = `NEXT_REDIRECT;replace;${url};307;`
                throw error
            }),
        notFound:
            notFound ??
            vi.fn(() => {
                const error = new Error("NEXT_NOT_FOUND") as Error & {
                    digest: string
                }
                error.digest = "NEXT_NOT_FOUND"
                throw error
            })
    }
}

/** `react-email` mock — returns static markup. */
export function reactEmailRenderModule(html = "<html></html>") {
    return { render: vi.fn(async () => html) }
}

/**
 * `std-env` mock. The getter lets a test flip `isDevelopment` per case via the
 * hoisted ref object (see `process-adhesion` test).
 */
export function stdEnvModule(flags: {
    isDevelopment?: boolean
    isProduction?: boolean
}) {
    return {
        get isDevelopment() {
            return flags.isDevelopment ?? false
        },
        get isProduction() {
            return flags.isProduction ?? false
        }
    }
}
