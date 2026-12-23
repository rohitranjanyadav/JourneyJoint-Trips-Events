import { Eye, EyeOff } from "lucide-react"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { Link, useLocation, useNavigate } from "react-router-dom"
import type { z } from "zod"

import { LoginBody, MIN_PASSWORD_LENGTH, RegisterBody } from "@/contract"
import { postAuthDestination } from "@/lib/authRedirect"
import { errorMessage } from "@/services/api"
import useAuthStore from "@/store/useAuthStore"

export type AuthMode = "signIn" | "signUp"
type Field = "name" | "email" | "password"
type FieldErrors = Partial<Record<Field, string>>

function fieldErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {}
  for (const issue of error.issues) {
    const field = issue.path[0]
    if ((field === "name" || field === "email" || field === "password") && !errors[field]) {
      errors[field] = issue.message
    }
  }
  return errors
}

interface LandingAuthDialogProps {
  mode: AuthMode | null
  onClose: () => void
  onSwitchMode: (mode: AuthMode) => void
  onRestoreFocus: () => void
}

const LandingAuthDialog = ({ mode, onClose, onSwitchMode, onRestoreFocus }: LandingAuthDialogProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const signIn = useAuthStore((state) => state.signIn)
  const signUp = useAuthStore((state) => state.signUp)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (mode && !dialog.open) dialog.showModal()
    if (!mode && dialog.open) {
      dialog.close()
      onRestoreFocus()
    }
  }, [mode, onRestoreFocus])

  useEffect(() => {
    setName("")
    setPassword("")
    setShowPassword(false)
    setSubmitted(false)
    setSubmitError("")
  }, [mode])

  const isSignUp = mode === "signUp"
  const title = isSignUp ? "Pack your jhola" : "Welcome back"
  const validation = isSignUp
    ? RegisterBody.safeParse({ name, email, password })
    : LoginBody.safeParse({ email, password })
  const errors = submitted && !validation.success ? fieldErrors(validation.error) : {}

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!mode || busy) return

    setSubmitted(true)
    if (!validation.success) {
      setSubmitError("")
      return
    }

    setSubmitError("")
    setBusy(true)
    try {
      if (isSignUp) await signUp({ name, email, password })
      else await signIn({ email, password })
      navigate(postAuthDestination(location.search), { replace: true })
    } catch (error) {
      setSubmitError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      className="landing-auth-dialog"
      ref={dialogRef}
      aria-labelledby="landing-auth-title"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault()
          onClose()
        }
      }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="landing-auth-heading">
        <div>
          <p className="landing-auth-brand">jhola</p>
          <h2 id="landing-auth-title">{title}</h2>
        </div>
        <button
          type="button"
          className="landing-dialog-close"
          aria-label="Close"
          onClick={onClose}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>

      <form className="landing-auth-form" onSubmit={submit} noValidate>
        {isSignUp && (
          <label className="landing-auth-field">
            <span>Name</span>
            <input
              type="text"
              name="name"
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? "landing-name-error" : undefined}
              disabled={busy}
            />
            {errors.name && <span className="landing-field-error" id="landing-name-error">{errors.name}</span>}
          </label>
        )}

        <label className="landing-auth-field">
          <span>Email</span>
          <input
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "landing-email-error" : undefined}
            disabled={busy}
          />
          {errors.email && <span className="landing-field-error" id="landing-email-error">{errors.email}</span>}
        </label>

        <label className="landing-auth-field">
          <span>Password</span>
          <div className="landing-password-wrap">
            <input
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete={isSignUp ? "new-password" : "current-password"}
              minLength={isSignUp ? MIN_PASSWORD_LENGTH : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "landing-password-error" : undefined}
              disabled={busy}
            />
            <button
              type="button"
              className="landing-password-toggle"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              disabled={busy}
            >
              {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            </button>
          </div>
          {errors.password && <span className="landing-field-error" id="landing-password-error">{errors.password}</span>}
        </label>

        {submitError && <p className="landing-submit-error" role="alert">{submitError}</p>}

        <button type="submit" className="landing-button landing-auth-submit" disabled={busy}>
          {busy ? "Please wait..." : isSignUp ? "Create account" : "Log in"}
        </button>
      </form>

      <p className="landing-auth-legal">
        By continuing, you agree to Jhola’s <Link to="/terms">Terms of Service</Link> and{" "}
        <Link to="/privacy">Privacy Policy</Link>.
      </p>

      <p className="landing-auth-switch">
        {isSignUp ? "Already have an account? " : "New to jhola? "}
        <button
          type="button"
          onClick={() => onSwitchMode(isSignUp ? "signIn" : "signUp")}
          disabled={busy}
        >
          {isSignUp ? "Log in" : "Sign up"}
        </button>
      </p>
    </dialog>
  )
}

export default LandingAuthDialog
