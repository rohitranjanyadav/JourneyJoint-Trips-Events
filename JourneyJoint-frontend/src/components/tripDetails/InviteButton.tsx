import { useState } from "react"
import { Copy } from "lucide-react"
import { toast } from "react-hot-toast"

import { Button } from "@/components/ui/button"

interface InviteButtonProps {
  inviteCode: string
}

export default function InviteButton({ inviteCode }: InviteButtonProps) {
  const [copied, setCopied] = useState(false)

  const copyInviteCode = async () => {
    try {
      await navigator.clipboard.writeText(inviteCode)
      setCopied(true)
      toast.success("Invite code copied")
      window.setTimeout(() => setCopied(false), 1500)
    } catch (error) {
      console.error("Could not copy invite code:", error)
      toast.error("Couldn't copy the invite code")
    }
  }

  return (
    <Button
      variant="systemSecondary"
      className="trip-plan-invite-button"
      onClick={() => void copyInviteCode()}
      aria-label={copied ? "Invite code copied" : "Invite friends by copying the trip invite code"}
    >
      <Copy aria-hidden="true" size={16} />
      {copied ? "Copied" : "Invite friends"}
    </Button>
  )
}
