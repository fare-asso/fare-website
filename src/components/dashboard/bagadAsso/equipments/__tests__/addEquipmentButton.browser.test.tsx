import { beforeEach, describe, expect, it, vi } from "vitest"

import { decodeFormPayload } from "@/lib/formPayload"
import { renderWithClient as render } from "@/test/browser"

const h = vi.hoisted(() => ({
    action: vi.fn(),
    categories: vi.fn(),
    pickedImage: new File([new Uint8Array([1, 2, 3])], "tent.png", {
        type: "image/png"
    })
}))

vi.mock("astro:actions", () => ({
    actions: {
        bagadAsso: {
            addEquipmentAction: h.action,
            listEquipmentCategoriesAction: h.categories
        }
    },
    isInputError: () => false
}))
vi.mock("@/components/ui/filepond", () => ({
    FilePondInput: ({ onChange }: { onChange?: (file: File) => void }) => (
        <button type="button" onClick={() => onChange?.(h.pickedImage)}>
            choose image
        </button>
    )
}))

import AddEquipmentButton from "../addEquipmentButton"

async function openDialog(): Promise<Awaited<ReturnType<typeof render>>> {
    const screen = await render(<AddEquipmentButton />)
    await screen.getByRole("button", { name: "Ajouter du matériel" }).click()
    await expect
        .element(screen.getByRole("heading", { name: "Nouveau matériel" }))
        .toBeVisible()
    return screen
}

beforeEach(() => {
    h.action.mockResolvedValue({ data: { success: true }, error: undefined })
    h.categories.mockResolvedValue({
        data: { success: true, value: ["Mobilier", "Sonorisation"] },
        error: undefined
    })
})

describe("<AddEquipmentButton />", () => {
    it("renders the trigger button", async () => {
        const screen = await render(<AddEquipmentButton />)
        await expect
            .element(
                screen.getByRole("button", { name: "Ajouter du matériel" })
            )
            .toBeVisible()
    })

    it("opens the dialog with its fields", async () => {
        const screen = await openDialog()
        await expect.element(screen.getByLabelText("Nom")).toBeVisible()
        await expect.element(screen.getByLabelText("Catégorie")).toBeVisible()
        await expect.element(screen.getByLabelText("Quantité")).toBeVisible()
        await expect
            .element(screen.getByLabelText("Caution (par objet)"))
            .toBeVisible()
    })

    it("blocks an empty submit and does not call the action", async () => {
        const screen = await openDialog()
        await screen.getByRole("button", { name: /^\s*Ajouter\s*$/ }).click()
        expect(h.action).not.toHaveBeenCalled()
        await expect
            .element(screen.getByText("La catégorie est requise."))
            .toBeVisible()

        // Whitespace-only is rejected too: the schema trims before validating.
        await screen.getByLabelText("Catégorie").fill("   ")
        await screen.getByRole("button", { name: /^\s*Ajouter\s*$/ }).click()
        expect(h.action).not.toHaveBeenCalled()
        await expect
            .element(screen.getByText("La catégorie est requise."))
            .toBeVisible()
    })

    it("hints when no suggestion matches the typed text", async () => {
        const screen = await openDialog()
        await screen.getByLabelText("Catégorie").fill("zzz")
        await expect
            .element(
                screen.getByText(
                    "Aucune suggestion correspondante — votre texte sera conservé tel quel."
                )
            )
            .toBeVisible()
        await expect
            .element(screen.getByLabelText("Catégorie"))
            .toHaveValue("zzz")
    })

    it("suggests existing categories and fills the field on pick", async () => {
        const screen = await openDialog()
        await screen.getByLabelText("Catégorie").click()
        await expect
            .element(screen.getByRole("option", { name: "Sonorisation" }))
            .toBeVisible()
        await screen.getByRole("option", { name: "Sonorisation" }).click()
        await expect
            .element(screen.getByLabelText("Catégorie"))
            .toHaveValue("Sonorisation")
    })

    it("submits a free-typed category as entered", async () => {
        const screen = await openDialog()
        await screen.getByLabelText("Nom").fill("Barnum 3×6m")
        await screen.getByLabelText("Catégorie").fill("Déco")
        await screen.getByRole("button", { name: "choose image" }).click()
        await screen.getByRole("button", { name: /^\s*Ajouter\s*$/ }).click()

        await vi.waitFor(() => expect(h.action).toHaveBeenCalled())
        const submitted = decodeFormPayload<Record<string, unknown>>(
            h.action.mock.calls[0][0] as FormData
        )
        expect(submitted).toMatchObject({
            name: "Barnum 3×6m",
            category: "Déco",
            quantity: 1,
            deposit: 0
        })
        expect(submitted.image).toBeInstanceOf(File)
    })

    it("renders the server error when the action fails", async () => {
        h.action.mockResolvedValue({
            data: {
                success: false,
                error: "Echec de l'ajout de l'équipement. Veuillez réessayer."
            },
            error: undefined
        })
        const screen = await openDialog()
        await screen.getByLabelText("Nom").fill("Barnum")
        await screen.getByLabelText("Catégorie").fill("Sonorisation")
        await screen.getByRole("button", { name: "choose image" }).click()
        await screen.getByRole("button", { name: /^\s*Ajouter\s*$/ }).click()

        await expect
            .element(
                screen.getByText(
                    "Echec de l'ajout de l'équipement. Veuillez réessayer."
                )
            )
            .toBeVisible()
    })
})
