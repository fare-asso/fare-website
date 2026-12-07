import type { ActionAPIContext } from "astro:actions"
import { and, count, eq, isNull } from "drizzle-orm"

import { db } from "@/db"
import { conseil } from "@/db/schema/conseil"
import { elu } from "@/db/schema/elu"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function deleteConseilAction(
    id: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "delete:instance")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de supprimer des conseils"
        }
    }

    const conseilResult = await tryCatch(
        db.select().from(conseil).where(eq(conseil.id, id)).limit(1)
    )
    if (!conseilResult.success) {
        captureActionError(conseilResult.error)
        return {
            success: false,
            error: "Echec de la suppression du conseil"
        }
    }
    const foundConseil = conseilResult.value[0] ?? null
    if (foundConseil === null) {
        return { success: false, error: "Conseil introuvable." }
    }

    const eluCount = await tryCatch(
        db
            .select({ value: count() })
            .from(elu)
            .where(and(eq(elu.conseilId, id), isNull(elu.deletedAt)))
    )
    if (!eluCount.success) {
        captureActionError(eluCount.error)
        return {
            success: false,
            error: "Echec de la suppression du conseil"
        }
    }
    const [countRow] = eluCount.value
    if ((countRow?.value ?? 0) > 0) {
        return {
            success: false,
            error: "Supprimez d'abord les éluEs de ce conseil avant de le supprimer."
        }
    }

    const deleted = await tryCatch(db.delete(conseil).where(eq(conseil.id, id)))
    if (!deleted.success) {
        captureActionError(deleted.error)
        return {
            success: false,
            error: "Echec de la suppression du conseil"
        }
    }

    return { success: true }
}
