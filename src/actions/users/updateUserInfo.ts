import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { user } from "@/db/schema/user"
import { hasPermission, hasRole } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function updateUserInfo(
    input: {
        userId: string
        data: {
            name: string | null
            email: string
        }
    },
    context?: ActionAPIContext
) {
    const { userId, data } = input
    const currentUser = await getUserWithPermissions(context)
    if (!currentUser) {
        throw new Error("Unauthorized: User not found")
    }

    if (!hasRole(currentUser, "ADMIN")) {
        throw new Error("Forbidden: Admin only")
    }

    if (!hasPermission(currentUser, "edit:user")) {
        throw new Error("Forbidden: Insufficient permissions")
    }

    const result = await tryCatch(
        db
            .update(user)
            .set({
                name: data.name,
                email: data.email
            })
            .where(eq(user.id, userId))
    )
    if (!result.success) {
        captureActionError(result.error)
        return {
            success: false,
            error: "An error occurred while updating user info."
        }
    }
    return { success: true }
}
