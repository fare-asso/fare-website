import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { association } from "@/db/schema/association"
import { hasPermission } from "@/helpers/permissions"
import {
    createAdminClient,
    createClient,
    getUserWithPermissions
} from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function deleteAssociationAction(
    id: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "delete:association")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de supprimer des associations"
        }
    }

    // create supabase client
    const supabase = createClient(context)

    // create supabase admin client (only on server)
    const supabaseAdmin = createAdminClient()

    // fetch association to delete
    const existingResult = await tryCatch(
        db.select().from(association).where(eq(association.id, id)).limit(1)
    )
    if (!existingResult.success) {
        captureActionError(existingResult.error)
        return {
            success: false,
            error: "Echec de la suppression de l'association"
        }
    }
    const existing = existingResult.value[0] ?? null

    if (existing == null) {
        return {
            success: false,
            error: "Echec de la suppression de l'association"
        }
    }

    /* Remove representative */
    if (existing.representativeId) {
        const removed = await tryCatch(
            supabaseAdmin.auth.admin.deleteUser(existing.representativeId)
        )
        if (!removed.success) {
            captureActionError(removed.error)
            return {
                success: false,
                error: "Echec de la suppression du compte représentant"
            }
        }
    }

    /* Remove pictures from storage if there is some */
    if (existing.logoPath.length > 0) {
        const { error } = await supabase.storage
            .from("association-pictures")
            .remove([existing.logoPath])

        if (error) {
            console.log(error.message)
            return {
                success: false,
                error: "Echec de la suppression des images dans la base de données"
            }
        }
    }

    // delete record
    const deleted = await tryCatch(
        db.delete(association).where(eq(association.id, id))
    )
    if (!deleted.success) {
        captureActionError(deleted.error)
        return {
            success: false,
            error: "Echec de la suppression de l'association"
        }
    }
    return { success: true }
}
