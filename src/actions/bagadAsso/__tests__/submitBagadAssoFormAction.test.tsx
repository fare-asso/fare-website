import type { ReactElement } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import {
    bagadAssoEquipmentRecord,
    bagadAssoTicketWithEquipmentsRecord,
    validBagadAssoForm
} from "@/test/factories/bagadAsso"
import {
    captchaModule,
    chain,
    dbModule,
    emailModule,
    sentryModule,
    stdEnvModule
} from "@/test/mocks"

const stdenv = vi.hoisted(() => ({ isDevelopment: false }))
const h = vi.hoisted(() => ({
    insertTicket: vi.fn(),
    insertLines: vi.fn(),
    findStock: vi.fn(),
    findAllocations: vi.fn(),
    lock: vi.fn(),

    sendEmail: vi.fn(),
    render: vi.fn(
        async (
            _node: ReactElement<{
                data: { equipments: { name: string; quantity: number }[] }
            }>
        ) => "<html></html>"
    ),
    verifyCaptcha: vi.fn(),
    captureActionError: vi.fn()
}))

// The stock read goes `from().where()` while the conflicting-allocation join
// goes `from().innerJoin().where()`; the ticket insert gets an object while
// the lines insert gets an array.
const tx = vi.hoisted(() => ({
    execute: h.lock,
    select: vi.fn(() => ({
        from: () => ({
            innerJoin: () => ({
                where: () => Promise.resolve(h.findAllocations())
            }),
            where: () => Promise.resolve(h.findStock())
        })
    })),
    insert: vi.fn(() => ({
        values: (payload: unknown) =>
            Array.isArray(payload)
                ? h.insertLines(payload)
                : h.insertTicket(payload)
    }))
}))

vi.mock("std-env", () => stdEnvModule(stdenv))
vi.mock("@/helpers/captcha/verify", () => captchaModule(h.verifyCaptcha))
vi.mock("@/db", () =>
    dbModule({
        transaction: vi.fn((run: (client: typeof tx) => Promise<unknown>) =>
            run(tx)
        )
    })
)
vi.mock("@/helpers/email", () => emailModule(h.sendEmail))
vi.mock("react-email", () => ({ render: h.render }))
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { submitBagadAssoFormAction } from "../submitBagadAssoFormAction"

beforeEach(() => {
    stdenv.isDevelopment = false
    h.verifyCaptcha.mockResolvedValue(true)
    h.insertTicket.mockImplementation(() =>
        chain([bagadAssoTicketWithEquipmentsRecord()])
    )
    h.insertLines.mockImplementation(() => chain({}))
    h.findStock.mockResolvedValue([bagadAssoEquipmentRecord({ quantity: 2 })])
    h.findAllocations.mockResolvedValue([])
    h.lock.mockResolvedValue(undefined)
    h.render.mockResolvedValue("<html></html>")
    h.sendEmail.mockResolvedValue({ success: true })
})

describe("submitBagadAssoFormAction", () => {
    it("rejects an invalid payload before any side effect", async () => {
        const res = await submitBagadAssoFormAction(
            validBagadAssoForm({ associationEmail: "nope" })
        )
        if (res.success) throw new Error("expected failure")
        expect(res.error).toBe("Un ou plusieurs champs sont invalides.")
        expect(res.fieldErrors?.associationEmail).toBeDefined()
        expect(h.insertTicket).not.toHaveBeenCalled()
    })

    it.each([
        "not-json",
        '[{"id":1,"quantity":0}]',
        '[{"id":2147483648,"quantity":1}]',
        '[{"id":1,"quantity":2},{"id":1,"quantity":3}]'
    ])(
        "rejects invalid equipment before captcha and persistence: %s",
        async (equipment) => {
            const result = await submitBagadAssoFormAction(
                validBagadAssoForm({ equipment })
            )
            expect(result.success).toBe(false)
            if (!result.success)
                expect(result.fieldErrors?.equipment).toBeDefined()
            expect(h.verifyCaptcha).not.toHaveBeenCalled()
            expect(h.insertTicket).not.toHaveBeenCalled()
            expect(h.captureActionError).not.toHaveBeenCalled()
        }
    )

    it("rejects a missing production captcha before persistence", async () => {
        const result = await submitBagadAssoFormAction(
            validBagadAssoForm({ captchaToken: "" })
        )
        expect(result.success).toBe(false)
        expect(h.lock).not.toHaveBeenCalled()
        expect(h.insertTicket).not.toHaveBeenCalled()
    })

    it("skips captcha verification in development", async () => {
        stdenv.isDevelopment = true
        const res = await submitBagadAssoFormAction(
            validBagadAssoForm({ captchaToken: "" })
        )
        expect(h.verifyCaptcha).not.toHaveBeenCalled()
        expect(res).toEqual({ success: true })
    })

    it("flags missing or exhausted equipment as an availability conflict without saving", async () => {
        h.findStock.mockResolvedValueOnce([])
        const res = await submitBagadAssoFormAction(validBagadAssoForm())
        expect(res).toMatchObject({
            success: false,
            availabilityConflict: true
        })
        expect(h.insertTicket).not.toHaveBeenCalled()

        h.findStock.mockResolvedValueOnce([
            bagadAssoEquipmentRecord({ quantity: 1 })
        ])
        expect(
            await submitBagadAssoFormAction(validBagadAssoForm())
        ).toMatchObject({
            success: false,
            availabilityConflict: true
        })
        expect(h.insertTicket).not.toHaveBeenCalled()
    })

    it("flags allocations conflicting with the requested period without saving", async () => {
        h.findAllocations.mockResolvedValueOnce([
            {
                ticketId: 7,
                equipmentId: 1,
                allocatedQuantity: 1,
                includedInContract: false,
                eventDate: new Date("2026-09-01T00:00:00.000Z"),
                eventEndDate: new Date("2026-09-02T00:00:00.000Z"),
                deleted: null,
                validated: null
            }
        ])
        const res = await submitBagadAssoFormAction(validBagadAssoForm())
        expect(res).toMatchObject({
            success: false,
            availabilityConflict: true
        })
        if (!res.success) {
            expect(res.error).toContain("disponibilité")
            expect(res.fieldErrors?.equipment).toBeDefined()
        }
        expect(h.insertTicket).not.toHaveBeenCalled()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })

    it("accepts a submission when the only overlap is an end→start handoff", async () => {
        h.findAllocations.mockResolvedValueOnce([
            {
                ticketId: 7,
                equipmentId: 1,
                allocatedQuantity: 2,
                includedInContract: false,
                eventDate: new Date("2026-08-30T00:00:00.000Z"),
                eventEndDate: new Date("2026-09-01T00:00:00.000Z"),
                deleted: null,
                validated: null
            }
        ])
        const res = await submitBagadAssoFormAction(validBagadAssoForm())
        expect(res).toEqual({ success: true })
        expect(h.insertTicket).toHaveBeenCalledOnce()
    })

    it("serializes the availability check and insert under the advisory lock", async () => {
        await submitBagadAssoFormAction(validBagadAssoForm())
        expect(h.lock).toHaveBeenCalledOnce()
        expect(h.lock.mock.invocationCallOrder[0]).toBeLessThan(
            h.findStock.mock.invocationCallOrder[0]
        )
        expect(h.findStock.mock.invocationCallOrder[0]).toBeLessThan(
            h.findAllocations.mock.invocationCallOrder[0]
        )
        expect(h.findAllocations.mock.invocationCallOrder[0]).toBeLessThan(
            h.insertTicket.mock.invocationCallOrder[0]
        )
    })

    it("captures availability lookup failures without saving", async () => {
        h.findStock.mockRejectedValueOnce(new Error("db down"))
        expect(await submitBagadAssoFormAction(validBagadAssoForm())).toEqual({
            success: false,
            error: "Impossible de vérifier la disponibilité du matériel. Veuillez réessayer."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.insertTicket).not.toHaveBeenCalled()
    })

    it("fails when the captcha is invalid", async () => {
        h.verifyCaptcha.mockResolvedValue(false)
        const res = await submitBagadAssoFormAction(validBagadAssoForm())
        expect(res).toEqual({
            success: false,
            error: "La vérification CAPTCHA a échoué. Veuillez réessayer."
        })
        expect(h.insertTicket).not.toHaveBeenCalled()
    })

    it("captures and fails when the db insert throws", async () => {
        h.insertTicket.mockImplementationOnce(() =>
            chain(Promise.reject(new Error("db down")))
        )
        const res = await submitBagadAssoFormAction(validBagadAssoForm())
        expect(res).toEqual({
            success: false,
            error: "Le formulaire est incorrect. Veuillez recharger la page et réessayer."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.sendEmail).not.toHaveBeenCalled()
    })

    it("still succeeds when the notification emails fail (handled inside sendEmail)", async () => {
        h.sendEmail.mockResolvedValue({ success: false })
        const res = await submitBagadAssoFormAction(validBagadAssoForm())
        expect(res).toEqual({ success: true })
        expect(h.insertTicket).toHaveBeenCalledOnce()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })

    it("still succeeds and attempts the other email when rendering fails", async () => {
        h.render.mockRejectedValueOnce(new Error("render failed"))
        const res = await submitBagadAssoFormAction(validBagadAssoForm())
        expect(res).toEqual({ success: true })
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.sendEmail).toHaveBeenCalledTimes(1)
        expect(h.render).toHaveBeenCalledTimes(2)
    })

    it("persists and notifies both the team and the association on the happy path", async () => {
        const res = await submitBagadAssoFormAction(validBagadAssoForm())
        expect(res).toEqual({ success: true })
        expect(h.insertTicket).toHaveBeenCalledWith({
            association: "Asso Test",
            associationEmail: "asso@example.com",
            firstName: "Lea",
            lastName: "Martin",
            position: "Presidente",
            phoneNumber: "0612345678",
            representativeEmail: "lea@example.com",
            eventName: "Gala annuel",
            eventType: "Soirée",
            eventAddr: "1 rue de la Paix, 35000 Rennes",
            estimatedParticipants: 120,
            eventDate: new Date("2026-09-01T00:00:00Z"),
            eventEndDate: new Date("2026-09-02T00:00:00Z")
        })
        expect(h.insertLines).toHaveBeenCalledWith([
            {
                ticketId: 1,
                equipmentId: 1,
                requestedQuantity: 2,
                allocatedQuantity: 2,
                includedInContract: false
            }
        ])

        expect(h.sendEmail).toHaveBeenCalledTimes(2)
        expect(h.sendEmail).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({
                to: "evenement@fare-asso.fr",
                subject: "Nouveau ticket bagad'Asso #1"
            })
        )
        expect(h.sendEmail).toHaveBeenNthCalledWith(
            2,
            expect.objectContaining({
                to: ["asso@example.com", "lea@example.com"],
                subject: "Votre demande Bagad'Asso #1"
            })
        )
    })

    it("creates multiple requested lines in one atomic insert", async () => {
        h.findStock.mockResolvedValueOnce([
            bagadAssoEquipmentRecord({ id: 7, quantity: 3 }),
            bagadAssoEquipmentRecord({ id: 2, quantity: 1 })
        ])
        await submitBagadAssoFormAction(
            validBagadAssoForm({
                equipment: '[{"id":7,"quantity":3},{"id":2,"quantity":1}]'
            })
        )
        expect(h.insertTicket).toHaveBeenCalledOnce()
        expect(h.insertLines).toHaveBeenCalledWith([
            {
                ticketId: 1,
                equipmentId: 7,
                requestedQuantity: 3,
                allocatedQuantity: 3,
                includedInContract: false
            },
            {
                ticketId: 1,
                equipmentId: 2,
                requestedQuantity: 1,
                allocatedQuantity: 1,
                includedInContract: false
            }
        ])
    })

    it("uses relational names and requested quantities for the acknowledgement email", async () => {
        await submitBagadAssoFormAction(validBagadAssoForm())
        expect(h.render.mock.calls[1]?.[0]?.props.data.equipments).toEqual([
            { name: "Barnum", quantity: 2 }
        ])
    })
})
