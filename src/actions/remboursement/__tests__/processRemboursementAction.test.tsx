import { beforeEach, describe, expect, it, vi } from "vitest"

import { imageFile } from "@/test/factories/files"
import { validRemboursementForm } from "@/test/factories/remboursement"
import {
    captchaModule,
    chain,
    dbModule,
    emailModule,
    reactEmailRenderModule,
    sentryModule,
    stdEnvModule,
    supabaseAstroModule
} from "@/test/mocks"

const stdenv = vi.hoisted(() => ({ isDevelopment: false }))
const h = vi.hoisted(() => ({
    upload: vi.fn(),
    remove: vi.fn(),
    insert: vi.fn(),
    values: vi.fn(),
    select: vi.fn(),
    sendEmail: vi.fn(),
    verifyCaptcha: vi.fn(),
    captureActionError: vi.fn()
}))
const from = vi.hoisted(() =>
    vi.fn(() => ({ upload: h.upload, remove: h.remove }))
)

vi.mock("std-env", () => stdEnvModule(stdenv))
vi.mock("@/helpers/supabase/astro", () =>
    supabaseAstroModule({
        storage: { from }
    })
)
vi.mock("@/db", () => dbModule({ insert: h.insert, select: h.select }))
vi.mock("@/helpers/email", () => emailModule(h.sendEmail))
vi.mock("@/helpers/captcha/verify", () => captchaModule(h.verifyCaptcha))
vi.mock("react-email", () => reactEmailRenderModule())
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { processRemboursement } from "../processRemboursementAction"

const uuid = "11111111-1111-1111-1111-111111111111"
const folder = `marie-durand-${uuid}`
// Math.random() = 0.0421 -> "0421" suffix; the YYMM prefix depends on the
// system clock, so expectations match on the pattern.
const fdrPattern = /^FDR-\d{4}-0421$/

beforeEach(() => {
    stdenv.isDevelopment = false
    h.verifyCaptcha.mockResolvedValue(true)
    h.upload.mockImplementation(async (path: string) => ({
        data: { path },
        error: null
    }))
    h.remove.mockResolvedValue({ data: null, error: null })
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain([{ id: 1 }]))
    h.select.mockImplementation(() => ({ from: () => chain([]) }))
    h.sendEmail.mockResolvedValue({ success: true })
    vi.spyOn(Math, "random").mockReturnValue(0.0421)
    vi.spyOn(crypto, "randomUUID").mockReturnValue(
        uuid as ReturnType<typeof crypto.randomUUID>
    )
})

describe("processRemboursement — validation & captcha", () => {
    it("rejects an invalid payload before any side effect", async () => {
        const res = await processRemboursement(
            validRemboursementForm({ email: "nope" })
        )
        expect(res.success).toBe(false)
        expect(h.upload).not.toHaveBeenCalled()
        expect(h.insert).not.toHaveBeenCalled()
        expect(h.sendEmail).not.toHaveBeenCalled()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })

    it("rejects a request without dépenses", async () => {
        const res = await processRemboursement(
            validRemboursementForm({ depenses: [] })
        )
        expect(res.success).toBe(false)
        expect(h.upload).not.toHaveBeenCalled()
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("rejects a voiture request without passenger proof (narrow-enforced)", async () => {
        const res = await processRemboursement(
            validRemboursementForm({
                type: "voiture",
                personnes: "",
                justificatifsPassagers: []
            })
        )
        expect(res.success).toBe(false)
        expect(h.upload).not.toHaveBeenCalled()
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("skips captcha verification in development", async () => {
        stdenv.isDevelopment = true
        const res = await processRemboursement(validRemboursementForm())
        expect(h.verifyCaptcha).not.toHaveBeenCalled()
        expect(res).toEqual({
            success: true,
            value: { numeroFDR: expect.stringMatching(fdrPattern) }
        })
    })

    it("fails when the captcha is invalid in non-dev", async () => {
        h.verifyCaptcha.mockResolvedValue(false)
        const res = await processRemboursement(validRemboursementForm())
        expect(res).toEqual({
            success: false,
            error: "La vérification du captcha a échoué. Veuillez réessayer."
        })
        expect(h.upload).not.toHaveBeenCalled()
        expect(h.insert).not.toHaveBeenCalled()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })
})

describe("processRemboursement — storage & database", () => {
    it("uploads RIB and files, generates an FDR number and persists the record", async () => {
        const res = await processRemboursement(
            validRemboursementForm({
                type: "voiture",
                personnes: "Marie Durand (BDE Rennes)",
                depenses: [
                    {
                        date: new Date("2026-11-20T12:00:00.000Z"),
                        objet: "Rennes → Paris",
                        montant: "79,50",
                        commentaire: "TGV Max"
                    },
                    {
                        date: new Date("2026-11-21T12:00:00.000Z"),
                        objet: "Paris → Rennes",
                        montant: "79",
                        commentaire: ""
                    }
                ],
                piecesMetroBus: [imageFile("ticket.png")],
                justificatifsPassagers: [imageFile("groupe.png")]
            })
        )
        expect(res).toEqual({
            success: true,
            value: { numeroFDR: expect.stringMatching(fdrPattern) }
        })
        expect(from).toHaveBeenCalledWith("remboursement")
        expect(h.values).toHaveBeenCalledWith({
            numeroFDR: expect.stringMatching(fdrPattern),
            demandeur: "adminFARE",
            association: "BDE Rennes",
            prenom: "Marie",
            nom: "Durand",
            email: "marie.durand@fare-asso.fr",
            telephone: "0612345678",
            adresse: "12 rue des Lilas",
            ville: "Rennes",
            codePostal: "35000",
            virementOrdre: "Marie Durand",
            type: "voiture",
            personnes: "Marie Durand (BDE Rennes)",
            depenses: [
                {
                    date: "2026-11-20",
                    objet: "Rennes → Paris",
                    montant: 79.5,
                    commentaire: "TGV Max"
                },
                {
                    date: "2026-11-21",
                    objet: "Paris → Rennes",
                    montant: 79,
                    commentaire: null
                }
            ],
            folderPath: folder,
            ribPath: `${folder}/rib.pdf`,
            justificatifsPaths: [`${folder}/justificatif-1.pdf`],
            piecesMetroBusPaths: [`${folder}/metro-bus-1.png`],
            justificatifsPassagersPaths: [`${folder}/passagers-1.png`]
        })
    })

    it("cleans up already uploaded files when a later upload fails", async () => {
        h.upload.mockImplementation(async (path: string) =>
            path.endsWith("passagers-1.png")
                ? { data: null, error: { message: "boom" } }
                : { data: { path }, error: null }
        )
        const res = await processRemboursement(
            validRemboursementForm({
                type: "voiture",
                personnes: "Marie Durand (BDE Rennes)",
                piecesMetroBus: [imageFile("ticket.png")],
                justificatifsPassagers: [imageFile("groupe.png")]
            })
        )
        expect(res).toEqual({
            success: false,
            error: "Échec de l'envoi des fichiers. Veuillez réessayer plus tard."
        })
        expect(h.remove).toHaveBeenCalledWith([
            `${folder}/rib.pdf`,
            `${folder}/justificatif-1.pdf`,
            `${folder}/metro-bus-1.png`
        ])
        expect(h.insert).not.toHaveBeenCalled()
        expect(h.sendEmail).not.toHaveBeenCalled()
    })

    it("cleans up uploaded files and captures when the db insert throws", async () => {
        h.values.mockImplementationOnce(() => {
            const c = chain([])
            c.returning.mockReturnValueOnce(
                Promise.reject(new Error("db down"))
            )
            return c
        })
        const res = await processRemboursement(validRemboursementForm())
        expect(res).toEqual({
            success: false,
            error: "Échec de l'enregistrement de la demande. Veuillez réessayer."
        })
        expect(h.remove).toHaveBeenCalledWith([
            `${folder}/rib.pdf`,
            `${folder}/justificatif-1.pdf`
        ])
        expect(h.captureActionError).toHaveBeenCalledOnce()
        expect(h.sendEmail).not.toHaveBeenCalled()
    })
})

describe("processRemboursement — emails", () => {
    it("sends the notification email with the FDR number to trésorerie and acks the requester", async () => {
        const res = await processRemboursement(validRemboursementForm())

        expect(res).toEqual({
            success: true,
            value: { numeroFDR: expect.stringMatching(fdrPattern) }
        })
        expect(h.verifyCaptcha).toHaveBeenCalledWith("token-123")
        expect(h.sendEmail).toHaveBeenCalledTimes(2)

        const internal = h.sendEmail.mock.calls[0][0]
        const ack = h.sendEmail.mock.calls[1][0]
        expect(internal.to).toBe("tresorerie@fare-asso.fr")
        expect(internal.replyTo).toBe("marie.durand@fare-asso.fr")
        expect(internal.subject).toMatch(
            /^Demande de remboursement FDR-\d{4}-0421 — Marie Durand$/
        )
        expect(internal.attachments).toBeUndefined()
        expect(ack.to).toBe("marie.durand@fare-asso.fr")
        expect(ack.subject).toMatch(
            /^Votre demande de remboursement FDR-\d{4}-0421 a bien été reçue$/
        )
    })

    it("clears association when the requester is Bureau Territorial", async () => {
        const res = await processRemboursement(
            validRemboursementForm({ demandeur: "bureauTerritorial" })
        )
        expect(res).toEqual({
            success: true,
            value: { numeroFDR: expect.stringMatching(fdrPattern) }
        })
        expect(h.values).toHaveBeenCalledWith(
            expect.objectContaining({
                demandeur: "bureauTerritorial",
                association: null
            })
        )
    })

    it("still succeeds when sending emails fails (already persisted in db)", async () => {
        h.sendEmail.mockResolvedValue({ success: false })
        const res = await processRemboursement(validRemboursementForm())
        expect(res).toEqual({
            success: true,
            value: { numeroFDR: expect.stringMatching(fdrPattern) }
        })
        expect(h.insert).toHaveBeenCalledOnce()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })
})
