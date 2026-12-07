import type { Remboursement } from "@/db/schema"
import type { TDepense, TRemboursementForm } from "@/schemas/remboursement"
import { pdfFile } from "@/test/factories/files"

export function validRemboursementForm(
    overrides: Partial<TRemboursementForm> = {}
): TRemboursementForm {
    return {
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
        rib: pdfFile("rib.pdf"),
        type: "train",
        depenses: [
            {
                date: new Date("2026-11-20T12:00:00.000Z"),
                objet: "Rennes → Paris",
                montant: "79,00",
                commentaire: "TGV Max"
            }
        ],
        justificatifs: [pdfFile("billet-train.pdf")],
        captchaToken: "token-123",
        ...overrides
    }
}

export function validDepense(overrides: Partial<TDepense> = {}): TDepense {
    return {
        date: new Date("2026-11-20T12:00:00.000Z"),
        objet: "Rennes → Paris",
        montant: "79,00",
        commentaire: "TGV Max",
        ...overrides
    }
}

export function validRemboursementRecord(
    overrides: Partial<Remboursement> = {}
): Remboursement {
    return {
        id: 1,
        createdAt: new Date("2026-11-23T10:00:00.000Z"),
        archived: null,
        numeroFDR: "FDR-2612-0421",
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
        type: "train",
        personnes: null,
        depenses: [
            {
                date: "2026-11-20",
                objet: "Rennes → Paris",
                montant: 79,
                commentaire: "TGV Max"
            }
        ],
        folderPath: "marie-durand-uuid",
        ribPath: "marie-durand-uuid/rib.pdf",
        justificatifsPaths: ["marie-durand-uuid/justificatif-1.pdf"],
        piecesMetroBusPaths: [],
        justificatifsPassagersPaths: [],
        ...overrides
    }
}
