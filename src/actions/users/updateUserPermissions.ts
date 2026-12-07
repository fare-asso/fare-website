import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db, type DbTx } from "@/db"
import { userPermission } from "@/db/schema/userPermission"
import { hasPermission, hasRole } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function updateUserPermissions(
    input: { userId: string; permissions: number[] },
    context?: ActionAPIContext
) {
    const { userId, permissions } = input
    const user = await getUserWithPermissions(context)
    if (!user) {
        throw new Error("Unauthorized: User not found")
    }

    if (!hasRole(user, "ADMIN")) {
        throw new Error("Forbidden: Admin only")
    }

    if (!hasPermission(user, "edit:user-permissions")) {
        throw new Error("Forbidden: Insufficient permissions")
    }

    // Commencer une transaction pour supprimer les anciennes permissions et ajouter les nouvelles
    const result = await tryCatch(
        db.transaction(async (tx: DbTx) => {
            // Supprimer les permissions existantes pour cet utilisateur
            await tx
                .delete(userPermission)
                .where(eq(userPermission.userId, userId))

            // Ajouter les nouvelles permissions. Drizzle ne peut pas générer
            // d'INSERT vide : sans cette garde, retirer la dernière
            // permission d'un utilisateur ferait échouer toute la transaction.
            const newPermissions = permissions.map((permissionId) => ({
                userId,
                permissionId
            }))

            if (newPermissions.length > 0) {
                await tx
                    .insert(userPermission)
                    .values(newPermissions)
                    .onConflictDoNothing()
            }
        })
    )
    if (!result.success) {
        captureActionError(result.error)
        return {
            success: false,
            error: "An error occurred while updating permissions."
        }
    }

    return { success: true }
}
