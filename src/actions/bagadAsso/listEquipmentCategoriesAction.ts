import type { ActionAPIContext } from "astro:actions"
import { and, asc, isNotNull, isNull } from "drizzle-orm"

import { db } from "@/db"
import { bagadAssoEquipment } from "@/db/schema/bagadAssoEquipment"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

/**
 * Existing equipment categories, as suggestions for the category combobox of
 * the equipment dialogs. Categories are free-text labels, so this is a plain
 * DISTINCT read — new ones simply appear once an item references them.
 */
export async function listEquipmentCategoriesAction(
    _input: undefined,
    context?: ActionAPIContext
): Promise<ActionResult<string[]>> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "access:bagad-asso")) {
        return { success: false, error: "Vous n'avez pas la permission" }
    }

    const fetched = await tryCatch(
        db
            .selectDistinct({ category: bagadAssoEquipment.category })
            .from(bagadAssoEquipment)
            .where(
                and(
                    isNull(bagadAssoEquipment.deletedAt),
                    isNotNull(bagadAssoEquipment.category)
                )
            )
            .orderBy(asc(bagadAssoEquipment.category))
    )
    if (!fetched.success) {
        captureActionError(fetched.error)
        return {
            success: false,
            error: "Échec du chargement des catégories."
        }
    }

    const categories: string[] = []
    for (const { category } of fetched.value) {
        // Free-text labels: drop blanks and merge case variants ("Sono" vs
        // "sono") into the first spelling so the combobox never offers
        // near-duplicates.
        if (category === null || category.trim() === "") continue
        const alreadyListed = categories.some(
            (existing) => existing.toLowerCase() === category.toLowerCase()
        )
        if (!alreadyListed) categories.push(category)
    }
    return { success: true, value: categories }
}
