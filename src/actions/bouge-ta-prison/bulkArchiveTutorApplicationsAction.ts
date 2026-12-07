import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { inArray } from "drizzle-orm"

import { db } from "@/db"
import { btpTutorApplication } from "@/db/schema/btpTutorApplication"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import {
    BulkArchiveTutorApplicationsSchema,
    type BulkArchiveTutorApplications
} from "@/schemas/bougeTaPrison"

export async function bulkArchiveTutorApplicationsAction(
    input: BulkArchiveTutorApplications,
    context?: ActionAPIContext
): Promise<ActionResult<{ count: number }>> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "access:btp")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const parsed = BulkArchiveTutorApplicationsSchema(input)
    if (parsed instanceof type.errors) {
        return { success: false, error: "Sélection invalide." }
    }

    const updated = await tryCatch(
        db
            .update(btpTutorApplication)
            .set({ archived: parsed.archive ? new Date() : null })
            .where(inArray(btpTutorApplication.id, parsed.ids))
            .returning({ id: btpTutorApplication.id })
    )
    if (!updated.success) {
        captureActionError(updated.error)
        return {
            success: false,
            error: parsed.archive
                ? "Echec de l'archivage des candidatures"
                : "Echec du désarchivage des candidatures"
        }
    }

    return { success: true, value: { count: updated.value.length } }
}
