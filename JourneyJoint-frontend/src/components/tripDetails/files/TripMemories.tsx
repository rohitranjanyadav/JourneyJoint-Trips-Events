import { useState, type FormEvent } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { TextField } from "@/components/ui/TextField"
import { MAX_HIGHLIGHT_PHOTO_BYTES, MAX_HIGHLIGHT_PHOTOS } from "@/contract"
import { useTripMemories } from "@/hooks/useTripMemories"

const PHOTO_ACCEPT = "image/avif,image/gif,image/heic,image/heif,image/jpeg,image/png,image/webp"

export function TripMemories() {
  const {
    photos,
    albumLinks,
    photoCount,
    isLoading,
    isUploading,
    isAddingAlbumLink,
    error,
    refresh,
    uploadPhoto,
    addAlbumLink,
  } = useTripMemories()
  const [title, setTitle] = useState("")
  const [url, setUrl] = useState("")
  const [formError, setFormError] = useState("")

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (!PHOTO_ACCEPT.split(",").includes(file.type.toLowerCase())) {
      setFormError("Choose an image file. Videos and documents aren't accepted.")
      return
    }
    if (file.size > MAX_HIGHLIGHT_PHOTO_BYTES) {
      setFormError("Each photo must be 10 MB or smaller.")
      return
    }
    setFormError("")
    void uploadPhoto(file)
  }

  const handleAlbumSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError("")
    const added = await addAlbumLink(title, url)
    if (added) {
      setTitle("")
      setUrl("")
    }
  }

  return (
    <section className="mb-10 space-y-6" aria-labelledby="trip-memories-heading">
      <header className="space-y-1">
        <h2 id="trip-memories-heading" className="font-[var(--font-heading)] text-3xl font-bold text-[var(--color-text)]">
          Trip memories
        </h2>
        <p className="text-[var(--color-text)]">
          Keep your highlight photos and shared album links together.
        </p>
      </header>

      <Card variant="system" className="gap-5 pb-6">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="font-[var(--font-heading)] text-2xl">Highlight photos</CardTitle>
            <span className="text-sm font-bold text-[var(--color-text)]">
              {photoCount} / {MAX_HIGHLIGHT_PHOTOS}
            </span>
          </div>
          <p className="text-sm text-[var(--color-text)]">
            Photos only, up to 10 MB each. No videos.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-[var(--radius-pill)] bg-[var(--color-primary)] px-5 font-bold text-white shadow-[0_4px_0_var(--color-primary-edge)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--color-primary-edge)]">
            <span>{isUploading ? "Uploading photo..." : "Add a photo"}</span>
            <input
              type="file"
              accept={PHOTO_ACCEPT}
              className="sr-only"
              onChange={handlePhotoChange}
              disabled={isUploading || photoCount >= MAX_HIGHLIGHT_PHOTOS}
              aria-label="Choose a highlight photo"
            />
          </label>

          {isLoading ? (
            <p className="text-sm text-[var(--color-text)]" role="status">Loading photos...</p>
          ) : error ? (
            <div className="flex flex-wrap items-center gap-3" role="alert">
              <p className="text-sm text-[var(--color-text)]">{error}</p>
              <Button type="button" variant="systemSecondary" onClick={() => void refresh()}>Try again</Button>
            </div>
          ) : photos.length === 0 ? (
            <p className="text-sm text-[var(--color-text)]">No highlight photos yet.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {photos.map((photo) => (
                <figure key={photo._id} className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-border)] bg-[var(--color-memory)]">
                  <a
                    href={photo.originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={photo.originalName}
                    aria-label={`Download original ${photo.originalName}`}
                    className="block min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-edge)]"
                  >
                    <img
                      src={photo.thumbnailUrl}
                      alt={photo.originalName}
                      loading="lazy"
                      className="aspect-[3/2] w-full object-cover"
                    />
                    <figcaption className="truncate px-3 py-2 text-sm font-bold text-[var(--color-text)]">
                      Download original
                    </figcaption>
                  </a>
                </figure>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card variant="system" className="gap-5 pb-6">
        <CardHeader>
          <CardTitle className="font-[var(--font-heading)] text-2xl">Album link</CardTitle>
          <p className="text-sm text-[var(--color-text)]">
            Add a Google Drive or Google Photos album shared with your group.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleAlbumSubmit} className="grid max-w-xl gap-4">
            <TextField
              label="Title"
              autoComplete="off"
              maxLength={100}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              disabled={isAddingAlbumLink}
            />
            <TextField
              label="Album URL"
              type="url"
              autoComplete="url"
              placeholder="https://photos.google.com/..."
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              required
              disabled={isAddingAlbumLink}
              error={formError || undefined}
            />
            <p className="text-sm text-[var(--color-text)]">
              Check that your friends can open this link.
            </p>
            <div>
              <Button type="submit" variant="systemPrimary" loading={isAddingAlbumLink}>
                Add link
              </Button>
            </div>
          </form>

          {albumLinks.length > 0 && (
            <ul className="max-w-2xl divide-y divide-dashed divide-[var(--color-border-strong)]">
              {albumLinks.map((link) => (
                <li key={link._id} className="py-3">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center font-bold text-[var(--color-primary)] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-edge)]"
                  >
                    {link.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
