import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"

import { db } from "@/db"
import { adhesion } from "@/db/schema/adhesion"
import { generateAdhesionPdfFromRecord } from "@/helpers/adhesion/generatePdf"
import { hasPermission } from "@/helpers/permissions"
import { sanitizeString } from "@/helpers/string"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export async function downloadAdhesionPdfAction(
    adhesionId: number,
    context?: ActionAPIContext
): Promise<
    | { success: true; pdfData: string; filename: string }
    | { success: false; error: string }
> {
    // Auth and permission verifications
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "access:adhesions")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const adhesionResult = await tryCatch(
        db.select().from(adhesion).where(eq(adhesion.id, adhesionId)).limit(1)
    )
    if (!adhesionResult.success) {
        captureActionError(adhesionResult.error)
        return { success: false, error: "Erreur lors de la génération du PDF" }
    }
    const [adhesionRecord] = adhesionResult.value

    if (!adhesionRecord) {
        return { success: false, error: "Demande d'adhésion introuvable" }
    }

    const pdfResult = await tryCatch(
        generateAdhesionPdfFromRecord(adhesionRecord)
    )
    if (!pdfResult.success) {
        captureActionError(pdfResult.error)
        return { success: false, error: "Erreur lors de la génération du PDF" }
    }
    const slug =
        sanitizeString(adhesionRecord.sigle) || `adhesion-${adhesionRecord.id}`

    return {
        success: true,
        pdfData: Buffer.from(pdfResult.value).toString("base64"),
        filename: `formulaire-adhesion-${slug}.pdf`
    }
}
