import { useEffect, useRef, useState, type FormEvent } from "react"

import type { Activity, ActivityPlace } from "@/contract"
import { Button } from "@/components/ui/button"
import { TextField } from "@/components/ui/TextField"
import { Textarea } from "@/components/ui/textarea"
import { errorMessage } from "@/services/api"

export interface ActivityFormData {
  title: string
  date: string
  time: string
  place: string
  notes: string
  isDone: boolean
  structuredPlace: ActivityPlace | null
}

interface ActivityDialogProps {
  open: boolean
  activity: Activity | null
  activityDate?: string
  tripStartDate: string
  tripEndDate: string
  onClose: () => void
  onSave: (data: ActivityFormData) => Promise<void>
}

function ActivityDialog({
  open,
  activity,
  activityDate,
  tripStartDate,
  tripEndDate,
  onClose,
  onSave,
}: ActivityDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState("")
  const [date, setDate] = useState("")
  const [time, setTime] = useState("")
  const [place, setPlace] = useState("")
  const [notes, setNotes] = useState("")
  const [isDone, setIsDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  useEffect(() => {
    if (!open) return
    setTitle(activity?.title ?? "")
    setDate(activityDate ?? "")
    setTime(activity?.time ?? "")
    setPlace(activity?.place?.name ?? activity?.location ?? "")
    setNotes(activity?.notes ?? "")
    setIsDone(activity?.isDone ?? false)
    setError("")
  }, [open, activity, activityDate])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    if (date < tripStartDate || date > tripEndDate) {
      setError("Choose a date within this trip.")
      return
    }

    setBusy(true)
    setError("")
    const placeValue = place.trim()
    const structuredPlace =
      placeValue && placeValue === (activity?.place?.name ?? activity?.location)
        ? activity?.place ?? { name: placeValue }
        : placeValue
          ? { name: placeValue }
          : null
    try {
      await onSave({
        title: title.trim(),
        date,
        time,
        place: placeValue,
        notes: notes.trim(),
        isDone,
        structuredPlace,
      })
      dialogRef.current?.close()
    } catch (submitError) {
      setError(errorMessage(submitError, "We couldn't save this activity. Try again."))
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="trip-plan-dialog"
      aria-labelledby="activity-dialog-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) dialogRef.current?.close()
      }}
    >
      <div className="trip-plan-dialog-heading">
        <h2 id="activity-dialog-title">{activity ? "Edit activity" : "Add activity"}</h2>
        <button
          type="button"
          className="trip-plan-dialog-close"
          aria-label="Close dialog"
          onClick={() => dialogRef.current?.close()}
          disabled={busy}
        >
          ×
        </button>
      </div>
      <form className="trip-plan-dialog-form" onSubmit={(event) => void submit(event)}>
        <TextField
          label="Title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          autoComplete="off"
          disabled={busy}
        />
        <div className="trip-plan-form-row">
          <TextField
            label="Date"
            type="date"
            value={date}
            min={tripStartDate}
            max={tripEndDate}
            onChange={(event) => setDate(event.target.value)}
            required
            disabled={busy}
            error={date && (date < tripStartDate || date > tripEndDate) ? "Date must fall within the trip." : undefined}
          />
          <TextField
            label="Time"
            type="time"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            disabled={busy}
          />
        </div>
        <TextField
          label="Place"
          value={place}
          onChange={(event) => setPlace(event.target.value)}
          autoComplete="off"
          disabled={busy}
        />
        <label className="trip-plan-notes-field" htmlFor="activity-notes">
          <span>Note</span>
          <Textarea
            id="activity-notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={3}
            disabled={busy}
          />
        </label>
        <label className="trip-plan-done-field">
          <input type="checkbox" checked={isDone} onChange={(event) => setIsDone(event.target.checked)} disabled={busy} />
          <span>Done</span>
        </label>
        {error && <p className="trip-plan-error" role="alert">{error}</p>}
        <div className="trip-plan-dialog-actions">
          <Button type="button" variant="systemSecondary" onClick={() => dialogRef.current?.close()} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="systemPrimary" loading={busy}>
            Save activity
          </Button>
        </div>
      </form>
    </dialog>
  )
}

export default ActivityDialog
