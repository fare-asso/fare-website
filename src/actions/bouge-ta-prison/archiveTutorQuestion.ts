import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { btpTutorQuestion } from "@/db/schema/btpTutorQuestion"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function archiveTutorQuestion(
    id: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:btp")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const result = await tryCatch(
        db
            .update(btpTutorQuestion)
            .set({ archived: new Date() })
            .where(eq(btpTutorQuestion.id, id))
    )
    if (!result.success) {
        captureActionError(result.error)
        return { success: false, error: "Echec de l'archivage de la question" }
    }

    return { success: true }
}
