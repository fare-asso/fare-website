import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { elu } from "@/db/schema/elu"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function restoreEluAction(
    id: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "delete:elu")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de supprimer des élu·es"
        }
    }

    const restored = await tryCatch(
        db.update(elu).set({ deletedAt: null }).where(eq(elu.id, id))
    )
    if (!restored.success) {
        captureActionError(restored.error)
        return {
            success: false,
            error: "Echec de la restauration de l'élu·e"
        }
    }

    return { success: true }
}
