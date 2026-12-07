import { type } from "arktype"

import { fileSchema, frenchPhone } from "@/schemas/reusables"

export const MAX_JUSTIFICATIFS = 5
export const MAX_FILE_SIZE = 2 * 1024 * 1024
export const MAX_DEPENSES = 10

const justificatifFileSchema = fileSchema({
    mimeType: ["image", "pdf"],
    maxSize: MAX_FILE_SIZE,
    typeErrorMessage: "Formats acceptés : PNG, JPG, WebP ou PDF.",
    sizeErrorMessage: "Chaque fichier doit faire moins de 2 Mo."
})

const justificatifsListSchema = type(justificatifFileSchema)
    .array()
    .atMostLength(MAX_JUSTIFICATIFS)

const nonEmptyString = type("string >= 1").narrow(
    (s, ctx) => s.trim().length > 0 || ctx.reject("requis")
)

/** Positive decimal amount, French or dot separator ("79", "79,00", "79.5"). */
const MONTANT_PATTERN = /^(?!0+(?:[.,]0{1,2})?$)\d+(?:[.,]\d{1,2})?$/

const montantSchema = type("string").narrow((s, ctx) => {
    if (!MONTANT_PATTERN.test(s.trim())) {
        return ctx.reject("montant invalide (ex. 79,50)")
    }
    return true
})

const codePostalSchema = type("string").narrow((s, ctx) => {
    if (!/^\d{5}$/.test(s.trim())) {
        return ctx.reject("code postal invalide")
    }
    return true
})

/** One row of the "Dépense(s)" table of the fiche. */
const depenseSchema = type({
    date: "Date | string.date.iso.parse",
    objet: nonEmptyString,
    montant: montantSchema,
    "commentaire?": "string"
})

export type TDepense = typeof depenseSchema.infer

export const RemboursementFormSchema = type({
    demandeur: "'bureauTerritorial' | 'equipeTerritoriale' | 'adminFARE'",
    "association?": "string",
    prenom: nonEmptyString,
    nom: nonEmptyString,
    email: "string.email >= 1",
    telephone: frenchPhone.and("string >= 1").as<string>(),
    adresse: nonEmptyString,
    ville: nonEmptyString,
    codePostal: codePostalSchema,
    virementOrdre: nonEmptyString,
    rib: fileSchema({
        mimeType: ["image", "pdf"],
        maxSize: MAX_FILE_SIZE,
        errorMessage: "Veuillez fournir un RIB.",
        typeErrorMessage: "Formats acceptés : PNG, JPG, WebP, SVG ou PDF.",
        sizeErrorMessage: "Le fichier doit faire moins de 2 Mo."
    }),
    type: "'train' | 'voiture' | 'metroBus' | 'car' | 'achat'",
    depenses: depenseSchema.array().atLeastLength(1).atMostLength(MAX_DEPENSES),
    justificatifs: justificatifsListSchema.atLeastLength(1),
    "piecesMetroBus?": justificatifsListSchema,
    "personnes?": "string",
    "justificatifsPassagers?": justificatifsListSchema,
    captchaToken: "string >= 1"
}).narrow((data, ctx) => {
    let valid = true
    const check = (field: keyof typeof data, ok: boolean): void => {
        if (!ok) {
            ctx.reject({ expected: "requis", path: [field] })
            valid = false
        }
    }

    if (data.demandeur === "adminFARE") {
        check("association", Boolean(data.association?.trim()))
    }

    if (data.type === "voiture") {
        check("personnes", Boolean(data.personnes?.trim()))
        check(
            "justificatifsPassagers",
            Boolean(data.justificatifsPassagers?.length)
        )
    }

    return valid
})

export type TRemboursementForm = typeof RemboursementFormSchema.infer
