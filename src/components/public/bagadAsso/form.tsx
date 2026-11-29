import { useForm, useStore } from "@tanstack/react-form"
import {
    QueryClient,
    QueryClientProvider,
    useQuery
} from "@tanstack/react-query"
import { actions } from "astro:actions"
import { format } from "date-fns"
import { fr } from "date-fns/locale"
import { CalendarIcon } from "lucide-react"
import { useCallback, useMemo, useState } from "react"

import type { FormState } from "@/actions/bagadAsso/submitBagadAssoFormAction"
import { Captcha } from "@/components/captcha"
import LoadingRing from "@/components/dashboard/loadingRing"
import FormSuccess from "@/components/public/formSuccess"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Field,
    FieldDescription,
    FieldError,
    FieldGroup,
    FieldLabel,
    FieldSeparator
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import LocationPicker from "@/components/ui/location/locationPicker"
import {
    Popover,
    PopoverContent,
    PopoverTrigger
} from "@/components/ui/popover"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue
} from "@/components/ui/select"
import type { BagadAssoEquipment } from "@/generated/prisma/client"
import { toUtcMidnight } from "@/helpers/eventDate"
import { useInitialNow } from "@/hooks/useInitialNow"
import { cn } from "@/lib/utils"

import EquipmentSelection, {
    type EquipmentAvailabilityState
} from "./equipmentSelection"
import {
    BagadAssoClientFormSchema,
    type BagadAssoFormData,
    eventTypes
} from "./form-schema"

interface BagadAssoFormProps {
    equipmentList: BagadAssoEquipment[]
}

// Separate component for validation errors that can re-render independently
function CaptchaValidation({
    isTouched,
    isValid,
    errors
}: {
    isTouched: boolean
    isValid: boolean
    errors: ({ message?: string } | string | undefined)[]
}) {
    const isInvalid = isTouched && !isValid
    if (!isInvalid) return null
    return <FieldError errors={errors} />
}

export default function BagadAssoForm({ equipmentList }: BagadAssoFormProps) {
    // A per-island client keeps the public form's availability cache
    // isolated from the rest of the page.
    const [queryClient] = useState(
        () =>
            new QueryClient({
                defaultOptions: {
                    queries: { retry: 1, refetchOnWindowFocus: false }
                }
            })
    )
    return (
        <QueryClientProvider client={queryClient}>
            <BagadAssoFormContent equipmentList={equipmentList} />
        </QueryClientProvider>
    )
}

function BagadAssoFormContent({ equipmentList }: BagadAssoFormProps) {
    const [formState, setFormState] = useState<FormState | undefined>(undefined)
    const [pending, setPending] = useState(false)
    // Bumped after every failed submit: the key remounts <Captcha /> with a
    // fresh puzzle, since each attempt consumes the token it was solved with.
    const [captchaNonce, setCaptchaNonce] = useState(0)
    const now = useInitialNow()

    const form = useForm({
        defaultValues: {
            associationName: "",
            associationEmail: "",
            referentLastName: "",
            referentFirstName: "",
            referentPosition: "",
            referentEmail: "",
            referentPhone: "",
            eventName: "",
            eventType: "",
            eventDate: undefined as Date | undefined,
            eventEndDate: undefined as Date | undefined,
            eventAddress: "",
            eventParticipants: 1,
            equipment: "[]",
            termsAccepted: false,
            captchaToken: ""
        },
        validators: {
            onChange: BagadAssoClientFormSchema,
            onSubmit: BagadAssoClientFormSchema
        },
        onSubmit: async ({ value }) => {
            // Prepare the data for the server action
            const submitData: BagadAssoFormData = {
                associationName: value.associationName,
                associationEmail: value.associationEmail,
                referentLastName: value.referentLastName,
                referentFirstName: value.referentFirstName,
                referentPosition: value.referentPosition,
                referentEmail: value.referentEmail,
                referentPhone: value.referentPhone,
                eventName: value.eventName,
                eventType: value.eventType,
                eventDate: toUtcMidnight(value.eventDate ?? new Date()),
                eventEndDate: toUtcMidnight(value.eventEndDate ?? new Date()),
                eventAddress: value.eventAddress,
                eventParticipants: value.eventParticipants,
                equipment: value.equipment,
                termsAccepted: value.termsAccepted as true,
                captchaToken: value.captchaToken
            }

            setPending(true)
            const { data, error } =
                await actions.bagadAsso.submitBagadAssoFormAction(submitData)
            setPending(false)
            if (error || !data.success) {
                // The attempt consumed the single-use CAPTCHA token: re-arm
                // the widget and drop the stale token so the request cannot
                // be resent without solving it again.
                setCaptchaNonce((nonce) => nonce + 1)
                form.setFieldValue("captchaToken", "")
            }
            if (error) {
                setFormState({
                    success: false,
                    error: "Une erreur est survenue. Veuillez réessayer."
                })
                return
            }
            if (!data.success && data.availabilityConflict) {
                // The server rejected the request because availability changed:
                // refresh the selected range. The adjusted availability flows
                // back into the equipment selection with a visible notice,
                // while the rest of the form is preserved for resubmission.
                void availabilityQuery.refetch()
            }
            setFormState(data)
        }
    })

    const eventDate = useStore(form.store, (state) => state.values.eventDate)
    const eventEndDate = useStore(
        form.store,
        (state) => state.values.eventEndDate
    )
    // The pickers return local-midnight dates; normalize to UTC midnights so
    // the availability lookup matches the server's date-only comparison.
    const period = useMemo(() => {
        if (!(eventDate instanceof Date) || !(eventEndDate instanceof Date)) {
            return null
        }
        if (eventEndDate < eventDate) return null
        return {
            start: toUtcMidnight(eventDate),
            end: toUtcMidnight(eventEndDate)
        }
    }, [eventDate, eventEndDate])

    const availabilityQuery = useQuery({
        queryKey: [
            "bagadAssoEquipmentAvailability",
            period?.start.toISOString() ?? null,
            period?.end.toISOString() ?? null
        ],
        enabled: period !== null,
        staleTime: 30_000,
        queryFn: async () => {
            if (!period) {
                throw new Error("Les dates de l'évènement sont requises.")
            }
            const { data, error } =
                await actions.bagadAsso.getEquipmentAvailabilityAction({
                    eventDate: period.start,
                    eventEndDate: period.end
                })
            if (error || !data.success) {
                throw new Error(
                    "Impossible de vérifier les disponibilités. Veuillez réessayer."
                )
            }
            return data.value
        }
    })

    const availability: EquipmentAvailabilityState = useMemo(() => {
        if (period === null) return { status: "no-dates" }
        if (availabilityQuery.data !== undefined) {
            return { status: "ready", availability: availabilityQuery.data }
        }
        if (availabilityQuery.isPending) return { status: "loading" }
        // The lookup failed: fall back to catalog stock, clearly marked as
        // provisional so the form stays usable. The server rechecks at submit.
        return { status: "provisional" }
    }, [period, availabilityQuery.data, availabilityQuery.isPending])

    // Stable callback for captcha - form.setFieldValue is stable
    const handleCaptchaComplete = useCallback(
        (token: string) => {
            form.setFieldValue("captchaToken", token)
            form.setFieldMeta("captchaToken", (prev) => ({
                ...prev,
                isTouched: true
            }))
        },
        [form]
    )

    if (formState?.success) {
        return (
            <FormSuccess>
                <Card className="mx-auto w-full max-w-4xl" variant="ghost">
                    <CardContent className="pt-6">
                        <Alert className="border-green-600 text-green-600">
                            <AlertTitle>Succès</AlertTitle>
                            <AlertDescription>
                                Votre demande de prêt de matériel a été envoyée
                                avec succès. Nous vous contacterons
                                prochainement.
                            </AlertDescription>
                        </Alert>
                    </CardContent>
                </Card>
            </FormSuccess>
        )
    }

    return (
        <Card className="w-full max-w-4xl" variant="ghost">
            <CardHeader>
                <CardTitle className="text-3xl font-bold">
                    Formulaire de demande
                </CardTitle>
                <CardDescription>
                    Remplissez ce formulaire pour demander un prêt de matériel
                    pour votre évènement associatif. Tous les champs sont
                    obligatoires sauf mention contraire.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form
                    id="bagad-asso-form"
                    onSubmit={(e) => {
                        e.preventDefault()
                        form.handleSubmit()
                    }}
                >
                    <FieldGroup>
                        {/* Section: Association Information */}
                        <div className="space-y-4">
                            <h3 className="text-lg font-semibold">
                                Informations sur l'association
                            </h3>

                            <form.Field
                                name="associationName"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <FieldLabel htmlFor={field.name}>
                                                Nom de l'association
                                            </FieldLabel>
                                            <Input
                                                id={field.name}
                                                name={field.name}
                                                value={field.state.value}
                                                onBlur={field.handleBlur}
                                                onChange={(e) =>
                                                    field.handleChange(
                                                        e.target.value
                                                    )
                                                }
                                                aria-invalid={isInvalid}
                                                placeholder="Nom de votre association"
                                            />
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />

                            <form.Field
                                name="associationEmail"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <FieldLabel htmlFor={field.name}>
                                                Email de l'association
                                            </FieldLabel>
                                            <Input
                                                id={field.name}
                                                name={field.name}
                                                type="email"
                                                value={field.state.value}
                                                onBlur={field.handleBlur}
                                                onChange={(e) =>
                                                    field.handleChange(
                                                        e.target.value
                                                    )
                                                }
                                                aria-invalid={isInvalid}
                                                placeholder="contact@association.fr"
                                            />
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />
                        </div>

                        <FieldSeparator />

                        {/* Section: Referent Information */}
                        <div className="space-y-4">
                            <h3 className="text-lg font-semibold">
                                Informations sur le référent
                            </h3>

                            <div className="grid gap-4 md:grid-cols-2">
                                <form.Field
                                    name="referentLastName"
                                    children={(field) => {
                                        const isInvalid =
                                            field.state.meta.isTouched &&
                                            !field.state.meta.isValid
                                        return (
                                            <Field data-invalid={isInvalid}>
                                                <FieldLabel
                                                    htmlFor={field.name}
                                                >
                                                    Nom
                                                </FieldLabel>
                                                <Input
                                                    id={field.name}
                                                    name={field.name}
                                                    value={field.state.value}
                                                    onBlur={field.handleBlur}
                                                    onChange={(e) =>
                                                        field.handleChange(
                                                            e.target.value
                                                        )
                                                    }
                                                    aria-invalid={isInvalid}
                                                    placeholder="Dupont"
                                                />
                                                {isInvalid && (
                                                    <FieldError
                                                        errors={
                                                            field.state.meta
                                                                .errors
                                                        }
                                                    />
                                                )}
                                            </Field>
                                        )
                                    }}
                                />

                                <form.Field
                                    name="referentFirstName"
                                    children={(field) => {
                                        const isInvalid =
                                            field.state.meta.isTouched &&
                                            !field.state.meta.isValid
                                        return (
                                            <Field data-invalid={isInvalid}>
                                                <FieldLabel
                                                    htmlFor={field.name}
                                                >
                                                    Prénom
                                                </FieldLabel>
                                                <Input
                                                    id={field.name}
                                                    name={field.name}
                                                    value={field.state.value}
                                                    onBlur={field.handleBlur}
                                                    onChange={(e) =>
                                                        field.handleChange(
                                                            e.target.value
                                                        )
                                                    }
                                                    aria-invalid={isInvalid}
                                                    placeholder="Jean"
                                                />
                                                {isInvalid && (
                                                    <FieldError
                                                        errors={
                                                            field.state.meta
                                                                .errors
                                                        }
                                                    />
                                                )}
                                            </Field>
                                        )
                                    }}
                                />
                            </div>

                            <form.Field
                                name="referentPosition"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <FieldLabel htmlFor={field.name}>
                                                Poste dans l'association
                                            </FieldLabel>
                                            <Input
                                                id={field.name}
                                                name={field.name}
                                                value={field.state.value}
                                                onBlur={field.handleBlur}
                                                onChange={(e) =>
                                                    field.handleChange(
                                                        e.target.value
                                                    )
                                                }
                                                aria-invalid={isInvalid}
                                                placeholder="Président·e, Trésorier·e, etc."
                                            />
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />

                            <form.Field
                                name="referentEmail"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <FieldLabel htmlFor={field.name}>
                                                Email du référent
                                            </FieldLabel>
                                            <Input
                                                id={field.name}
                                                name={field.name}
                                                type="email"
                                                value={field.state.value}
                                                onBlur={field.handleBlur}
                                                onChange={(e) =>
                                                    field.handleChange(
                                                        e.target.value
                                                    )
                                                }
                                                aria-invalid={isInvalid}
                                                placeholder="jean.dupont@email.fr"
                                            />
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />

                            <form.Field
                                name="referentPhone"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <FieldLabel htmlFor={field.name}>
                                                Téléphone du référent
                                            </FieldLabel>
                                            <Input
                                                id={field.name}
                                                name={field.name}
                                                type="tel"
                                                value={field.state.value}
                                                onBlur={field.handleBlur}
                                                onChange={(e) =>
                                                    field.handleChange(
                                                        e.target.value
                                                    )
                                                }
                                                aria-invalid={isInvalid}
                                                placeholder="06 12 34 56 78"
                                            />
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />
                        </div>

                        <FieldSeparator />

                        {/* Section: Event Information */}
                        <div className="space-y-4">
                            <h3 className="text-lg font-semibold">
                                Informations sur l'évènement
                            </h3>

                            <form.Field
                                name="eventName"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <FieldLabel htmlFor={field.name}>
                                                Nom de l'évènement
                                            </FieldLabel>
                                            <Input
                                                id={field.name}
                                                name={field.name}
                                                value={field.state.value}
                                                onBlur={field.handleBlur}
                                                onChange={(e) =>
                                                    field.handleChange(
                                                        e.target.value
                                                    )
                                                }
                                                aria-invalid={isInvalid}
                                                placeholder="Soirée d'intégration"
                                            />
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />

                            <form.Field
                                name="eventType"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <FieldLabel htmlFor={field.name}>
                                                Type d'évènement
                                            </FieldLabel>
                                            <Select
                                                name={field.name}
                                                value={field.state.value}
                                                onValueChange={(value) => {
                                                    field.handleChange(value)
                                                    field.handleBlur()
                                                }}
                                            >
                                                <SelectTrigger
                                                    id={field.name}
                                                    aria-invalid={isInvalid}
                                                    className="w-full"
                                                >
                                                    <SelectValue placeholder="Sélectionnez un type" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {eventTypes.map((type) => (
                                                        <SelectItem
                                                            key={type.value}
                                                            value={type.value}
                                                        >
                                                            {type.label}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />

                            <div className="grid gap-4 md:grid-cols-2">
                                <form.Field
                                    name="eventDate"
                                    children={(field) => {
                                        const isInvalid =
                                            field.state.meta.isTouched &&
                                            !field.state.meta.isValid
                                        return (
                                            <Field data-invalid={isInvalid}>
                                                <FieldLabel
                                                    htmlFor={field.name}
                                                >
                                                    Date de début de l'évènement
                                                </FieldLabel>
                                                <Popover>
                                                    <PopoverTrigger asChild>
                                                        <Button
                                                            id={field.name}
                                                            variant="outline"
                                                            className={cn(
                                                                "w-full justify-start text-left font-normal",
                                                                !field.state
                                                                    .value &&
                                                                    "text-muted-foreground"
                                                            )}
                                                            aria-invalid={
                                                                isInvalid
                                                            }
                                                        >
                                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                                            {field.state
                                                                .value ? (
                                                                format(
                                                                    field.state
                                                                        .value,
                                                                    "PPP",
                                                                    {
                                                                        locale: fr
                                                                    }
                                                                )
                                                            ) : (
                                                                <span>
                                                                    Sélectionnez
                                                                    une date
                                                                </span>
                                                            )}
                                                        </Button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-auto p-0">
                                                        <Calendar
                                                            mode="single"
                                                            selected={
                                                                field.state
                                                                    .value
                                                            }
                                                            onSelect={(
                                                                date
                                                            ) => {
                                                                field.handleChange(
                                                                    date
                                                                )
                                                                field.handleBlur()
                                                            }}
                                                            disabled={(date) =>
                                                                date < now
                                                            }
                                                            startMonth={now}
                                                        />
                                                    </PopoverContent>
                                                </Popover>
                                                {isInvalid && (
                                                    <FieldError
                                                        errors={
                                                            field.state.meta
                                                                .errors
                                                        }
                                                    />
                                                )}
                                            </Field>
                                        )
                                    }}
                                />

                                <form.Field
                                    name="eventEndDate"
                                    validators={{
                                        // Revalidate when the start date
                                        // changes (linked-fields pattern)
                                        onChangeListenTo: ["eventDate"],
                                        onChange: ({ value, fieldApi }) => {
                                            const start =
                                                fieldApi.form.getFieldValue(
                                                    "eventDate"
                                                )
                                            if (
                                                value &&
                                                start &&
                                                value < start
                                            ) {
                                                return "La date de fin ne peut pas être avant la date de début."
                                            }
                                            return undefined
                                        }
                                    }}
                                    children={(field) => {
                                        const isInvalid =
                                            field.state.meta.isTouched &&
                                            !field.state.meta.isValid
                                        const startDate =
                                            form.getFieldValue("eventDate")
                                        return (
                                            <Field data-invalid={isInvalid}>
                                                <FieldLabel
                                                    htmlFor={field.name}
                                                >
                                                    Date de fin de l'évènement
                                                </FieldLabel>
                                                <Popover>
                                                    <PopoverTrigger asChild>
                                                        <Button
                                                            id={field.name}
                                                            variant="outline"
                                                            className={cn(
                                                                "w-full justify-start text-left font-normal",
                                                                !field.state
                                                                    .value &&
                                                                    "text-muted-foreground"
                                                            )}
                                                            aria-invalid={
                                                                isInvalid
                                                            }
                                                        >
                                                            <CalendarIcon className="mr-2 h-4 w-4" />
                                                            {field.state
                                                                .value ? (
                                                                format(
                                                                    field.state
                                                                        .value,
                                                                    "PPP",
                                                                    {
                                                                        locale: fr
                                                                    }
                                                                )
                                                            ) : (
                                                                <span>
                                                                    Sélectionnez
                                                                    une date
                                                                </span>
                                                            )}
                                                        </Button>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-auto p-0">
                                                        <Calendar
                                                            mode="single"
                                                            selected={
                                                                field.state
                                                                    .value
                                                            }
                                                            onSelect={(
                                                                date
                                                            ) => {
                                                                field.handleChange(
                                                                    date
                                                                )
                                                                field.handleBlur()
                                                            }}
                                                            disabled={(date) =>
                                                                date <
                                                                (startDate ??
                                                                    now)
                                                            }
                                                            startMonth={
                                                                startDate ?? now
                                                            }
                                                        />
                                                    </PopoverContent>
                                                </Popover>
                                                {isInvalid && (
                                                    <FieldError
                                                        errors={
                                                            field.state.meta
                                                                .errors
                                                        }
                                                    />
                                                )}
                                            </Field>
                                        )
                                    }}
                                />

                                <form.Field
                                    name="eventParticipants"
                                    children={(field) => {
                                        const isInvalid =
                                            field.state.meta.isTouched &&
                                            !field.state.meta.isValid
                                        return (
                                            <Field data-invalid={isInvalid}>
                                                <FieldLabel
                                                    htmlFor={field.name}
                                                >
                                                    Nombre de participants
                                                    estimé
                                                </FieldLabel>
                                                <Input
                                                    id={field.name}
                                                    name={field.name}
                                                    type="number"
                                                    min={1}
                                                    value={field.state.value}
                                                    onBlur={field.handleBlur}
                                                    onChange={(e) =>
                                                        field.handleChange(
                                                            Number.parseInt(
                                                                e.target.value,
                                                                10
                                                            ) || 1
                                                        )
                                                    }
                                                    aria-invalid={isInvalid}
                                                    placeholder="50"
                                                />
                                                {isInvalid && (
                                                    <FieldError
                                                        errors={
                                                            field.state.meta
                                                                .errors
                                                        }
                                                    />
                                                )}
                                            </Field>
                                        )
                                    }}
                                />
                            </div>

                            <form.Field
                                name="eventAddress"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <FieldLabel htmlFor={field.name}>
                                                Adresse de l'évènement
                                            </FieldLabel>
                                            <LocationPicker
                                                id={field.name}
                                                value={field.state.value}
                                                onBlur={field.handleBlur}
                                                onChange={field.handleChange}
                                                aria-invalid={isInvalid}
                                                placeholder="1 Place du Parlement, Rennes"
                                            />
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />
                        </div>

                        <FieldSeparator />

                        {/* Section: Equipment Selection */}
                        <div className="space-y-4">
                            <h3 className="text-lg font-semibold">
                                Sélection du matériel
                            </h3>
                            <FieldDescription>
                                Sélectionnez le matériel que vous souhaitez
                                emprunter et indiquez la quantité souhaitée.
                            </FieldDescription>

                            <form.Field
                                name="equipment"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field data-invalid={isInvalid}>
                                            <EquipmentSelection
                                                equipmentList={equipmentList}
                                                name="equipment-input"
                                                availability={availability}
                                                onChange={(value) => {
                                                    field.handleChange(value)
                                                    field.handleBlur()
                                                }}
                                            />
                                            {isInvalid && (
                                                <FieldError
                                                    errors={
                                                        field.state.meta.errors
                                                    }
                                                />
                                            )}
                                        </Field>
                                    )
                                }}
                            />

                            <p className="text-muted-foreground text-sm">
                                Vous ne trouvez pas ce qu'il vous faut ?{" "}
                                <a
                                    href="/projets/bagad-asso/suggestion"
                                    className="link"
                                >
                                    Suggérez du matériel
                                </a>
                            </p>
                        </div>

                        <FieldSeparator />

                        {/* Section: Terms and Captcha */}
                        <div className="space-y-4">
                            <form.Field
                                name="termsAccepted"
                                children={(field) => {
                                    const isInvalid =
                                        field.state.meta.isTouched &&
                                        !field.state.meta.isValid
                                    return (
                                        <Field
                                            orientation="horizontal"
                                            data-invalid={isInvalid}
                                        >
                                            <Checkbox
                                                id={field.name}
                                                name={field.name}
                                                checked={field.state.value}
                                                onCheckedChange={(checked) => {
                                                    field.handleChange(
                                                        checked === true
                                                    )
                                                    field.handleBlur()
                                                }}
                                                aria-invalid={isInvalid}
                                            />
                                            <div className="grid gap-1.5 leading-none">
                                                <FieldLabel
                                                    htmlFor={field.name}
                                                    className="font-normal"
                                                >
                                                    J'accepte la politique de
                                                    confidentialité
                                                </FieldLabel>
                                                <FieldDescription>
                                                    En cochant cette case, vous
                                                    afirmez avoir pris
                                                    connaissance de la{" "}
                                                    <a href="/politique-de-confidentialite">
                                                        politique de
                                                        confidentialité
                                                    </a>{" "}
                                                    et que vous l'acceptez.
                                                </FieldDescription>
                                                {isInvalid && (
                                                    <FieldError
                                                        errors={
                                                            field.state.meta
                                                                .errors
                                                        }
                                                    />
                                                )}
                                            </div>
                                        </Field>
                                    )
                                }}
                            />

                            <div className="pt-4">
                                <Field>
                                    <Captcha
                                        key={captchaNonce}
                                        onComplete={handleCaptchaComplete}
                                    />
                                    <form.Field
                                        name="captchaToken"
                                        children={(field) => (
                                            <CaptchaValidation
                                                isTouched={
                                                    field.state.meta.isTouched
                                                }
                                                isValid={
                                                    field.state.meta.isValid
                                                }
                                                errors={field.state.meta.errors}
                                            />
                                        )}
                                    />
                                </Field>
                            </div>
                        </div>

                        {formState?.error && (
                            <Alert variant="destructive">
                                <AlertTitle>Erreur</AlertTitle>
                                <AlertDescription>
                                    {formState.error}
                                </AlertDescription>
                            </Alert>
                        )}

                        <form.Subscribe
                            selector={(state) => ({
                                submissionAttempts: state.submissionAttempts,
                                isValid: state.isValid,
                                fieldMeta: state.fieldMeta
                            })}
                            children={({
                                submissionAttempts,
                                isValid,
                                fieldMeta
                            }) => {
                                if (submissionAttempts === 0 || isValid)
                                    return null

                                const fieldLabels: Record<string, string> = {
                                    associationName: "Nom de l'association",
                                    associationEmail: "Email de l'association",
                                    referentLastName: "Nom du référent",
                                    referentFirstName: "Prénom du référent",
                                    referentPosition:
                                        "Poste dans l'association",
                                    referentEmail: "Email du référent",
                                    referentPhone: "Numéro de téléphone",
                                    eventName: "Nom de l'évènement",
                                    eventType: "Type de l'évènement",
                                    eventDate: "Date de début de l'évènement",
                                    eventEndDate: "Date de fin de l'évènement",
                                    eventAddress: "Adresse de l'évènement",
                                    eventParticipants: "Nombre de participants",
                                    equipment: "Matériel",
                                    termsAccepted: "Conditions d'utilisation",
                                    captchaToken: "Captcha"
                                }

                                const invalidFields = Object.entries(fieldMeta)
                                    .filter(([, meta]) => !meta.isValid)
                                    .map(([name]) => fieldLabels[name] ?? name)

                                return (
                                    <Alert variant="destructive">
                                        <AlertTitle>
                                            Merci de vérifier tous les champs
                                            obligatoires
                                        </AlertTitle>
                                        {invalidFields.length > 0 && (
                                            <AlertDescription>
                                                Champs invalides :{" "}
                                                {invalidFields.join(", ")}
                                            </AlertDescription>
                                        )}
                                    </Alert>
                                )
                            }}
                        />

                        <div className="flex justify-end gap-4 pt-4">
                            <Button
                                type="submit"
                                disabled={pending}
                                className="min-w-32"
                            >
                                {pending ? (
                                    <LoadingRing />
                                ) : (
                                    "Envoyer la demande"
                                )}
                            </Button>
                        </div>
                    </FieldGroup>
                </form>
            </CardContent>
        </Card>
    )
}
