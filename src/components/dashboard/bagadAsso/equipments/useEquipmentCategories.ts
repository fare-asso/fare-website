import { useQuery } from "@tanstack/react-query"
import { actions } from "astro:actions"

/** Existing equipment categories, as combobox suggestions. */
export function useEquipmentCategories(): string[] {
    const { data } = useQuery({
        queryKey: ["bagadEquipmentCategories"],
        queryFn: async () => {
            const { data, error } =
                await actions.bagadAsso.listEquipmentCategoriesAction()
            if (error || !data.success) {
                throw new Error("Échec du chargement des catégories.")
            }
            return data.value
        }
    })
    return data ?? []
}
