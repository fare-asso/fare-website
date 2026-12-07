import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { partenaire } from "@/db/schema/partenaire"
import { hasPermission } from "@/helpers/permissions"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

type DeletePartenaireResult =
    | { success: true }
    | { success: false; error: string }

export async function deletePartenaireAction(
    id: number,
    context?: ActionAPIContext
): Promise<DeletePartenaireResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "delete:partner")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de supprimer des partenaires"
        }
    }

    const supabase = createClient(context)

    const partenaireResult = await tryCatch(
        db.select().from(partenaire).where(eq(partenaire.id, id)).limit(1)
    )
    if (!partenaireResult.success) {
        captureActionError(partenaireResult.error)
        return {
            success: false,
            error: "Echec de la suppression du partenaire"
        }
    }
    const foundPartenaire = partenaireResult.value[0] ?? null
    if (foundPartenaire === null) {
        return { success: false, error: "Partenaire introuvable." }
    }

    if (foundPartenaire.logoPath.length > 0) {
        const removed = await tryCatch(
            supabase.storage
                .from("partner-pictures")
                .remove([foundPartenaire.logoPath])
        )
        if (!removed.success) {
            captureActionError(removed.error)
            return {
                success: false,
                error: "Echec de la suppression du logo dans la base de données"
            }
        }
    }

    const deleted = await tryCatch(
        db.delete(partenaire).where(eq(partenaire.id, id))
    )
    if (!deleted.success) {
        captureActionError(deleted.error)
        return {
            success: false,
            error: "Echec de la suppression du partenaire"
        }
    }

    return { success: true }
}
