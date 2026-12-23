import { Link, useNavigate } from "react-router-dom"

import { Button } from "@/components/ui/button"
import useAuthStore from "@/store/useAuthStore"
import { initials } from "@/lib/refs"

interface HeaderProps {
  onOpenDialog: (mode: "create" | "join", opener: HTMLButtonElement) => void
}

function Header({ onOpenDialog }: HeaderProps) {
  const user = useAuthStore((state) => state.backendUser)
  const signOut = useAuthStore((state) => state.signOut)
  const navigate = useNavigate()

  return (
    <header className="my-trips-topbar">
      <Link className="my-trips-wordmark" to="/home" aria-label="jhola home">jhola</Link>
      <nav className="my-trips-nav" aria-label="Main navigation">
        <Link className="my-trips-nav-active" to="/home" aria-current="page">My trips</Link>
        <Button
          variant="systemSecondary"
          onClick={(event) => onOpenDialog("join", event.currentTarget)}
        >
          Join with code
        </Button>
        <Button
          variant="systemPrimary"
          onClick={(event) => onOpenDialog("create", event.currentTarget)}
        >
          New trip
        </Button>
      </nav>

      <details className="my-trips-account">
        <summary aria-label="User menu">
          <span className="my-trips-account-avatar" aria-hidden="true">
            {initials(user?.name ?? user?.email)}
          </span>
          <span className="my-trips-account-name">{user?.name ?? "Account"}</span>
        </summary>
        <div className="my-trips-account-menu">
          {user?.email && <span className="my-trips-account-email">{user.email}</span>}
          <button
            type="button"
            onClick={() => {
              signOut()
              navigate("/", { replace: true })
            }}
          >
            Log out
          </button>
        </div>
      </details>
    </header>
  )
}

export default Header
