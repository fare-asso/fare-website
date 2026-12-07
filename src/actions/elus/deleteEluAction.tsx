import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { elu } from "@/db/schema/elu"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function deleteEluAction(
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

    const eluResult = await tryCatch(
        db.select().from(elu).where(eq(elu.id, id)).limit(1)
    )
    if (!eluResult.success) {
        captureActionError(eluResult.error)
        return {
            success: false,
            error: "Echec de la suppression de l'élu·e"
        }
    }
    const foundElu = eluResult.value[0] ?? null
    if (foundElu === null) {
        return { success: false, error: "Élu·e introuvable." }
    }

    const deleted = await tryCatch(
        db.update(elu).set({ deletedAt: new Date() }).where(eq(elu.id, id))
    )
    if (!deleted.success) {
        captureActionError(deleted.error)
        return {
            success: false,
            error: "Echec de la suppression de l'élu·e"
        }
    }

    return { success: true }
}
