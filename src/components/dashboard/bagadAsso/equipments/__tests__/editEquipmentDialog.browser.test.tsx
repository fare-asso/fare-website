import { beforeEach, describe, expect, it, vi } from "vitest"

import type { BagadAssoEquipment } from "@/generated/prisma/client"
import { decodeFormPayload } from "@/lib/formPayload"
import { renderWithClient as render } from "@/test/browser"

const h = vi.hoisted(() => ({
    action: vi.fn(),
    categories: vi.fn(),
    pickedImage: new File([new Uint8Array([1, 2, 3])], "new.png", {
        type: "image/png"
    })
}))

vi.mock("astro:actions", () => ({
    actions: {
        bagadAsso: {
            editEquipmentAction: h.action,
            listEquipmentCategoriesAction: h.categories
        }
    },
    isInputError: () => false
}))
vi.mock("@/components/ui/filepond", () => ({
    FilePondInput: ({
        onEditChange
    }: {
        onEditChange?: (state: { file?: File; cleared: boolean }) => void
    }) => (
        <div>
            <button
                type="button"
                onClick={() =>
                    onEditChange?.({ file: h.pickedImage, cleared: false })
                }
            >
                choose image
            </button>
            <button
                type="button"
                onClick={() =>
                    onEditChange?.({ file: undefined, cleared: true })
                }
            >
                remove image
            </button>
        </div>
    )
}))

import EditEquipmentDialog from "../editEquipmentDialog"

const equipment: BagadAssoEquipment = {
    deletedAt: null,
    id: 7,
    name: "Barnum 3×6m",
    category: "Sonorisation",
    imagePath: "barnum.png",
    deposit: 50,
    quantity: 3
}

const legacyEquipment: BagadAssoEquipment = {
    ...equipment,
    category: null
}

async function openDialog(
    imageUrl: string | null = "https://cdn.test/barnum.png",
    item: BagadAssoEquipment = equipment
): Promise<Awaited<ReturnType<typeof render>>> {
    const screen = await render(
        <EditEquipmentDialog equipment={item} currentImageUrl={imageUrl} />
    )
    await screen.getByRole("button", { name: "Modifier" }).click()
    await expect
        .element(screen.getByRole("heading", { name: "Modifier l'équipement" }))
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

describe("<EditEquipmentDialog />", () => {
    it("prefills the form with the equipment values", async () => {
        const screen = await openDialog()
        await expect
            .element(screen.getByLabelText("Nom"))
            .toHaveValue("Barnum 3×6m")
        await expect
            .element(screen.getByLabelText("Catégorie"))
            .toHaveValue("Sonorisation")
    })

    it("submits the edited payload, keeping the current image", async () => {
        const screen = await openDialog()
        await screen.getByLabelText("Nom").fill("Barnum modifié")
        await screen
            .getByRole("button", { name: /^\s*Enregistrer\s*$/ })
            .click()

        await vi.waitFor(() => expect(h.action).toHaveBeenCalled())
        expect(
            decodeFormPayload<Record<string, unknown>>(
                h.action.mock.calls[0][0] as FormData
            )
        ).toMatchObject({
            id: 7,
            name: "Barnum modifié",
            category: "Sonorisation",
            quantity: 3,
            deposit: 50,
            removeImage: false
        })
    })

    it("requires a category on legacy items before saving", async () => {
        const screen = await openDialog(
            "https://cdn.test/barnum.png",
            legacyEquipment
        )
        await screen.getByLabelText("Nom").fill("Barnum modifié")
        await screen
            .getByRole("button", { name: /^\s*Enregistrer\s*$/ })
            .click()
        expect(h.action).not.toHaveBeenCalled()
        await expect
            .element(screen.getByText("La catégorie est requise."))
            .toBeVisible()

        // Picking a suggestion completes the form and allows the save.
        await screen.getByLabelText("Catégorie").click()
        await screen.getByRole("option", { name: "Mobilier" }).click()
        await screen
            .getByRole("button", { name: /^\s*Enregistrer\s*$/ })
            .click()
        await vi.waitFor(() => expect(h.action).toHaveBeenCalled())
        expect(
            decodeFormPayload<Record<string, unknown>>(
                h.action.mock.calls[0][0] as FormData
            )
        ).toMatchObject({ category: "Mobilier" })
    })

    it("flags the image for removal when it is cleared", async () => {
        const screen = await openDialog()
        await screen.getByRole("button", { name: "remove image" }).click()
        await screen
            .getByRole("button", { name: /^\s*Enregistrer\s*$/ })
            .click()

        await vi.waitFor(() => expect(h.action).toHaveBeenCalled())
        expect(
            decodeFormPayload<Record<string, unknown>>(
                h.action.mock.calls[0][0] as FormData
            )
        ).toMatchObject({ removeImage: true })
    })

    it("passes the chosen file on the payload", async () => {
        const screen = await openDialog()
        await screen.getByRole("button", { name: "choose image" }).click()
        await screen
            .getByRole("button", { name: /^\s*Enregistrer\s*$/ })
            .click()

        await vi.waitFor(() => expect(h.action).toHaveBeenCalled())
        expect(
            decodeFormPayload<Record<string, unknown>>(
                h.action.mock.calls[0][0] as FormData
            ).image
        ).toBeInstanceOf(File)
    })

    it("renders the server error when the action fails", async () => {
        h.action.mockResolvedValue({
            data: {
                success: false,
                error: "Echec de la modification de l'équipement. Veuillez réessayer."
            },
            error: undefined
        })
        const screen = await openDialog()
        await screen
            .getByRole("button", { name: /^\s*Enregistrer\s*$/ })
            .click()

        await expect
            .element(
                screen.getByText(
                    "Echec de la modification de l'équipement. Veuillez réessayer."
                )
            )
            .toBeVisible()
    })
})
