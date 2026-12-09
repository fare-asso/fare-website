import type { APIContext, AstroCookies, MiddlewareNext } from "astro"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { dbModule, supabaseAstroModule } from "@/test/mocks"

const h = vi.hoisted(() => ({
    getUser: vi.fn(),
    signOut: vi.fn(),
    findFirst: vi.fn(),
    next: vi.fn()
}))

vi.mock("@/db", () => dbModule({ query: { user: { findFirst: h.findFirst } } }))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        auth: { getUser: h.getUser, signOut: h.signOut }
    })
)
vi.mock("evlog", () => ({
    createRequestLogger: vi.fn(() => ({ error: vi.fn(), emit: vi.fn() })),
    initLogger: vi.fn(),
    toLoggerConfig: vi.fn(() => ({}))
}))
vi.mock("../../evlog.config.ts", () => ({ default: {} }))

import { onRequest } from "../middleware"

/**
 * Minimal APIContext stub covering the surface the middleware touches.
 * Cookies behave like Astro's: values are stored URL-encoded and decoded on
 * read, so the jar can be inspected to assert what the browser receives.
 */
function makeContext(path: string): {
    context: APIContext
    set: ReturnType<typeof vi.fn>
    jar: Map<string, string>
} {
    const url = new URL(`http://localhost${path}`)
    const jar = new Map<string, string>()
    const set = vi.fn((name: string, value: string) => {
        jar.set(name, encodeURIComponent(value))
    })
    const cookies: AstroCookies = {
        set,
        get: (name: string) =>
            jar.has(name)
                ? { value: decodeURIComponent(jar.get(name) as string) }
                : undefined,
        delete: (name: string) => {
            jar.delete(name)
        }
    } as unknown as AstroCookies
    const context = {
        url,
        request: new Request(url, { method: "GET" }),
        cookies,
        redirect: (location: string) =>
            new Response(null, {
                status: 302,
                headers: { Location: location }
            }),
        isPrerendered: false,
        clientAddress: "127.0.0.1",
        locals: {}
    }
    return { context: context as unknown as APIContext, set, jar }
}

const nextResponse = new Response("next")

beforeEach(() => {
    h.getUser
        .mockReset()
        .mockResolvedValue({ data: { user: null }, error: null })
    h.signOut.mockReset().mockResolvedValue({ error: null })
    h.findFirst.mockReset()
    h.next.mockReset().mockResolvedValue(nextResponse)
})

describe("middleware login redirect", () => {
    // Astro's handler type allows `void`; our middleware always returns a
    // Response.
    const run = async (context: APIContext): Promise<Response> =>
        (await onRequest(
            context,
            h.next as unknown as MiddlewareNext
        )) as Response

    it("remembers the destination when bouncing an unauthenticated visitor to /login", async () => {
        const { context, set } = makeContext("/dashboard/users?tab=2")
        const response = await run(context)

        expect(response.status).toBe(302)
        expect(response.headers.get("Location")).toBe("/login")
        expect(h.next).not.toHaveBeenCalled()
        // The browser receives the original path (URL-encoded) in a
        // short-lived httpOnly cookie.
        expect(set).toHaveBeenCalledWith(
            "login_next",
            "/dashboard/users?tab=2",
            expect.objectContaining({
                path: "/",
                httpOnly: true,
                sameSite: "lax",
                maxAge: 600
            })
        )
    })

    it("does not remember anything for non-dashboard routes", async () => {
        const { context, set } = makeContext("/projets")
        const response = await run(context)

        expect(response).toBe(nextResponse)
        expect(h.getUser).not.toHaveBeenCalled()
        expect(set).not.toHaveBeenCalled()
    })

    it("lets an authenticated admin through without touching cookies", async () => {
        h.getUser.mockResolvedValue({
            data: { user: { id: "u1" } },
            error: null
        })
        const user = {
            id: "u1",
            role: "ADMIN",
            deletedAt: null,
            permissions: []
        }
        h.findFirst.mockResolvedValue(user)

        const { context, set } = makeContext("/dashboard")
        const response = await run(context)

        expect(response).toBe(nextResponse)
        expect(set).not.toHaveBeenCalled()
        expect((context.locals as { user: unknown }).user).toBe(user)
    })

    it("signs out and redirects deleted accounts without remembering a destination", async () => {
        h.getUser.mockResolvedValue({
            data: { user: { id: "u1" } },
            error: null
        })
        h.findFirst.mockResolvedValue({ deletedAt: new Date(), role: "ADMIN" })

        const { context, set } = makeContext("/dashboard")
        const response = await run(context)

        expect(response.headers.get("Location")).toBe(
            "/login?error=account_deleted"
        )
        expect(h.signOut).toHaveBeenCalledOnce()
        expect(set).not.toHaveBeenCalled()
    })

    it("redirects non-admin users to the public home", async () => {
        h.getUser.mockResolvedValue({
            data: { user: { id: "u1" } },
            error: null
        })
        h.findFirst.mockResolvedValue({ deletedAt: null, role: "MEMBER" })

        const { context } = makeContext("/dashboard")
        const response = await run(context)

        expect(response.headers.get("Location")).toBe("/")
        expect(h.next).not.toHaveBeenCalled()
    })
})
