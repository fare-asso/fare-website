import type { APIContext } from "astro"
import { isProduction } from "std-env"

/**
 * Post-login redirect handling.
 *
 * When the middleware bounces an unauthenticated visitor off a dashboard
 * route, the original destination is remembered in a short-lived cookie so
 * it survives the OAuth roundtrip (FARE → Google → back). A `?next=` URL
 * param would have to be threaded through every login link and survive the
 * provider redirect; sessionStorage needs client JS and the same tab. The
 * cookie works for every flow — Google OAuth and the dev password form —
 * since Supabase auth already requires cookies anyway.
 */

const COOKIE_NAME = "login_next"
/** Short enough that a stale target never lingers, long enough to log in. */
const COOKIE_MAX_AGE_SEC = 600

export const DEFAULT_LOGIN_REDIRECT = "/dashboard"

/** Minimal context surface the helpers need — matches Astro and middleware. */
type NextContext = Pick<APIContext, "url" | "cookies">

/**
 * Only same-site absolute paths are allowed: absolute URLs and
 * protocol-relative URLs (`//attacker.com/...`) are rejected, as are login
 * routes, which would loop right back after a successful sign-in.
 */
export function sanitizeNextPath(
    value: string | null | undefined
): string | null {
    if (typeof value !== "string" || !value.startsWith("/")) return null
    if (value.startsWith("//") || value.startsWith("/login")) return null
    return value
}

/** Remember `path` as the post-login destination. */
export function rememberLoginNext(context: NextContext, path: string): void {
    context.cookies.set(COOKIE_NAME, path, {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        maxAge: COOKIE_MAX_AGE_SEC,
        secure: isProduction
    })
}

/**
 * Resolve the post-login destination and consume the remembered one: an
 * explicit `?next=` on the current URL wins (manual deep links), then the
 * cookie, then the fallback. The cookie is cleared whenever it was set so a
 * later login never bounces to a stale target.
 */
export function takeLoginNext(
    context: NextContext,
    fallback: string = DEFAULT_LOGIN_REDIRECT
): string {
    const fromParam = sanitizeNextPath(context.url.searchParams.get("next"))
    const fromCookie = sanitizeNextPath(context.cookies.get(COOKIE_NAME)?.value)
    if (fromCookie !== null) context.cookies.delete(COOKIE_NAME, { path: "/" })
    return fromParam ?? fromCookie ?? fallback
}
