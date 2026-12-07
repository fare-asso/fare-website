import type { ActionAPIContext } from "astro:actions"
import { inArray } from "drizzle-orm"

import { db } from "@/db"
import { elu } from "@/db/schema/elu"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function bulkRestoreElusAction(
    ids: number[],
    context?: ActionAPIContext
): Promise<ActionResult<{ count: number }>> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }

    if (!hasPermission(user, "delete:elu")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de supprimer des éluEs"
        }
    }

    if (ids.length === 0) {
        return { success: false, error: "AucunE éluE à restaurer" }
    }

    const restored = await tryCatch(
        db
            .update(elu)
            .set({ deletedAt: null })
            .where(inArray(elu.id, ids))
            .returning({ id: elu.id })
    )
    if (!restored.success) {
        captureActionError(restored.error)
        return {
            success: false,
            error: "Erreur lors de la restauration des élus"
        }
    }

    return { success: true, value: { count: restored.value.length } }
}
