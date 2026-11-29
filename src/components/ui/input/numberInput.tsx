"use client"
import { type ChangeEvent, useState } from "react"

import { clamp } from "@/helpers/math"
import { cn } from "@/lib/utils"

type NumberInputProps = {
    name: string
    min?: number
    max?: number
    step?: number
    defaultValue?: number
    /** Controlled value; when given, the parent owns the displayed number. */
    value?: number
    disabled?: boolean
    placeholder?: string
    className?: string
    "aria-label"?: string
    onChange?: (value: number) => void
}

export default function NumberInput({
    name,
    min = 0,
    max = 999999999,
    step = 1,
    defaultValue = 0,
    value: valueProp,
    disabled = false,
    placeholder = "0",
    className,
    "aria-label": ariaLabel,
    onChange
}: NumberInputProps) {
    const [internalValue, setInternalValue] = useState<number>(defaultValue)
    const number = valueProp ?? internalValue

    const updateNumber = (newValue: number) => {
        const clampedValue = clamp(newValue, min, max)
        if (valueProp === undefined) {
            setInternalValue(clampedValue)
        }
        if (onChange) {
            onChange(clampedValue)
        }
    }

    const decrement = () => {
        updateNumber(number - step)
    }

    const increment = () => {
        updateNumber(number + step)
    }

    const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
        const newValue = Number(event.target.value)
        if (Number.isNaN(newValue)) {
            // React only rewrites the input when the controlled value changes,
            // so invalid text has to be reverted here.
            event.target.value = String(number)
            return
        }
        const clampedValue = clamp(newValue, min, max)
        if (clampedValue !== newValue) {
            // Same: when the state is already at the limit, no re-render
            // would fix the displayed text.
            event.target.value = String(clampedValue)
        }
        updateNumber(clampedValue)
    }

    return (
        <div
            className={cn(
                "border-input bg-background focus-within:border-ring focus-within:ring-ring/50 flex h-11 max-w-[12rem] items-stretch overflow-hidden rounded-xl border shadow-xs transition-[color,box-shadow] focus-within:ring-[3px]",
                className
            )}
        >
            <button
                type="button"
                onClick={decrement}
                disabled={disabled || number === min}
                aria-label="Diminuer la quantité"
                className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex aspect-square items-center justify-center transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-40"
            >
                <svg
                    className="size-3"
                    aria-hidden="true"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 18 2"
                >
                    <path
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M1 1h16"
                    />
                </svg>
            </button>
            <input
                type="text"
                id={name}
                name={name}
                min={min}
                max={max}
                onChange={handleChange}
                aria-label={ariaLabel}
                className="border-input disabled:text-muted-foreground min-w-0 flex-1 rounded-none border-x bg-transparent text-center text-sm font-medium outline-none disabled:cursor-not-allowed"
                placeholder={placeholder}
                value={number}
                disabled={disabled}
                required
            />
            <button
                type="button"
                onClick={increment}
                disabled={disabled || number === max}
                aria-label="Augmenter la quantité"
                className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring flex aspect-square items-center justify-center transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-40"
            >
                <svg
                    className="size-3"
                    aria-hidden="true"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 18 18"
                >
                    <path
                        stroke="currentColor"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M9 1v16M1 9h16"
                    />
                </svg>
            </button>
        </div>
    )
}
