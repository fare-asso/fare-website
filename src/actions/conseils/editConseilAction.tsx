import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { conseil } from "@/db/schema/conseil"
import { instance } from "@/db/schema/instance"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import { EditConseilSchema, type TEditConseil } from "@/schemas/conseil"

export async function editConseilAction(
    input: TEditConseil,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "edit:instance")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de modifier des conseils"
        }
    }

    const data = EditConseilSchema(input)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        }
    }

    const instanceResult = await tryCatch(
        db
            .select({ id: instance.id })
            .from(instance)
            .where(eq(instance.id, data.instanceId))
            .limit(1)
    )
    if (!instanceResult.success) {
        captureActionError(instanceResult.error)
        return {
            success: false,
            error: "Échec de la modification du conseil."
        }
    }
    const foundInstance = instanceResult.value[0] ?? null
    if (foundInstance === null) {
        return { success: false, error: "Instance introuvable." }
    }

    const updated = await tryCatch(
        db
            .update(conseil)
            .set({
                name: data.name,
                description: data.description ?? null,
                instanceId: data.instanceId
            })
            .where(eq(conseil.id, data.id))
    )
    if (!updated.success) {
        captureActionError(updated.error)
        return {
            success: false,
            error: "Échec de la modification du conseil."
        }
    }

    return { success: true }
}
