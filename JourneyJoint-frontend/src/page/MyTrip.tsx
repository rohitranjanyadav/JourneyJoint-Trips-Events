import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"

import { apiRoutes, type Trip } from "@/contract"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import CreateTripDialog from "@/components/myTrip/CreateTripDialog"
import Header from "@/components/myTrip/Header"
import JoinTripDialog from "@/components/myTrip/JoinTripDialog"
import { api, errorMessage } from "@/services/api"
import useAuthStore from "@/store/useAuthStore"
import useMyTripStore from "@/store/useMyTrip"
import useTripDetailsStore from "@/store/useTripDetails"
import { refId } from "@/lib/refs"
import useMyTrips from "@/hooks/useMyTrips"
import "./my-trips.css"

type DialogMode = "create" | "join" | null

interface NextStepData {
  hasFiles: boolean
  hasDayOneActivities: boolean
}

const DAY_MS = 24 * 60 * 60 * 1000

function dateKey(value: string): string {
  return value.slice(0, 10)
}

function todayKey(): string {
  const today = new Date()
  const year = today.getFullYear()
  const month = String(today.getMonth() + 1).padStart(2, "0")
  const day = String(today.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function dayNumber(value: string): number {
  const [year, month, day] = dateKey(value).split("-").map(Number)
  return Date.UTC(year, month - 1, day) / DAY_MS
}

function dateLabel(value: string): string {
  const [year, month, day] = dateKey(value).split("-").map(Number)
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, day, 12))
}

function tripDateRange(trip: Trip): string {
  return `${dateLabel(trip.startDate)} – ${dateLabel(trip.endDate)}`
}

function tripLength(trip: Trip): number {
  return Math.max(1, dayNumber(trip.endDate) - dayNumber(trip.startDate) + 1)
}

function tripHeading(trip: Trip | null, firstName: string, today: string): string {
  if (!trip) return `No upcoming trips, ${firstName}`

  const start = dateKey(trip.startDate)
  const end = dateKey(trip.endDate)
  const daysUntil = dayNumber(start) - dayNumber(today)
  if (start < today && end >= today) return `${trip.name} is in progress, ${firstName}`
  if (daysUntil === 0) return `${trip.name} is today, ${firstName}`
  if (daysUntil === 1) return `${trip.name} is tomorrow, ${firstName}`
  return `${trip.name} is in ${daysUntil} days, ${firstName}`
}

function TripCover({ trip, compact = false }: { trip: Trip; compact?: boolean }) {
  const [failedUrl, setFailedUrl] = useState("")
  const imageUrl = trip.image?.url

  return (
    <div className={compact ? "my-trips-cover my-trips-cover-compact" : "my-trips-cover"}>
      {imageUrl && failedUrl !== imageUrl && (
        <img src={imageUrl} alt="" onError={() => setFailedUrl(imageUrl)} />
      )}
      <span>{trip.name}</span>
    </div>
  )
}

function LoadingState() {
  return (
    <div className="my-trips-loading" aria-label="Loading trips" aria-busy="true">
      <div className="my-trips-skeleton-heading" />
      <div className="my-trips-skeleton-main">
        <div className="my-trips-skeleton-cover" />
        <div className="my-trips-skeleton-steps">
          <div />
          <div />
          <div />
        </div>
      </div>
      <div className="my-trips-skeleton-past" />
    </div>
  )
}

function MyTrips() {
  const trips = useMyTripStore((state) => state.trips)
  const isLoading = useMyTripStore((state) => state.isLoading)
  const user = useAuthStore((state) => state.backendUser)
  const setSelectedTripId = useTripDetailsStore((state) => state.setSelectedTripId)
  const navigate = useNavigate()
  const location = useLocation()
  const inviteCode = new URLSearchParams(location.search).get("inviteCode") ?? ""
  const { fetchTrips } = useMyTrips()

  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState("")
  const [nextStepData, setNextStepData] = useState<NextStepData | null>(null)
  const [dialogMode, setDialogMode] = useState<DialogMode>(null)
  const openerRef = useRef<HTMLButtonElement | null>(null)
  const [inviteCopied, setInviteCopied] = useState(false)
  const [copyError, setCopyError] = useState("")

  const loadDashboard = useCallback(async () => {
    setLoadError("")
    setHasLoaded(false)
    setNextStepData(null)
    try {
      const loadedTrips = await fetchTrips()
      const currentDay = todayKey()
      const next = [...loadedTrips]
        .filter((trip) => dateKey(trip.endDate) >= currentDay)
        .sort((a, b) => dateKey(a.startDate).localeCompare(dateKey(b.startDate)))[0]

      if (next) {
        const [filesResponse, itineraryResponse] = await Promise.all([
          api.call(apiRoutes.files.list, { params: { tripId: next._id } }),
          api.call(apiRoutes.itinerary.tripItinerary, { params: { tripId: next._id } }),
        ])
        const firstDay = dateKey(next.startDate)
        const dayOne = itineraryResponse.data.itinerary.find(
          (day) => dateKey(day.date) === firstDay,
        )
        const activityCount = dayOne?.sections.reduce(
          (count, section) => count + section.activities.length,
          0,
        ) ?? 0

        setNextStepData({
          hasFiles: filesResponse.data.length > 0,
          hasDayOneActivities: activityCount > 0,
        })
      }
    } catch (error) {
      console.error("Could not load My trips:", error)
      setLoadError(errorMessage(error, "We couldn't load your trips."))
    } finally {
      setHasLoaded(true)
    }
  }, [fetchTrips])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  useEffect(() => {
    if (inviteCode) setDialogMode("join")
  }, [inviteCode])

  const currentDay = todayKey()
  const sortedTrips = useMemo(
    () => [...trips].sort((a, b) => dateKey(a.startDate).localeCompare(dateKey(b.startDate))),
    [trips],
  )
  const upcomingTrips = sortedTrips.filter((trip) => dateKey(trip.endDate) >= currentDay)
  const pastTrips = sortedTrips
    .filter((trip) => dateKey(trip.endDate) < currentDay)
    .sort((a, b) => dateKey(b.startDate).localeCompare(dateKey(a.startDate)))
  const nextTrip = upcomingTrips[0] ?? null
  const otherUpcomingTrips = upcomingTrips.slice(1)
  const firstName = user?.name?.trim().split(/\s+/)[0] || "there"

  const openTrip = (trip: Trip) => {
    setSelectedTripId(trip._id)
    navigate(`/home/my-trips/trip-details/${trip._id}`, { state: { trip } })
  }

  const showDialog = (mode: Exclude<DialogMode, null>, opener: HTMLButtonElement) => {
    openerRef.current = opener
    setDialogMode(mode)
  }

  const closeDialog = () => {
    setDialogMode(null)
    window.requestAnimationFrame(() => openerRef.current?.focus())
  }

  const copyInviteCode = async () => {
    if (!nextTrip) return
    try {
      await navigator.clipboard.writeText(nextTrip.inviteCode)
      setInviteCopied(true)
      setCopyError("")
    } catch {
      setCopyError("Couldn't copy the code. Please copy it from trip details.")
    }
  }

  const greeting = tripHeading(nextTrip, firstName, currentDay)

  return (
    <div className="my-trips-page">
      <Header onOpenDialog={showDialog} />
      <main className="my-trips-content">
        {(!hasLoaded || isLoading) ? (
          <LoadingState />
        ) : loadError ? (
          <section className="my-trips-message" role="alert">
            <h1>We couldn't load your trips</h1>
            <p>{loadError}</p>
            <Button variant="systemPrimary" onClick={() => void loadDashboard()}>Try again</Button>
          </section>
        ) : trips.length === 0 ? (
          <section className="my-trips-message">
            <h1>No trips yet, {firstName}</h1>
            <p>Start a trip or join one with an invite code.</p>
            <div className="my-trips-empty-actions">
              <Button variant="systemPrimary" onClick={(event) => showDialog("create", event.currentTarget)}>New trip</Button>
              <Button variant="systemSecondary" onClick={(event) => showDialog("join", event.currentTarget)}>Join with code</Button>
            </div>
          </section>
        ) : (
          <>
            <section className="my-trips-intro">
              <h1>{greeting}</h1>
              <p>{nextTrip ? "A few things will get you ready." : "Your past trips are here whenever you need them."}</p>
            </section>

            {nextTrip ? (
              <section className="my-trips-feature-grid" aria-label="Next trip and next steps">
                <Card variant="system" className="my-trips-next-card">
                  <TripCover trip={nextTrip} />
                  <div className="my-trips-next-details">
                    <p className="my-trips-date-range">{tripDateRange(nextTrip)}</p>
                    <div className="my-trips-facts">
                      <span>{tripLength(nextTrip)} {tripLength(nextTrip) === 1 ? "day" : "days"}</span>
                      <span>{nextTrip.members.length} {nextTrip.members.length === 1 ? "person" : "people"}</span>
                      <span>
                        {nextTrip.members.find((member) => refId(member.user) === user?._id)?.role ?? "Role unavailable"}
                      </span>
                    </div>
                    <Button variant="systemPrimary" onClick={() => openTrip(nextTrip)}>Open trip</Button>
                  </div>
                </Card>

                <div className="my-trips-steps">
                  {nextTrip.members.length === 1 && (
                    <Card variant="system" className="my-trips-step-card my-trips-step-invite">
                      <div>
                        <h2>Invite friends</h2>
                        <p>Send them the invite code so they can plan with you.</p>
                        {copyError && <p className="my-trips-inline-error" role="alert">{copyError}</p>}
                      </div>
                      <Button variant="systemSecondary" onClick={() => void copyInviteCode()}>
                        {inviteCopied ? "Copied" : "Copy code"}
                      </Button>
                    </Card>
                  )}
                  {nextStepData && !nextStepData.hasFiles && (
                    <Card variant="system" className="my-trips-step-card my-trips-step-tickets">
                      <div>
                        <h2>Add your tickets</h2>
                        <p>Bus, flight or hotel booking.</p>
                      </div>
                      <Button variant="systemSecondary" onClick={() => openTrip(nextTrip)}>Open trip</Button>
                    </Card>
                  )}
                  {nextStepData && !nextStepData.hasDayOneActivities && (
                    <Card variant="system" className="my-trips-step-card my-trips-step-plan">
                      <div>
                        <h2>Plan day one</h2>
                        <p>{dateLabel(nextTrip.startDate)} is still empty.</p>
                      </div>
                      <Button variant="systemSecondary" onClick={() => openTrip(nextTrip)}>Open trip</Button>
                    </Card>
                  )}
                  {nextTrip.members.length > 1 && nextStepData?.hasFiles && nextStepData.hasDayOneActivities && (
                    <Card variant="system" className="my-trips-ready-card">
                      <h2>You're ready to go</h2>
                      <p>Your trip details are up to date.</p>
                    </Card>
                  )}
                </div>
              </section>
            ) : (
              <section className="my-trips-no-upcoming">
                <h2>No upcoming trips</h2>
                <p>Start a new trip or join friends with an invite code.</p>
                <div className="my-trips-empty-actions">
                  <Button variant="systemPrimary" onClick={(event) => showDialog("create", event.currentTarget)}>New trip</Button>
                  <Button variant="systemSecondary" onClick={(event) => showDialog("join", event.currentTarget)}>Join with code</Button>
                </div>
              </section>
            )}

            {otherUpcomingTrips.length > 0 && (
              <section className="my-trips-collection" aria-labelledby="other-trips-title">
                <h2 id="other-trips-title">Other upcoming trips</h2>
                <div className="my-trips-compact-grid">
                  {otherUpcomingTrips.map((trip) => (
                    <Card variant="system" className="my-trips-compact-card" key={trip._id}>
                      <TripCover trip={trip} compact />
                      <div className="my-trips-compact-info">
                        <h3>{trip.name}</h3>
                        <p>{tripDateRange(trip)}</p>
                        <Button variant="systemSecondary" onClick={() => openTrip(trip)}>Open trip</Button>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            )}

            <section className="my-trips-past" aria-labelledby="past-trips-title">
              <h2 id="past-trips-title">Past trips</h2>
              {pastTrips.length > 0 ? (
                <div className="my-trips-compact-grid">
                  {pastTrips.map((trip) => (
                    <Card variant="system" className="my-trips-compact-card" key={trip._id}>
                      <TripCover trip={trip} compact />
                      <div className="my-trips-compact-info">
                        <h3>{trip.name}</h3>
                        <p>{tripDateRange(trip)}</p>
                        <Button variant="systemSecondary" onClick={() => openTrip(trip)}>Open trip</Button>
                      </div>
                    </Card>
                  ))}
                </div>
              ) : (
                <p>Finished trips and their photos will collect here.</p>
              )}
            </section>
          </>
        )}
      </main>

      <CreateTripDialog
        open={dialogMode === "create"}
        onClose={closeDialog}
        onSuccess={(trip) => {
          setDialogMode(null)
          openTrip(trip)
        }}
      />
      <JoinTripDialog
        open={dialogMode === "join"}
        onClose={closeDialog}
        initialInviteCode={inviteCode}
        onSuccess={(trip) => {
          setDialogMode(null)
          openTrip(trip)
        }}
      />
    </div>
  )
}

export default MyTrips
