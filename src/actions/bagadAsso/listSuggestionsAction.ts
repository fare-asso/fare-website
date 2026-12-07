import type { ActionAPIContext } from "astro:actions"
import { desc } from "drizzle-orm"

import { db } from "@/db"
import type { BagadAssoSuggestion } from "@/db/schema"
import { bagadAssoSuggestion } from "@/db/schema/bagadAssoSuggestion"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function fetchSuggestions(): Promise<
    BagadAssoSuggestion[] | null
> {
    const suggestions = await tryCatch(
        db
            .select()
            .from(bagadAssoSuggestion)
            .orderBy(desc(bagadAssoSuggestion.creationDate))
    )
    if (!suggestions.success) {
        captureActionError(suggestions.error)
        return null
    }
    return suggestions.value
}

export async function listSuggestionsAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<BagadAssoSuggestion[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:bagad-asso")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const suggestions = await fetchSuggestions()
    if (!suggestions) {
        return { success: false, error: "Échec du chargement des suggestions." }
    }
    return { success: true, value: suggestions }
}
