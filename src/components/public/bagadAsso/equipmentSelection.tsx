import { useEffect, useEffectEvent, useRef, useState } from "react"

import LoadingRing from "@/components/dashboard/loadingRing"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { BagadAssoEquipment } from "@/generated/prisma/client"

import EquipmentCard from "./equipmentCard"

/** Heading for equipment without a category on the public form. */
const OTHERS_CATEGORY = "Autres"

/**
 * Availability of the equipment list for the currently selected dates:
 * - `no-dates`: the form has no valid date range yet, quantities are gated.
 * - `loading`: a fresh availability lookup is in flight.
 * - `ready`: per-equipment remaining quantities for the selected range.
 * - `provisional`: the lookup failed; catalog stock is used as a fallback.
 */
export type EquipmentAvailabilityState =
    | { status: "no-dates" }
    | { status: "loading" }
    | { status: "ready"; availability: Record<string, number> }
    | { status: "provisional" }

export default function EquipmentSelection({
    equipmentList,
    name,
    onChange,
    availability
}: {
    equipmentList: BagadAssoEquipment[]
    name?: string
    onChange?: (value: string) => void
    availability: EquipmentAvailabilityState
}) {
    const [selectedEquipment, setSelectedEquipment] = useState<{
        [key: number]: number
    }>({})
    const isInitialMount = useRef(true)
    const notifyChange = useEffectEvent((value: string) => onChange?.(value))

    const controlsDisabled =
        availability.status === "no-dates" || availability.status === "loading"

    const maxFor = (equipment: BagadAssoEquipment): number =>
        availability.status === "ready"
            ? (availability.availability[String(equipment.id)] ?? 0)
            : equipment.quantity

    const availabilityLabelFor = (equipment: BagadAssoEquipment): string => {
        switch (availability.status) {
            case "no-dates":
                return `Stock total : ${equipment.quantity}`
            case "loading":
                return "Vérification des disponibilités…"
            case "provisional":
                return `Disponible (provisoire) : ${equipment.quantity}`
            case "ready": {
                const max = maxFor(equipment)
                return max === 0
                    ? "Indisponible pour ces dates"
                    : `Disponible pour vos dates : ${max}`
            }
        }
    }

    // Reduce selected quantities to the current maximum during render, so any
    // availability change (date change, refetch after a submit conflict, …)
    // immediately flows into what is displayed, serialized and billed — with a
    // visible explanation of the adjustment.
    const adjustments: string[] = []
    const effectiveSelection: { [key: number]: number } = {}
    for (const equipment of equipmentList) {
        const quantity = selectedEquipment[equipment.id] ?? 0
        if (quantity === 0) continue
        if (controlsDisabled) {
            // Without a fresh availability result the selection is preserved.
            effectiveSelection[equipment.id] = quantity
            continue
        }
        const max = maxFor(equipment)
        if (quantity > max) {
            if (max === 0) {
                // Not "removed": the raw selection is kept and restored if the
                // user switches back to dates where the item is available.
                adjustments.push(
                    `« ${equipment.name} » a été réduit de ${quantity} à 0 (indisponible pour ces dates).`
                )
            } else {
                effectiveSelection[equipment.id] = max
                adjustments.push(
                    `« ${equipment.name} » a été réduit de ${quantity} à ${max} (disponibilité insuffisante pour ces dates).`
                )
            }
        } else {
            effectiveSelection[equipment.id] = quantity
        }
    }

    const handleQuantityChange = (id: number, quantity: number) => {
        setSelectedEquipment((prev) => ({
            ...prev,
            [id]: quantity
        }))
    }

    const selectedEquipmentJson = JSON.stringify(
        Object.entries(effectiveSelection)
            .map(([id, quantity]) => ({
                id: Number.parseInt(id, 10),
                quantity
            }))
            .filter((item) => item.quantity > 0)
    )
    const totalGuarantee = Object.entries(effectiveSelection).reduce(
        (total, [id, quantity]) => {
            const equipment = equipmentList.find(
                (item) => item.id === Number.parseInt(id, 10)
            )
            return total + (equipment ? equipment.deposit * quantity : 0)
        },
        0
    )

    useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false
            return
        }
        notifyChange(selectedEquipmentJson)
    }, [selectedEquipmentJson])

    // Group the catalog by category; items without one fall under "Autres".
    const groups = Object.entries(
        Object.groupBy(equipmentList, ({ category }) => category?.trim() ?? "")
    )
        .map(([category, items]) => ({
            category: category || OTHERS_CATEGORY,
            items: items ?? []
        }))
        .sort((a, b) => {
            if (a.category === OTHERS_CATEGORY) return 1
            if (b.category === OTHERS_CATEGORY) return -1
            return a.category.localeCompare(b.category, "fr")
        })
    // A single group needs no heading.
    const showHeadings = groups.length > 1

    return (
        <div>
            {availability.status === "no-dates" && (
                <p className="text-muted-foreground mb-2 text-sm leading-relaxed">
                    Sélectionnez d'abord les dates de votre évènement pour
                    connaître les disponibilités du matériel.
                </p>
            )}
            {availability.status === "loading" && (
                <p className="text-muted-foreground mb-2 flex items-center gap-2 text-sm">
                    <LoadingRing className="shrink-0" />
                    <span>Mise à jour des disponibilités…</span>
                </p>
            )}
            {availability.status === "provisional" && (
                <p className="text-muted-foreground mb-2 text-sm leading-relaxed">
                    Impossible de vérifier les disponibilités pour vos dates :
                    le stock total est affiché à titre provisoire.
                </p>
            )}
            {adjustments.length > 0 && (
                <Alert className="mb-4">
                    <AlertTitle>Quantités ajustées</AlertTitle>
                    <AlertDescription>
                        <ul className="list-disc pl-4">
                            {adjustments.map((message) => (
                                <li key={message}>{message}</li>
                            ))}
                        </ul>
                    </AlertDescription>
                </Alert>
            )}
            {groups.map(({ category, items }) => (
                <section key={category} className="mb-6 last:mb-0">
                    {showHeadings && (
                        <h3 className="text-muted-foreground mb-2 text-sm font-semibold">
                            {category}
                        </h3>
                    )}
                    <ul className="divide-border divide-y">
                        {items.map((equipment) => (
                            <EquipmentCard
                                key={equipment.id}
                                equipment={equipment}
                                quantity={effectiveSelection[equipment.id] ?? 0}
                                max={maxFor(equipment)}
                                disabled={controlsDisabled}
                                availabilityLabel={availabilityLabelFor(
                                    equipment
                                )}
                                onQuantityChange={handleQuantityChange}
                            />
                        ))}
                    </ul>
                </section>
            ))}
            <input type="hidden" name={name} value={selectedEquipmentJson} />

            <output className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-4">
                <span className="font-semibold">Caution totale :</span>
                <span className="text-lg font-bold tabular-nums">
                    {totalGuarantee.toLocaleString("fr-FR", {
                        style: "currency",
                        currency: "EUR"
                    })}
                </span>
            </output>
        </div>
    )
}
