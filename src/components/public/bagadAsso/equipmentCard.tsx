import NumberInput from "@/components/ui/input/numberInput"
import type { BagadAssoEquipment } from "@/generated/prisma/client"
import { StorageUtils } from "@/helpers/supabase/storageUtils"

type EquipmentCardProps = {
    equipment: BagadAssoEquipment
    /** Currently selected quantity for this equipment. */
    quantity: number
    /** Maximum selectable quantity for the selected dates. */
    max: number
    disabled?: boolean
    /** French sentence describing the current availability. */
    availabilityLabel: string
    onQuantityChange: (id: number, quantity: number) => void
}

const storage = new StorageUtils()

export default function EquipmentCard({
    equipment,
    quantity,
    max,
    disabled = false,
    availabilityLabel,
    onQuantityChange
}: EquipmentCardProps) {
    return (
        <div className="border-grey-300 flex h-full flex-col rounded-lg border p-4">
            <div className="mb-4 w-full">
                {equipment.imagePath ? (
                    <img
                        width={300}
                        height={300}
                        src={storage
                            .from("equipment-pictures")
                            .getPublicUrl(equipment.imagePath)}
                        alt={equipment.name}
                        className="aspect-square"
                    />
                ) : (
                    <div
                        aria-hidden="true"
                        className="flex aspect-square h-min w-full items-center justify-center bg-gray-200"
                    >
                        Pas d'image
                    </div>
                )}
            </div>
            <h3 className="mb-2 text-lg font-semibold">{equipment.name}</h3>
            <p className="mb-1 text-sm text-gray-600">{availabilityLabel}</p>
            <p className="mb-4 text-sm text-gray-600">{`Caution par objet: ${equipment.deposit}€`}</p>
            <div className="mt-auto">
                <NumberInput
                    name={equipment.id.toString()}
                    min={0}
                    max={max}
                    value={quantity}
                    disabled={disabled || max === 0}
                    className="w-full"
                    aria-label={`Quantité : ${equipment.name}`}
                    onChange={(value) => onQuantityChange(equipment.id, value)}
                />
            </div>
        </div>
    )
}
