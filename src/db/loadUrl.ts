import { existsSync, readFileSync } from "node:fs"
import { parseEnv } from "node:util"

import { env } from "std-env"

/**
 * CLI tools (drizzle-kit, seed scripts) run outside arkenv, and values
 * resolved in their config files are not propagated to child processes.
 * Read from the process environment first (Docker `ENV`, CI secrets),
 * then fall back to a local `.env` parsed with Node's native `parseEnv`.
 */
export function loadDbUrl(varName: string): string | undefined {
    let url = env[varName]

    if (!url && existsSync("./.env")) {
        const parsed = parseEnv(readFileSync("./.env", "utf8"))
        url ||= parsed[varName] as string | undefined
    }

    return url
}
