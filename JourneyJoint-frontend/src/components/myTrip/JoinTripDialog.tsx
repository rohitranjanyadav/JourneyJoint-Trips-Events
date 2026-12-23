import { useEffect, useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/TextField"
import { ApiError, errorMessage } from "@/services/api"
import useMyTrips from "@/hooks/useMyTrips"
import type { Trip } from "@/contract"

interface JoinTripDialogProps {
  open: boolean
  onClose: () => void
  onSuccess: (trip: Trip) => void
  initialInviteCode?: string
}

function joinErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) {
    return "We couldn't find an active trip with that code. Check it and try again."
  }
  if (error instanceof ApiError && error.status === 400) {
    return "You're already a member of this trip."
  }
  return errorMessage(error, "We couldn't join that trip. Try again.")
}

function JoinTripDialog({ open, onClose, onSuccess, initialInviteCode = "" }: JoinTripDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { joinTrip } = useMyTrips()
  const [inviteCode, setInviteCode] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  useEffect(() => {
    if (!open) return
    setInviteCode(initialInviteCode)
    setError("")
  }, [initialInviteCode, open])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError("")
    try {
      const trip = await joinTrip(inviteCode)
      onSuccess(trip)
    } catch (submitError) {
      setError(joinErrorMessage(submitError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="my-trips-dialog"
      aria-labelledby="join-trip-title"
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault()
        dialogRef.current?.close()
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault()
          dialogRef.current?.close()
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialogRef.current?.close()
      }}
    >
      <div className="my-trips-dialog-heading">
        <h2 id="join-trip-title">Join a trip</h2>
        <button type="button" className="my-trips-dialog-close" aria-label="Close" onClick={() => dialogRef.current?.close()}>
          ×
        </button>
      </div>
      <form className="my-trips-dialog-form" onSubmit={submit}>
        <TextField
          label="Invite code"
          autoComplete="off"
          autoCapitalize="none"
          value={inviteCode}
          onChange={(event) => setInviteCode(event.target.value)}
          required
          disabled={busy}
          error={error || undefined}
        />
        <div className="my-trips-dialog-actions">
          <Button type="button" variant="systemSecondary" onClick={() => dialogRef.current?.close()} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="systemPrimary" loading={busy}>Join trip</Button>
        </div>
      </form>
    </dialog>
  )
}

export default JoinTripDialog
