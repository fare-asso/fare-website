import { createServerClient, parseCookieHeader } from "@supabase/ssr"
import { createClient as createSupabaseClient } from "@supabase/supabase-js"
import type { APIContext } from "astro"

import { db } from "@/db"
import { env } from "@/env"

import type { UserWithPermissions } from "./auth"

export type RequestContext = Pick<APIContext, "request" | "cookies">

export function createClient(context?: RequestContext) {
    const { request, cookies } = context as RequestContext
    return createServerClient(env.PUBLIC_SUPABASE_URL, env.SUPABASE_ANON_KEY, {
        cookies: {
            getAll() {
                return parseCookieHeader(
                    request.headers.get("Cookie") ?? ""
                ).map(({ name, value }) => ({ name, value: value ?? "" }))
            },
            setAll(cookiesToSet) {
                for (const { name, value, options } of cookiesToSet) {
                    cookies.set(name, value, options)
                }
            }
        }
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
