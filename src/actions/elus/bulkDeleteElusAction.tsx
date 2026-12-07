import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { inArray } from "drizzle-orm"

import { db } from "@/db"
import { elu } from "@/db/schema/elu"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import { BulkDeleteElusSchema, type TBulkDeleteElus } from "@/schemas/elu"

export async function bulkDeleteElusAction(
    ids: TBulkDeleteElus,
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

    const data = BulkDeleteElusSchema(ids)
    if (data instanceof type.errors) {
        return { success: false, error: "Liste d'identifiants invalide" }
    }

    if (data.length === 0) {
        return { success: false, error: "AucunE éluE à supprimer" }
    }

    const deleted = await tryCatch(
        db
            .update(elu)
            .set({ deletedAt: new Date() })
            .where(inArray(elu.id, data))
            .returning({ id: elu.id })
    )
    if (!deleted.success) {
        captureActionError(deleted.error)
        return {
            success: false,
            error: "Erreur lors de la suppression des élus"
        }
    }

    return { success: true, value: { count: deleted.value.length } }
}
