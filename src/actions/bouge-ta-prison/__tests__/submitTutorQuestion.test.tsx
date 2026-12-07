import { beforeEach, describe, expect, it, vi } from "vitest"

import { validTutorQuestion } from "@/test/factories/bougeTaPrison"
import {
    captchaModule,
    chain,
    dbModule,
    emailModule,
    reactEmailRenderModule,
    sentryModule,
    stdEnvModule
} from "@/test/mocks"

const stdenv = vi.hoisted(() => ({ isDevelopment: false }))
const h = vi.hoisted(() => ({
    insert: vi.fn(),
    values: vi.fn(),
    sendEmail: vi.fn(),
    verifyCaptcha: vi.fn(),
    captureActionError: vi.fn()
}))

vi.mock("std-env", () => stdEnvModule(stdenv))
vi.mock("@/helpers/captcha/verify", () => captchaModule(h.verifyCaptcha))
vi.mock("@/db", () => dbModule({ insert: h.insert }))
vi.mock("@/helpers/email", () => emailModule(h.sendEmail))
vi.mock("react-email", () => reactEmailRenderModule())
vi.mock("@/lib/sentry", () => sentryModule(h.captureActionError))

import { submitTutorQuestion } from "../submitTutorQuestion"

beforeEach(() => {
    stdenv.isDevelopment = false
    h.verifyCaptcha.mockResolvedValue(true)
    h.insert.mockImplementation(() => ({ values: h.values }))
    h.values.mockImplementation(() => chain([{ id: 1 }]))
    h.sendEmail.mockResolvedValue({ success: true })
})

describe("submitTutorQuestion", () => {
    it("rejects an invalid payload before any side effect", async () => {
        const res = await submitTutorQuestion(
            validTutorQuestion({ email: "nope" })
        )
        expect(res).toEqual({
            success: false,
            error: "Un ou plusieurs champs sont invalides."
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("fails when the captcha is invalid", async () => {
        h.verifyCaptcha.mockResolvedValue(false)
        const res = await submitTutorQuestion(validTutorQuestion())
        expect(res).toEqual({
            success: false,
            error: "La vérification CAPTCHA a échoué. Veuillez réessayer."
        })
        expect(h.insert).not.toHaveBeenCalled()
    })

    it("captures and fails when the db insert throws", async () => {
        h.insert.mockImplementationOnce(() => ({
            values: () => {
                const c = chain([])
                c.returning.mockReturnValueOnce(
                    Promise.reject(new Error("db down"))
                )
                return c
            }
        }))
        const res = await submitTutorQuestion(validTutorQuestion())
        expect(res).toEqual({
            success: false,
            error: "Echec de l'enregistrement de la question. Veuillez réessayer."
        })
        expect(h.captureActionError).toHaveBeenCalledOnce()
    })

    it("still succeeds when the notification email fails (handled inside sendEmail)", async () => {
        h.sendEmail.mockResolvedValue({ success: false })
        const res = await submitTutorQuestion(validTutorQuestion())
        expect(res).toEqual({ success: true })
        expect(h.insert).toHaveBeenCalledOnce()
        expect(h.captureActionError).not.toHaveBeenCalled()
    })

    it("persists, emails and revalidates on the happy path", async () => {
        const res = await submitTutorQuestion(validTutorQuestion())
        expect(res).toEqual({ success: true })
        expect(h.values).toHaveBeenCalledWith(
            expect.objectContaining({
                firstName: "Lea",
                lastName: "Martin",
                email: "lea@example.com",
                major: "Droit",
                studyYear: "M1",
                question: "Comment devenir tuteur ?"
            })
        )
        expect(h.sendEmail).toHaveBeenCalledOnce()
    })
})
