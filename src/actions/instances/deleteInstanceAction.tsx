import type { ActionAPIContext } from "astro:actions"
import { count, eq } from "drizzle-orm"

import { db } from "@/db"
import { conseil } from "@/db/schema/conseil"
import { instance } from "@/db/schema/instance"
import { hasPermission } from "@/helpers/permissions"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

type DeleteInstanceResult =
    | { success: true }
    | { success: false; error: string }

export async function deleteInstanceAction(
    id: number,
    context?: ActionAPIContext
): Promise<DeleteInstanceResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "delete:instance")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de supprimer des instances"
        }
    }

    const supabase = createClient(context)

    const instanceResult = await tryCatch(
        db.select().from(instance).where(eq(instance.id, id)).limit(1)
    )
    if (!instanceResult.success) {
        captureActionError(instanceResult.error)
        return {
            success: false,
            error: "Echec de la suppression de l'instance"
        }
    }
    const foundInstance = instanceResult.value[0] ?? null
    if (foundInstance === null) {
        return { success: false, error: "Instance introuvable." }
    }

    const conseilCount = await tryCatch(
        db
            .select({ value: count() })
            .from(conseil)
            .where(eq(conseil.instanceId, id))
    )
    if (!conseilCount.success) {
        captureActionError(conseilCount.error)
        return {
            success: false,
            error: "Echec de la suppression de l'instance"
        }
    }
    const [countRow] = conseilCount.value
    if ((countRow?.value ?? 0) > 0) {
        return {
            success: false,
            error: "Supprimez d'abord les conseils de cette instance avant de la supprimer."
        }
    }

    const logoPaths = foundInstance.logoPaths ?? []
    if (logoPaths.length > 0) {
        const removed = await tryCatch(
            supabase.storage.from("instance-pictures").remove(logoPaths)
        )
        if (!removed.success) {
            captureActionError(removed.error)
            return {
                success: false,
                error: "Echec de la suppression des logos de l'instance"
            }
        }
    }

    const deleted = await tryCatch(
        db.delete(instance).where(eq(instance.id, id))
    )
    if (!deleted.success) {
        captureActionError(deleted.error)
        return {
            success: false,
            error: "Echec de la suppression de l'instance"
        }
    }

    return { success: true }
}
