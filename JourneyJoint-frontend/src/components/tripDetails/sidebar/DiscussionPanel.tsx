import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import useDiscussion from "@/hooks/useDiscussion"
import { populated } from "@/lib/refs"
import { ChatInput } from "./ChatInput"

export default function DiscussionPanel() {
  const {
    messages,
    inputText,
    handleTyping,
    handleSendMessage,
    typingUsers,
    scrollRef,
    loadError,
    sendError,
    sending,
    refreshMessages,
    loading,
  } = useDiscussion()

  return (
    <Card variant="system" className="trip-plan-chat">
      <h2>Group chat</h2>
      {loadError ? (
        <div className="trip-plan-chat-state" role="alert">
          <p>{loadError}</p>
          <Button variant="systemSecondary" onClick={() => void refreshMessages()}>Try again</Button>
        </div>
      ) : loading ? (
        <div className="trip-plan-chat-loading" aria-label="Loading group chat" aria-busy="true">
          <span />
          <span />
        </div>
      ) : (
        <div className="trip-plan-chat-messages" aria-live="polite">
          {messages.length === 0 ? (
            <p className="trip-plan-chat-empty">No messages yet. Send the first one.</p>
          ) : messages.map((message) => {
            const sender = populated(message.sender)
            const time = new Date(message.createdAt)
            return (
              <article className="trip-plan-chat-message" key={message._id}>
                <div className="trip-plan-chat-message-heading">
                  <strong>{sender?.name ?? "Trip member"}</strong>
                  <time dateTime={message.createdAt}>
                    {Number.isNaN(time.getTime())
                      ? ""
                      : new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(time)}
                  </time>
                </div>
                <p>{message.text}</p>
              </article>
            )
          })}
          {typingUsers.length > 0 && (
            <p className="trip-plan-chat-typing">
              {typingUsers.join(", ")} {typingUsers.length > 1 ? "are" : "is"} typing
            </p>
          )}
          <div ref={scrollRef} />
        </div>
      )}
      <ChatInput
        inputText={inputText}
        handleTyping={handleTyping}
        handleSendMessage={handleSendMessage}
        sending={sending}
        error={sendError}
      />
    </Card>
  )
}
