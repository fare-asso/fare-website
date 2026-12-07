import { randomBytes } from "node:crypto"

import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { user } from "@/db/schema/user"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function generateBagadCalendarTokenAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<string>> {
    const currentUser = await getUserWithPermissions(context)
    if (!currentUser) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(currentUser, "access:bagad-asso")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const token = randomBytes(32).toString("base64url")

    const result = await tryCatch(
        db
            .update(user)
            .set({ calendarToken: token })
            .where(eq(user.id, currentUser.id))
    )
    if (!result.success) {
        captureActionError(result.error)
        return { success: false, error: "Echec de la génération du lien" }
    }

    return { success: true, value: token }
}

export async function revokeBagadCalendarTokenAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const currentUser = await getUserWithPermissions(context)
    if (!currentUser) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(currentUser, "access:bagad-asso")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const result = await tryCatch(
        db
            .update(user)
            .set({ calendarToken: null })
            .where(eq(user.id, currentUser.id))
    )
    if (!result.success) {
        captureActionError(result.error)
        return { success: false, error: "Echec de la révocation du lien" }
    }

    return { success: true }
}
