import { type } from "arktype"
import { describe, expect, it } from "vitest"

import { imageFile, pdfFile } from "@/test/factories/files"
import {
    validDepense,
    validRemboursementForm
} from "@/test/factories/remboursement"

import { MAX_DEPENSES, RemboursementFormSchema } from "../remboursement"

const isErrors = (out: object): boolean => out instanceof type.errors

describe("RemboursementFormSchema — required fields", () => {
    it("accepts a fully valid payload", () => {
        expect(
            isErrors(RemboursementFormSchema(validRemboursementForm()))
        ).toBe(false)
    })

    it.each([
        "prenom",
        "nom",
        "email",
        "telephone",
        "adresse",
        "ville",
        "virementOrdre"
    ] as const)("rejects an empty %s", (field) => {
        const input = validRemboursementForm({ [field]: "" })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it.each(["prenom", "nom"] as const)(
        "rejects a whitespace-only %s",
        (field) => {
            const input = validRemboursementForm({ [field]: "   " })
            expect(isErrors(RemboursementFormSchema(input))).toBe(true)
        }
    )

    it("rejects an invalid email", () => {
        expect(
            isErrors(
                RemboursementFormSchema(
                    validRemboursementForm({ email: "nope" })
                )
            )
        ).toBe(true)
    })

    it("rejects an invalid phone", () => {
        expect(
            isErrors(
                RemboursementFormSchema(
                    validRemboursementForm({ telephone: "abc" })
                )
            )
        ).toBe(true)
    })

    it("accepts formatted French phones", () => {
        expect(
            isErrors(
                RemboursementFormSchema(
                    validRemboursementForm({ telephone: "06 12 34 56 78" })
                )
            )
        ).toBe(false)
        expect(
            isErrors(
                RemboursementFormSchema(
                    validRemboursementForm({ telephone: "06.12.34.56.78" })
                )
            )
        ).toBe(false)
    })

    it("rejects an invalid code postal", () => {
        for (const codePostal of ["", "3500", "35 000", "3500A", "035000"]) {
            const input = validRemboursementForm({ codePostal })
            expect(isErrors(RemboursementFormSchema(input))).toBe(true)
        }
    })

    it("requires a valid RIB file", () => {
        const missing = { ...validRemboursementForm(), rib: undefined }
        expect(isErrors(RemboursementFormSchema(missing))).toBe(true)

        const bad = new File([new Uint8Array([1])], "rib.txt", {
            type: "text/plain"
        })
        expect(
            isErrors(
                RemboursementFormSchema(validRemboursementForm({ rib: bad }))
            )
        ).toBe(true)
    })

    it("rejects an empty captcha token", () => {
        expect(
            isErrors(
                RemboursementFormSchema(
                    validRemboursementForm({ captchaToken: "" })
                )
            )
        ).toBe(true)
    })
})

describe("RemboursementFormSchema — demandeur & association", () => {
    it("requires the association for an administrateur·ice", () => {
        const input = validRemboursementForm({ association: "   " })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it.each(["bureauTerritorial", "equipeTerritoriale"] as const)(
        "does not require the association for %s",
        (demandeur) => {
            const input = validRemboursementForm({
                demandeur,
                association: ""
            })
            expect(isErrors(RemboursementFormSchema(input))).toBe(false)
        }
    )

    it("rejects an unknown demandeur", () => {
        const input = { ...validRemboursementForm(), demandeur: "exterieur" }
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("rejects an unknown type", () => {
        const input = { ...validRemboursementForm(), type: "avion" }
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })
})

describe("RemboursementFormSchema — dépenses", () => {
    it("requires at least one dépense", () => {
        const input = validRemboursementForm({ depenses: [] })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it.each(["date", "objet", "montant"] as const)(
        "rejects a dépense with a missing %s",
        (field) => {
            const depense = validDepense()
            const input = validRemboursementForm({
                depenses: [
                    { ...depense, [field]: undefined } as unknown
                ] as unknown as (typeof depense)[]
            })
            expect(isErrors(RemboursementFormSchema(input))).toBe(true)
        }
    )

    it("rejects a dépense with an empty objet", () => {
        const input = validRemboursementForm({
            depenses: [validDepense({ objet: "  " })]
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("accepts a date serialized to an ISO string by the payload codec", () => {
        const input = validRemboursementForm({
            depenses: [
                validDepense({
                    date: "2026-11-20T12:00:00.000Z" as unknown as Date
                })
            ]
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(false)
    })

    it("requires a positive montant with up to two decimals", () => {
        for (const montant of ["", "douze", "0", "0,00", "12,555", "-5"]) {
            const input = validRemboursementForm({
                depenses: [validDepense({ montant })]
            })
            expect(isErrors(RemboursementFormSchema(input))).toBe(true)
        }
    })

    it("accepts comma or dot decimals with optional padding spaces", () => {
        for (const montant of ["12,50", "12.50", "12", " 12,5 "]) {
            const input = validRemboursementForm({
                depenses: [validDepense({ montant })]
            })
            expect(isErrors(RemboursementFormSchema(input))).toBe(false)
        }
    })

    it("accepts a dépense without commentaire", () => {
        const sans = validRemboursementForm({
            depenses: [
                {
                    date: new Date("2026-11-20T12:00:00.000Z"),
                    objet: "Rennes → Paris",
                    montant: "79,00"
                }
            ]
        })
        expect(isErrors(RemboursementFormSchema(sans))).toBe(false)
    })

    it(`rejects more than ${MAX_DEPENSES} dépenses`, () => {
        const input = validRemboursementForm({
            depenses: Array.from({ length: MAX_DEPENSES + 1 }, () =>
                validDepense()
            )
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("accepts the maximum number of dépenses", () => {
        const input = validRemboursementForm({
            depenses: Array.from({ length: MAX_DEPENSES }, (_, i) =>
                validDepense({ objet: `Dépense ${i + 1}` })
            )
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(false)
    })
})

describe("RemboursementFormSchema — exigences per type", () => {
    it("accepts a complete car request", () => {
        expect(
            isErrors(
                RemboursementFormSchema(validRemboursementForm({ type: "car" }))
            )
        ).toBe(false)
    })

    it("accepts a metro/bus request with only justificatifs", () => {
        const input = validRemboursementForm({
            type: "metroBus",
            depenses: [
                validDepense({ objet: "10 tickets de métro", montant: "17,20" })
            ]
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(false)
    })

    it("requires personnes for a voiture request", () => {
        const input = validRemboursementForm({
            type: "voiture",
            personnes: "",
            justificatifsPassagers: [imageFile("groupe.png")]
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("requires justificatifsPassagers for a voiture request", () => {
        const input = validRemboursementForm({
            type: "voiture",
            personnes: "Marie Durand (BDE Rennes)",
            justificatifsPassagers: []
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("accepts a complete voiture request", () => {
        const input = validRemboursementForm({
            type: "voiture",
            personnes: "Marie Durand (BDE Rennes), Jean Dupont (FARE)",
            justificatifsPassagers: [imageFile("groupe.png")]
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(false)
    })
})

describe("RemboursementFormSchema — attachments", () => {
    it("rejects a request without justificatifs", () => {
        const input = validRemboursementForm({ justificatifs: [] })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("rejects a file with a disallowed type", () => {
        const bad = new File([new Uint8Array([1])], "x.txt", {
            type: "text/plain"
        })
        const input = validRemboursementForm({ justificatifs: [bad] })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("rejects a file larger than 2 Mo", () => {
        const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.pdf", {
            type: "application/pdf"
        })
        const input = validRemboursementForm({ justificatifs: [big] })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("rejects more than 5 files on one field", () => {
        const input = validRemboursementForm({
            justificatifs: [
                pdfFile(),
                pdfFile("2.pdf"),
                pdfFile("3.pdf"),
                pdfFile("4.pdf"),
                pdfFile("5.pdf"),
                pdfFile("6.pdf")
            ]
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(true)
    })

    it("accepts complementary metro/bus pieces", () => {
        const input = validRemboursementForm({
            piecesMetroBus: [imageFile("ticket.png")]
        })
        expect(isErrors(RemboursementFormSchema(input))).toBe(false)
    })
})
