import type { AstroCookies } from "astro"
import { AstroErrorData } from "astro/errors"
import { describe, expect, it, vi } from "vitest"

import type { RequestContext } from "../astro"
import { createCookieAdapter } from "../astro"

const makeContext = (
    cookieHeader = ""
): {
    context: RequestContext
    set: ReturnType<typeof vi.fn>
} => {
    const set = vi.fn()
    const request = new Request("http://localhost/dashboard", {
        headers: { Cookie: cookieHeader }
    })
    return {
        set,
        context: { request, cookies: { set } as unknown as AstroCookies }
    }
}

/**
 * Same shape Astro's cookies module throws for a late `cookies.set()`
 * (`new AstroError({ ...AstroErrorData.ResponseSentError })`) — built
 * structurally because the real class is not exported from `astro/errors`.
 */
const responseSentError = (): Error => {
    const error = new Error(AstroErrorData.ResponseSentError.message)
    Object.assign(error, {
        type: "AstroError",
        name: AstroErrorData.ResponseSentError.name,
        title: AstroErrorData.ResponseSentError.title
    })
    return error
}

describe("createCookieAdapter", () => {
    it("parses cookies from the request header", () => {
        const { context } = makeContext("sb-abc=1; other=value; empty=")
        const adapter = createCookieAdapter(context)
        expect(adapter.getAll()).toEqual([
            { name: "sb-abc", value: "1" },
            { name: "other", value: "value" },
            { name: "empty", value: "" }
        ])
    })

    it("writes every cookie through AstroCookies.set", () => {
        const { context, set } = makeContext()
        const adapter = createCookieAdapter(context)
        adapter.setAll([
            { name: "a", value: "1", options: { path: "/" } },
            { name: "b", value: "2", options: { path: "/" } }
        ])
        expect(set).toHaveBeenCalledTimes(2)
        expect(set).toHaveBeenNthCalledWith(1, "a", "1", { path: "/" })
    })

    it("skips cookie writes that race an already-flushed response but writes the rest", () => {
        const { context, set } = makeContext()
        set.mockImplementation((name: string) => {
            if (name === "expired") throw responseSentError()
        })
        const adapter = createCookieAdapter(context)
        expect(() =>
            adapter.setAll([
                { name: "expired", value: "x", options: {} },
                { name: "fresh", value: "y", options: {} }
            ])
        ).not.toThrow()
        expect(set).toHaveBeenCalledTimes(2)
        expect(set).toHaveBeenLastCalledWith("fresh", "y", {})
    })

    it("rethrows any other cookie error", () => {
        const { context, set } = makeContext()
        set.mockImplementation(() => {
            throw new Error("bad cookie options")
        })
        const adapter = createCookieAdapter(context)
        expect(() =>
            adapter.setAll([{ name: "a", value: "1", options: {} }])
        ).toThrow("bad cookie options")
    })
})
