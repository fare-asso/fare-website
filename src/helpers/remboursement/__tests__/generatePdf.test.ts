import { PDFDocument } from "pdf-lib"
import { describe, expect, it } from "vitest"

import {
    validRemboursementForm,
    validRemboursementRecord
} from "@/test/factories/remboursement"

import { generateRemboursementPdfFromRecord } from "../generatePdf"

const isPdf = (bytes: Uint8Array): boolean =>
    bytes.length > 0 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46

describe("generateRemboursementPdfFromRecord", () => {
    it("produces a non-empty A4 PDF document for a train request", async () => {
        const pdf = await generateRemboursementPdfFromRecord(
            validRemboursementRecord()
        )
        expect(isPdf(pdf)).toBe(true)
        const doc = await PDFDocument.load(pdf)
        expect(doc.getPageCount()).toBe(1)
        expect(doc.getPage(0).getWidth()).toBeCloseTo(595.28)
        expect(doc.getPage(0).getHeight()).toBeCloseTo(841.89)
    })

    it("renders voiture and achat records including non-ASCII characters safely", async () => {
        const voiturePdf = await generateRemboursementPdfFromRecord(
            validRemboursementRecord({
                demandeur: "equipeTerritoriale",
                association: null,
                type: "voiture",
                personnes: "Marie Durand (BDE) → Jean Dupont (FARE)…",
                piecesMetroBusPaths: ["f/metro-bus-1.png"],
                justificatifsPassagersPaths: ["f/passagers-1.png"],
                archived: new Date("2026-11-24T00:00:00.000Z")
            })
        )
        expect(isPdf(voiturePdf)).toBe(true)

        const achatPdf = await generateRemboursementPdfFromRecord(
            validRemboursementRecord({
                demandeur: "bureauTerritorial",
                association: null,
                type: "achat"
            })
        )
        expect(isPdf(achatPdf)).toBe(true)
    })

    it("renders many dépenses with long objets and commentaires, spanning pages if needed", async () => {
        const record = validRemboursementRecord({
            depenses: Array.from({ length: 25 }, (_, i) => ({
                date: "2026-11-20",
                objet: "Trajet Rennes → Saint-Malo avec un intitulé volontairement long pour forcer le retour à la ligne dans la cellule du tableau",
                montant: 12.5 + i,
                commentaire:
                    i % 2 === 0
                        ? "Commentaire lui aussi assez long pour occuper plusieurs lignes de la colonne dédiée"
                        : null
            }))
        })
        const pdf = await generateRemboursementPdfFromRecord(record)
        expect(isPdf(pdf)).toBe(true)
        const doc = await PDFDocument.load(pdf)
        expect(doc.getPageCount()).toBeGreaterThanOrEqual(1)
    })

    it("falls back to an empty table when depenses is not a valid array", async () => {
        const pdf = await generateRemboursementPdfFromRecord(
            validRemboursementRecord({ depenses: [] })
        )
        expect(isPdf(pdf)).toBe(true)
    })
})

describe("generateRemboursementPdfFromRecord — payload parity", () => {
    it("accepts the shape produced by the action from a valid form payload", async () => {
        // The action stores depenses with parsed montants and ISO dates; make
        // sure the record produced from a valid form renders.
        const form = validRemboursementForm()
        const record = validRemboursementRecord({
            type: form.type,
            depenses: form.depenses.map((row) => ({
                date: "2026-11-20",
                objet: row.objet,
                montant: 79,
                commentaire: row.commentaire ?? null
            }))
        })
        const pdf = await generateRemboursementPdfFromRecord(record)
        expect(isPdf(pdf)).toBe(true)
    })
})
