import { useEffect, useState, type FormEvent } from "react"
import { useNavigate } from "react-router-dom"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { TextField } from "@/components/ui/TextField"
import { apiRoutes } from "@/contract"
import { errorMessage, api } from "@/services/api"
import { populated, refId } from "@/lib/refs"
import useAuthStore from "@/store/useAuthStore"
import useTripDetailsStore from "@/store/useTripDetails"
import useMyTripStore from "@/store/useMyTrip"
import toast from "react-hot-toast"

function dateInput(value?: string) {
  if (!value) return ""
  return value.slice(0, 10)
}

export default function SettingsPage() {
  const trip = useTripDetailsStore((state) => state.selectedTrip)
  const user = useAuthStore((state) => state.backendUser)
  const navigate = useNavigate()
  const [name, setName] = useState("")
  const [place, setPlace] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [confirmName, setConfirmName] = useState("")
  const owner = trip?.members.find((entry) => refId(entry.user) === user?._id)?.role === "owner"

  useEffect(() => {
    if (!trip) return
    setName(trip.name)
    setPlace(trip.location)
    setStartDate(dateInput(trip.startDate))
    setEndDate(dateInput(trip.endDate))
  }, [trip])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!trip || !startDate || !endDate) return
    if (endDate < startDate) {
      toast.error("End date can't be before start date.")
      return
    }
    setSaving(true)
    try {
      let outsideCount = 0
      if (startDate !== dateInput(trip.startDate) || endDate !== dateInput(trip.endDate)) {
        const preview = await api.call(apiRoutes.trips.outsideActivities, {
          params: { tripId: trip._id },
          query: { startDate, endDate },
        })
        outsideCount = preview.data.count
      }
      if (outsideCount > 0 && !window.confirm(`${outsideCount} activities will be outside the new trip dates. They will be kept. Save these dates?`)) return
      const result = await api.call(apiRoutes.trips.update, {
        params: { tripId: trip._id },
        body: {
          tripName: name,
          location: place,
          startDate: new Date(`${startDate}T00:00:00.000Z`).toISOString(),
          endDate: new Date(`${endDate}T00:00:00.000Z`).toISOString(),
        },
      })
      useMyTripStore.getState().updateTrip(result.data)
      useTripDetailsStore.getState().setSelectedTrip(result.data)
      toast.success("Trip settings saved.")
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't save trip settings."))
    } finally {
      setSaving(false)
    }
  }

  const removeMember = async (memberId: string, memberName: string) => {
    if (!trip || !window.confirm(`Remove ${memberName} from this trip? Their past expenses and balances will remain.`)) return
    const request = (acknowledgeOutstandingBalance: boolean) => api.call(apiRoutes.trips.removeMember, {
      params: { tripId: trip._id, userId: memberId },
      body: { acknowledgeOutstandingBalance },
    })
    try {
      await request(false)
      toast.success(`${memberName} was removed.`)
    } catch (error) {
      const message = errorMessage(error)
      if (!(error instanceof Error && "status" in error && error.status === 409)) {
        toast.error(message)
        return
      }
      if (!window.confirm(`${message}\n\nRemove them and keep the outstanding balance records?`)) return
      try {
        await request(true)
        toast.success(`${memberName} was removed. Past balances remain recorded.`)
      } catch (retryError) {
        toast.error(errorMessage(retryError, "Couldn't remove this member."))
        return
      }
    }
    const updated = await api.call(apiRoutes.trips.get, { params: { tripId: trip._id } })
    useTripDetailsStore.getState().setSelectedTrip(updated.data)
    useMyTripStore.getState().updateTrip(updated.data)
  }

  const leave = async () => {
    if (!trip || !window.confirm(`Leave "${trip.name}"? Your past expenses remain recorded.`)) return
    try {
      await api.call(apiRoutes.trips.leave, { params: { tripId: trip._id } })
      useMyTripStore.getState().setTrip(useMyTripStore.getState().trips.filter((entry) => entry._id !== trip._id))
      useTripDetailsStore.getState().setSelectedTrip(null)
      navigate("/home/my-trips")
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't leave this trip."))
    }
  }

  const deleteTrip = async (event: FormEvent) => {
    event.preventDefault()
    if (!trip || confirmName !== trip.name) return
    setDeleting(true)
    try {
      await api.call(apiRoutes.trips.delete, { params: { tripId: trip._id }, body: { name: confirmName } })
      useMyTripStore.getState().setTrip(useMyTripStore.getState().trips.filter((entry) => entry._id !== trip._id))
      toast.success("Trip deleted.")
      navigate("/home/my-trips")
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't delete this trip."))
    } finally {
      setDeleting(false)
    }
  }

  if (!trip) return null
  const members = trip.members

  return (
    <div className="grid items-start gap-4 p-4 text-[var(--color-text)] lg:grid-cols-2 lg:p-0">
      <Card variant="system" className="gap-4 p-4">
        <h2 className="font-[var(--font-heading)] text-xl font-bold">Trip details</h2>
        <form className="space-y-3" onSubmit={(event) => void save(event)}>
          <TextField label="Name" value={name} onChange={(event) => setName(event.target.value)} required />
          <TextField label="Place" value={place} onChange={(event) => setPlace(event.target.value)} required />
          <TextField label="Start date" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} required />
          <TextField label="End date" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} min={startDate} required />
          <Button type="submit" variant="systemPrimary" loading={saving}>Save changes</Button>
        </form>
        <label className="grid max-w-sm gap-2 text-sm font-bold">Currency
          <select className="min-h-11 rounded-[var(--radius-input)] border border-[var(--color-border-strong)] bg-white px-3" value={trip.budget.currency} disabled={!owner || trip.hasExpenses !== false} onChange={async (event) => {
            const currency = event.target.value
            if (currency !== "NPR" && currency !== "INR" && currency !== "USD") return
            try {
              const result = await api.call(apiRoutes.trips.update, { params: { tripId: trip._id }, body: { currency } })
              useTripDetailsStore.getState().setSelectedTrip(result.data)
              useMyTripStore.getState().updateTrip(result.data)
              toast.success("Currency updated.")
            } catch (error) { toast.error(errorMessage(error)) }
          }}>
            <option value="NPR">NPR</option><option value="INR">INR</option><option value="USD">USD</option>
          </select>
        </label>
      </Card>

      <div className="space-y-4">
        <Card variant="system" className="gap-3 p-4">
          <h2 className="font-[var(--font-heading)] text-xl font-bold">People</h2>
          {members.map((entry) => {
            const member = populated(entry.user)
            const memberId = refId(entry.user)
            return <div key={memberId} className="flex min-h-11 items-center gap-2 border-b border-dashed border-[var(--color-border)] py-2 last:border-0">
              <span className="min-w-0 flex-1 truncate">{member?.name ?? "Trip member"}</span>
              <span className="text-sm">{entry.role === "owner" ? "Owner" : entry.role}</span>
              {owner && entry.role !== "owner" && <Button variant="systemSecondary" onClick={() => void removeMember(memberId, member?.name ?? "this member")}>Remove</Button>}
            </div>
          })}
          {owner ? <>
            <h2 className="font-[var(--font-heading)] text-xl font-bold">Delete trip</h2>
            <p className="text-sm">This removes plans, checklists, expenses, messages and trip files for everyone.</p>
            <Button variant="systemDestructive" className="w-full" onClick={() => { setConfirmName(""); setDeleteOpen(true) }}>Delete trip</Button>
          </> : <Button variant="systemDestructive" className="w-full" onClick={() => void leave()}>Leave trip</Button>}
        </Card>
      </div>

      {deleteOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
        <form role="dialog" aria-modal="true" aria-labelledby="delete-trip-title" onSubmit={(event) => void deleteTrip(event)} className="w-full max-w-md space-y-4 rounded-[var(--radius-card)] bg-[var(--color-surface)] p-6 text-[var(--color-text)]">
          <h2 id="delete-trip-title" className="font-[var(--font-heading)] text-2xl">Delete trip</h2>
          <p>Type <strong>{trip.name}</strong> to confirm. This action can't be undone.</p>
          <TextField label="Trip name" value={confirmName} onChange={(event) => setConfirmName(event.target.value)} autoComplete="off" required />
          <div className="flex justify-end gap-2"><Button type="button" variant="systemSecondary" onClick={() => setDeleteOpen(false)}>Cancel</Button><Button type="submit" variant="systemDestructive" loading={deleting} disabled={confirmName !== trip.name}>Delete trip</Button></div>
        </form>
      </div>}
    </div>
  )
}
