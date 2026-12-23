import { apiRoutes } from "@/contract"
import { api, errorMessage } from "@/services/api"
import useTripDetailsStore from "@/store/useTripDetails"
import { useCallback, useEffect, useRef, useState } from "react"
import { socket } from "@/lib/socket"
import { useDiscussionStore } from "@/store/useDiscussionStore"
import useAuthStore from "@/store/useAuthStore"

const useDiscussion = () => {
  const currentUser = useAuthStore((state) => state.backendUser)
  const tripId = useTripDetailsStore((state) => state.selectedTripId)
  const messages = useDiscussionStore((state) => state.messages)
  const setMessages = useDiscussionStore((state) => state.setMessages)
  const typingUsers = useDiscussionStore((state) => state.typingUsers)
  const setLoading = useDiscussionStore((state) => state.setLoading)
  const isLoading = useDiscussionStore((state) => state.isLoading)
  const [inputText, setInputText] = useState("")
  const [loadError, setLoadError] = useState("")
  const [sendError, setSendError] = useState("")
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isTypingRef = useRef(false)

  const stopTyping = useCallback(() => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    if (isTypingRef.current && tripId) socket.emit("typing_stop", { tripId })
    isTypingRef.current = false
  }, [tripId])

  const handleTyping = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value
    setInputText(value)
    setSendError("")

    if (currentUser && value.length > 0 && !isTypingRef.current) {
      isTypingRef.current = true
      socket.emit("typing_start", { tripId, userName: currentUser.name })
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(stopTyping, 2500)
  }

  const handleSendMessage = async () => {
    if (!inputText.trim() || sending || !tripId) return false
    setSending(true)
    setSendError("")
    try {
      await api.call(apiRoutes.discussion.send, { body: { tripId, text: inputText } })
      setInputText("")
      stopTyping()
      return true
    } catch (error) {
      console.error("Failed to send trip message:", error)
      setSendError(errorMessage(error, "Message wasn't sent. Try again."))
      return false
    } finally {
      setSending(false)
    }
  }

  const refreshMessages = useCallback(async () => {
    if (!tripId) return
    setLoadError("")
    setLoading(true)
    try {
      const response = await api.call(apiRoutes.discussion.list, { params: { tripId } })
      setMessages(response.data)
    } catch (error) {
      console.error("Failed to load trip messages:", error)
      setLoadError(errorMessage(error, "We couldn't load the group chat."))
    } finally {
      setLoading(false)
    }
  }, [tripId, setLoading, setMessages])

  useEffect(() => {
    setMessages([])
    setInputText("")
    setSendError("")
    setLoadError("")
    isTypingRef.current = false
    if (tripId) void refreshMessages()

    return () => {
      stopTyping()
    }
  }, [tripId, setMessages, refreshMessages, stopTyping])

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, typingUsers])

  return {
    inputText,
    handleTyping,
    handleSendMessage,
    currentUser,
    messages,
    scrollRef,
    typingUsers,
    loadError,
    sendError,
    sending,
    refreshMessages,
    loading: isLoading,
  }
}

export default useDiscussion
