import { readFile } from "node:fs/promises"
import path from "node:path"

import { format } from "date-fns"
import {
    PDFDocument,
    type PDFPage,
    rgb,
    StandardFonts,
    type PDFFont
} from "pdf-lib"

import type {
    Remboursement,
    RemboursementDepense
} from "@/db/schema/remboursement"

const WIDTH = 595.28
const HEIGHT = 841.89
const HEADER_BLUE = rgb(0.09, 0.22, 0.48)
const BORDER_GREY = rgb(0.72, 0.72, 0.72)
const LABEL_GREY = rgb(0.38, 0.38, 0.38)
const TOTAL_GREY = rgb(0.93, 0.93, 0.93)
const MARGIN = 46
const CONTENT_WIDTH = WIDTH - 2 * MARGIN
const COLUMN_GAP = 12
const HALF_WIDTH = (CONTENT_WIDTH - COLUMN_GAP) / 2

const DEMANDEUR_LABELS: Record<string, string> = {
    bureauTerritorial: "Membre du Bureau Territorial",
    equipeTerritoriale: "Membre de l'Équipe Territoriale",
    adminFARE: "Administrateur·ice de la FARE"
}

const TYPE_LABELS: Record<string, string> = {
    train: "Déplacement en train",
    voiture: "Déplacement en voiture",
    metroBus: "Tickets de métro / bus",
    car: "Déplacement en car",
    achat: "Achat avec facture"
}

// StandardFonts.Helvetica uses WinAnsi (latin1 + a subset of cp1252).
function toWinAnsi(text: string): string {
    return text
        .replace(/→/g, "->")
        .replace(/…/g, "...")
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201C\u201D]/g, '"')
        .replace(/[^\x20-\x7E\xA0-\xFFŒœŠšŸŽž€]/g, " ")
}

/** yyyy-MM-dd -> dd/MM/yyyy, without timezone pitfalls. */
function formatIsoDate(iso: string): string {
    const [year, month, day] = iso.split("-")
    return `${day}/${month}/${year}`
}

function formatMontant(montant: number): string {
    return montant.toFixed(2).replace(".", ",")
}

/** Splits a value into lines that fit `maxWidth` at `size`. */
function wrapText(
    text: string,
    maxWidth: number,
    size: number,
    font: PDFFont
): string[] {
    const clean = toWinAnsi(text.trim())
    if (!clean) return [""]
    const limit = maxWidth - 8
    const lines: string[] = []
    let current = ""
    for (const word of clean.split(/\s+/)) {
        const candidate = current ? `${current} ${word}` : word
        if (font.widthOfTextAtSize(candidate, size) <= limit) {
            current = candidate
        } else {
            if (current) lines.push(current)
            current = word
            while (font.widthOfTextAtSize(current, size) > limit) {
                current = current.slice(0, -1)
            }
        }
    }
    lines.push(current)
    return lines
}

const isDepense = (value: unknown): value is RemboursementDepense => {
    if (typeof value !== "object" || value === null) return false
    const row = value as Record<string, unknown>
    return (
        typeof row.date === "string" &&
        typeof row.objet === "string" &&
        typeof row.montant === "number"
    )
}

export async function generateRemboursementPdfFromRecord(
    record: Remboursement
): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.create()
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica)
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

    const logoBytes = await readFile(
        path.join(process.cwd(), "src", "assets", "logo_fare.png")
    )
    const logoImage = await pdfDoc.embedPng(logoBytes)

    let yPosition = 0

    const addHeader = (page: PDFPage): void => {
        page.drawRectangle({
            x: 0,
            y: HEIGHT - 61,
            width: WIDTH,
            height: 12,
            color: HEADER_BLUE
        })
        page.drawRectangle({
            x: 100,
            y: HEIGHT - 95,
            width: 100,
            height: 80,
            color: rgb(1, 1, 1)
        })
        const logoDims = logoImage.scaleToFit(88, 72)
        page.drawImage(logoImage, {
            x: 106 + (88 - logoDims.width) / 2,
            y: HEIGHT - 91 + (72 - logoDims.height) / 2,
            ...logoDims
        })
    }

    const createPage = (): PDFPage => {
        const page = pdfDoc.addPage([WIDTH, HEIGHT])
        addHeader(page)
        yPosition = HEIGHT - 121
        return page
    }

    let page = createPage()

    const ensureSpace = (needed = 30): void => {
        if (yPosition < 60 + needed) {
            page = createPage()
        }
    }

    const addSectionTitle = (text: string): void => {
        ensureSpace(40)
        page.drawText(toWinAnsi(text), {
            x: MARGIN,
            y: yPosition,
            size: 14,
            font: boldFont,
            color: rgb(0, 0, 0)
        })
        page.drawLine({
            start: { x: MARGIN, y: yPosition - 5 },
            end: { x: WIDTH - MARGIN, y: yPosition - 5 },
            thickness: 1,
            color: rgb(0, 0, 0)
        })
        yPosition -= 22
    }

    /** Formal "label above an underlined value" cell. */
    const drawCell = (
        x: number,
        width: number,
        label: string,
        value: string
    ): void => {
        page.drawText(toWinAnsi(label), {
            x,
            y: yPosition,
            size: 8.5,
            font,
            color: LABEL_GREY
        })
        let text = toWinAnsi(value.trim() || "-")
        while (font.widthOfTextAtSize(text, 11) > width - 2) {
            text = text.slice(0, -1)
        }
        const valueY = yPosition - 15
        page.drawText(text, {
            x,
            y: valueY,
            size: 11,
            font,
            color: rgb(0, 0, 0)
        })
        page.drawLine({
            start: { x, y: valueY - 3 },
            end: { x: x + width, y: valueY - 3 },
            thickness: 0.6,
            color: BORDER_GREY
        })
    }

    /** Draws one or two cells side by side, then moves the cursor down. */
    const addCellRow = (cells: [string, string][]): void => {
        ensureSpace(34)
        if (cells.length === 1) {
            drawCell(MARGIN, CONTENT_WIDTH, cells[0][0], cells[0][1])
        } else {
            drawCell(MARGIN, HALF_WIDTH, cells[0][0], cells[0][1])
            drawCell(
                MARGIN + HALF_WIDTH + COLUMN_GAP,
                HALF_WIDTH,
                cells[1][0],
                cells[1][1]
            )
        }
        yPosition -= 30
    }

    const addBulletList = (label: string, lines: string[]): void => {
        ensureSpace(20 + lines.length * 15)
        page.drawText(toWinAnsi(`${label} :`), {
            x: MARGIN,
            y: yPosition,
            size: 11,
            font,
            color: rgb(0, 0, 0)
        })
        yPosition -= 15
        for (const line of lines) {
            ensureSpace(18)
            page.drawText(toWinAnsi(`  - ${line}`), {
                x: MARGIN,
                y: yPosition,
                size: 11,
                font,
                color: rgb(0, 0, 0)
            })
            yPosition -= 15
        }
    }

    const addField = (label: string, value: string | number): void => {
        ensureSpace(20)
        page.drawText(toWinAnsi(`${label}: ${value}`), {
            x: MARGIN,
            y: yPosition,
            size: 12,
            font,
            color: rgb(0, 0, 0)
        })
        yPosition -= 16
    }

    /**
     * Bordered "Dépense(s)" table: Date | Objet | Montant demandé (€) |
     * Commentaire(s), with a bold TOTAL row. The header is repeated when the
     * table breaks across pages.
     */
    const drawDepensesTable = (depenses: RemboursementDepense[]): void => {
        const columns = [
            { header: "Date", width: 70, align: "left" as const },
            { header: "Objet", width: 200, align: "left" as const },
            {
                header: "Montant demandé",
                width: 90,
                align: "right" as const
            },
            {
                header: "Commentaire(s)",
                width: CONTENT_WIDTH - 70 - 200 - 90,
                align: "left" as const
            }
        ]
        const columnX = (index: number): number =>
            MARGIN +
            columns.slice(0, index).reduce((acc, col) => acc + col.width, 0)

        const drawBorders = (y: number, height: number): void => {
            page.drawLine({
                start: { x: MARGIN, y },
                end: { x: MARGIN + CONTENT_WIDTH, y },
                thickness: 0.7,
                color: BORDER_GREY
            })
            page.drawLine({
                start: { x: MARGIN, y: y - height },
                end: { x: MARGIN + CONTENT_WIDTH, y: y - height },
                thickness: 0.7,
                color: BORDER_GREY
            })
            for (let i = 0; i <= columns.length; i++) {
                const x =
                    i === columns.length ? MARGIN + CONTENT_WIDTH : columnX(i)
                page.drawLine({
                    start: { x, y },
                    end: { x, y: y - height },
                    thickness: 0.7,
                    color: BORDER_GREY
                })
            }
        }

        const drawHeaderText = (
            y: number,
            height: number,
            color: typeof HEADER_BLUE
        ): void => {
            for (const [i, col] of columns.entries()) {
                const textWidth = boldFont.widthOfTextAtSize(col.header, 10)
                const x =
                    col.align === "right"
                        ? columnX(i) + col.width - textWidth - 6
                        : columnX(i) + 6
                page.drawText(col.header, {
                    x,
                    y: y - height + 7,
                    size: 10,
                    font: boldFont,
                    color
                })
            }
        }

        const drawHeaderRow = (): void => {
            const height = 22
            ensureSpace(height + 24)
            page.drawRectangle({
                x: MARGIN,
                y: yPosition - height,
                width: CONTENT_WIDTH,
                height,
                color: HEADER_BLUE
            })
            drawHeaderText(yPosition, height, rgb(1, 1, 1))
            drawBorders(yPosition, height)
            yPosition -= height
        }

        drawHeaderRow()

        for (const row of depenses) {
            const objetLines = wrapText(row.objet, 200, 10, font)
            const commentaireLines = wrapText(
                row.commentaire ?? "",
                143,
                10,
                font
            )
            const lineCount = Math.max(
                objetLines.length,
                commentaireLines.length
            )
            const height = lineCount * 12 + 10

            if (yPosition - height < 60) {
                page = createPage()
                drawHeaderRow()
            }

            drawBorders(yPosition, height)
            page.drawText(formatIsoDate(row.date), {
                x: columnX(0) + 6,
                y: yPosition - 15,
                size: 10,
                font
            })
            for (const [lineIndex, line] of objetLines.entries()) {
                page.drawText(line, {
                    x: columnX(1) + 6,
                    y:
                        yPosition -
                        height +
                        7 +
                        (lineCount - 1 - lineIndex) * 12,
                    size: 10,
                    font
                })
            }
            const montantText = `${formatMontant(row.montant)} €`
            page.drawText(montantText, {
                x:
                    columnX(2) +
                    columns[2].width -
                    font.widthOfTextAtSize(montantText, 10) -
                    6,
                y: yPosition - 15,
                size: 10,
                font
            })
            for (const [lineIndex, line] of commentaireLines.entries()) {
                page.drawText(line, {
                    x: columnX(3) + 6,
                    y:
                        yPosition -
                        height +
                        7 +
                        (lineCount - 1 - lineIndex) * 12,
                    size: 10,
                    font
                })
            }
            yPosition -= height
        }

        // TOTAL row
        const height = 22
        if (yPosition - height < 60) {
            page = createPage()
            drawHeaderRow()
        }
        const total = depenses.reduce((acc, row) => acc + row.montant, 0)
        page.drawRectangle({
            x: MARGIN,
            y: yPosition - height,
            width: CONTENT_WIDTH,
            height,
            color: TOTAL_GREY
        })
        drawBorders(yPosition, height)
        page.drawText("TOTAL", {
            x: columnX(1) + 6,
            y: yPosition - height + 7,
            size: 10,
            font: boldFont
        })
        const totalText = `${formatMontant(Math.round(total * 100) / 100)} €`
        page.drawText(totalText, {
            x:
                columnX(2) +
                columns[2].width -
                boldFont.widthOfTextAtSize(totalText, 10) -
                6,
            y: yPosition - height + 7,
            size: 10,
            font: boldFont
        })
        yPosition -= height
    }

    /** Bordered empty box with a small grey label, to be signed by hand. */
    const drawSignatureBox = (
        x: number,
        width: number,
        label: string
    ): void => {
        const height = 45
        page.drawText(toWinAnsi(label), {
            x,
            y: yPosition,
            size: 8.5,
            font,
            color: LABEL_GREY
        })
        page.drawRectangle({
            x,
            y: yPosition - height,
            width,
            height: height - 13,
            borderColor: BORDER_GREY,
            borderWidth: 0.7
        })
    }

    // — Title —
    page.drawText("Fiche de remboursement", {
        x: MARGIN,
        y: yPosition,
        size: 25,
        font: boldFont,
        color: rgb(0, 0, 0)
    })
    yPosition -= 22

    page.drawText(toWinAnsi(`Numéro FDR : ${record.numeroFDR}`), {
        x: MARGIN,
        y: yPosition,
        size: 13,
        font: boldFont,
        color: HEADER_BLUE
    })
    yPosition -= 16
    page.drawText(
        toWinAnsi(
            `Date de la demande : ${format(new Date(record.createdAt), "dd/MM/yyyy")}` +
                `   ·   Statut : ${
                    record.archived
                        ? `Archivée le ${format(new Date(record.archived), "dd/MM/yyyy")}`
                        : "En attente"
                }`
        ),
        { x: MARGIN, y: yPosition, size: 11, font, color: rgb(0, 0, 0) }
    )
    yPosition -= 30

    // — Demandeur —
    addSectionTitle("- IDENTITÉ DU DEMANDEUR -")
    addCellRow([
        ["Profil", DEMANDEUR_LABELS[record.demandeur] ?? record.demandeur]
    ])
    if (record.association) {
        addCellRow([["Association", record.association]])
    }
    addCellRow([
        ["Nom", record.nom],
        ["Prénom", record.prenom]
    ])
    addCellRow([["Adresse", record.adresse]])
    addCellRow([
        ["Ville", record.ville],
        ["Code postal", record.codePostal]
    ])
    addCellRow([
        ["Téléphone", record.telephone],
        ["Courriel", record.email]
    ])
    addCellRow([["Virement à l'ordre de", record.virementOrdre]])
    yPosition -= 16

    // — Dépenses —
    addSectionTitle("- DÉPENSE(S) -")
    addCellRow([
        ["Type de remboursement", TYPE_LABELS[record.type] ?? record.type]
    ])
    yPosition -= 6

    const depenses = Array.isArray(record.depenses)
        ? record.depenses.filter(isDepense)
        : []
    drawDepensesTable(depenses)
    yPosition -= 20

    if (record.personnes) {
        const lines = record.personnes
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        if (lines.length > 0) {
            addBulletList("Personnes présentes dans le véhicule", lines)
            yPosition -= 14
        }
    }

    // — Pièces jointes —
    addSectionTitle("- PIÈCES JOINTES AU DOSSIER -")
    const justificatifsPaths = record.justificatifsPaths ?? []
    const piecesMetroBusPaths = record.piecesMetroBusPaths ?? []
    const justificatifsPassagersPaths = record.justificatifsPassagersPaths ?? []
    addField("RIB", record.ribPath ? "1 fichier (rib)" : "Aucun")
    addField(
        "Justificatifs principaux",
        `${justificatifsPaths.length} fichier(s)`
    )
    if (piecesMetroBusPaths.length > 0) {
        addField(
            "Justificatifs métro / bus complémentaires",
            `${piecesMetroBusPaths.length} fichier(s)`
        )
    }
    if (justificatifsPassagersPaths.length > 0) {
        addField(
            "Justificatifs passagers (photo / attestations)",
            `${justificatifsPassagersPaths.length} fichier(s)`
        )
    }
    yPosition -= 16

    // — Signatures (left blank on purpose, to be signed by hand) —
    ensureSpace(110)
    drawSignatureBox(MARGIN, HALF_WIDTH, "Signature du demandeur")
    drawSignatureBox(MARGIN + HALF_WIDTH + COLUMN_GAP, HALF_WIDTH, "Date")
    yPosition -= 55

    ensureSpace(60)
    const boxWidth = (CONTENT_WIDTH - 3 * COLUMN_GAP) / 4
    drawSignatureBox(MARGIN, boxWidth, "Signature du Contrôleur")
    drawSignatureBox(
        MARGIN + boxWidth + COLUMN_GAP,
        boxWidth,
        "Initiales du Contrôleur"
    )
    drawSignatureBox(
        MARGIN + 2 * (boxWidth + COLUMN_GAP),
        boxWidth,
        "Initiales du Payeur"
    )
    drawSignatureBox(
        MARGIN + 3 * (boxWidth + COLUMN_GAP),
        boxWidth,
        "Signature du Payeur"
    )
    yPosition -= 55

    // — Footer —
    const footerLine1 = toWinAnsi(
        "FARE — Fédération des Associations du Réseau Étudiant de Haute-Bretagne"
    )
    const footerLine2 = toWinAnsi(
        `Document généré le ${format(new Date(), "dd/MM/yyyy")} · ${record.numeroFDR}`
    )
    page.drawText(footerLine1, {
        x: (WIDTH - font.widthOfTextAtSize(footerLine1, 8)) / 2,
        y: 40,
        size: 8,
        font,
        color: LABEL_GREY
    })
    page.drawText(footerLine2, {
        x: (WIDTH - font.widthOfTextAtSize(footerLine2, 8)) / 2,
        y: 28,
        size: 8,
        font,
        color: LABEL_GREY
    })

    return pdfDoc.save()
}
