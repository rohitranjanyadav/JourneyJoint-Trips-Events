import { useEffect, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"

import CreateTripDialog from "@/components/myTrip/CreateTripDialog"
import Header from "@/components/myTrip/Header"
import JoinTripDialog from "@/components/myTrip/JoinTripDialog"
import TripBodyLayout from "@/components/tripDetails/TripBody"
import TripHeader from "@/components/tripDetails/TripHeader"
import TripDetailsSkeleton from "@/components/shimmerUI/TripDetailsSkelton"
import useMyTrips from "@/hooks/useMyTrips"
import useWebSocketEmmits from "@/hooks/useWebSocketEmmit"
import useTripDetailsStore from "@/store/useTripDetails"
import type { Trip } from "@/contract"
import "./my-trips.css"
import "./trip-plan.css"

type DialogMode = "create" | "join" | null

function TripDetails() {
  const { tripId } = useParams()
  const navigate = useNavigate()
  const selectedTripId = useTripDetailsStore((state) => state.selectedTripId)
  const setSelectedTripId = useTripDetailsStore((state) => state.setSelectedTripId)
  const selectedTrip = useTripDetailsStore((state) => state.selectedTrip)
  const { fetchOneTrip } = useMyTrips()
  const [dialogMode, setDialogMode] = useState<DialogMode>(null)
  const openerRef = useRef<HTMLButtonElement | null>(null)
  const requestedTripId = tripId ?? selectedTripId

  useEffect(() => {
    if (!requestedTripId) return
    setSelectedTripId(requestedTripId)
    void fetchOneTrip(requestedTripId)
  }, [requestedTripId, setSelectedTripId, fetchOneTrip])

  useWebSocketEmmits()

  const openDialog = (mode: Exclude<DialogMode, null>, opener: HTMLButtonElement) => {
    openerRef.current = opener
    setDialogMode(mode)
  }

  const closeDialog = () => {
    setDialogMode(null)
    window.requestAnimationFrame(() => openerRef.current?.focus())
  }

  const openTrip = (trip: Trip) => {
    setSelectedTripId(trip._id)
    navigate(`/home/my-trips/trip-details/${trip._id}`)
  }

  if (!selectedTrip) return <TripDetailsSkeleton />

  return (
    <div className="trip-plan-page">
      <Header onOpenDialog={openDialog} />
      <main className="trip-plan-content">
        <TripHeader {...selectedTrip} />
        <TripBodyLayout />
      </main>
      <CreateTripDialog
        open={dialogMode === "create"}
        onClose={closeDialog}
        onSuccess={openTrip}
      />
      <JoinTripDialog
        open={dialogMode === "join"}
        onClose={closeDialog}
        onSuccess={openTrip}
      />
    </div>
  )
}

export default TripDetails
