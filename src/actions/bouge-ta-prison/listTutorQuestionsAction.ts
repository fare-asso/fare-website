import type { ActionAPIContext } from "astro:actions"
import { desc } from "drizzle-orm"

import { db } from "@/db"
import {
    btpTutorQuestion,
    type BTPTutorQuestion
} from "@/db/schema/btpTutorQuestion"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function fetchTutorQuestions(): Promise<
    BTPTutorQuestion[] | null
> {
    const questions = await tryCatch(
        db
            .select()
            .from(btpTutorQuestion)
            .orderBy(desc(btpTutorQuestion.createdAt))
    )
    if (!questions.success) {
        captureActionError(questions.error)
        return null
    }
    return questions.value
}

export async function listTutorQuestionsAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<BTPTutorQuestion[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:btp")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const questions = await fetchTutorQuestions()
    if (!questions) {
        return { success: false, error: "Échec du chargement des questions." }
    }
    return { success: true, value: questions }
}
