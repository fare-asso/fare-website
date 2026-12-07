import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { conseil } from "@/db/schema/conseil"
import { elu } from "@/db/schema/elu"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import { EditEluSchema, type TEditElu } from "@/schemas/elu"

export async function editEluAction(
    input: TEditElu,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "edit:elu")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de modifier des élu·es"
        }
    }

    const data = EditEluSchema(input)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides."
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
        return {
            success: false,
            error: "Échec de la modification de l'élu·e."
        }
    }
    const foundConseil = conseilResult.value[0] ?? null
    if (foundConseil === null) {
        return { success: false, error: "Conseil introuvable." }
    }

    const updated = await tryCatch(
        db
            .update(elu)
            .set({
                name: data.name,
                position: data.position,
                description: data.description ?? null,
                conseilId: data.conseilId
            })
            .where(eq(elu.id, data.id))
    )
    if (!updated.success) {
        captureActionError(updated.error)
        return {
            success: false,
            error: "Échec de la modification de l'élu·e."
        }
    }

    return { success: true }
}
