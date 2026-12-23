import { useCallback, useRef } from "react"

import { apiRoutes, type FileCategory, type RawUpload } from "@/contract"
import { getToken } from "@/lib/authToken"
import { api, errorMessage } from "@/services/api"
import { useFileStore } from "@/store/useFileStore"
import useTripDetailsStore from "@/store/useTripDetails"
import toast from "react-hot-toast"

const API_BASE = `${import.meta.env.VITE_API_URL ?? ""}/api`

export function useFileActions() {
  const tripId = useTripDetailsStore((state) => state.selectedTripId)
  const setFiles = useFileStore((state) => state.setFiles)
  const pendingUpload = useRef<{ file: File; uploaded: RawUpload } | null>(null)

  const refreshFiles = useCallback(async (targetTripId = tripId) => {
    if (!targetTripId) return false
    try {
      const result = await api.call(apiRoutes.files.list, { params: { tripId: targetTripId } })
      setFiles(result.data)
      return true
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't load trip files."))
      return false
    }
  }, [setFiles, tripId])

  const uploadFile = useCallback(async (file: File, category: FileCategory, onProgress: (progress: number) => void) => {
    if (!tripId) return false
    const token = getToken()
    try {
      const uploaded = pendingUpload.current?.file === file
        ? pendingUpload.current.uploaded
        : await new Promise<RawUpload>((resolve, reject) => {
      const request = new XMLHttpRequest()
      request.open("POST", `${API_BASE}${apiRoutes.files.uploadRaw.path}`)
      if (token) request.setRequestHeader("Authorization", `Bearer ${token}`)
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 90))
      }
      request.onerror = () => reject(new Error("Upload failed. Check your connection and try again."))
      request.onload = () => {
        let response: unknown
        try {
          response = JSON.parse(request.responseText)
        } catch {
          reject(new Error("The upload server returned an invalid response."))
          return
        }
        if (request.status < 200 || request.status >= 300) {
          const message = typeof response === "object" && response !== null && "message" in response && typeof response.message === "string"
            ? response.message
            : "Upload failed. Try again."
          reject(new Error(message))
          return
        }
        const parsed = apiRoutes.files.uploadRaw.response.safeParse(response)
        if (!parsed.success) {
          reject(new Error("The upload server returned an invalid response."))
          return
        }
        resolve(parsed.data.data)
      }
      const form = new FormData()
      form.append(apiRoutes.files.uploadRaw.multipart.file, file)
      request.send(form)
        })
      pendingUpload.current = { file, uploaded }
      onProgress(95)
      await api.call(apiRoutes.files.finalize, {
        body: {
          tripId,
          name: file.name,
          category,
          ...uploaded,
          fileType: file.type,
          size: file.size,
        },
      })
      onProgress(100)
      await refreshFiles(tripId)
      pendingUpload.current = null
      toast.success("File added.")
      return true
    } catch (error) {
      toast.error(errorMessage(error, "Upload failed. Try again."))
      return false
    }
  }, [refreshFiles, tripId])

  const openFile = useCallback(async (fileId: string) => {
    const fileWindow = window.open("about:blank", "_blank")
    if (fileWindow) fileWindow.opener = null
    try {
      const result = await api.call(apiRoutes.files.url, { params: { fileId } })
      if (fileWindow) fileWindow.location.href = result.data.url
    } catch (error) {
      fileWindow?.close()
      toast.error(errorMessage(error, "Couldn't open this file. Try again."))
    }
  }, [])

  const deleteFile = useCallback(async (fileId: string) => {
    try {
      await api.call(apiRoutes.files.delete, { params: { fileId } })
      useFileStore.setState((state) => ({ files: state.files.filter((file) => file._id !== fileId) }))
      toast.success("File deleted.")
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't delete this file."))
    }
  }, [])

  const handlePreview = (url: string) => window.open(url, "_blank", "noopener,noreferrer")
  const handleDownload = async (url: string, name: string) => {
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error("The file couldn't be downloaded.")
      const blobUrl = URL.createObjectURL(await response.blob())
      const link = document.createElement("a")
      link.href = blobUrl
      link.download = name
      link.click()
      URL.revokeObjectURL(blobUrl)
    } catch (error) {
      toast.error(errorMessage(error, "Download failed."))
    }
  }
  const saveFileDetails = async () => {
    const state = useFileStore.getState()
    if (!tripId || !state.tempFileData) return
    try {
      const response = await api.call(apiRoutes.files.finalize, {
        body: {
          tripId,
          ...state.tempFileData,
          ...state.fileInfo,
          fileType: state.tempFileData.mimetype,
          size: state.tempFileData.size,
        },
      })
      setFiles([response.data, ...useFileStore.getState().files])
      state.setDialogOpen(false)
      state.setSelectedFile(null)
      state.clearFileInfo()
      toast.success("File added.")
    } catch (error) {
      toast.error(errorMessage(error, "Couldn't save the file."))
    }
  }

  return { refreshFiles, uploadFile, openFile, deleteFile, handlePreview, handleDownload, saveFileDetails }
}
