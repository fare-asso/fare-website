import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { bagadAssoSuggestion } from "@/db/schema/bagadAssoSuggestion"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function archiveSuggestionAction(
    suggestionId: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "edit:bagad-suggestion")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const result = await tryCatch(
        db
            .update(bagadAssoSuggestion)
            .set({ archived: new Date() })
            .where(eq(bagadAssoSuggestion.id, suggestionId))
    )
    if (!result.success) {
        captureActionError(result.error)
        return {
            success: false,
            error: "Échec de l'archivage de la suggestion"
        }
    }

    return { success: true }
}
