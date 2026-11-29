import { render } from "react-email"
import { isDevelopment } from "std-env"

import NewBagadAssoTicket from "@/../emails/bagadasso/new-ticket"
import NewBagadAssoTicketAck from "@/../emails/bagadasso/new-ticket-ack"
import {
    type BagadAssoFormData,
    BagadAssoFormSchema,
    BagadAssoEquipmentInputSchema
} from "@/components/public/bagadAsso/form-schema"
import {
    computeAvailability,
    fetchConflictingAllocations,
    lockEquipmentAvailability
} from "@/helpers/bagadAsso/availability"
import {
    ticketEquipmentInclude,
    type TicketWithEquipment
} from "@/helpers/bagadAsso/ticketEquipment"
import { verifyCaptcha } from "@/helpers/captcha/verify"
import prisma from "@/helpers/db"
import { sendEmail } from "@/helpers/email"
import { locationDisplayName } from "@/helpers/location"
import { captureActionError } from "@/lib/sentry"
import { tryCatch } from "@/lib/utils"

export type FormState =
    | { success: true }
    | {
          success: false
          error: string
          fieldErrors?: Partial<Record<keyof BagadAssoFormData, string[]>>
          /**
           * Set when the requested equipment is no longer available for the
           * requested dates. The client refreshes availability, adjusts the
           * selection and lets the user review and resubmit.
           */
          availabilityConflict?: true
      }

const AVAILABILITY_CONFLICT_ERROR =
    "La disponibilité du matériel a changé pour ces dates. Les quantités ont été ajustées : veuillez vérifier votre sélection puis renvoyer votre demande."
const UNVERIFIED_AVAILABILITY_ERROR =
    "Impossible de vérifier la disponibilité du matériel. Veuillez réessayer."
const INSERT_ERROR =
    "Le formulaire est incorrect. Veuillez recharger la page et réessayer."

/** Signals an insert failure inside the transaction (already captured). */
class TicketInsertError extends Error {
    constructor() {
        super("bagad-asso ticket insert failed")
    }
}

type SubmissionOutcome =
    | { ok: true; ticket: TicketWithEquipment }
    | { ok: false; state: FormState }

function availabilityConflictState(): FormState {
    return {
        success: false,
        error: AVAILABILITY_CONFLICT_ERROR,
        fieldErrors: {
            equipment: [
                "Un ou plusieurs matériels ne sont plus disponibles pour ces dates."
            ]
        },
        availabilityConflict: true
    }
}

export async function submitBagadAssoFormAction(
    data: BagadAssoFormData
): Promise<FormState> {
    // Validate the data using Zod schema
    const result = BagadAssoFormSchema.safeParse(data)

    if (!result.success) {
        // Extract field errors from Zod
        const fieldErrors: Partial<Record<keyof BagadAssoFormData, string[]>> =
            {}
        for (const issue of result.error.issues) {
            const field = issue.path[0] as keyof BagadAssoFormData
            if (!fieldErrors[field]) {
                fieldErrors[field] = []
            }
            fieldErrors[field].push(issue.message)
        }

        return {
            success: false,
            error: "Un ou plusieurs champs sont invalides.",
            fieldErrors
        }
    }

    const validatedData = result.data
    const equipmentInput = BagadAssoEquipmentInputSchema.safeParse(
        validatedData.equipment
    )
    if (!equipmentInput.success) {
        return {
            success: false,
            error: "La sélection de matériel est invalide.",
            fieldErrors: {
                equipment: ["La sélection de matériel est invalide."]
            }
        }
    }
    const requestedEquipment = equipmentInput.data
    const equipmentIds = requestedEquipment.map(({ id }) => id)

    // Verify CAPTCHA in production
    if (!isDevelopment) {
        if (!validatedData.captchaToken) {
            return { success: false, error: "Veuillez compléter le CAPTCHA." }
        }

        const isCaptchaValid = await verifyCaptcha(validatedData.captchaToken)
        if (!isCaptchaValid) {
            return {
                success: false,
                error: "La vérification CAPTCHA a échoué. Veuillez réessayer."
            }
        }
    }

    const period = {
        eventDate: validatedData.eventDate,
        eventEndDate: validatedData.eventEndDate
    }

    // Recheck availability and create the ticket in one serialized critical
    // section: the advisory lock is held until commit, so two concurrent
    // submissions can never both claim the same remaining units.
    const submission = await tryCatch(
        prisma.$transaction(async (tx): Promise<SubmissionOutcome> => {
            await lockEquipmentAvailability(tx)

            const stock = await tx.bagadAssoEquipment.findMany({
                where: {
                    id: { in: equipmentIds },
                    deletedAt: null,
                    quantity: { gt: 0 }
                },
                select: { id: true, quantity: true }
            })
            const stockById = new Map(
                stock.map((equipment) => [equipment.id, equipment.quantity])
            )
            if (stockById.size !== requestedEquipment.length) {
                return { ok: false, state: availabilityConflictState() }
            }

            const allocations = await fetchConflictingAllocations(tx, {
                period,
                equipmentIds
            })
            const availability = computeAvailability({
                stock,
                allocations,
                period
            })
            const conflicts = requestedEquipment.filter(
                ({ id, quantity }) => quantity > (availability.get(id) ?? 0)
            )
            if (conflicts.length > 0) {
                return { ok: false, state: availabilityConflictState() }
            }

            const ticket = await tryCatch(
                tx.bagadAssoTicket.create({
                    data: {
                        association: validatedData.associationName,
                        associationEmail: validatedData.associationEmail,
                        firstName: validatedData.referentFirstName,
                        lastName: validatedData.referentLastName,
                        position: validatedData.referentPosition,
                        phoneNumber: validatedData.referentPhone,
                        representativeEmail: validatedData.referentEmail,
                        eventName: validatedData.eventName,
                        eventType: validatedData.eventType,
                        eventDate: validatedData.eventDate,
                        eventEndDate: validatedData.eventEndDate,
                        eventAddr: validatedData.eventAddress,
                        estimatedParticipants: validatedData.eventParticipants,

                        equipments: {
                            create: requestedEquipment.map(
                                ({ id, quantity }) => ({
                                    equipment: {
                                        connect: { id, deletedAt: null }
                                    },
                                    requestedQuantity: quantity,
                                    allocatedQuantity: quantity,
                                    includedInContract: false
                                })
                            )
                        }
                    },
                    include: ticketEquipmentInclude
                })
            )
            if (!ticket.success) {
                captureActionError(ticket.error)
                // Throwing rolls the transaction back cleanly.
                throw new TicketInsertError()
            }
            return { ok: true, ticket: ticket.value }
        })
    )
    if (!submission.success) {
        if (submission.error instanceof TicketInsertError) {
            return { success: false, error: INSERT_ERROR }
        }
        captureActionError(submission.error)
        return { success: false, error: UNVERIFIED_AVAILABILITY_ERROR }
    }

    const outcome = submission.value
    if (!outcome.ok) return outcome.state
    const ticketRecord = outcome.ticket

    const equipments = ticketRecord.equipments.map((line) => ({
        name: line.equipment.name,
        quantity: line.requestedQuantity
    }))

    // Email is best-effort: the ticket has already been persisted.
    const notifications = await Promise.allSettled([
        (async (): ReturnType<typeof sendEmail> =>
            sendEmail({
                to: "evenement@fare-asso.fr",
                subject: `Nouveau ticket bagad'Asso #${ticketRecord.id}`,
                html: await render(
                    <NewBagadAssoTicket
                        data={{
                            ...ticketRecord,
                            eventAddr: locationDisplayName(
                                ticketRecord.eventAddr
                            )
                        }}
                    />
                )
            }))(),
        (async (): ReturnType<typeof sendEmail> =>
            sendEmail({
                to: [
                    ticketRecord.associationEmail,
                    ticketRecord.representativeEmail
                ],
                subject: `Votre demande Bagad'Asso #${ticketRecord.id}`,
                html: await render(
                    <NewBagadAssoTicketAck
                        data={{
                            ...ticketRecord,
                            eventAddr: locationDisplayName(
                                ticketRecord.eventAddr
                            ),
                            equipments
                        }}
                    />
                )
            }))()
    ])
    for (const notification of notifications) {
        if (notification.status === "rejected") {
            captureActionError(notification.reason)
        }
    }

    return { success: true }
}
