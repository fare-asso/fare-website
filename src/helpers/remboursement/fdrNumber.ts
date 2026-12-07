import { format } from "date-fns"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { remboursement } from "@/db/schema/remboursement"
import { tryCatch } from "@/lib/utils"

/** Small enough that 5 attempts make a collision practically impossible. */
const MAX_ATTEMPTS = 5

/** `FDR-YYMM-XXXX` — YYMM from the given date, XXXX random digits. */
export function buildNumeroFDR(date: Date): string {
    const suffix = String(Math.floor(Math.random() * 10000)).padStart(4, "0")
    return `FDR-${format(date, "yyMM")}-${suffix}`
}

/**
 * Generates a unique FDR number for a new request. The random 4 digits make
 * collisions unlikely (10 000 numbers per month); this pre-check retries on
 * a rare clash, and the unique index on `Remboursement.numeroFDR` is the final
 * backstop if two concurrent requests race.
 */
export async function generateNumeroFDR(): Promise<string> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const candidate = buildNumeroFDR(new Date())
        // oxlint-disable-next-line no-await-in-loop -- sequential by design: each candidate is only re-drawn after the previous one was taken.
        const existing = await tryCatch(
            db
                .select({ id: remboursement.id })
                .from(remboursement)
                .where(eq(remboursement.numeroFDR, candidate))
                .limit(1)
        )
        if (existing.success && existing.value.length === 0) {
            return candidate
        }
    }
    // Every attempt clashed or the pre-check failed — let the insert's unique
    // constraint decide.
    return buildNumeroFDR(new Date())
}
