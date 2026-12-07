import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { association } from "@/db/schema/association"
import { hasPermission } from "@/helpers/permissions"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function declineAssociationAction(
    id: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "approve:association")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de refuser des associations"
        }
    }

    const associationResult = await tryCatch(
        db.select().from(association).where(eq(association.id, id)).limit(1)
    )
    if (!associationResult.success) {
        captureActionError(associationResult.error)
        return { success: false, error: "Échec du refus de l'association" }
    }
    const existing = associationResult.value[0] ?? null

    if (!existing) {
        return { success: false, error: "Association introuvable" }
    }

    if (existing.approved) {
        return {
            success: false,
            error: "Impossible de refuser une association déjà approuvée"
        }
    }

    // Remove logo from association-pictures storage
    if (existing.logoPath.length > 0) {
        const supabase = createClient(context)
        const { error: storageError } = await supabase.storage
            .from("association-pictures")
            .remove([existing.logoPath])

        if (storageError) {
            console.error(
                "Failed to remove association logo:",
                storageError.message
            )
        }
    }

    // Delete the pending association record
    const deleted = await tryCatch(
        db.delete(association).where(eq(association.id, id))
    )
    if (!deleted.success) {
        captureActionError(deleted.error)
        return { success: false, error: "Échec du refus de l'association" }
    }

    return { success: true }
}
