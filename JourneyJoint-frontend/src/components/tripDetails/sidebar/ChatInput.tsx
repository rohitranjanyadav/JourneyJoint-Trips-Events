import { Send } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

interface ChatInputProps {
  inputText: string
  handleTyping: (event: React.ChangeEvent<HTMLInputElement>) => void
  handleSendMessage: () => Promise<boolean>
  sending: boolean
  error?: string
}

export function ChatInput({
  inputText,
  handleTyping,
  handleSendMessage,
  sending,
  error,
}: ChatInputProps) {
  return (
    <form
      className="trip-plan-chat-form"
      onSubmit={(event) => {
        event.preventDefault()
        void handleSendMessage()
      }}
    >
      <label htmlFor="trip-chat-message">Message</label>
      <div className="trip-plan-chat-send-row">
        <Input
          id="trip-chat-message"
          value={inputText}
          onChange={handleTyping}
          placeholder="Write a message"
          autoComplete="off"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "trip-chat-error" : undefined}
        />
        <Button
          type="submit"
          variant="systemPrimary"
          loading={sending}
          disabled={!inputText.trim()}
          aria-label="Send message"
        >
          <Send aria-hidden="true" size={18} />
          <span>Send</span>
        </Button>
      </div>
      {error && <p id="trip-chat-error" className="trip-plan-error" role="alert">{error}</p>}
    </form>
  )
}
