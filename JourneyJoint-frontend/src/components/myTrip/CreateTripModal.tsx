import { useState } from "react"
import type { ChangeEvent, FormEvent } from "react"
import AppModal from "../common/AppModal"
import { Input } from "../ui/input"
import { Textarea } from "../ui/textarea"
import { Button } from "../ui/button"
import useMyTrips, { type CreateTripForm } from "@/hooks/useMyTrips"
import { TRIP_CURRENCIES } from "@/contract"
import { isOneOf } from "@/lib/refs"
interface CreateTripModalProps {
  open: boolean
  onClose: () => void
}

export default function CreateTripModal({
  open,
  onClose,
}: CreateTripModalProps) {
  const [formData, setFormData] = useState<CreateTripForm>({
    name: "",
    location: "",
    description: "",
    startDate: "",
    endDate: "",
    image: null,
    currency: "NPR",
  })
  const {createTrip} = useMyTrips();

  const handleChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
  ) => {
    const { name, value } = e.target
    if (name === "currency" && !isOneOf(TRIP_CURRENCIES, value)) return
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null
    setFormData((prev) => ({
      ...prev,
      image: file,
    }))
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()

    console.log("Trip Data:", formData)
    createTrip(formData)
    onClose()
  }

  return (
    <AppModal open={open} onOpenChange={onClose} title="Create New Trip">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input
          name="name"
          placeholder="Trip Name"
          value={formData.name}
          onChange={handleChange}
          required
        />
        <label className="grid gap-2">
          <span>Trip currency</span>
          <select
            name="currency"
            value={formData.currency}
            onChange={handleChange}
            className="min-h-11 rounded-xl border px-3"
          >
            <option value="NPR">NPR — Nepali rupee</option>
            <option value="INR">INR — Indian rupee</option>
            <option value="USD">USD — US dollar</option>
          </select>
        </label>

        <Input
          name="location"
          placeholder="Location"
          value={formData.location}
          onChange={handleChange}
          required
        />
        <Input
          type="date"
          name="startDate"
          value={formData.startDate}
          onChange={handleChange}
          required
        />

        <Input
          type="date"
          name="endDate"
          value={formData.endDate}
          onChange={handleChange}
          required
        />

        <Textarea
          name="description"
          placeholder="Description (optional)"
          value={formData.description}
          onChange={handleChange}
        />

        <Input type="file" accept="image/*" onChange={handleImageChange} />

        <div className="flex justify-end gap-2 mt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>

          <Button type="submit">Create Trip</Button>
        </div>
      </form>
    </AppModal>
  )
}
