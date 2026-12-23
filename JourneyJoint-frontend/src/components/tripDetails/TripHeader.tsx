import { useState } from "react"
import { CalendarDays, MapPin } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card } from "@/components/ui/card"
import type { Trip } from "@/contract"
import { refId } from "@/lib/refs"
import useAuthStore from "@/store/useAuthStore"
import InviteButton from "./InviteButton"

function dateLabel(value: string) {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number)
  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month - 1, day, 12))
}

export default function TripHeader(trip: Trip) {
  const user = useAuthStore((state) => state.backendUser)
  const role = trip.members.find((member) => refId(member.user) === user?._id)?.role
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)
  const imageUrl = trip.image?.url ?? null

  return (
    <Card variant="system" className="trip-plan-trip-header">
      <div className="trip-plan-trip-identity">
        <div className="trip-plan-trip-cover" role="img" aria-label={`${trip.name} trip cover`}>
          {imageUrl && failedImageUrl !== imageUrl && (
            <img src={imageUrl} alt="" onError={() => setFailedImageUrl(imageUrl)} />
          )}
        </div>
        <div className="trip-plan-trip-details">
          <h1>{trip.name}</h1>
          <div className="trip-plan-trip-meta">
            <span><CalendarDays aria-hidden="true" size={16} />{dateLabel(trip.startDate)} – {dateLabel(trip.endDate)}</span>
            <span><MapPin aria-hidden="true" size={16} />{trip.location}</span>
            {role && <Badge className="trip-plan-role">{role}</Badge>}
          </div>
        </div>
        <InviteButton inviteCode={trip.inviteCode} />
      </div>
    </Card>
  )
}
