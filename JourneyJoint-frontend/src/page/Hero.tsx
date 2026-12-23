import { useCallback, useRef } from "react"
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom"

import useAuthStore from "@/store/useAuthStore"
import { dashboardPathWithQuery } from "@/lib/authRedirect"
import LandingAuthDialog, { type AuthMode } from "./LandingAuthDialog"
import "./landing.css"

const ticketCards = [
  {
    color: "marigold",
    title: "Bus to Pokhara",
    detail: "Seats 7 to 10, added by Asha",
  },
  {
    color: "mint",
    title: "Lakeside homestay",
    detail: "NPR 12,000, paid by Bikash",
  },
  {
    color: "peach",
    title: "Sarangkot at 5 am",
    detail: "Sam says yes, reluctantly",
  },
] as const

const LandingPage = () => {
  const isSignedIn = useAuthStore((state) => state.status === "signedIn")
  const location = useLocation()
  const navigate = useNavigate()
  const openerRef = useRef<HTMLElement | null>(null)
  const authMode: AuthMode | null =
    location.pathname === "/signin" || location.pathname === "/login"
      ? "signIn"
      : location.pathname === "/signup" || location.pathname === "/register"
        ? "signUp"
        : null

  const closeAuth = () => {
    navigate({ pathname: "/", search: location.search }, { replace: true })
  }

  const switchAuthMode = (mode: AuthMode) => {
    navigate({ pathname: mode === "signIn" ? "/signin" : "/signup", search: location.search })
  }
  const restoreFocus = useCallback(() => {
    window.requestAnimationFrame(() => openerRef.current?.focus())
  }, [])

  if (isSignedIn) {
    return <Navigate to={dashboardPathWithQuery(location.search)} replace />
  }

  return (
    <main className="landing-page">
      <div className="landing-shell">
        <header className="landing-header">
          <Link className="landing-wordmark" to="/" aria-label="jhola home">
            jhola
          </Link>
          <Link
            className="landing-login"
            to={{ pathname: "/signin", search: location.search }}
            onClick={(event) => { openerRef.current = event.currentTarget }}
          >
            Log in
          </Link>
        </header>

        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-hero-copy">
            <h1 id="landing-title">One bag for the whole trip</h1>
            <p>Plan days with friends, split costs, and keep tickets and photos together.</p>
            <Link
              className="landing-button"
              to={{ pathname: "/signup", search: location.search }}
              onClick={(event) => { openerRef.current = event.currentTarget }}
            >
              Start a trip
            </Link>
          </div>
          <div className="ticket-stack" aria-label="A preview of trip details">
            {ticketCards.map((ticket) => (
              <article className={`ticket-card ticket-card--${ticket.color}`} key={ticket.title}>
                <h2>{ticket.title}</h2>
                <p>{ticket.detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-feature landing-feature--ideas" aria-labelledby="ideas-title">
          <div className="landing-feature-copy">
            <h2 id="ideas-title">Before you go, agree on the days</h2>
            <p>Everyone adds ideas and votes. No more scrolling the group chat for the plan.</p>
          </div>
          <ul className="landing-rows" aria-label="Trip ideas and votes">
            <li><span>World Peace Pagoda</span><strong>3 votes</strong></li>
            <li><span>Paragliding</span><strong>1 vote</strong></li>
          </ul>
        </section>

        <section className="landing-feature landing-feature--expenses" aria-labelledby="expenses-title">
          <div className="landing-feature-copy">
            <h2 id="expenses-title">On the road, note who paid</h2>
            <p>Add it once. Jhola works out who owes whom in rupees.</p>
          </div>
          <ul className="landing-rows" aria-label="Example trip expenses">
            <li><span>Sam pays Bikash</span><strong>NPR 6,000</strong></li>
            <li><span>Nima pays Asha</span><strong>NPR 400</strong></li>
          </ul>
        </section>

        <section className="landing-memories" aria-labelledby="memories-title">
          <div className="landing-feature-copy">
            <h2 id="memories-title">Back home, keep the good parts</h2>
            <p>Photos and notes stay next to the days they happened.</p>
          </div>
          <div className="group-photo-placeholder" role="img" aria-label="Group photo placeholder">
            Group photo
          </div>
        </section>

        <section className="landing-final-cta" aria-labelledby="next-trip-title">
          <h2 id="next-trip-title">Where are you going next?</h2>
          <p>Start a trip and send your friends the link.</p>
          <Link
            className="landing-button"
            to={{ pathname: "/signup", search: location.search }}
            onClick={(event) => { openerRef.current = event.currentTarget }}
          >
            Start a trip
          </Link>
        </section>
      </div>

      <LandingAuthDialog
        mode={authMode}
        onClose={closeAuth}
        onSwitchMode={switchAuthMode}
        onRestoreFocus={restoreFocus}
      />
    </main>
  )
}

export default LandingPage
