import { createServerClient, parseCookieHeader } from "@supabase/ssr"
import type { CookieOptions } from "@supabase/ssr"
import { createClient as createSupabaseClient } from "@supabase/supabase-js"
import type { APIContext } from "astro"
import { AstroErrorData } from "astro/errors"

import { db } from "@/db"
import { env } from "@/env"
import { tryCatch } from "@/lib/utils"

import type { UserWithPermissions } from "./auth"

export type RequestContext = Pick<APIContext, "request" | "cookies">

interface CookieToSet {
    name: string
    value: string
    options: CookieOptions
}

/**
 * A Supabase token refresh can resolve after the response has already been
 * flushed (typically a 302 login redirect): the refreshed session cookie can
 * no longer be delivered, and `AstroCookies.set` throws `ResponseSentError`.
 * That race has nothing actionable to offer — skip the write instead of
 * crashing the request. Any other cookie error still surfaces.
 *
 * Matched structurally (`type`/`title`): the class thrown by Astro internally
 * is not the one re-exported by `astro/errors`.
 */
const isResponseAlreadySent = (error: unknown): boolean =>
    error instanceof Error &&
    (error as { type?: unknown }).type === "AstroError" &&
    (error as { title?: unknown }).title ===
        AstroErrorData.ResponseSentError.title

export function createCookieAdapter(context: RequestContext) {
    const { request, cookies } = context
    return {
        getAll() {
            return parseCookieHeader(request.headers.get("Cookie") ?? "").map(
                ({ name, value }) => ({ name, value: value ?? "" })
            )
        },
        setAll(cookiesToSet: CookieToSet[]) {
            for (const { name, value, options } of cookiesToSet) {
                const failed = tryCatch(() => cookies.set(name, value, options))
                if (!failed.success) {
                    if (isResponseAlreadySent(failed.error)) continue
                    throw failed.error
                }
            }
        }
    }
}

export function createClient(context?: RequestContext) {
    return createServerClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        cookies: createCookieAdapter(context as RequestContext)
    })
}

export function createAdminClient() {
    // Bypass @supabase/ssr: it reads the user session from cookies and sends
    // the user's JWT as Authorization, overriding the service-role key on
    // PostgREST requests. The plain client sends the service-role key as
    // both apikey and Authorization, so queries actually run as service_role.
    return createSupabaseClient(
        env.PUBLIC_SUPABASE_URL,
        env.SUPABASE_SERVICE_ROLE_KEY,
        {
            auth: {
                persistSession: false,
                autoRefreshToken: false
            }
        }
    )
}

export async function getUserWithPermissions(
    context?: RequestContext
): Promise<UserWithPermissions | null> {
    const supabase = createClient(context)
    const {
        data: { user }
    } = await supabase.auth.getUser()

    if (!user) return null

    const found = await db.query.user.findFirst({
        where: { id: user.id, deletedAt: { isNull: true } },
        with: { permissions: { with: { permission: true } } }
    })
    return found ?? null
}
