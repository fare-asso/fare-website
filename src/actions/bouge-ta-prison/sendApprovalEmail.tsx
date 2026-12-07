import type { ActionAPIContext } from "astro:actions"
import { eq } from "drizzle-orm"
import { render } from "react-email"

import { db } from "@/db"
import { btpTutorApplication } from "@/db/schema/btpTutorApplication"
import { sendEmail } from "@/helpers/email"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

import BtpApplicationAck from "../../../emails/btp-application-aknowledgement"

export async function sendApprovalEmail(
    id: number,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) {
        return { success: false, error: "Authentification requise" }
    }
    if (!hasPermission(user, "access:btp")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const applicationQuery = await tryCatch(
        db
            .select()
            .from(btpTutorApplication)
            .where(eq(btpTutorApplication.id, id))
            .limit(1)
    )
    if (!applicationQuery.success) {
        captureActionError(applicationQuery.error)
        return { success: false, error: "Candidature introuvable" }
    }
    const application = applicationQuery.value[0] ?? null
    if (!application) {
        return { success: false, error: "Candidature introuvable" }
    }

    const email = await sendEmail({
        to: application.email,
        subject: "Bouge Ta Prison - Informations sur votre candidature",
        html: await render(
            <BtpApplicationAck
                firstName={application.firstName}
                lastName={application.lastName}
                email={application.email}
            />
        )
    })

    if (!email.success) {
        return {
            success: false,
            error: "L'email n'a pas pu être envoyé. Veuillez réessayer plus tard."
        }
    }

    const updated = await tryCatch(
        db
            .update(btpTutorApplication)
            .set({ approved: true })
            .where(eq(btpTutorApplication.id, id))
    )
    if (!updated.success) {
        captureActionError(updated.error)
        return {
            success: false,
            error: "Echec de la mise à jour de la candidature"
        }
    }

    return { success: true }
}
