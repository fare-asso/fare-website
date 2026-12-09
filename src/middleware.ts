import type { APIContext, MiddlewareNext } from "astro"
import { defineMiddleware } from "astro:middleware"
import { createRequestLogger, initLogger, toLoggerConfig } from "evlog"

import { db } from "@/db"
import type { Permission } from "@/db/permissions"
import { rememberLoginNext } from "@/helpers/loginRedirect"
import { hasPermission } from "@/helpers/permissions"
import { createClient } from "@/helpers/supabase/astro"
import { clientIp, consumeRateLimit } from "@/lib/rateLimit"
import { tryCatch } from "@/lib/utils"

import config from "../evlog.config.ts"

initLogger(toLoggerConfig(config))

const permissionProtectedRoutes: {
    pathIncludes: string
    requiredPermission: string
}[] = [
    {
        pathIncludes: "/dashboard/users",
        requiredPermission: "access:users"
    },
    {
        pathIncludes: "/dashboard/bouge-ta-prison",
        requiredPermission: "access:btp"
    },
    {
        pathIncludes: "/dashboard/bagadAsso",
        requiredPermission: "access:bagad-asso"
    },
    {
        pathIncludes: "/dashboard/adhesions",
        requiredPermission: "access:adhesions"
    },
    {
        pathIncludes: "/dashboard/remboursements",
        requiredPermission: "access:remboursements"
    }
]

/** Static assets are served without any DB work — don't count them. */
const ASSET_PATH = /\/_astro\/|\.[a-z0-9]+$/i

/**
 * Generous fixed-window rate limit per client IP, blunting floods on the
 * public surface (pages, public actions, API routes). Returns a 429 response
 * once a client exceeds its window, `null` when the request may proceed.
 */
function enforceRateLimit(context: APIContext): Response | null {
    // Prerendered routes are static files in production and never pass
    // through the limiter at runtime. Skipping them also avoids reading
    // the dummy request headers during dev and build renders of
    // prerendered pages.
    if (context.isPrerendered) return null
    if (ASSET_PATH.test(context.url.pathname)) return null
    const kind =
        context.request.method === "GET" || context.request.method === "HEAD"
            ? "read"
            : "write"
    // clientAddress throws on adapters that cannot provide it — never let
    // the limiter take the request down with it.
    const address = tryCatch(() => context.clientAddress)
    const result = consumeRateLimit(
        clientIp(context.request, address.success ? address.value : undefined),
        kind
    )
    if (result.ok) return null
    return new Response(
        "Trop de requêtes. Veuillez patienter quelques secondes avant de réessayer.",
        {
            status: 429,
            headers: { "Retry-After": String(result.retryAfterSec) }
        }
    )
}

async function handleRequest(
    context: APIContext,
    next: MiddlewareNext
): Promise<Response> {
    const limited = enforceRateLimit(context)
    if (limited) return limited

    if (!context.url.pathname.startsWith("/dashboard")) {
        context.locals.user = null
        return next()
    }

    const supabase = createClient(context)
    const { data, error } = await supabase.auth.getUser()

    if (error || !data.user) {
        // Remember where the visitor wanted to go so login can send them
        // back there instead of the dashboard home.
        rememberLoginNext(context, context.url.pathname + context.url.search)
        return context.redirect("/login")
    }

    const user =
        (await db.query.user.findFirst({
            where: { id: data.user.id },
            with: { permissions: { with: { permission: true } } }
        })) ?? null

    if (!user) {
        return context.redirect("/")
    }

    if (user.deletedAt !== null) {
        await supabase.auth.signOut()
        return context.redirect("/login?error=account_deleted")
    }

    if (user.role !== "ADMIN") {
        return context.redirect("/")
    }

    const matchedRoute = permissionProtectedRoutes.find((route) =>
        context.url.pathname.includes(route.pathIncludes)
    )

    if (
        matchedRoute &&
        !hasPermission(user, matchedRoute.requiredPermission as Permission)
    ) {
        return context.redirect("/dashboard/unauthorized")
    }

    context.locals.user = user
    return next()
}

export const onRequest = defineMiddleware(async (context, next) => {
    const log = createRequestLogger({
        method: context.request.method,
        path: context.url.pathname
    })

    context.locals.log = log

    const response = await tryCatch(handleRequest(context, next))
    if (!response.success) {
        log.error(
            response.error instanceof Error
                ? response.error
                : new Error(String(response.error))
        )
        log.emit()
        throw response.error
    }

    log.emit({ status: response.value.status })
    return response.value
})
