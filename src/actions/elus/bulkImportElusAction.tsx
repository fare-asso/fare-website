import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { and, eq, isNull, max } from "drizzle-orm"

import { db } from "@/db"
import { conseil } from "@/db/schema/conseil"
import { elu } from "@/db/schema/elu"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import { BulkImportEluSchema, type TBulkImportElu } from "@/schemas/elu"

export async function bulkImportElusAction(
    input: TBulkImportElu,
    context?: ActionAPIContext
): Promise<ActionResult<{ count: number }>> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentication requise" }
    }
    if (!hasPermission(user, "create:elu")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de créer des éluEs"
        }
    }

    const data = BulkImportEluSchema(input)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides"
        }
    }

    const conseilResult = await tryCatch(
        db
            .select({ id: conseil.id })
            .from(conseil)
            .where(eq(conseil.id, data.conseilId))
            .limit(1)
    )

    if (!conseilResult.success) {
        captureActionError(conseilResult.error)
        return { success: false, error: "Échec de l'import des éluEs" }
    }

    const foundConseil = conseilResult.value[0] ?? null
    if (foundConseil == null) {
        return { success: false, error: "Conseil non trouvé" }
    }

    // Parmi les élus, on récupère le plus grand numéro d'ordre pour coller
    // les nouveaux élus à la suite
    const maxOrder = await tryCatch(
        db
            .select({ value: max(elu.order) })
            .from(elu)
            .where(
                and(eq(elu.conseilId, data.conseilId), isNull(elu.deletedAt))
            )
    )

    if (!maxOrder.success) {
        captureActionError(maxOrder.error)
        return {
            success: false,
            error: "Erreur lors de la recherche du dernier élu"
        }
    }
    const [maxRow] = maxOrder.value
    const startOrder = (maxRow?.value ?? -1) + 1

    const created = await tryCatch(
        db
            .insert(elu)
            .values(
                data.elus.map((eluItem, index) => ({
                    name: eluItem.name,
                    position: eluItem.position,
                    description: eluItem.description ?? null,
                    conseilId: data.conseilId,
                    order: startOrder + index
                }))
            )
            .returning({ id: elu.id })
    )

    if (!created.success) {
        captureActionError(created.error)
        return { success: false, error: "Erreur lors de la création des élus" }
    }

    return { success: true, value: { count: created.value.length } }
}
