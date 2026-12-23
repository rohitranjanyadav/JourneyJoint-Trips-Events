import { useCallback, useEffect, useState } from "react"

import { apiRoutes, type AlbumLink, type HighlightPhoto } from "@/contract"
import { api, errorMessage } from "@/services/api"
import useTripDetailsStore from "@/store/useTripDetails"
import toast from "react-hot-toast"

export function useTripMemories() {
  const tripId = useTripDetailsStore((state) => state.selectedTripId)
  const [photos, setPhotos] = useState<HighlightPhoto[]>([])
  const [albumLinks, setAlbumLinks] = useState<AlbumLink[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isUploading, setIsUploading] = useState(false)
  const [isAddingAlbumLink, setIsAddingAlbumLink] = useState(false)
  const [error, setError] = useState("")

  const refresh = useCallback(async () => {
    if (!tripId) {
      setPhotos([])
      setAlbumLinks([])
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError("")
    try {
      const result = await api.call(apiRoutes.memories.list, { params: { tripId } })
      setPhotos(result.data.photos)
      setAlbumLinks(result.data.albumLinks)
    } catch (loadError) {
      setError(errorMessage(loadError, "We couldn't load trip memories."))
    } finally {
      setIsLoading(false)
    }
  }, [tripId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const uploadPhoto = async (file: File) => {
    if (!tripId) return
    setIsUploading(true)
    try {
      const result = await api.call(apiRoutes.memories.uploadPhoto, { params: { tripId }, file })
      setPhotos((current) => [result.data, ...current])
      toast.success("Photo added.")
    } catch (uploadError) {
      toast.error(errorMessage(uploadError, "We couldn't upload that photo."))
    } finally {
      setIsUploading(false)
    }
  }

  const addAlbumLink = async (title: string, url: string) => {
    if (!tripId) return
    setIsAddingAlbumLink(true)
    try {
      const result = await api.call(apiRoutes.memories.addAlbumLink, {
        params: { tripId },
        body: { title, url },
      })
      setAlbumLinks((current) => [result.data, ...current])
      toast.success("Album link added.")
      return true
    } catch (saveError) {
      toast.error(errorMessage(saveError, "We couldn't add that album link."))
      return false
    } finally {
      setIsAddingAlbumLink(false)
    }
  }

  return {
    photos,
    albumLinks,
    photoCount: photos.length,
    isLoading,
    isUploading,
    isAddingAlbumLink,
    error,
    refresh,
    uploadPhoto,
    addAlbumLink,
  }
}
