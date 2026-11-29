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
        <li className="grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 py-4 sm:grid-cols-[5rem_minmax(0,1fr)_auto] sm:gap-x-5">
            <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg">
                {equipment.imagePath ? (
                    <img
                        width={300}
                        height={300}
                        src={storage
                            .from("equipment-pictures")
                            .getPublicUrl(equipment.imagePath)}
                        alt={equipment.name}
                        className="h-full w-full object-contain"
                    />
                ) : (
                    <div
                        aria-hidden="true"
                        className="text-muted-foreground text-center text-xs"
                    >
                        Pas d'image
                    </div>
                )}
            </div>
            <div className="min-w-0 space-y-1">
                <h3 className="text-foreground text-base leading-snug font-semibold">
                    {equipment.name}
                </h3>
                <p className="text-muted-foreground text-sm">
                    {availabilityLabel}
                </p>
                <p className="text-muted-foreground text-sm">{`Caution par objet: ${equipment.deposit}€`}</p>
            </div>
            <div className="col-start-2 sm:col-start-auto">
                <NumberInput
                    name={equipment.id.toString()}
                    min={0}
                    max={max}
                    value={quantity}
                    disabled={disabled || max === 0}
                    className="w-32"
                    aria-label={`Quantité : ${equipment.name}`}
                    onChange={(value) => onQuantityChange(equipment.id, value)}
                />
            </div>
        </li>
    )
}
