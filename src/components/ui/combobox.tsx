"use client"

import type React from "react"
import { useId, useMemo, useRef, useState } from "react"

import { Input } from "@/components/ui/input"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

type ComboboxProps = {
    id?: string
    value: string
    onChange: (value: string) => void
    onBlur?: () => void
    /** Suggested values; purely advisory — free text is always allowed. */
    suggestions: readonly string[]
    placeholder?: string
    disabled?: boolean
    "aria-invalid"?: boolean
    className?: string
}

/**
 * Editable combobox: a free-text input with a suggestion list. The value is
 * always whatever the user typed or picked — suggestions are never enforced,
 * so typing a new label "creates" it simply by being saved as entered.
 */
export default function Combobox({
    id,
    value,
    onChange,
    onBlur,
    suggestions,
    placeholder,
    disabled,
    "aria-invalid": ariaInvalid,
    className
}: ComboboxProps): React.ReactElement {
    const [open, setOpen] = useState(false)
    const [active, setActive] = useState(-1)
    // Filter only while typing; focusing shows every suggestion.
    const [query, setQuery] = useState("")
    const inputRef = useRef<HTMLInputElement>(null)

    const baseId = useId()
    const listboxId = `${baseId}-listbox`
    const optionId = (i: number): string => `${baseId}-option-${i}`

    const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase()
        if (!needle) return suggestions
        return suggestions.filter((suggestion) =>
            suggestion.toLowerCase().includes(needle)
        )
    }, [suggestions, query])
    // Open whenever suggestions exist, even when none match the query, so
    // the "no match" hint below is reachable.
    const showList = open && suggestions.length > 0

    const select = (suggestion: string): void => {
        onChange(suggestion)
        setQuery("")
        setOpen(false)
        setActive(-1)
    }

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
        onChange(e.target.value)
        setQuery(e.target.value)
        setActive(-1)
        if (suggestions.length > 0) setOpen(true)
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
        if (e.key === "Escape") {
            setOpen(false)
            setActive(-1)
            return
        }
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            // Reopen on arrow keys, per the ARIA combobox pattern.
            if (!showList) {
                if (suggestions.length > 0) {
                    e.preventDefault()
                    setOpen(true)
                    setActive(e.key === "ArrowDown" ? 0 : -1)
                }
                return
            }
            if (filtered.length === 0) return
            e.preventDefault()
            setActive((i) =>
                e.key === "ArrowDown"
                    ? (i + 1) % filtered.length
                    : i <= 0
                      ? filtered.length - 1
                      : i - 1
            )
            return
        }
        if (e.key === "Enter") {
            const suggestion = filtered[active]
            if (showList && suggestion !== undefined) {
                e.preventDefault()
                select(suggestion)
            }
        }
    }

    return (
        <Popover open={showList} onOpenChange={setOpen}>
            <div className={cn("relative", className)}>
                <PopoverAnchor asChild>
                    <Input
                        ref={inputRef}
                        id={id}
                        value={value}
                        onChange={handleChange}
                        onKeyDown={handleKeyDown}
                        onFocus={() => {
                            if (suggestions.length > 0) setOpen(true)
                        }}
                        onBlur={onBlur}
                        placeholder={placeholder}
                        disabled={disabled}
                        autoComplete="off"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-haspopup="listbox"
                        aria-expanded={showList}
                        aria-controls={showList ? listboxId : undefined}
                        aria-activedescendant={
                            active >= 0 ? optionId(active) : undefined
                        }
                        aria-invalid={ariaInvalid}
                    />
                </PopoverAnchor>

                <PopoverContent
                    align="start"
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    onInteractOutside={(e) => {
                        // Keep open when clicking the input itself (the anchor
                        // is not the trigger, so Radix would otherwise dismiss).
                        if (
                            e.target instanceof Node &&
                            inputRef.current?.contains(e.target)
                        ) {
                            e.preventDefault()
                        }
                    }}
                    className="w-(--radix-popover-trigger-width) p-1"
                >
                    <div id={listboxId} role="listbox" aria-label="Suggestions">
                        {filtered.map((suggestion, i) => (
                            <div
                                key={suggestion}
                                id={optionId(i)}
                                role="option"
                                tabIndex={-1}
                                aria-selected={suggestion === value}
                                onMouseEnter={() => setActive(i)}
                                onMouseDown={(e) => {
                                    e.preventDefault()
                                    select(suggestion)
                                }}
                                className={cn(
                                    "cursor-pointer rounded-sm px-2 py-1.5 text-sm",
                                    active === i &&
                                        "bg-accent text-accent-foreground"
                                )}
                            >
                                {suggestion}
                            </div>
                        ))}
                    </div>
                    {filtered.length === 0 && (
                        <p className="text-muted-foreground px-2 py-1.5 text-sm">
                            Aucune suggestion correspondante — votre texte sera
                            conservé tel quel.
                        </p>
                    )}
                </PopoverContent>
            </div>
        </Popover>
    )
}
