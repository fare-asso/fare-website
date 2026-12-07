import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { linkCategory } from "@/db/schema/linkCategory"
import { linkItem } from "@/db/schema/linkItem"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import { EditLinkSchema, type TEditLink } from "@/schemas/link"

export async function editLinkAction(
    input: TEditLink,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "edit:lien")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de modifier des liens"
        }
    }

    const data = EditLinkSchema(input)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        }
    }

    const categoryResult = await tryCatch(
        db
            .select({ id: linkCategory.id })
            .from(linkCategory)
            .where(eq(linkCategory.id, data.categoryId))
            .limit(1)
    )
    if (!categoryResult.success) {
        captureActionError(categoryResult.error)
        return { success: false, error: "Échec de la modification du lien." }
    }
    const foundCategory = categoryResult.value[0] ?? null
    if (foundCategory === null) {
        return { success: false, error: "Catégorie introuvable." }
    }

    const updated = await tryCatch(
        db
            .update(linkItem)
            .set({
                label: data.label,
                url: data.url,
                categoryId: data.categoryId
            })
            .where(eq(linkItem.id, data.id))
    )
    if (!updated.success) {
        captureActionError(updated.error)
        return { success: false, error: "Échec de la modification du lien." }
    }

    return { success: true }
}
