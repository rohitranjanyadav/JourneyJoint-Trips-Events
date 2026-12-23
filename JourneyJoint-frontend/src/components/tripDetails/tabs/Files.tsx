import { useCallback, useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { useFileActions } from "@/hooks/useFile"
import { populated, refId } from "@/lib/refs"
import useAuthStore from "@/store/useAuthStore"
import useTripDetailsStore from "@/store/useTripDetails"
import type { FileCategory } from "@/contract"
import { useFileStore } from "@/store/useFileStore"
import { TripMemories } from "../files/TripMemories"

const filters = ["All", "Tickets", "Bookings", "Photos"] as const
const permittedTypes = new Set(["application/pdf", "image/jpeg", "image/png"])
const categoryOptions: FileCategory[] = ["Tickets", "Bookings", "Photos"]

export default function Files() {
  const trip = useTripDetailsStore((state) => state.selectedTrip)
  const user = useAuthStore((state) => state.backendUser)
  const files = useFileStore((state) => state.files)
  const setActiveTab = useFileStore((state) => state.setActiveTab)
  const activeTab = useFileStore((state) => state.activeTab)
  const inputRef = useRef<HTMLInputElement>(null)
  const { refreshFiles, uploadFile, openFile, deleteFile } = useFileActions()
  const [category, setCategory] = useState<FileCategory>("Tickets")
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [progress, setProgress] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState("")
  const [loadError, setLoadError] = useState("")
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const succeeded = await refreshFiles(trip?._id)
    setLoadError(succeeded ? "" : "Couldn't load files. Try again.")
    setLoading(false)
  }, [refreshFiles, trip?._id])
  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const onFileSelected = (file?: File) => {
    if (!file) return
    if (!permittedTypes.has(file.type.toLowerCase())) {
      setUploadError("Choose a PDF, JPG or PNG file.")
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError("Files must be 10 MB or smaller.")
      return
    }
    setPendingFile(file)
    setUploadError("")
    void startUpload(file)
  }

  const startUpload = async (file: File) => {
    setUploading(true)
    setProgress(0)
    setUploadError("")
    const success = await uploadFile(file, category, setProgress)
    if (!success) {
      setUploadError("Upload didn't finish. Check your connection, then retry.")
      setProgress(0)
    } else {
      setPendingFile(null)
    }
    setUploading(false)
  }

  const visibleFiles = activeTab === "All" ? files : files.filter((file) => file.category === activeTab)
  const myMember = trip?.members.find((entry) => refId(entry.user) === user?._id)
  const isOwner = myMember?.role === "owner"

  return (
    <div className="space-y-5 p-4 text-[var(--color-text)] md:p-0">
      <nav aria-label="File filters" className="flex flex-wrap gap-2">
        {filters.map((filter) => <button key={filter} type="button" onClick={() => setActiveTab(filter)} aria-pressed={activeTab === filter} className={`min-h-11 rounded-[var(--radius-pill)] px-4 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-edge)] ${activeTab === filter ? "bg-[var(--color-highlight)] underline" : "bg-[var(--color-surface)]"}`}>{filter}</button>)}
      </nav>

      <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card variant="system" className="gap-0 p-4">
          {loading ? <div className="space-y-3" role="status"><div className="h-10 animate-pulse rounded bg-[var(--color-border)]" /><div className="h-10 animate-pulse rounded bg-[var(--color-border)]" /></div>
            : loadError ? <div role="alert" className="space-y-3"><p>{loadError}</p><Button variant="systemSecondary" onClick={() => void load()}>Try again</Button></div>
              : visibleFiles.length === 0 ? <p className="py-4">No files in this category yet.</p>
                : visibleFiles.map((file) => {
                  const uploader = populated(file.uploadedBy)
                  const canDelete = isOwner || refId(file.uploadedBy) === user?._id
                  return <div key={file._id} className="flex min-h-14 flex-wrap items-center gap-2 border-b border-dashed border-[var(--color-border)] py-2 last:border-b-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{file.name}</p>
                      <p className="text-xs">{file.category} · added by {uploader?.name ?? "Trip member"} · {new Date(file.createdAt).toLocaleDateString()}</p>
                    </div>
                    <Button variant="systemSecondary" onClick={() => void openFile(file._id)}>Open</Button>
                    {canDelete && <Button variant="systemDestructive" onClick={() => window.confirm(`Delete "${file.name}"? This also removes it from Cloudinary.`) && void deleteFile(file._id)}>Delete</Button>}
                  </div>
                })}
        </Card>

        <Card variant="system" className="gap-3 bg-[var(--color-success)] p-4">
          <h2 className="font-[var(--font-heading)] text-xl font-bold">Add a file</h2>
          <p className="text-sm">PDF, JPG or PNG, up to 10 MB.</p>
          <label className="grid gap-2 text-sm font-bold">Category<select className="min-h-11 rounded-[var(--radius-input)] border border-[var(--color-border-strong)] bg-white px-3" value={category} onChange={(event) => setCategory(event.target.value as FileCategory)}>{categoryOptions.map((option) => <option key={option}>{option}</option>)}</select></label>
          <input ref={inputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" className="sr-only" onChange={(event) => { onFileSelected(event.target.files?.[0]); event.target.value = "" }} />
          <Button variant="systemPrimary" disabled={uploading} onClick={() => inputRef.current?.click()}>{uploading ? "Uploading..." : "Choose file"}</Button>
          {uploading && <div className="space-y-1" role="status"><progress className="w-full accent-[var(--color-primary)]" max={100} value={progress} /><p className="text-sm">{progress}%</p></div>}
          {pendingFile && !uploading && <div className="flex flex-wrap items-center gap-2"><p className="min-w-0 flex-1 truncate text-sm">{pendingFile.name}</p><Button variant="systemSecondary" onClick={() => void startUpload(pendingFile)}>Retry</Button></div>}
          {uploadError && <p role="alert" className="text-sm font-bold">{uploadError}</p>}
        </Card>
      </div>

      <TripMemories />
    </div>
  )
}
