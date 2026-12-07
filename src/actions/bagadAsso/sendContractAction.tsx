import { type } from "arktype"
import type { ActionAPIContext } from "astro:actions"
import { and, eq, inArray, isNull } from "drizzle-orm"
import { render } from "react-email"

import BagadAssoContractEmail from "@/../emails/bagadasso/contract"
import { db, type DbTx } from "@/db"
import { bagadAssoTicket } from "@/db/schema/bagadAssoTicket"
import { bagadAssoTicketEquipment } from "@/db/schema/bagadAssoTicketEquipment"
import {
    generateContractPdf,
    type ContractEquipment
} from "@/helpers/bagadAsso/generateContractPdf"
import { ticketEquipmentInclude } from "@/helpers/bagadAsso/ticketEquipment"
import { sendEmail } from "@/helpers/email"
import { hasPermission } from "@/helpers/permissions"
import { getUserWithPermissions } from "@/helpers/supabase/astro"
import type { ActionResult } from "@/lib/action"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

const SendContractSchema = type({
    ticketId: "0 < number.integer <= 2147483647",
    equipmentIds: type("0 < number.integer <= 2147483647").array(),
    "includeCommunication?": "boolean",
    "additionalParagraph?": "string"
})

export async function sendContractAction(
    input: typeof SendContractSchema.infer,
    context?: ActionAPIContext
): Promise<ActionResult> {
    const user = await getUserWithPermissions(context)
    if (!user) return { success: false, error: "Authentification requise" }
    if (!hasPermission(user, "edit:bagad-ticket")) {
        return {
            success: false,
            error: "Vous n'avez pas la permission d'effectuer cette opération"
        }
    }

    const data = SendContractSchema(input)
    if (
        data instanceof type.errors ||
        data.equipmentIds.length === 0 ||
        new Set(data.equipmentIds).size !== data.equipmentIds.length
    ) {
        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        }
    }

    const found = await tryCatch(() =>
        db.query.bagadAssoTicket.findFirst({
            where: { id: data.ticketId },
            with: ticketEquipmentInclude
        })
    )
    if (!found.success) {
        captureActionError(found.error)
        return { success: false, error: "Echec de la récupération du ticket" }
    }
    const ticket = found.value ?? null
    if (!ticket || ticket.deleted || ticket.validated) {
        return {
            success: false,
            error: "Ce ticket ne peut pas recevoir de contrat"
        }
    }

    const equipmentById = new Map(
        ticket.equipments.map((line) => [line.equipmentId, line])
    )
    const equipments: ContractEquipment[] = data.equipmentIds.flatMap((id) => {
        const line = equipmentById.get(id)
        return line && !line.equipment.deletedAt && line.allocatedQuantity > 0
            ? [
                  {
                      id,
                      name: line.equipment.name,
                      deposit: line.equipment.deposit,
                      quantity: line.allocatedQuantity
                  }
              ]
            : []
    })
    if (equipments.length !== data.equipmentIds.length) {
        return { success: false, error: "Matériel sélectionné invalide" }
    }

    const includeCommunication = data.includeCommunication ?? true
    const pdf = await tryCatch(() =>
        generateContractPdf(ticket, equipments, { includeCommunication })
    )
    if (!pdf.success) {
        captureActionError(pdf.error)
        return {
            success: false,
            error: "Echec de la génération du contrat PDF"
        }
    }

    // send email
    const email = await sendEmail({
        to: ticket.associationEmail,
        cc: [
            ticket.representativeEmail,
            "Évènements FARE <evenements@fare-asso.fr>"
        ],
        replyTo: "Évènements FARE <evenements@fare-asso.fr>",
        subject: `[FARE] Contrat Bagad'Asso ${ticket.association} #${ticket.id}`,
        html: await render(
            <BagadAssoContractEmail
                data={{
                    eventDate: ticket.eventDate,
                    eventEndDate: ticket.eventEndDate,
                    id: ticket.id,
                    includeCommunication,
                    additionalParagraph: data.additionalParagraph
                }}
            />
        ),
        attachments: [
            {
                filename: `[FARE] Contrat Bagad'Asso #${ticket.id}.pdf`,
                content: pdf.value,
                contentType: "application/pdf"
            }
        ]
    })

    if (!email.success) {
        return { success: false, error: "Echec de l'envoi du contrat" }
    }

    const saved = await tryCatch(() =>
        db.transaction(async (tx: DbTx): Promise<ActionResult> => {
            const claim = await tx
                .update(bagadAssoTicket)
                .set({
                    validated: new Date(),
                    equipmentRevision: ticket.equipmentRevision + 1
                })
                .where(
                    and(
                        eq(bagadAssoTicket.id, ticket.id),
                        isNull(bagadAssoTicket.deleted),
                        isNull(bagadAssoTicket.validated),
                        eq(
                            bagadAssoTicket.equipmentRevision,
                            ticket.equipmentRevision
                        )
                    )
                )
                .returning({ id: bagadAssoTicket.id })
            if (claim.length !== 1) {
                return {
                    success: false,
                    error: "Le contrat a été envoyé, mais le ticket a été modifié entre-temps. Vérifiez les informations avant un nouvel envoi."
                }
            }
            await tx
                .update(bagadAssoTicketEquipment)
                .set({ includedInContract: false })
                .where(eq(bagadAssoTicketEquipment.ticketId, ticket.id))
            const selected = await tx
                .update(bagadAssoTicketEquipment)
                .set({ includedInContract: true })
                .where(
                    and(
                        eq(bagadAssoTicketEquipment.ticketId, ticket.id),
                        inArray(
                            bagadAssoTicketEquipment.equipmentId,
                            data.equipmentIds
                        )
                    )
                )
                .returning({
                    id: bagadAssoTicketEquipment.equipmentId
                })
            if (selected.length !== data.equipmentIds.length) {
                throw new Error(
                    "Contract equipment changed during finalization"
                )
            }
            return { success: true }
        })
    )
    if (!saved.success) {
        captureActionError(saved.error)
        return {
            success: false,
            error: "Le contrat a été envoyé, mais le ticket n'a pas pu être mis à jour."
        }
    }

    return saved.value
}
