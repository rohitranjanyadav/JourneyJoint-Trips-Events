import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { useItinerary } from "@/hooks/useItinerary"
import useAuthStore from "@/store/useAuthStore"
import { useItineraryStore } from "@/store/useItineraryStore"
import useTripDetailsStore from "@/store/useTripDetails"
import { refId } from "@/lib/refs"
import DiscussionPanel from "../sidebar/DiscussionPanel"
import { ItineraryTimeline, type ActivityEntry } from "../itinerary/ItineraryTimeline"
import ActivityDialog, { type ActivityFormData } from "./ActivityDialog"
import type { AddActivityBody } from "@/contract"

interface ActivityDialogState {
  entry: ActivityEntry | null
  date: string
}

function calendarKey(value: string) {
  return value.slice(0, 10)
}

function tripDays(startValue: string, endValue: string): string[] {
  const start = calendarKey(startValue)
  const end = calendarKey(endValue)
  const first = new Date(`${start}T00:00:00.000Z`)
  const last = new Date(`${end}T00:00:00.000Z`)
  if (
    Number.isNaN(first.getTime())
    || Number.isNaN(last.getTime())
    || first.toISOString().slice(0, 10) !== start
    || last.toISOString().slice(0, 10) !== end
    || start > end
  ) return []

  const days: string[] = []
  for (let cursor = first.getTime(); cursor <= last.getTime(); cursor += 24 * 60 * 60 * 1000) {
    days.push(new Date(cursor).toISOString().slice(0, 10))
  }
  return days
}

function LoadingPlan() {
  return (
    <Card variant="system" className="trip-plan-skeleton" aria-label="Loading plan" aria-busy="true">
      <span />
      <span />
      <span />
      <span />
    </Card>
  )
}

export default function Itinerary() {
  const selectedTripId = useTripDetailsStore((state) => state.selectedTripId)
  const trip = useTripDetailsStore((state) => state.selectedTrip)
  const user = useAuthStore((state) => state.backendUser)
  const timeline = useItineraryStore((state) => state.timeline)
  const loading = useItineraryStore((state) => state.loading)
  const error = useItineraryStore((state) => state.error)
  const setError = useItineraryStore((state) => state.setError)
  const { createActivity, fetchItineraries, handleDelete, handleToggle, updateActivity } = useItinerary()
  const [dialog, setDialog] = useState<ActivityDialogState | null>(null)
  const openerRef = useRef<HTMLButtonElement | null>(null)
  const currentRole = trip?.members.find((member) => refId(member.user) === user?._id)?.role
  const canEdit = currentRole === "owner" || currentRole === "editor"

  const startDate = trip ? calendarKey(trip.startDate) : ""
  const endDate = trip ? calendarKey(trip.endDate) : ""
  const days = trip ? tripDays(startDate, endDate) : []
  const inRange = new Set(days)
  const outsideActivities = timeline
    .filter((day) => !inRange.has(calendarKey(day.date)))
    .flatMap((day) => day.sections.flatMap((section) =>
      section.activities.map((activity) => ({ day, activity, date: calendarKey(day.date) })),
    ))

  useEffect(() => {
    void fetchItineraries()
  }, [selectedTripId, fetchItineraries])

  const closeDialog = () => {
    setDialog(null)
    window.requestAnimationFrame(() => openerRef.current?.focus())
  }

  const addActivity = (date: string, opener: HTMLButtonElement) => {
    if (!canEdit) return
    openerRef.current = opener
    setError(null)
    setDialog({ entry: null, date })
  }

  const editActivity = (entry: ActivityEntry, opener: HTMLButtonElement) => {
    if (!canEdit) return
    openerRef.current = opener
    setError(null)
    setDialog({ entry, date: entry.date < startDate || entry.date > endDate ? startDate : entry.date })
  }

  const saveActivity = async (data: ActivityFormData) => {
    const place = data.structuredPlace
    if (dialog?.entry) {
      await updateActivity(dialog.entry.day._id, dialog.entry.activity._id, {
        title: data.title,
        date: data.date,
        time: data.time,
        place,
        notes: data.notes,
        isDone: data.isDone,
      })
      return
    }

    const body: Omit<AddActivityBody, "tripId"> = {
      section: "Plan",
      date: data.date,
      title: data.title,
      time: data.time,
      location: data.place,
      type: "Activity",
      notes: data.notes,
      place: place ?? undefined,
    }
    await createActivity(body)
  }

  const removeActivity = async (entry: ActivityEntry) => {
    if (!canEdit) return
    const shouldDelete = window.confirm(`Delete "${entry.activity.title}" from this trip plan?`)
    if (!shouldDelete) return
    await handleDelete(entry.activity._id, entry.day._id)
    await fetchItineraries()
  }

  if (loading) {
    return (
      <div className="trip-plan-grid">
        <LoadingPlan />
        <DiscussionPanel />
      </div>
    )
  }

  if (error) {
    return (
      <div className="trip-plan-grid">
        <section className="trip-plan-load-error" role="alert">
          <h2>We couldn't load the plan</h2>
          <p>{error}</p>
          <Button variant="systemPrimary" onClick={() => void fetchItineraries()}>Try again</Button>
        </section>
        <DiscussionPanel />
      </div>
    )
  }

  if (days.length === 0) {
    return (
      <div className="trip-plan-grid">
        <section className="trip-plan-load-error" role="alert">
          <h2>Trip dates aren't available</h2>
          <p>We couldn't build calendar days from this trip's dates.</p>
        </section>
        <DiscussionPanel />
      </div>
    )
  }

  return (
    <div className="trip-plan-grid">
      <div className="trip-plan-main">
        {!canEdit && (
          <p className="trip-plan-read-only" role="status">
            You can view this plan, but only trip owners and editors can make changes.
          </p>
        )}
        <ItineraryTimeline
          days={days}
          timeline={timeline}
          outsideActivities={outsideActivities}
          canEdit={canEdit}
          tripStartDate={startDate}
          onAdd={addActivity}
          onEdit={editActivity}
          onDelete={(entry) => void removeActivity(entry)}
          onToggle={(activity, itineraryId) => void handleToggle(activity, itineraryId)}
        />
      </div>
      <DiscussionPanel />
      <ActivityDialog
        open={dialog !== null}
        activity={dialog?.entry?.activity ?? null}
        activityDate={dialog?.date}
        tripStartDate={startDate}
        tripEndDate={endDate}
        onClose={closeDialog}
        onSave={saveActivity}
      />
    </div>
  )
}
