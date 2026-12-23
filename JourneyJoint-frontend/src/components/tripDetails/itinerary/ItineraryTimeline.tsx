import { Pencil, Plus, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import type { Activity, ItineraryDay } from "@/contract"

export interface ActivityEntry {
  day: ItineraryDay
  activity: Activity
  date: string
}

interface ItineraryTimelineProps {
  days: string[]
  timeline: ItineraryDay[]
  outsideActivities: ActivityEntry[]
  canEdit: boolean
  tripStartDate: string
  onAdd: (date: string, opener: HTMLButtonElement) => void
  onEdit: (entry: ActivityEntry, opener: HTMLButtonElement) => void
  onDelete: (entry: ActivityEntry) => void
  onToggle: (activity: Activity, itineraryId: string) => void
}

function dateLabel(dateKey: string, dayNumber: number) {
  const [year, month, day] = dateKey.split("-").map(Number)
  const label = new Intl.DateTimeFormat("en", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day, 12))
  return `Day ${dayNumber}, ${label}`
}

function entriesForDay(day?: ItineraryDay): ActivityEntry[] {
  if (!day) return []
  return day.sections
    .flatMap((section) => section.activities.map((activity) => ({ day, activity, date: day.date.slice(0, 10) })))
    .sort((left, right) =>
      (left.activity.time ?? "99:99").localeCompare(right.activity.time ?? "99:99")
      || left.activity.title.localeCompare(right.activity.title),
    )
}

function ActivityRow({
  entry,
  canEdit,
  showDate = false,
  onEdit,
  onDelete,
  onToggle,
}: {
  entry: ActivityEntry
  canEdit: boolean
  showDate?: boolean
  onEdit: (entry: ActivityEntry, opener: HTMLButtonElement) => void
  onDelete: (entry: ActivityEntry) => void
  onToggle: (activity: Activity, itineraryId: string) => void
}) {
  const { activity, day } = entry
  return (
    <article className={`trip-plan-activity${activity.isDone ? " is-done" : ""}`}>
      <label className="trip-plan-activity-done" aria-label={`Mark ${activity.title} ${activity.isDone ? "not done" : "done"}`}>
        <input
          type="checkbox"
          checked={activity.isDone}
          disabled={!canEdit}
          onChange={() => onToggle(activity, day._id)}
        />
      </label>
      <div className="trip-plan-activity-main">
        <div className="trip-plan-activity-line">
          {showDate && <span className="trip-plan-activity-date">{entry.date}</span>}
          <span className="trip-plan-activity-time">{activity.time || "Time not set"}</span>
          <h3>{activity.title}</h3>
          <span className="trip-plan-activity-place">{activity.location || activity.place?.name || "Place not set"}</span>
        </div>
        {activity.notes && <p className="trip-plan-activity-note">{activity.notes}</p>}
        <p className="trip-plan-activity-author">Added by not recorded</p>
      </div>
      {canEdit && (
        <div className="trip-plan-activity-actions">
          <Button
            type="button"
            variant="systemSecondary"
            className="trip-plan-icon-button"
            onClick={(event) => onEdit(entry, event.currentTarget)}
            aria-label={`Edit ${activity.title}`}
          >
            <Pencil aria-hidden="true" size={16} />
          </Button>
          <Button
            type="button"
            variant="systemDestructive"
            className="trip-plan-icon-button"
            onClick={() => onDelete(entry)}
            aria-label={`Delete ${activity.title}`}
          >
            <Trash2 aria-hidden="true" size={16} />
          </Button>
        </div>
      )}
    </article>
  )
}

export function ItineraryTimeline({
  days,
  timeline,
  outsideActivities,
  canEdit,
  tripStartDate,
  onAdd,
  onEdit,
  onDelete,
  onToggle,
}: ItineraryTimelineProps) {
  const byDate = new Map(timeline.map((day) => [day.date.slice(0, 10), day]))

  return (
    <div className="trip-plan-sections">
      <Card variant="system" className="trip-plan-schedule">
        {days.map((date, index) => {
          const entries = entriesForDay(byDate.get(date))
          return (
            <section className="trip-plan-day" key={date} aria-labelledby={`trip-plan-day-${date}`}>
              <h2 id={`trip-plan-day-${date}`}>{dateLabel(date, index + 1)}</h2>
              {entries.length === 0 ? (
                <p className="trip-plan-empty-day">Nothing planned yet.</p>
              ) : (
                <div className="trip-plan-activity-list">
                  {entries.map((entry) => (
                    <ActivityRow
                      key={entry.activity._id}
                      entry={entry}
                      canEdit={canEdit}
                      showDate
                      onEdit={onEdit}
                      onDelete={onDelete}
                      onToggle={onToggle}
                    />
                  ))}
                </div>
              )}
              {canEdit && (
                <Button
                  type="button"
                  variant="systemSecondary"
                  className="trip-plan-add-button"
                  onClick={(event) => onAdd(date || tripStartDate, event.currentTarget)}
                >
                  <Plus aria-hidden="true" size={16} />
                  Add activity
                </Button>
              )}
            </section>
          )
        })}
      </Card>

      {outsideActivities.length > 0 && (
        <Card variant="system" className="trip-plan-outside">
          <div className="trip-plan-outside-heading">
            <h2>Outside trip dates</h2>
            <p>These saved activities are kept so you can move or remove them.</p>
          </div>
          <div className="trip-plan-activity-list">
            {outsideActivities.map((entry) => (
              <ActivityRow
                key={`${entry.day._id}-${entry.activity._id}`}
                entry={entry}
                canEdit={canEdit}
                onEdit={(item, opener) => onEdit({ ...item, date: tripStartDate }, opener)}
                onDelete={onDelete}
                onToggle={onToggle}
              />
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
