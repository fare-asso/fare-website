import { eq, sql } from "drizzle-orm"

import { db } from "@/db"
import {
    assistanceConfig,
    type AssistanceConfig
} from "@/db/schema/assistanceConfig"

export type AssistanceConfigValues = Omit<AssistanceConfig, "id">

/**
 * Advisory-lock key serializing get-or-create writes on the singleton
 * config row — there is no unique key to conflict on, so concurrent first
 * writes need an explicit lock.
 */
const ASSISTANCE_CONFIG_LOCK = "fare:assistance-config"

/**
 * Returns the singleton assistance config, creating it with schema defaults
 * if it does not exist yet.
 */
export async function getAssistanceConfig(): Promise<AssistanceConfigValues> {
    const existing = await db.query.assistanceConfig.findFirst()
    if (existing) {
        return {
            recipientEmail: existing.recipientEmail,
            delay: existing.delay
        }
    }
    const created = await db.transaction(async (tx) => {
        // Serialize concurrent first requests so only one default row is
        // ever created.
        await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${ASSISTANCE_CONFIG_LOCK}))`
        )
        const [racing] = await tx.select().from(assistanceConfig).limit(1)
        if (racing) return racing
        const [row] = await tx.insert(assistanceConfig).values({}).returning()
        return row
    })
    return { recipientEmail: created.recipientEmail, delay: created.delay }
}

/**
 * Persists new values for the singleton assistance config row, creating it
 * on first write. The advisory lock serializes concurrent first writes so
 * two rows can never be created.
 */
export async function saveAssistanceConfig(
    values: AssistanceConfigValues
): Promise<void> {
    await db.transaction(async (tx) => {
        await tx.execute(
            sql`SELECT pg_advisory_xact_lock(hashtext(${ASSISTANCE_CONFIG_LOCK}))`
        )
        const [existing] = await tx.select().from(assistanceConfig).limit(1)
        if (existing) {
            await tx
                .update(assistanceConfig)
                .set(values)
                .where(eq(assistanceConfig.id, existing.id))
        } else {
            await tx.insert(assistanceConfig).values(values)
        }
    })
}
