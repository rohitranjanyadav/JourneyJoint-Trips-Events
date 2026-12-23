import { useCallback } from "react"

import { apiRoutes, type Activity, type AddActivityBody, type UpdateActivityBody } from "@/contract"
import { api, errorMessage } from "@/services/api"
import { useItineraryStore } from "@/store/useItineraryStore"
import useTripDetailsStore from "@/store/useTripDetails"
import toast from "react-hot-toast"

export const useItinerary = () => {
  const setActivities = useItineraryStore((state) => state.addActivity)
  const setLoading = useItineraryStore((state) => state.setLoading)
  const setError = useItineraryStore((state) => state.setError)
  const selectedTripId = useTripDetailsStore((state) => state.selectedTripId)

  const fetchItineraries = useCallback(async () => {
    if (!selectedTripId) return
    setLoading(true)
    setError(null)
    try {
      const response = await api.call(apiRoutes.itinerary.tripItinerary, {
        params: { tripId: selectedTripId },
      })
      setActivities(response.data.itinerary, response.data.existingSections)
    } catch (error) {
      console.error("Failed to load itinerary:", error)
      setError(errorMessage(error, "We couldn't load this plan."))
    } finally {
      setLoading(false)
    }
  }, [selectedTripId, setLoading, setError, setActivities])

  const createActivity = async (body: Omit<AddActivityBody, "tripId">) => {
    const response = await api.call(apiRoutes.itinerary.addActivity, {
      body: { ...body, tripId: selectedTripId },
    })
    await fetchItineraries()
    toast.success("Activity added")
    return response.data
  }

  const updateActivity = async (
    itineraryId: string,
    activityId: string,
    body: UpdateActivityBody,
  ) => {
    const response = await api.call(apiRoutes.itinerary.updateActivity, {
      params: { itineraryId, activityId },
      body,
    })
    await fetchItineraries()
    toast.success("Activity saved")
    return response.data
  }

  const handleToggle = async (activity: Activity, itineraryId: string) => {
    try {
      await api.call(apiRoutes.itinerary.setActivityStatus, {
        body: {
          itineraryId,
          activityId: activity._id,
          isDone: !activity.isDone,
        },
      })
    } catch (error) {
      console.error("Failed to update activity status:", error)
      toast.error(errorMessage(error, "We couldn't update that activity."))
    }
  }

  const handleDelete = async (activityId: string, itineraryId: string) => {
    try {
      await api.call(apiRoutes.itinerary.deleteActivity, {
        params: { itineraryId, activityId, tripId: selectedTripId },
      })
      toast.success("Activity deleted")
    } catch (error) {
      console.error("Failed to delete activity:", error)
      toast.error(errorMessage(error, "We couldn't delete that activity."))
    }
  }

  return {
    createActivity,
    fetchItineraries,
    handleDelete,
    handleToggle,
    updateActivity,
  }
}
