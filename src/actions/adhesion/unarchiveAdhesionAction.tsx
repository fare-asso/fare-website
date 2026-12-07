import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { adhesion } from "@/db/schema/adhesion"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function unarchiveAdhesionAction(
    adhesionId: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "edit:adhesion")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const result = await tryCatch(
        db
            .update(adhesion)
            .set({ archived: null })
            .where(eq(adhesion.id, adhesionId))
    )
    if (!result.success) {
        captureActionError(result.error)
        return {
            success: false,
            error: "Echec de la désarchivation de la demande d'adhésion"
        }
    }

    return { success: true }
}
