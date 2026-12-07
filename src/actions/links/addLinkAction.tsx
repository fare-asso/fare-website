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
import { AddLinkSchema, type TAddLink } from "@/schemas/link"

export async function addLinkAction(
    input: TAddLink,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "create:lien")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de créer des liens"
        }
    }

    const data = AddLinkSchema(input)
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
        return { success: false, error: "Échec de la création du lien." }
    }
    const foundCategory = categoryResult.value[0] ?? null
    if (foundCategory === null) {
        return { success: false, error: "Catégorie introuvable." }
    }

    const created = await tryCatch(
        db.insert(linkItem).values({
            label: data.label,
            url: data.url,
            categoryId: data.categoryId
        })
    )
    if (!created.success) {
        captureActionError(created.error)
        return { success: false, error: "Échec de la création du lien." }
    }

    return { success: true }
}
