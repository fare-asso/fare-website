import { beforeEach, describe, expect, it, vi } from "vitest"
import { render } from "vitest-browser-react"

import { expectNoA11yViolations } from "@/test/a11y"
import { bagadAssoEquipmentRecord } from "@/test/factories/bagadAsso"

import EquipmentSelection, {
    type EquipmentAvailabilityState
} from "../equipmentSelection"

const h = vi.hoisted(() => ({ onChange: vi.fn() }))

const equipmentList = [
    bagadAssoEquipmentRecord(),
    bagadAssoEquipmentRecord({
        id: 2,
        name: "Tabourets",
        quantity: 20,
        deposit: 2
    })
]

function selectionWith(availability: EquipmentAvailabilityState) {
    return (
        <EquipmentSelection
            equipmentList={equipmentList}
            name="equipment-input"
            onChange={h.onChange}
            availability={availability}
        />
    )
}

beforeEach(() => {
    h.onChange.mockClear()
})

describe("<EquipmentSelection />", () => {
    it('groups the catalog by category, with uncategorized items under "Autres"', async () => {
        const screen = await render(
            <EquipmentSelection
                equipmentList={[
                    bagadAssoEquipmentRecord({
                        name: "Barnum",
                        category: "Mobilier"
                    }),
                    bagadAssoEquipmentRecord({
                        id: 2,
                        name: "Table de mixage",
                        category: "Sonorisation"
                    }),
                    bagadAssoEquipmentRecord({
                        id: 3,
                        name: "Tabourets",
                        category: null
                    })
                ]}
                name="equipment-input"
                onChange={h.onChange}
                availability={{ status: "ready", availability: {} }}
            />
        )
        // Categories sort alphabetically, "Autres" last; each item renders
        // under its group's heading.
        const headings = screen.getByRole("heading").elements()
        expect(headings.map((heading) => heading.textContent)).toEqual([
            "Mobilier",
            "Barnum",
            "Sonorisation",
            "Table de mixage",
            "Autres",
            "Tabourets"
        ])
        await expectNoA11yViolations()
    })

    it("renders a flat list without group headings when everything is uncategorized", async () => {
        const screen = await render(
            selectionWith({ status: "ready", availability: {} })
        )
        const headings = screen.getByRole("heading").elements()
        expect(headings.map((heading) => heading.textContent)).toEqual([
            "Barnum",
            "Tabourets"
        ])
    })

    it("gates quantities and shows total stock before dates are chosen", async () => {
        const screen = await render(selectionWith({ status: "no-dates" }))
        await expect
            .element(
                screen.getByText(
                    "Sélectionnez d'abord les dates de votre évènement pour connaître les disponibilités du matériel."
                )
            )
            .toBeVisible()
        await expect.element(screen.getByText("Stock total : 2")).toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toBeDisabled()
        await expectNoA11yViolations()
    })

    it("disables quantities and shows an updating indicator while loading", async () => {
        const screen = await render(selectionWith({ status: "loading" }))
        await expect
            .element(screen.getByText("Mise à jour des disponibilités…"))
            .toBeVisible()
        await expect
            .element(
                screen.getByText("Vérification des disponibilités…").first()
            )
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toBeDisabled()
    })

    it("shows per-date availability, caps selection and disables empty items", async () => {
        const screen = await render(
            selectionWith({ status: "ready", availability: { "1": 2, "2": 0 } })
        )
        await expect
            .element(screen.getByText("Disponible pour vos dates : 2"))
            .toBeVisible()
        await expect
            .element(screen.getByText("Indisponible pour ces dates"))
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toBeEnabled()
        await expect
            .element(screen.getByLabelText("Quantité : Tabourets"))
            .toBeDisabled()

        // The number input clamps to the remaining quantity for the dates.
        await screen.getByLabelText("Quantité : Barnum").fill("7")
        await vi.waitFor(() =>
            expect(h.onChange).toHaveBeenCalledWith(
                JSON.stringify([{ id: 1, quantity: 2 }])
            )
        )
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toHaveValue("2")

        // Typing above the limit when already at it (or non-numeric text)
        // reverts the displayed value: the controlled state does not change,
        // so React alone would leave the typed text in the DOM.
        await screen.getByLabelText("Quantité : Barnum").fill("9")
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toHaveValue("2")
        await screen.getByLabelText("Quantité : Barnum").fill("abc")
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toHaveValue("2")
    })

    it("updates the selection and total deposit with the quantity controls", async () => {
        const screen = await render(
            selectionWith({
                status: "ready",
                availability: { "1": 2, "2": 20 }
            })
        )

        await expect.element(screen.getByText("0,00 €")).toBeVisible()
        await screen
            .getByRole("button", { name: "Augmenter la quantité" })
            .first()
            .click()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toHaveValue("1")
        await expect.element(screen.getByText("50,00 €")).toBeVisible()
        await vi.waitFor(() =>
            expect(h.onChange).toHaveBeenCalledWith(
                JSON.stringify([{ id: 1, quantity: 1 }])
            )
        )

        await screen
            .getByRole("button", { name: "Diminuer la quantité" })
            .first()
            .click()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toHaveValue("0")
        await expect.element(screen.getByText("0,00 €")).toBeVisible()
        await expectNoA11yViolations()
    })

    it("reduces selected quantities with a visible explanation when availability drops", async () => {
        const screen = await render(
            selectionWith({ status: "ready", availability: { "1": 5 } })
        )
        await screen.getByLabelText("Quantité : Barnum").fill("3")
        await vi.waitFor(() =>
            expect(h.onChange).toHaveBeenCalledWith(
                JSON.stringify([{ id: 1, quantity: 3 }])
            )
        )

        await screen.rerender(
            selectionWith({ status: "ready", availability: { "1": 1 } })
        )
        await vi.waitFor(() =>
            expect(h.onChange).toHaveBeenCalledWith(
                JSON.stringify([{ id: 1, quantity: 1 }])
            )
        )
        await expect
            .element(
                screen.getByText(
                    "« Barnum » a été réduit de 3 à 1 (disponibilité insuffisante pour ces dates)."
                )
            )
            .toBeVisible()
        await expect
            .element(screen.getByText("Quantités ajustées"))
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toHaveValue("1")
    })

    it("clears selections that reach zero and explains the removal", async () => {
        const screen = await render(
            selectionWith({ status: "ready", availability: { "1": 5 } })
        )
        await screen.getByLabelText("Quantité : Barnum").fill("2")
        await vi.waitFor(() =>
            expect(h.onChange).toHaveBeenCalledWith(
                JSON.stringify([{ id: 1, quantity: 2 }])
            )
        )

        await screen.rerender(
            selectionWith({ status: "ready", availability: { "1": 0 } })
        )
        await vi.waitFor(() =>
            expect(h.onChange).toHaveBeenCalledWith(JSON.stringify([]))
        )
        await expect
            .element(
                screen.getByText(
                    "« Barnum » a été réduit de 2 à 0 (indisponible pour ces dates)."
                )
            )
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toHaveValue("0")
    })

    it("falls back to provisional catalog stock when the lookup fails", async () => {
        const screen = await render(selectionWith({ status: "provisional" }))
        await expect
            .element(
                screen.getByText(
                    /Impossible de vérifier les disponibilités pour vos dates/
                )
            )
            .toBeVisible()
        await expect
            .element(screen.getByText("Disponible (provisoire) : 2"))
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Quantité : Barnum"))
            .toBeEnabled()
        await expect
            .element(screen.getByLabelText("Quantité : Tabourets"))
            .toBeEnabled()
    })
})
