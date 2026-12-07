import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { format } from "date-fns"
import { createRequestLogger } from "evlog"
import { render } from "react-email"
import { isDevelopment } from "std-env"

import { RemboursementTemplate } from "@/../emails/remboursement"
import { RemboursementAck } from "@/../emails/remboursement-acknowledgement"
import { db } from "@/db"
import { remboursement } from "@/db/schema/remboursement"
import type { RemboursementDepense } from "@/db/schema/remboursement"
import { verifyCaptcha } from "@/helpers/captcha/verify"
import { sendEmail } from "@/helpers/email"
import { generateNumeroFDR } from "@/helpers/remboursement/fdrNumber"
import { sanitizeString } from "@/helpers/string"
import { createAdminClient } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"
import {
    RemboursementFormSchema,
    type TRemboursementForm
} from "@/schemas/remboursement"

const BUCKET = "remboursement"
const TRESORERIE_EMAIL = "tresorerie@fare-asso.fr"

const extensionByMime: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "application/pdf": "pdf"
}

/** "79,50" -> 79.5, rounded to cents to keep JSON sums exact. */
const parseMontant = (raw: string): number => {
    const montant = Number(raw.trim().replace(",", "."))
    return Math.round(montant * 100) / 100
}

const toStoredDepenses = (
    depenses: TRemboursementForm["depenses"]
): RemboursementDepense[] =>
    depenses.map((row) => ({
        date: format(row.date, "yyyy-MM-dd"),
        objet: row.objet.trim(),
        montant: parseMontant(row.montant),
        commentaire: row.commentaire?.trim() || null
    }))

export async function processRemboursement(
    data: TRemboursementForm,
    context?: ActionAPIContext
): Promise<ActionResult<{ numeroFDR: string }>> {
    const log = context?.locals.log ?? createRequestLogger()
    const parsed = RemboursementFormSchema(data)

    if (parsed instanceof type.errors) {
        log.set({
            failureReason: "validation",
            validationError: parsed.summary
        })
        return { success: false, error: parsed.summary }
    }

    log.set({
        demandeur: parsed.demandeur,
        type: parsed.type,
        depensesCount: parsed.depenses.length,
        justificatifsCount: parsed.justificatifs.length,
        piecesMetroBusCount: parsed.piecesMetroBus?.length ?? 0,
        justificatifsPassagersCount: parsed.justificatifsPassagers?.length ?? 0
    })

    if (!isDevelopment) {
        const isCaptchaValid = await verifyCaptcha(parsed.captchaToken)
        if (!isCaptchaValid) {
            log.set({ failureReason: "captcha" })
            return {
                success: false,
                error: "La vérification du captcha a échoué. Veuillez réessayer."
            }
        }
    }

    const folder = `${sanitizeString(`${parsed.prenom}-${parsed.nom}`)}-${crypto.randomUUID()}`
    log.set({ folder })
    const supabase = createAdminClient()
    const uploaded: string[] = []

    const cleanup = async (): Promise<void> => {
        if (uploaded.length > 0) {
            const { error: removeError } = await supabase.storage
                .from(BUCKET)
                .remove(uploaded)
            if (removeError) {
                log.set({ cleanupError: removeError.message })
            }
        }
    }

    const uploadFile = async (
        name: string,
        file: File
    ): Promise<string | null> => {
        const ext = extensionByMime[file.type]
        if (!ext) {
            log.set({
                failureReason: "unsupported_mime",
                fileName: name,
                mimeType: file.type
            })
            return null
        }
        const path = `${folder}/${name}.${ext}`
        const { data: result, error } = await supabase.storage
            .from(BUCKET)
            .upload(path, file)
        if (error || !result) {
            log.set({
                failureReason: "storage_upload",
                bucket: BUCKET,
                uploadPath: path,
                storageError: error?.message ?? "No upload result"
            })
            if (error) {
                log.error(
                    error instanceof Error ? error : new Error(String(error))
                )
            }
            return null
        }
        uploaded.push(result.path)
        return result.path
    }

    const uploadGroup = async (
        prefix: string,
        files: File[] = []
    ): Promise<string[] | null> => {
        const results = await Promise.all(
            files.map((file, i) => uploadFile(`${prefix}-${i + 1}`, file))
        )
        if (results.some((path) => !path)) return null
        return results.filter((path): path is string => !!path)
    }

    const hasMetroBus = parsed.type === "train" || parsed.type === "voiture"

    const ribPath = await uploadFile("rib", parsed.rib)
    const justificatifsPaths = ribPath
        ? await uploadGroup("justificatif", parsed.justificatifs)
        : null
    const piecesMetroBusPaths = justificatifsPaths
        ? await uploadGroup(
              "metro-bus",
              hasMetroBus ? parsed.piecesMetroBus : []
          )
        : null
    const justificatifsPassagersPaths = piecesMetroBusPaths
        ? await uploadGroup(
              "passagers",
              parsed.type === "voiture" ? parsed.justificatifsPassagers : []
          )
        : null

    if (
        !ribPath ||
        !justificatifsPaths ||
        !piecesMetroBusPaths ||
        !justificatifsPassagersPaths
    ) {
        await cleanup()
        return {
            success: false,
            error: "Échec de l'envoi des fichiers. Veuillez réessayer plus tard."
        }
    }

    const association =
        parsed.demandeur === "adminFARE" ? (parsed.association ?? null) : null

    const numeroFDR = await generateNumeroFDR()
    log.set({ numeroFDR })

    const created = await tryCatch(
        db
            .insert(remboursement)
            .values({
                numeroFDR,
                demandeur: parsed.demandeur,
                association,
                prenom: parsed.prenom,
                nom: parsed.nom,
                email: parsed.email,
                telephone: parsed.telephone,
                adresse: parsed.adresse.trim(),
                ville: parsed.ville.trim(),
                codePostal: parsed.codePostal.trim(),
                virementOrdre: parsed.virementOrdre.trim(),
                type: parsed.type,
                personnes:
                    parsed.type === "voiture"
                        ? (parsed.personnes ?? null)
                        : null,
                depenses: toStoredDepenses(parsed.depenses),
                folderPath: folder,
                ribPath,
                justificatifsPaths,
                piecesMetroBusPaths,
                justificatifsPassagersPaths
            })
            .returning()
    )
    if (!created.success) {
        log.set({
            failureReason: "db_create",
            dbError:
                created.error instanceof Error
                    ? created.error.message
                    : String(created.error)
        })
        log.error(
            created.error instanceof Error
                ? created.error
                : new Error(String(created.error))
        )
        captureActionError(created.error)
        await cleanup()
        return {
            success: false,
            error: "Échec de l'enregistrement de la demande. Veuillez réessayer."
        }
    }

    const [createdRecord] = created.value

    log.set({ remboursementId: createdRecord?.id })

    // Emails are best-effort: the request has already been persisted.
    const internalEmail = await sendEmail({
        to: TRESORERIE_EMAIL,
        replyTo: parsed.email,
        subject: `Demande de remboursement ${numeroFDR} — ${parsed.prenom} ${parsed.nom}`,
        html: await render(
            <RemboursementTemplate
                numeroFDR={numeroFDR}
                prenom={parsed.prenom}
                nom={parsed.nom}
                email={parsed.email}
                demandeur={parsed.demandeur}
                association={association ?? undefined}
                type={parsed.type}
            />
        )
    })

    const ackEmail = await sendEmail({
        to: parsed.email,
        replyTo: TRESORERIE_EMAIL,
        subject: `Votre demande de remboursement ${numeroFDR} a bien été reçue`,
        html: await render(
            <RemboursementAck
                prenom={parsed.prenom}
                type={parsed.type}
                numeroFDR={numeroFDR}
            />
        )
    })

    log.set({
        internalEmailSent: internalEmail.success,
        ackEmailSent: ackEmail.success
    })

    return { success: true, value: { numeroFDR } }
}
