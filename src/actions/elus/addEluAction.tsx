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
import { AddEluSchema, type TAddElu } from "@/schemas/elu"

export async function addEluAction(
    input: TAddElu,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "create:elu")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de créer des élu·es"
        }
    }

    const data = AddEluSchema(input)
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
            error: "Échec de la création de l'élu·e."
        }
    }
    const foundConseil = conseilResult.value[0] ?? null
    if (foundConseil === null) {
        return { success: false, error: "Conseil introuvable." }
    }

    const created = await tryCatch(
        db.insert(elu).values({
            name: data.name,
            position: data.position,
            description: data.description ?? null,
            conseilId: data.conseilId
        })
    )
    if (!created.success) {
        captureActionError(created.error)
        return {
            success: false,
            error: "Échec de la création de l'élu·e."
        }
    }

    return { success: true }
}
