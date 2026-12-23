import L from "leaflet"
import { useMemo, useState } from "react"
import { MapContainer, Marker, Polyline, TileLayer, useMap } from "react-leaflet"
import "leaflet/dist/leaflet.css"

import type { Activity, ItineraryDay } from "@/contract"
import { useItineraryStore } from "@/store/useItineraryStore"

interface Stop {
  id: string
  dayId: string
  dayLabel: string
  title: string
  time: string
  location: string
  lat?: number | null
  lng?: number | null
  order: number
}

function orderStops(timeline: ItineraryDay[]): Stop[] {
  let order = 0
  return [...timeline]
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .flatMap((day) => {
      const activities = day.sections.flatMap((section) => section.activities) as Activity[]
      return activities
        .sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99"))
        .map((activity) => ({
          id: activity._id,
          dayId: day._id,
          dayLabel: new Date(day.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }),
          title: activity.title,
          time: activity.time ?? "Any time",
          location: activity.place?.name ?? activity.location ?? "Location not set",
          lat: activity.place?.lat,
          lng: activity.place?.lng,
          order: ++order,
        }))
    })
}

function FitStops({ stops }: { stops: Stop[] }) {
  const map = useMap()
  const points: L.LatLngTuple[] = stops.flatMap((stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lng) ? [[stop.lat as number, stop.lng as number] as L.LatLngTuple] : [])
  if (points.length > 1) map.fitBounds(points, { padding: [24, 24] })
  else if (points[0]) map.setView(points[0], 13)
  return null
}

const pin = (order: number) => L.divIcon({
  className: "",
  html: `<span style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#3451C7;color:white;border:2px solid white;font:700 14px Nunito,sans-serif;box-shadow:0 1px 4px #24335C66">${order}</span>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
})

export default function TripMap() {
  const timeline = useItineraryStore((state) => state.timeline)
  const loading = useItineraryStore((state) => state.loading)
  const [day, setDay] = useState("all")
  const [tilesFailed, setTilesFailed] = useState(false)
  const allStops = useMemo(() => orderStops(timeline), [timeline])
  const days = useMemo(() => [...new Map(allStops.map((stop) => [stop.dayId, stop.dayLabel])).entries()], [allStops])
  const stops = day === "all" ? allStops : allStops.filter((stop) => stop.dayId === day)
  const mappable = stops.filter((stop) => Number.isFinite(stop.lat) && Number.isFinite(stop.lng))
  const tileKey = import.meta.env.VITE_GEOAPIFY_KEY as string | undefined

  if (loading) return <div className="rounded-[20px] bg-[#F2F8FD] p-6 text-[#24335C]">Loading trip map…</div>
  if (!allStops.length) return <div className="rounded-[20px] bg-[#F2F8FD] p-6 text-[#24335C]">No stops yet. Add activities to see them on the map.</div>

  return (
    <section className="space-y-4 font-[Nunito] text-[#24335C]">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm font-semibold" htmlFor="map-day">Day</label>
        <select className="rounded-full border border-[#3451C7] bg-white px-4 py-2 text-sm" id="map-day" onChange={(event) => setDay(event.target.value)} value={day}>
          <option value="all">All days</option>
          {days.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.85fr)]">
        <div className="order-2 space-y-3 lg:order-1 lg:max-h-[560px] lg:overflow-y-auto">
          {stops.map((stop) => (
            <article className="rounded-[20px] bg-white p-4 shadow-sm" key={stop.id}>
              <div className="flex gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#3451C7] text-sm font-bold text-white">{stop.order}</span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#3451C7]">{stop.dayLabel} · {stop.time}</p>
                  <h3 className="font-[Baloo_2] text-lg font-bold">{stop.title}</h3>
                  <p className="text-sm text-slate-600">{stop.location}</p>
                  {Number.isFinite(stop.lat) && Number.isFinite(stop.lng) ? (
                    <a className="mt-2 inline-block text-sm font-bold text-[#3451C7] underline" href={`https://www.google.com/maps/search/?api=1&query=${stop.lat},${stop.lng}`} rel="noreferrer" target="_blank">Directions</a>
                  ) : <p className="mt-2 text-xs text-slate-500">No coordinates saved for this stop.</p>}
                </div>
              </div>
            </article>
          ))}
        </div>
        <div className="order-1 overflow-hidden rounded-[20px] bg-[#F2F8FD] lg:order-2">
          {!tileKey ? <div className="flex h-[360px] items-center justify-center p-6 text-center text-sm">Map tiles are unavailable: set VITE_GEOAPIFY_KEY.</div> : (
            <MapContainer center={[20, 0]} className="h-[360px] w-full sm:h-[560px]" zoom={2}>
              <TileLayer attribution='Powered by Geoapify · © OpenStreetMap contributors' eventHandlers={{ tileerror: () => setTilesFailed(true) }} url={`https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${tileKey}`} />
              <FitStops stops={mappable} />
              {mappable.map((stop) => <Marker icon={pin(stop.order)} key={stop.id} position={[stop.lat as number, stop.lng as number]} />)}
              {mappable.length > 1 && <Polyline dashArray="6 8" pathOptions={{ color: "#3451C7", weight: 3 }} positions={mappable.map((stop) => [stop.lat as number, stop.lng as number])} />}
            </MapContainer>
          )}
          {tilesFailed && <p className="border-t p-3 text-sm text-[#24335C]">Map tiles could not load. Check your connection or Geoapify browser-key restrictions.</p>}
          <p className="border-t p-3 text-xs text-[#24335C]">Powered by Geoapify · © OpenStreetMap contributors</p>
        </div>
      </div>
    </section>
  )
}
