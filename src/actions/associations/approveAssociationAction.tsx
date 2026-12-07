import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { adhesion } from "@/db/schema/adhesion"
import { association } from "@/db/schema/association"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function approveAssociationAction(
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
            error: "Vous n'avez pas la permission d'approuver des associations"
        }
    }

    const associationResult = await tryCatch(
        db.select().from(association).where(eq(association.id, id)).limit(1)
    )
    if (!associationResult.success) {
        captureActionError(associationResult.error)
        return {
            success: false,
            error: "Échec de l'approbation de l'association"
        }
    }
    const existing = associationResult.value[0] ?? null

    if (!existing) {
        return { success: false, error: "Association introuvable" }
    }

    if (existing.approved) {
        return { success: false, error: "Cette association est déjà approuvée" }
    }

    // Approve the association
    const approved = await tryCatch(
        db
            .update(association)
            .set({ approved: new Date() })
            .where(eq(association.id, id))
    )
    if (!approved.success) {
        captureActionError(approved.error)
        return {
            success: false,
            error: "Échec de l'approbation de l'association"
        }
    }

    // Archive the linked adhesion if present
    if (existing.adhesionId) {
        const archived = await tryCatch(
            db
                .update(adhesion)
                .set({ archived: new Date() })
                .where(eq(adhesion.id, existing.adhesionId))
        )
        if (!archived.success) {
            captureActionError(archived.error)
            return {
                success: false,
                error: "Échec de l'approbation de l'association"
            }
        }
    }

    return { success: true }
}
