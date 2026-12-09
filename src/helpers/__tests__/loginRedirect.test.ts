import type { AstroCookies } from "astro"
import { describe, expect, it, vi } from "vitest"

const h = vi.hoisted(() => ({ isProduction: false }))

vi.mock("std-env", () => ({
    get isProduction() {
        return h.isProduction
    }
}))

import {
    DEFAULT_LOGIN_REDIRECT,
    rememberLoginNext,
    sanitizeNextPath,
    takeLoginNext
} from "../loginRedirect"

/**
 * AstroCookies-shaped stub. Mimics Astro's default behavior: values are
 * stored URL-encoded and decoded on read.
 */
function makeContext(url: string, cookieHeader = "") {
    const jar = new Map<string, string>()
    for (const part of cookieHeader.split(";")) {
        const eq = part.indexOf("=")
        if (eq === -1) continue
        jar.set(part.slice(0, eq).trim(), part.slice(eq + 1))
    }
    const set = vi.fn((name: string, value: string) => {
        jar.set(name, encodeURIComponent(value))
    })
    const get = vi.fn((name: string) =>
        jar.has(name)
            ? { value: decodeURIComponent(jar.get(name) as string) }
            : undefined
    )
    const cookiesDelete = vi.fn((name: string) => {
        jar.delete(name)
    })
    return {
        context: {
            url: new URL(url),
            cookies: {
                set,
                get,
                delete: cookiesDelete
            } as unknown as AstroCookies
        },
        set,
        get,
        delete: cookiesDelete
    }
}

describe("sanitizeNextPath", () => {
    it("accepts same-site absolute paths, keeping query and hash", () => {
        expect(sanitizeNextPath("/dashboard")).toBe("/dashboard")
        expect(sanitizeNextPath("/dashboard/users?tab=2")).toBe(
            "/dashboard/users?tab=2"
        )
        expect(sanitizeNextPath("/dashboard?a=1&b=2#section")).toBe(
            "/dashboard?a=1&b=2#section"
        )
    })

    it("rejects empty and relative values", () => {
        expect(sanitizeNextPath(null)).toBeNull()
        expect(sanitizeNextPath(undefined)).toBeNull()
        expect(sanitizeNextPath("")).toBeNull()
        expect(sanitizeNextPath("dashboard")).toBeNull()
    })

    it("rejects absolute and protocol-relative URLs (open redirect)", () => {
        expect(sanitizeNextPath("https://evil.example/x")).toBeNull()
        expect(sanitizeNextPath("//evil.example/x")).toBeNull()
    })

    it("rejects login routes, which would loop after sign-in", () => {
        expect(sanitizeNextPath("/login")).toBeNull()
        expect(sanitizeNextPath("/login?next=/dashboard")).toBeNull()
        expect(sanitizeNextPath("/login/google")).toBeNull()
    })
})

describe("rememberLoginNext", () => {
    it("sets a short-lived httpOnly lax cookie scoped to the site", () => {
        const { context, set } = makeContext("http://localhost/login")
        rememberLoginNext(context, "/dashboard/users?tab=2")
        expect(set).toHaveBeenCalledWith(
            "login_next",
            "/dashboard/users?tab=2",
            {
                path: "/",
                httpOnly: true,
                sameSite: "lax",
                maxAge: 600,
                secure: false
            }
        )
    })

    it("marks the cookie Secure in production", () => {
        h.isProduction = true
        try {
            const { context, set } = makeContext("http://localhost/login")
            rememberLoginNext(context, "/dashboard")
            expect(set).toHaveBeenCalledWith(
                "login_next",
                "/dashboard",
                expect.objectContaining({ secure: true })
            )
        } finally {
            h.isProduction = false
        }
    })
})

describe("takeLoginNext", () => {
    it("falls back to /dashboard when nothing was remembered", () => {
        const { context } = makeContext(
            "http://localhost/login/callback/google?code=x"
        )
        expect(takeLoginNext(context)).toBe(DEFAULT_LOGIN_REDIRECT)
    })

    it("returns and clears a remembered cookie, query string intact", () => {
        const { context, delete: cookiesDelete } = makeContext(
            "http://localhost/login/callback/google?code=x",
            "login_next=%2Fdashboard%2Fusers%3Ftab%3D2%26sort%3Dname"
        )
        expect(takeLoginNext(context)).toBe("/dashboard/users?tab=2&sort=name")
        expect(cookiesDelete).toHaveBeenCalledWith("login_next", {
            path: "/"
        })
    })

    it("prefers an explicit ?next= param but still clears the cookie", () => {
        const { context, delete: cookiesDelete } = makeContext(
            "http://localhost/login/callback/google?code=x&next=%2Fdashboard%2Fadhesions",
            "login_next=%2Fdashboard%2Fusers"
        )
        expect(takeLoginNext(context)).toBe("/dashboard/adhesions")
        expect(cookiesDelete).toHaveBeenCalledOnce()
    })

    it("ignores an unsafe remembered cookie without clearing it", () => {
        const { context, delete: cookiesDelete } = makeContext(
            "http://localhost/login/callback/google?code=x",
            "login_next=https%3A%2F%2Fevil.example"
        )
        expect(takeLoginNext(context)).toBe(DEFAULT_LOGIN_REDIRECT)
        expect(cookiesDelete).not.toHaveBeenCalled()
    })

    it("ignores an unsafe ?next= param and uses the cookie instead", () => {
        const { context } = makeContext(
            "http://localhost/login/callback/google?next=https%3A%2F%2Fevil.example",
            "login_next=%2Fdashboard%2Fremboursements"
        )
        expect(takeLoginNext(context)).toBe("/dashboard/remboursements")
    })

    it("supports a custom fallback", () => {
        const { context } = makeContext("http://localhost/login/password")
        expect(takeLoginNext(context, "/dashboard/bouge-ta-prison")).toBe(
            "/dashboard/bouge-ta-prison"
        )
    })
})
