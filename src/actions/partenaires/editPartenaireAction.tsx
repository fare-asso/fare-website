import { randomUUID } from "node:crypto"

import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { partenaire } from "@/db/schema/partenaire"
import { hasPermission } from "@/helpers/permissions"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import {
    EditPartenaireSchema,
    type TEditPartenaire
} from "@/schemas/partenaires"

export async function editPartenaireAction(
    input: TEditPartenaire,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "edit:partner")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de modifier des partenaires"
        }
    }

    const data = EditPartenaireSchema(input)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        }
    }

    const supabase = createClient(context)

    const current = await tryCatch(
        db
            .select({ logoPath: partenaire.logoPath })
            .from(partenaire)
            .where(eq(partenaire.id, data.id))
            .limit(1)
    )
    if (!current.success) {
        captureActionError(current.error)
        return {
            success: false,
            error: "Échec de la récupération du partenaire."
        }
    }

    const currentPartenaire = current.value[0] ?? null
    if (currentPartenaire === null) {
        return { success: false, error: "Partenaire introuvable." }
    }

    let logoPath = currentPartenaire.logoPath

    if (data.logo) {
        const fileExt = data.logo.name.split(".").pop() ?? "bin"
        const newPath = `${randomUUID()}.${fileExt}`
        const upload = await tryCatch(
            supabase.storage
                .from("partner-pictures")
                .upload(newPath, data.logo, { contentType: data.logo.type })
        )
        if (!upload.success) {
            captureActionError(upload.error)
            return { success: false, error: "Échec de l'upload du logo." }
        }
        logoPath = upload.value.path

        if (currentPartenaire.logoPath.length > 0) {
            await tryCatch(
                supabase.storage
                    .from("partner-pictures")
                    .remove([currentPartenaire.logoPath])
            )
        }
    }

    const updated = await tryCatch(
        db
            .update(partenaire)
            .set({
                name: data.name,
                description: data.description,
                logoPath
            })
            .where(eq(partenaire.id, data.id))
    )
    if (!updated.success) {
        captureActionError(updated.error)
        return {
            success: false,
            error: "Échec de la modification du partenaire."
        }
    }

    return { success: true }
}
