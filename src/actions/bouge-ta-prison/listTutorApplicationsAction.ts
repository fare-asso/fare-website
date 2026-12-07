import type { ActionAPIContext } from "astro:actions"
import { desc } from "drizzle-orm"

import { db } from "@/db"
import {
    btpTutorApplication,
    type BTPTutorApplication
} from "@/db/schema/btpTutorApplication"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function fetchTutorApplications(): Promise<
    BTPTutorApplication[] | null
> {
    const applications = await tryCatch(
        db
            .select()
            .from(btpTutorApplication)
            .orderBy(desc(btpTutorApplication.createdAt))
    )
    if (!applications.success) {
        captureActionError(applications.error)
        return null
    }
    return applications.value
}

export async function listTutorApplicationsAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<BTPTutorApplication[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:btp")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const applications = await fetchTutorApplications()
    if (!applications) {
        return {
            success: false,
            error: "Échec du chargement des candidatures."
        }
    }
    return { success: true, value: applications }
}
