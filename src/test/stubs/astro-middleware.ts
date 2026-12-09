// Resolvable stand-in for the `astro:middleware` virtual module so tests can
// import `src/middleware.ts` (vitest config aliases the specifier here). The
// real `defineMiddleware` is only a type-level wrapper — return the handler
// unchanged.
export function defineMiddleware<T>(handler: T): T {
    return handler
}
