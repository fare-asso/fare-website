import { randomUUID } from "node:crypto"

import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { instance } from "@/db/schema/instance"
import { hasPermission } from "@/helpers/permissions"
import { createClient, getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import { EditInstanceSchema, type TEditInstance } from "@/schemas/instance"

export async function editInstanceAction(
    input: TEditInstance,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "edit:instance")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission de modifier des instances"
        }
    }

    const data = EditInstanceSchema(input)
    if (data instanceof type.errors) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        }
    }

    const supabase = createClient(context)

    const current = await tryCatch(
        db
            .select({ logoPaths: instance.logoPaths })
            .from(instance)
            .where(eq(instance.id, data.id))
            .limit(1)
    )
    if (!current.success) {
        captureActionError(current.error)
        return {
            success: false,
            error: "Échec de la récupération de l'instance."
        }
    }

    const currentInstance = current.value[0] ?? null
    if (currentInstance === null) {
        return { success: false, error: "Instance introuvable." }
    }

    // la colonne Drizzle est nullable là où Prisma la garantissait non
    // nulle : normaliser pour conserver le comportement historique
    const oldLogoPaths = currentInstance.logoPaths ?? []
    let logoPaths = oldLogoPaths
    let uploadedNew = false

    if (data.logos && data.logos.length > 0) {
        const uploads = await tryCatch(
            Promise.all(
                data.logos.map((file) => {
                    const fileExt = file.name.split(".").pop() ?? "bin"
                    const newPath = `${randomUUID()}.${fileExt}`
                    return supabase.storage
                        .from("instance-pictures")
                        .upload(newPath, file, { contentType: file.type })
                })
            )
        )
        if (!uploads.success) {
            captureActionError(uploads.error)
            return { success: false, error: "Échec de l'upload des logos." }
        }

        // tryCatch ne déballe pas un tableau de { data, error } : inspecter
        // chaque résultat et nettoyer les uploads réussis si l'un d'eux échoue.
        const succeeded = uploads.value
            .map((response) => response.data?.path)
            .filter((path): path is string => path !== undefined)
        if (
            uploads.value.some((response) => response.error || !response.data)
        ) {
            if (succeeded.length > 0) {
                const cleanup = await tryCatch(
                    supabase.storage.from("instance-pictures").remove(succeeded)
                )
                if (!cleanup.success)
                    captureActionError(
                        new Error("Echec du nettoyage des logos partiels", {
                            cause: cleanup.error
                        })
                    )
            }
            return { success: false, error: "Échec de l'upload des logos." }
        }

        logoPaths = succeeded
        uploadedNew = true
    }

    const updated = await tryCatch(
        db
            .update(instance)
            .set({
                name: data.name,
                contactEmail: data.contactEmail,
                description: data.description ?? null,
                logoPaths
            })
            .where(eq(instance.id, data.id))
    )
    if (!updated.success) {
        captureActionError(updated.error)
        // Nettoyer les nouveaux logos orphelins, conserver l'ancien set intact
        if (uploadedNew && logoPaths.length > 0) {
            const cleanup = await tryCatch(
                supabase.storage.from("instance-pictures").remove(logoPaths)
            )
            if (!cleanup.success)
                captureActionError(
                    new Error("Echec du nettoyage des nouveaux logos", {
                        cause: cleanup.error
                    })
                )
        }
        return {
            success: false,
            error: "Échec de la modification de l'instance."
        }
    }

    // Remplacement : supprimer l'ancien set uniquement après le succès du update
    if (uploadedNew && oldLogoPaths.length > 0) {
        const cleanup = await tryCatch(
            supabase.storage.from("instance-pictures").remove(oldLogoPaths)
        )
        if (!cleanup.success)
            captureActionError(
                new Error("Echec de la suppression des anciens logos", {
                    cause: cleanup.error
                })
            )
    }

    return { success: true }
}
