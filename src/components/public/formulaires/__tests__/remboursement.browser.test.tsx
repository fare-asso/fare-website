import { beforeEach, describe, expect, it, vi } from "vitest"
import { render } from "vitest-browser-react"

const h = vi.hoisted(() => ({ action: vi.fn() }))

vi.mock("astro:actions", () => ({
    actions: { remboursement: { processRemboursement: h.action } },
    isInputError: () => false
}))
vi.mock("@/components/captcha", () => ({
    Captcha: ({ onComplete }: { onComplete: (t: string) => void }) => (
        <button type="button" onClick={() => onComplete("token-123")}>
            solve captcha
        </button>
    )
}))
vi.mock("@/components/ui/filepond", () => ({
    FilePondInput: ({
        name,
        onChange,
        onChangeMultiple
    }: {
        name?: string
        onChange?: (file: File) => void
        onChangeMultiple?: (files: File[]) => void
    }) => (
        <button
            type="button"
            onClick={() => {
                const file = new File([new Uint8Array([1])], `${name}.png`, {
                    type: "image/png"
                })
                onChange?.(file)
                onChangeMultiple?.([file])
            }}
        >
            add {name}
        </button>
    )
}))

import { expectNoA11yViolations } from "@/test/a11y"

import { RemboursementForm } from "../remboursement"

beforeEach(() => {
    h.action.mockResolvedValue({
        data: { success: true, value: { numeroFDR: "FDR-2612-0421" } },
        error: undefined
    })
})

async function fillValidForm(
    screen: Awaited<ReturnType<typeof render>>,
    type: "train" | "voiture" | "metroBus" | "car" | "achat" = "train"
) {
    await screen.getByLabelText("Profil").click()
    await screen
        .getByRole("option", { name: "Administrateur·ice de la FARE" })
        .click()
    await screen.getByLabelText("Nom de votre association").fill("BDE Rennes")
    await screen.getByLabelText("Prénom").fill("Marie")
    await screen.getByLabelText("Nom", { exact: true }).fill("Dupont")
    await screen.getByLabelText("Email").fill("marie.durand@fare-asso.fr")
    await screen.getByLabelText("Téléphone").fill("0612345678")
    await screen.getByLabelText("Adresse").fill("12 rue des Lilas")
    await screen.getByLabelText("Ville").fill("Rennes")
    await screen.getByLabelText("Code postal").fill("35000")
    await screen.getByRole("button", { name: "add rib", exact: true }).click()
    await screen.getByLabelText("Virement à l'ordre de").fill("Marie Durand")
    await screen.getByLabelText("Type de remboursement").click()
    await screen.getByRole("option", { name: TYPES_LABELS[type] }).click()
    // Selecting a type seeds one dépense row.
    await screen.getByLabelText("Date").click()
    await screen
        .getByRole("gridcell", { name: /\b15\b/ })
        .first()
        .click()
    await screen.getByLabelText("Objet").fill("Rennes → Paris")
    await screen.getByLabelText("Montant demandé (en €)").fill("79,00")
    if (type === "voiture") {
        await screen
            .getByLabelText("Personnes dans le véhicule")
            .fill("Marie Durand (BDE Rennes)")
        await screen
            .getByRole("button", { name: "add justificatifsPassagers" })
            .click()
    }
    await screen
        .getByRole("button", { name: "add justificatifs", exact: true })
        .click()
    await screen.getByRole("button", { name: "solve captcha" }).click()
}

const TYPES_LABELS = {
    train: "Déplacement en train",
    voiture: "Déplacement en voiture",
    metroBus: "Tickets de métro / bus",
    car: "Déplacement en car",
    achat: "Achat avec facture"
} as const

describe("<RemboursementForm />", () => {
    it("renders the base fields", async () => {
        const screen = await render(<RemboursementForm />)
        await expect.element(screen.getByLabelText("Profil")).toBeVisible()
        await expect.element(screen.getByLabelText("Email")).toBeVisible()
        await expect.element(screen.getByLabelText("Adresse")).toBeVisible()
        await expect.element(screen.getByLabelText("Ville")).toBeVisible()
        await expect.element(screen.getByLabelText("Code postal")).toBeVisible()
        await expect
            .element(screen.getByLabelText("Virement à l'ordre de"))
            .toBeVisible()
        await expect
            .element(screen.getByRole("button", { name: "Envoyer ma demande" }))
            .toBeVisible()
        await expectNoA11yViolations()
    })

    it("blocks an empty submit client-side and does not call the action", async () => {
        const screen = await render(<RemboursementForm />)
        await screen.getByRole("button", { name: "Envoyer ma demande" }).click()
        expect(h.action).not.toHaveBeenCalled()
        await expect
            .element(screen.getByRole("button", { name: "Envoyer ma demande" }))
            .toBeVisible()
    })

    it("only asks for the association when the requester is an administrateur·ice", async () => {
        const screen = await render(<RemboursementForm />)
        await screen.getByLabelText("Profil").click()
        await screen
            .getByRole("option", { name: "Membre du Bureau Territorial" })
            .click()
        await expect
            .element(screen.getByLabelText("Nom de votre association"))
            .not.toBeInTheDocument()
    })

    it("seeds one dépense row on type selection and supports adding or removing rows", async () => {
        const screen = await render(<RemboursementForm />)
        await screen.getByLabelText("Type de remboursement").click()
        await screen
            .getByRole("option", { name: "Déplacement en train" })
            .click()
        await expect.element(screen.getByText("Dépense 1")).toBeVisible()

        await screen
            .getByRole("button", { name: "Ajouter une dépense" })
            .click()
        await expect.element(screen.getByText("Dépense 2")).toBeVisible()

        await screen
            .getByRole("button", { name: "Supprimer la dépense 2" })
            .click()
        await expect
            .element(screen.getByText("Dépense 2"))
            .not.toBeInTheDocument()
        await expect.element(screen.getByText("Dépense 1")).toBeVisible()
    })

    it("computes the running total from the dépense rows", async () => {
        const screen = await render(<RemboursementForm />)
        await screen.getByLabelText("Type de remboursement").click()
        await screen
            .getByRole("option", { name: "Déplacement en train" })
            .click()
        await screen.getByLabelText("Montant demandé (en €)").fill("79,00")
        await expect
            .element(screen.getByText("Total demandé : 79,00 €"))
            .toBeVisible()
    })

    it("syncs the virement beneficiary with the requester while the checkbox is checked", async () => {
        const screen = await render(<RemboursementForm />)
        await screen.getByLabelText("Prénom").fill("Marie")
        await screen.getByLabelText("Nom", { exact: true }).fill("Dupont")
        await screen.getByLabelText("Le compte est au nom du demandeur").click()
        const input = screen.getByLabelText("Virement à l'ordre de")
        await expect.element(input).toBeDisabled()
        await expect.element(input).toHaveValue("Marie Dupont")
    })

    it("submits the parsed payload on a valid train form", async () => {
        const screen = await render(<RemboursementForm />)
        await fillValidForm(screen, "train")
        await screen.getByRole("button", { name: "Envoyer ma demande" }).click()

        await vi.waitFor(() => expect(h.action).toHaveBeenCalled())
        const submitted = h.action.mock.calls[0][0]
        expect(submitted).toBeInstanceOf(FormData)

        const payload = JSON.parse(submitted.get("payload") as string)
        expect(payload).toMatchObject({
            demandeur: "adminFARE",
            association: "BDE Rennes",
            prenom: "Marie",
            nom: "Dupont",
            email: "marie.durand@fare-asso.fr",
            telephone: "0612345678",
            adresse: "12 rue des Lilas",
            ville: "Rennes",
            codePostal: "35000",
            virementOrdre: "Marie Durand",
            type: "train",
            captchaToken: "token-123"
        })
        expect(payload.depenses).toHaveLength(1)
        expect(typeof payload.depenses[0].date).toBe("string")
        expect(payload.depenses[0]).toMatchObject({
            objet: "Rennes → Paris",
            montant: "79,00",
            commentaire: ""
        })
        expect(payload).not.toHaveProperty("personnes")
        expect(submitted.get("rib")).toBeInstanceOf(File)
        expect(submitted.getAll("justificatifs[]")).toHaveLength(1)
    })

    it("submits passenger fields only on a voiture form", async () => {
        const screen = await render(<RemboursementForm />)
        await fillValidForm(screen, "voiture")
        await screen.getByRole("button", { name: "Envoyer ma demande" }).click()

        await vi.waitFor(() => expect(h.action).toHaveBeenCalled())
        const submitted = h.action.mock.calls[0][0]
        const payload = JSON.parse(submitted.get("payload") as string)
        expect(payload).toMatchObject({
            type: "voiture",
            personnes: "Marie Durand (BDE Rennes)"
        })
        expect(submitted.getAll("justificatifsPassagers[]")).toHaveLength(1)
    })

    it("submits a metro/bus form and omits association for Bureau Territorial", async () => {
        const screen = await render(<RemboursementForm />)
        await fillValidForm(screen, "metroBus")
        await screen.getByLabelText("Profil").click()
        await screen
            .getByRole("option", { name: "Membre du Bureau Territorial" })
            .click()
        await screen.getByRole("button", { name: "Envoyer ma demande" }).click()

        await vi.waitFor(() => expect(h.action).toHaveBeenCalled())
        const submitted = h.action.mock.calls[0][0]
        const payload = JSON.parse(submitted.get("payload") as string)
        expect(payload).toMatchObject({
            demandeur: "bureauTerritorial",
            type: "metroBus"
        })
        expect(payload).not.toHaveProperty("association")
        expect(payload).not.toHaveProperty("personnes")
    })

    it("renders the success state with the FDR reference when the action succeeds", async () => {
        const screen = await render(<RemboursementForm />)
        await fillValidForm(screen, "metroBus")
        await screen.getByRole("button", { name: "Envoyer ma demande" }).click()

        await expect
            .element(screen.getByText("Demande bien reçue"))
            .toBeVisible()
        await expect.element(screen.getByText(/FDR-2612-0421/)).toBeVisible()
    })

    it("renders the error alert when the action fails", async () => {
        h.action.mockResolvedValue({
            data: { success: false, error: "Échec de l'envoi" },
            error: undefined
        })
        const screen = await render(<RemboursementForm />)
        await fillValidForm(screen, "metroBus")
        await screen.getByRole("button", { name: "Envoyer ma demande" }).click()

        await expect.element(screen.getByText("Échec de l'envoi")).toBeVisible()
        await expect
            .element(screen.getByText("Demande bien reçue"))
            .not.toBeInTheDocument()
    })
})
