import { useEffect, useRef, useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/TextField"
import { errorMessage } from "@/services/api"
import useMyTrips from "@/hooks/useMyTrips"
import { TRIP_CURRENCIES, type Trip, type TripCurrency } from "@/contract"
import { isOneOf } from "@/lib/refs"

interface CreateTripDialogProps {
  open: boolean
  onClose: () => void
  onSuccess: (trip: Trip) => void
}

function CreateTripDialog({ open, onClose, onSuccess }: CreateTripDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const { createTrip } = useMyTrips()
  const [name, setName] = useState("")
  const [location, setLocation] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [currency, setCurrency] = useState<TripCurrency>("NPR")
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
    setName("")
    setLocation("")
    setStartDate("")
    setEndDate("")
    setCurrency("NPR")
    setError("")
  }, [open])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    if (endDate < startDate) {
      setError("End date can't be before the start date.")
      return
    }

    setBusy(true)
    setError("")
    try {
      const trip = await createTrip({
        name,
        location,
        description: "",
        startDate,
        endDate,
        image: null,
        currency,
      })
      onSuccess(trip)
    } catch (submitError) {
      setError(errorMessage(submitError, "We couldn't create your trip. Try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="my-trips-dialog"
      aria-labelledby="create-trip-title"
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
        <h2 id="create-trip-title">Start a new trip</h2>
        <button type="button" className="my-trips-dialog-close" aria-label="Close" onClick={() => dialogRef.current?.close()}>
          ×
        </button>
      </div>
      <form className="my-trips-dialog-form" onSubmit={submit}>
        <TextField label="Trip name" autoComplete="off" value={name} onChange={(event) => setName(event.target.value)} required disabled={busy} />
        <TextField label="Place" autoComplete="off" value={location} onChange={(event) => setLocation(event.target.value)} required disabled={busy} />
        <TextField label="Start date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required disabled={busy} />
        <TextField
          label="End date"
          type="date"
          value={endDate}
          min={startDate || undefined}
          onChange={(event) => setEndDate(event.target.value)}
          required
          disabled={busy}
          error={error && endDate < startDate ? error : undefined}
        />
        <label className="my-trips-dialog-field">
          <span>Trip currency</span>
          <select
            value={currency}
            onChange={(event) => {
              const value = event.target.value
              if (isOneOf(TRIP_CURRENCIES, value)) setCurrency(value)
            }}
            disabled={busy}
          >
            <option value="NPR">NPR — Nepali rupee</option>
            <option value="INR">INR — Indian rupee</option>
            <option value="USD">USD — US dollar</option>
          </select>
        </label>
        {error && !(endDate < startDate) && <p className="my-trips-dialog-error" role="alert">{error}</p>}
        <div className="my-trips-dialog-actions">
          <Button type="button" variant="systemSecondary" onClick={() => dialogRef.current?.close()} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="systemPrimary" loading={busy}>Create trip</Button>
        </div>
      </form>
    </dialog>
  )
}

export default CreateTripDialog
