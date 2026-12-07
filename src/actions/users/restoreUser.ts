import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { user } from "@/db/schema/user"
import { hasPermission, hasRole } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function restoreUser(userId: string, context?: ActionAPIContext) {
    const currentUser = await getUserWithPermissions(context)
    if (!currentUser) {
        return { success: false, error: "Non authentifié" }
    }

    if (!hasRole(currentUser, "ADMIN")) {
        return { success: false, error: "Accès réservé aux administrateurs" }
    }

    if (!hasPermission(currentUser, "delete:user")) {
        return { success: false, error: "Permission insuffisante" }
    }

    // Restore: clear deletedAt timestamp
    const result = await tryCatch(
        db.update(user).set({ deletedAt: null }).where(eq(user.id, userId))
    )
    if (!result.success) {
        captureActionError(result.error)
        return {
            success: false,
            error: "Une erreur s'est produite lors de la restauration"
        }
    }

    return { success: true }
}
