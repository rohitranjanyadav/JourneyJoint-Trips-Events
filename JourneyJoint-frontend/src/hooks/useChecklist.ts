import { useCallback } from "react"

import { apiRoutes } from "@/contract"
import { refId } from "@/lib/refs"
import { api, errorMessage } from "@/services/api"
import useAuthStore from "@/store/useAuthStore"
import { useChecklistStore } from "@/store/useCheckListStore"
import useTripDetailsStore from "@/store/useTripDetails"
import toast from "react-hot-toast"


const useChecklist = () => {
  const user = useAuthStore((s) => s.backendUser)
  const setChecklist = useChecklistStore((s) => s.setChecklist)
  const setLoading = useChecklistStore((s) => s.setLoading)
  const updateChecklistItem = useChecklistStore((s) => s.updateChecklistItem)

  const addItem = async (tripId: string, categoryName: string, title: string, assignedTo: string | null) => {
    try {
      const res = await api.call(apiRoutes.checklist.addItems, {
        params: { tripId },
        body: { categoryName, itemNames: [title], assignedTo },
      })
      setChecklist(res.data.categories)
      toast.success("Item added.")
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    }
  }

  const addItems = async (tripId: string, categoryName: string, itemNames: string[]) => {
    try {
      const response = await api.call(apiRoutes.checklist.addItems, { params: { tripId }, body: { categoryName, itemNames } })
      setChecklist(response.data.categories)
      return true
    } catch (error) {
      toast.error(errorMessage(error))
      return false
    }
  }

  const fetchChecklist = useCallback(async (tripId: string) => {
    setLoading(true)
    try {
      const res = await api.call(apiRoutes.checklist.forTrip, { params: { tripId } })
      setChecklist(res.data.categories)
      useChecklistStore.setState({ loadError: "" })
    } catch (error) {
      useChecklistStore.setState({ loadError: errorMessage(error, "Failed to load checklist.") })
    } finally {
      setLoading(false)
    }
  }, [setChecklist, setLoading])

  const toggleItem = async (categoryId: string, itemId: string, isChecked: boolean) => {
    const tripId = useTripDetailsStore.getState().selectedTripId
    if (!tripId) return
    const previous = useChecklistStore.getState().checklists
    const currentUser = user ? { _id: user._id, name: user.name, email: user.email, imageUrl: user.imageUrl } : null
    setChecklist(previous.map((category) => category._id !== categoryId ? category : {
      ...category,
      items: category.items.map((item) => item._id !== itemId ? item : {
        ...item,
        isDone: isChecked,
        completedBy: currentUser ? (isChecked ? [currentUser] : item.completedBy.filter((ref) => refId(ref) !== user?._id)) : item.completedBy,
      }),
    }))
    try {
      const res = await api.call(apiRoutes.checklist.toggleItem, {
        params: { tripId, categoryId, itemId },
        body: { isChecked },
      })
      updateChecklistItem(categoryId, itemId, res.data)
    } catch (error) {
      setChecklist(previous)
      toast.error(errorMessage(error, "Couldn't save that change. Try again."))
    }
  }

  const updateItem = async (tripId: string, itemId: string, changes: { title: string; categoryName: string; assignedTo: string | null }) => {
    try {
      const response = await api.call(apiRoutes.checklist.updateItem, { params: { tripId, itemId }, body: changes })
      setChecklist(response.data.categories)
      toast.success("Item updated.")
      return true
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't update that item."))
      return false
    }
  }

  const deleteItem = async (tripId: string, itemId: string) => {
    try {
      const response = await api.call(apiRoutes.checklist.deleteItem, { params: { tripId, itemId } })
      setChecklist(response.data.categories)
      toast.success("Item deleted.")
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't delete that item."))
    }
  }

  return {
    addItem,
    addItems,
    fetchChecklist,
    toggleItem,
    updateItem,
    deleteItem,
  }
}

export default useChecklist
