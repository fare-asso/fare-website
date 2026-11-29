import { beforeEach, describe, expect, it, vi } from "vitest"
import { render } from "vitest-browser-react"

import { expectNoA11yViolations } from "@/test/a11y"
import { bagadAssoEquipmentRecord } from "@/test/factories/bagadAsso"

const h = vi.hoisted(() => ({
    action: vi.fn(),
    availability: vi.fn()
}))

vi.mock("astro:actions", () => ({
    actions: {
        bagadAsso: {
            submitBagadAssoFormAction: h.action,
            getEquipmentAvailabilityAction: h.availability
        }
    },
    isInputError: () => false
}))
vi.mock("@/components/captcha", () => ({
    Captcha: ({ onComplete }: { onComplete: (t: string) => void }) => (
        <button type="button" onClick={() => onComplete("token-123")}>
            solve captcha
        </button>
    )
}))
// Stub the shadcn calendar primitive so date picking is deterministic; the
// wiring under test is dates → availability lookup, not the date picker.
vi.mock("@/components/ui/calendar", () => ({
    Calendar: ({ onSelect }: { onSelect?: (date: Date) => void }) => (
        <div>
            <button
                type="button"
                onClick={() => onSelect?.(new Date(2026, 10, 15))}
            >
                pick 15 november
            </button>
            <button
                type="button"
                onClick={() => onSelect?.(new Date(2026, 10, 17))}
            >
                pick 17 november
            </button>
        </div>
    )
}))

import BagadAssoForm from "../form"

beforeEach(() => {
    h.action.mockResolvedValue({ data: { success: true }, error: undefined })
    h.availability.mockResolvedValue({
        data: { success: true, value: { "1": 2 } },
        error: undefined
    })
})

async function pickDates(screen: Awaited<ReturnType<typeof render>>) {
    await screen.getByLabelText("Date de début de l'évènement").click()
    await screen.getByRole("button", { name: "pick 15 november" }).click()
    await screen.getByLabelText("Date de fin de l'évènement").click()
    await screen.getByRole("button", { name: "pick 17 november" }).click()
}

async function fillValidForm(screen: Awaited<ReturnType<typeof render>>) {
    await screen.getByLabelText("Nom de l'association").fill("Asso Test")
    await screen
        .getByLabelText("Email de l'association")
        .fill("asso@example.com")
    await screen.getByLabelText("Nom", { exact: true }).fill("Martin")
    await screen.getByLabelText("Prénom").fill("Lea")
    await screen.getByLabelText("Poste dans l'association").fill("Presidente")
    await screen.getByLabelText("Email du référent").fill("lea@example.com")
    await screen.getByLabelText("Téléphone du référent").fill("0612345678")
    await screen.getByLabelText("Nom de l'évènement").fill("Gala annuel")
    await screen.getByLabelText("Type d'évènement").click()
    await screen.getByRole("option", { name: "Soirée" }).click()
    await pickDates(screen)
    await screen.getByLabelText("Nombre de participants estimé").fill("120")
    await screen
        .getByLabelText("Adresse de l'évènement")
        .fill("1 rue de la Paix, 35000 Rennes")
    await screen.getByLabelText("Quantité : Barnum").fill("2")
    await screen
        .getByLabelText("J'accepte la politique de confidentialité")
        .click()
    await screen.getByRole("button", { name: "solve captcha" }).click()
}

describe("<BagadAssoForm />", () => {
    it("renders the equipment-loan request form", async () => {
        const screen = await render(<BagadAssoForm equipmentList={[]} />)
        await expect
            .element(screen.getByText("Formulaire de demande"))
            .toBeVisible()
        await expect
            .element(screen.getByRole("button", { name: "Envoyer la demande" }))
            .toBeVisible()
        await expectNoA11yViolations()
    })

    it("blocks an empty submit client-side and never calls the action", async () => {
        const screen = await render(<BagadAssoForm equipmentList={[]} />)
        await screen.getByRole("button", { name: "Envoyer la demande" }).click()
        expect(h.action).not.toHaveBeenCalled()
        await expect
            .element(screen.getByRole("button", { name: "Envoyer la demande" }))
            .toBeVisible()
    })

    it("links to the suggestion page from the equipment section", async () => {
        const screen = await render(<BagadAssoForm equipmentList={[]} />)
        await expect
            .element(screen.getByRole("link", { name: "Suggérez du matériel" }))
            .toHaveAttribute("href", "/projets/bagad-asso/suggestion")
    })

    it("gates quantities until both dates are chosen, then fetches availability", async () => {
        const screen = await render(
            <BagadAssoForm equipmentList={[bagadAssoEquipmentRecord()]} />
        )
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toBeDisabled()
        expect(h.availability).not.toHaveBeenCalled()

        await screen.getByLabelText("Date de début de l'évènement").click()
        await screen.getByRole("button", { name: "pick 15 november" }).click()
        // One date alone is not enough to enable the equipment quantities.
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toBeDisabled()
        expect(h.availability).not.toHaveBeenCalled()

        await screen.getByLabelText("Date de fin de l'évènement").click()
        await screen.getByRole("button", { name: "pick 17 november" }).click()

        await vi.waitFor(() => expect(h.availability).toHaveBeenCalledOnce())
        expect(h.availability.mock.calls[0][0]).toEqual({
            eventDate: new Date("2026-11-15T00:00:00.000Z"),
            eventEndDate: new Date("2026-11-17T00:00:00.000Z")
        })
        await expect
            .element(screen.getByText("Disponible pour vos dates : 2"))
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toBeEnabled()
    })

    it("falls back to provisional stock when the availability lookup fails", async () => {
        h.availability.mockResolvedValue({
            data: { success: false, error: "Impossible de vérifier." },
            error: undefined
        })
        const screen = await render(
            <BagadAssoForm equipmentList={[bagadAssoEquipmentRecord()]} />
        )
        await pickDates(screen)
        await expect
            .element(screen.getByText("Disponible (provisoire) : 2"))
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toBeEnabled()
    })

    it("recovers from a submit-time availability conflict", async () => {
        h.availability
            .mockResolvedValueOnce({
                data: { success: true, value: { "1": 2 } },
                error: undefined
            })
            .mockResolvedValueOnce({
                data: { success: true, value: { "1": 1 } },
                error: undefined
            })
        h.action.mockResolvedValueOnce({
            data: {
                success: false,
                error: "La disponibilité du matériel a changé pour ces dates. Les quantités ont été ajustées : veuillez vérifier votre sélection puis renvoyer votre demande.",
                availabilityConflict: true
            },
            error: undefined
        })

        const screen = await render(
            <BagadAssoForm equipmentList={[bagadAssoEquipmentRecord()]} />
        )
        await fillValidForm(screen)
        await vi.waitFor(() => expect(h.availability).toHaveBeenCalledOnce())

        await screen.getByRole("button", { name: "Envoyer la demande" }).click()
        await expect
            .element(
                screen.getByText(
                    "La disponibilité du matériel a changé pour ces dates. Les quantités ont été ajustées : veuillez vérifier votre sélection puis renvoyer votre demande."
                )
            )
            .toBeVisible()

        // The conflict triggers a refresh of the selected range; the reduced
        // availability adjusts the selection with a visible explanation.
        await vi.waitFor(() => expect(h.availability).toHaveBeenCalledTimes(2))
        await expect
            .element(
                screen.getByText(
                    "« Barnum » a été réduit de 2 à 1 (disponibilité insuffisante pour ces dates)."
                )
            )
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toHaveValue("1")

        // The rest of the form is preserved and the request can be resent —
        // but only after re-solving the CAPTCHA: the failed attempt consumed
        // the single-use token, so the widget re-arms and the stale token is
        // cleared. Submitting without re-solving is blocked client-side.
        await expect
            .element(screen.getByLabelText("Nom de l'association"))
            .toHaveValue("Asso Test")
        await expect
            .element(screen.getByText("Veuillez valider le captcha."))
            .toBeVisible()
        await screen.getByRole("button", { name: "Envoyer la demande" }).click()
        expect(h.action).toHaveBeenCalledTimes(1)

        await screen.getByRole("button", { name: "solve captcha" }).click()
        await screen.getByRole("button", { name: "Envoyer la demande" }).click()
        await expect
            .element(
                screen.getByText(
                    /Votre demande de prêt de matériel a été envoyée avec succès/
                )
            )
            .toBeVisible()
        expect(h.action).toHaveBeenCalledTimes(2)
    })
})
