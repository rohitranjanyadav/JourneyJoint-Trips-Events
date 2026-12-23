import { Link, useParams } from "react-router-dom"

import useTripDetailsStore from "@/store/useTripDetails"
import Checklist from "./tabs/Checklist"
import Budget from "./tabs/Budget"
import Files from "./tabs/Files"
import Itinerary from "./tabs/Itinerary"
import SettingsPage from "./tabs/Settings"

const TRIP_TABS = [
  { id: "plan", label: "Plan", segment: "" },
  { id: "checklist", label: "Checklist", segment: "checklist" },
  { id: "money", label: "Money", segment: "money" },
  { id: "files", label: "Files", segment: "files" },
  { id: "settings", label: "Settings", segment: "settings" },
] as const

export default function TripBodyLayout() {
  const { tripId, tab } = useParams()
  const selectedTrip = useTripDetailsStore((state) => state.selectedTrip)
  const activeTab = tab ?? "plan"
  const root = `/home/my-trips/trip-details/${tripId ?? selectedTrip?._id ?? ""}`

  const content = (() => {
    switch (activeTab) {
      case "plan":
        return <Itinerary />
      case "checklist":
        return <Checklist />
      case "money":
        return <Budget />
      case "files":
        return <Files />
      case "settings":
        return <SettingsPage />
      default:
        return <Itinerary />
    }
  })()

  return (
    <section className="trip-plan-tabs">
      <nav className="trip-plan-tabbar" role="tablist" aria-label="Trip sections">
        {TRIP_TABS.map((item) => {
          const active = activeTab === item.id
          const href = item.segment ? `${root}/${item.segment}` : root
          return (
            <Link
              key={item.id}
              to={href}
              role="tab"
              aria-selected={active}
              aria-current={active ? "page" : undefined}
              className={`trip-plan-tab${active ? " is-active" : ""}`}
            >
              {item.label}
            </Link>
          )
        })}
      </nav>
      <div className="trip-plan-tab-content" role="tabpanel">
        {content}
      </div>
    </section>
  )
}
