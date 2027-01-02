'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { useSession } from 'next-auth/react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { MentionInput } from '@/components/mentions/MentionInput'
import { CountryFlag } from '@/components/country-flag'
import { renderMentions } from '@/lib/mentions/render-mentions'
import { fetchWithCsrf } from '@/lib/api/fetch-csrf'
import { fetchWithTimeout } from '@/lib/api/fetch-with-timeout'
import { toast } from 'sonner'
import {
  MessageSquare,
  Users,
  UserPlus,
  Heart,
  Settings,
  Search,
  Inbox,
  Send,
  Loader2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useDirectMessageSocket, type DirectMessage } from '@/hooks'
import { ChatSettings } from '@/components/communications/chat-settings'
import { useChatPreferences } from '@/hooks/use-chat-preferences'
import { playMessageSound } from '@/lib/chat/chat-preferences'
import type { CommsRole } from './types'

export type CommSection = 'chats' | 'contacts' | 'requests' | 'followers' | 'settings'

interface ContactItem {
  id: string
  name: string | null
  handle: string | null
  avatarUrl: string | null
  bio: string | null
}

interface OneOnOneRequestItem {
  requestId: string
  status: string
  requestedDate: string
  startTime: string
  courseName?: string | null
  tutor?: { userId: string; handle: string | null; email: string | null; image: string | null }
  student?: {
    userId: string
    handle: string | null
    email: string | null
    image: string | null
    name?: string | null
    country?: string | null
  }
}

interface Conversation {
  id: string
  otherParticipant: {
    id: string
    name: string
    avatarUrl: string | null
    role?: string | null
  }
  lastMessage: {
    content: string
    createdAt: string
    read: boolean
    senderId: string
  } | null
  unreadCount: number
  updatedAt: string
}

interface Message {
  id: string
  content: string
  type: string
  senderId: string
  sender: {
    id: string
    profile: {
      name: string | null
      avatarUrl: string | null
    } | null
  }
  createdAt: string
  read: boolean
}

interface MessagingPanelProps {
  role: CommsRole
  activeSection: CommSection
  onSectionChange: (section: CommSection) => void
  onUnreadCountChange?: (count: number) => void
}

const topItems: { id: CommSection; label: string; icon: React.ElementType }[] = [
  { id: 'chats', label: 'Chats', icon: MessageSquare },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'requests', label: 'Requests', icon: UserPlus },
  { id: 'followers', label: 'Followers', icon: Heart },
]

const emptyStates: Record<CommSection, { icon: React.ElementType; title: string; hint: string }> = {
  chats: {
    icon: MessageSquare,
    title: 'No conversations yet',
    hint: 'Start a chat to see it here',
  },
  contacts: { icon: Users, title: 'No contacts yet', hint: 'Your contacts will appear here' },
  requests: {
    icon: UserPlus,
    title: 'No requests yet',
    hint: 'Connection requests will appear here',
  },
  followers: { icon: Heart, title: 'No followers yet', hint: 'Your followers will appear here' },
  settings: {
    icon: Settings,
    title: 'Chat Settings',
    hint: 'Message sounds, timestamps, and send behavior',
  },
}

function roleLabel(role?: string | null): string {
  if (!role) return ''
  const r = role.toString().toUpperCase()
  return r.charAt(0) + r.slice(1).toLowerCase()
}

function mapDirectMessage(dm: DirectMessage): Message {
  return {
    id: dm.id,
    content: dm.content,
    type: dm.type,
    senderId: dm.senderId,
    sender: dm.sender ?? { id: dm.senderId, profile: { name: null, avatarUrl: null } },
    createdAt: dm.createdAt,
    read: dm.read,
  }
}

export default function MessagingPanel({
  role,
  activeSection,
  onSectionChange,
  onUnreadCountChange,
}: MessagingPanelProps) {
  const { data: session } = useSession()
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [inputMessage, setInputMessage] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [typingUserIds, setTypingUserIds] = useState<Set<string>>(new Set())
  const [followers, setFollowers] = useState<ContactItem[]>([])
  const [followersLoading, setFollowersLoading] = useState(false)
  const [contacts, setContacts] = useState<ContactItem[]>([])
  const [contactsLoading, setContactsLoading] = useState(false)
  const [requests, setRequests] = useState<OneOnOneRequestItem[]>([])
  const [requestsLoading, setRequestsLoading] = useState(false)
  const [startingChatId, setStartingChatId] = useState<string | null>(null)
  const [chatPrefs, updateChatPrefs] = useChatPreferences()
  const chatPrefsRef = useRef(chatPrefs)
  chatPrefsRef.current = chatPrefs
  const messagesEndRef = useRef<HTMLDivElement>(null)
  // Mirror of `conversations` for use inside stable callbacks (socket handlers).
  const conversationsRef = useRef<Conversation[]>([])
  const convRefetchInFlight = useRef(false)

  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  const list = emptyStates[activeSection]
  const ListIcon = list.icon

  const totalUnread = conversations.reduce((sum, c) => sum + c.unreadCount, 0)

  useEffect(() => {
    onUnreadCountChange?.(totalUnread)
  }, [totalUnread, onUnreadCountChange])

  useEffect(() => {
    fetchConversations()
  }, [])

  // Load the current user's followers when the Followers tab is opened.
  useEffect(() => {
    if (activeSection !== 'followers') return
    let cancelled = false
    setFollowersLoading(true)
    fetchWithTimeout('/api/follows/followers', { credentials: 'include' })
      .then(r => (r.ok ? r.json() : { followers: [] }))
      .then(d => {
        if (!cancelled) setFollowers(d.followers || [])
      })
      .catch(() => {
        if (!cancelled) setFollowers([])
      })
      .finally(() => {
        if (!cancelled) setFollowersLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeSection])

  // Load the people the current user follows when the Contacts tab is opened.
  useEffect(() => {
    if (activeSection !== 'contacts') return
    let cancelled = false
    setContactsLoading(true)
    fetchWithTimeout('/api/follows/list', { credentials: 'include' })
      .then(r => (r.ok ? r.json() : { following: [] }))
      .then(d => {
        if (!cancelled) setContacts(d.following || [])
      })
      .catch(() => {
        if (!cancelled) setContacts([])
      })
      .finally(() => {
        if (!cancelled) setContactsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeSection])

  // Load 1-on-1 booking requests when the Requests tab is opened.
  useEffect(() => {
    if (activeSection !== 'requests') return
    let cancelled = false
    setRequestsLoading(true)
    const rq = role === 'student' ? 'sent' : 'received'
    fetchWithTimeout(`/api/one-on-one/request?role=${rq}`, { credentials: 'include' })
      .then(r => (r.ok ? r.json() : { requests: [] }))
      .then(d => {
        if (!cancelled) setRequests(d.requests || [])
      })
      .catch(() => {
        if (!cancelled) setRequests([])
      })
      .finally(() => {
        if (!cancelled) setRequestsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeSection, role])

  useEffect(() => {
    if (selectedConversation) {
      fetchMessages(selectedConversation.id)
      setTypingUserIds(new Set())
    }
  }, [selectedConversation])

  const handleIncomingMessage = useCallback(
    (payload: { conversationId: string; message: DirectMessage }) => {
      const { conversationId, message } = payload
      const isSelected = selectedConversation?.id === conversationId

      if (message.senderId !== session?.user?.id && chatPrefsRef.current.soundsOn) {
        playMessageSound()
      }

      setMessages(prev => {
        if (prev.some(m => m.id === message.id)) return prev
        return [...prev, mapDirectMessage(message)]
      })

      setConversations(prev => {
        const existing = prev.find(c => c.id === conversationId)
        // First message from a brand-new counterparty: the conversation isn't
        // in the list yet — refetch so the thread appears (guarded against
        // concurrent refetches from a burst of messages).
        if (!existing) {
          if (!convRefetchInFlight.current) {
            convRefetchInFlight.current = true
            void fetchConversations().finally(() => {
              convRefetchInFlight.current = false
            })
          }
          return prev
        }
        const isFromMe = message.senderId === session?.user?.id
        const updated: Conversation = {
          ...existing,
          lastMessage: {
            content: message.content,
            createdAt: message.createdAt,
            read: isFromMe ? true : isSelected,
            senderId: message.senderId,
          },
          updatedAt: message.createdAt,
          unreadCount: isFromMe || isSelected ? existing.unreadCount : existing.unreadCount + 1,
        }
        return [updated, ...prev.filter(c => c.id !== conversationId)]
      })
    },
    [selectedConversation, session?.user?.id]
  )

  const handleTyping = useCallback(
    (payload: { conversationId: string; userId: string; isTyping: boolean }) => {
      if (selectedConversation?.id !== payload.conversationId) return
      if (payload.userId === session?.user?.id) return
      setTypingUserIds(prev => {
        const next = new Set(prev)
        if (payload.isTyping) next.add(payload.userId)
        else next.delete(payload.userId)
        return next
      })
    },
    [selectedConversation, session?.user?.id]
  )

  const handleRead = useCallback(
    (payload: { conversationId: string; readerId: string }) => {
      if (payload.readerId === session?.user?.id) return
      setMessages(prev =>
        prev.map(m => (m.senderId === session?.user?.id ? { ...m, read: true } : m))
      )
      setConversations(prev =>
        prev.map(c =>
          c.id === payload.conversationId
            ? { ...c, unreadCount: selectedConversation?.id === c.id ? 0 : c.unreadCount }
            : c
        )
      )
    },
    [selectedConversation, session?.user?.id]
  )

  const { sendTyping, markRead } = useDirectMessageSocket(selectedConversation?.id ?? null, {
    onMessage: handleIncomingMessage,
    onTyping: handleTyping,
    onRead: handleRead,
  })

  useEffect(() => {
    if (chatPrefs.autoScrollOnNew) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, chatPrefs.autoScrollOnNew])

  const fetchConversations = async (): Promise<Conversation[]> => {
    try {
      const res = await fetchWithTimeout('/api/conversations', { credentials: 'include' })
      if (res.ok) {
        const data = await res.json()
        const list: Conversation[] = data.conversations || []
        setConversations(list)
        return list
      }
    } catch {
      toast.error('Failed to load conversations')
    } finally {
      setLoading(false)
    }
    return []
  }

  // Start (or open) a DM with a follower. The server relationship-gates new
  // conversations (student↔tutor needs a completed 1-on-1 booking; tutor↔tutor
  // needs mutual follows) and returns a 403 reason when the gate rejects.
  const startChatWithFollower = async (followerId: string) => {
    setStartingChatId(followerId)
    try {
      const res = await fetchWithCsrf('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ participantId: followerId }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        toast.error(data?.error || 'Could not start a chat')
        return
      }
      const convs = await fetchConversations()
      onSectionChange('chats')
      const created = convs.find(c => c.otherParticipant.id === followerId)
      if (created) setSelectedConversation(created)
    } catch {
      toast.error('Could not start a chat')
    } finally {
      setStartingChatId(null)
    }
  }

  const fetchMessages = async (conversationId: string) => {
    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages`, {
        credentials: 'include',
      })
      if (res.ok) {
        const data = await res.json()
        setMessages(data.messages || [])
      }
    } catch {
      toast.error('Failed to load messages')
    }
  }

  const sendMessage = async () => {
    if (!inputMessage.trim() || !selectedConversation) return

    setSending(true)
    const content = inputMessage
    setInputMessage('')
    sendTyping(selectedConversation.id, false)

    try {
      const res = await fetchWithCsrf(`/api/conversations/${selectedConversation.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ content }),
      })

      if (res.ok) {
        const data = await res.json()
        setMessages(prev => [...prev, data.message])
        setConversations(prev =>
          prev.map(c =>
            c.id === selectedConversation.id
              ? {
                  ...c,
                  lastMessage: {
                    content,
                    createdAt: new Date().toISOString(),
                    read: true,
                    senderId: session?.user?.id || 'me',
                  },
                  unreadCount: 0,
                }
              : c
          )
        )
      } else {
        toast.error('Failed to send message')
        setInputMessage(content)
      }
    } catch {
      toast.error('Failed to send message')
      setInputMessage(content)
    } finally {
      setSending(false)
    }
  }

  const filteredConversations = conversations.filter(c =>
    c.otherParticipant.name.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const filteredFollowers = followers.filter(f =>
    (f.name || f.handle || '').toLowerCase().includes(searchQuery.toLowerCase())
  )

  const filteredContacts = contacts.filter(f =>
    (f.name || f.handle || '').toLowerCase().includes(searchQuery.toLowerCase())
  )

  const filteredRequests = requests.filter(r => {
    const other = role === 'student' ? r.tutor : r.student
    const studentName = role === 'student' ? '' : (r.student?.name ?? '')
    const name = (other?.handle || other?.email || studentName).toLowerCase()
    return name.includes(searchQuery.toLowerCase())
  })

  // Shared avatar + name + Message button row for people lists (followers, contacts).
  const renderPersonRow = (f: ContactItem, fallbackLabel: string) => (
    <div key={f.id} className="flex items-center gap-3 p-4">
      <Avatar className="h-10 w-10">
        {f.avatarUrl ? <AvatarImage src={f.avatarUrl} alt={f.name || ''} /> : null}
        <AvatarFallback className="bg-indigo-50 font-medium text-indigo-600">
          {(f.name || f.handle || '?').charAt(0).toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <span className="text-foreground block truncate text-sm font-semibold">
          {f.name || (f.handle ? `@${f.handle}` : 'User')}
        </span>
        <p className="text-muted-foreground mt-0.5 truncate text-xs">
          {f.bio || (f.handle ? `@${f.handle}` : fallbackLabel)}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="h-8 shrink-0 rounded-full px-3 text-xs"
        disabled={startingChatId === f.id}
        onClick={() => startChatWithFollower(f.id)}
      >
        {startingChatId === f.id ? (
          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
        ) : (
          <MessageSquare className="mr-1 h-3.5 w-3.5" />
        )}
        Message
      </Button>
    </div>
  )

  const requestStatusStyles: Record<string, string> = {
    PENDING: 'bg-amber-100 text-amber-700',
    ACCEPTED: 'bg-primary-100 text-primary-600',
    PAID: 'bg-emerald-100 text-emerald-700',
    COMPLETED: 'bg-emerald-100 text-emerald-700',
    REJECTED: 'bg-muted text-muted-foreground',
    EXPIRED: 'bg-muted text-muted-foreground',
    CANCELLED: 'bg-muted text-muted-foreground',
  }

  const renderRequestCard = (r: OneOnOneRequestItem) => {
    // Tutor view: a booked student is a chat entry point. Show only first
    // name, avatar, and country — clicking opens (or creates) the DM thread.
    if (role !== 'student') {
      const st = r.student
      if (!st) return null
      const firstName =
        st.name?.trim().split(/\s+/)[0] || st.handle || st.email?.split('@')[0] || 'Student'
      return (
        <button
          key={r.requestId}
          type="button"
          onClick={() => startChatWithFollower(st.userId)}
          disabled={startingChatId === st.userId}
          className="hover:bg-background flex w-full items-center gap-3 rounded-[12px] border border-[rgba(0,0,0,0.04)] bg-white p-4 text-left transition-colors disabled:opacity-60"
        >
          <Avatar className="h-10 w-10 shrink-0">
            {st.image ? <AvatarImage src={st.image} alt={firstName} /> : null}
            <AvatarFallback className="bg-indigo-50 font-medium text-indigo-600">
              {firstName.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="text-foreground min-w-0 flex-1 truncate text-sm font-semibold">
            {firstName}
          </span>
          {st.country ? (
            <CountryFlag countryName={st.country} size="xs" showLabel />
          ) : (
            <span className="text-muted-foreground text-xs">—</span>
          )}
        </button>
      )
    }

    const other = r.tutor
    const name = other?.handle || other?.email?.split('@')[0] || 'Tutor'
    const dateLabel = `${new Date(r.requestedDate).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })} · ${r.startTime}`
    return (
      <div
        key={r.requestId}
        className="rounded-[12px] border border-[rgba(0,0,0,0.04)] bg-white p-4"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-foreground truncate text-sm font-semibold">{name}</span>
          <Badge
            className={cn(
              'border-0 text-[10px] hover:bg-transparent',
              requestStatusStyles[r.status] || 'bg-muted text-muted-foreground'
            )}
          >
            {r.status.charAt(0) + r.status.slice(1).toLowerCase()}
          </Badge>
        </div>
        <p className="text-muted-foreground mt-1 truncate text-xs">
          {dateLabel}
          {r.courseName ? ` · ${r.courseName}` : ''}
        </p>
      </div>
    )
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-white">
      {/* Left menu rail */}
      <div className="border-border flex w-40 flex-col items-center gap-2 border-r py-4">
        {topItems.map(item => {
          const Icon = item.icon
          const active = activeSection === item.id
          return (
            <button
              key={item.id}
              onClick={() => onSectionChange(item.id)}
              className={cn(
                'flex w-14 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[10px] font-semibold transition-colors',
                active
                  ? 'bg-indigo-50 text-indigo-600'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label}</span>
            </button>
          )
        })}

        <button
          onClick={() => onSectionChange('settings')}
          className={cn(
            'mt-auto flex w-14 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[10px] font-semibold transition-colors',
            activeSection === 'settings'
              ? 'bg-indigo-50 text-indigo-600'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Settings className="h-5 w-5" />
          <span>Settings</span>
        </button>
      </div>

      {/* List column */}
      <div className="border-border flex w-full flex-col overflow-hidden border-r sm:w-72 lg:w-80">
        <div className="border-border border-b p-4">
          <h2 className="text-foreground text-lg font-bold capitalize">{activeSection}</h2>
          <div className="relative mt-3">
            <Search className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
            <Input
              placeholder="Search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="border-border bg-background/50 rounded-full pl-9 text-sm"
            />
          </div>
        </div>

        <div className="scrollbar-hide flex min-h-0 flex-1 flex-col overflow-y-auto">
          {activeSection === 'chats' && loading ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
            </div>
          ) : activeSection === 'chats' && filteredConversations.length > 0 ? (
            <ScrollArea className="h-full">
              <div className="divide-border divide-y">
                {filteredConversations.map(conv => (
                  <button
                    key={conv.id}
                    onClick={() => {
                      setSelectedConversation(conv)
                      if (conv.unreadCount > 0) {
                        markRead(conv.id)
                        setConversations(prev =>
                          prev.map(c => (c.id === conv.id ? { ...c, unreadCount: 0 } : c))
                        )
                      }
                    }}
                    className={cn(
                      'hover:bg-background flex w-full items-center gap-3 p-4 text-left transition-colors',
                      selectedConversation?.id === conv.id && 'bg-background'
                    )}
                  >
                    <Avatar className="h-10 w-10">
                      {conv.otherParticipant.avatarUrl ? (
                        <AvatarImage
                          src={conv.otherParticipant.avatarUrl}
                          alt={conv.otherParticipant.name}
                        />
                      ) : null}
                      <AvatarFallback className="bg-indigo-50 font-medium text-indigo-600">
                        {conv.otherParticipant.name.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-foreground truncate text-sm font-semibold">
                          {conv.otherParticipant.name}
                        </span>
                        {conv.unreadCount > 0 && (
                          <Badge className="ml-2 bg-red-500 text-[10px]">{conv.unreadCount}</Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground mt-0.5 truncate text-xs">
                        {conv.lastMessage?.content || 'No messages yet'}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </ScrollArea>
          ) : activeSection === 'followers' && followersLoading ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
            </div>
          ) : activeSection === 'followers' && filteredFollowers.length > 0 ? (
            <ScrollArea className="h-full">
              <div className="divide-border divide-y">
                {filteredFollowers.map(f => renderPersonRow(f, 'Follows you'))}
              </div>
            </ScrollArea>
          ) : activeSection === 'contacts' && contactsLoading ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
            </div>
          ) : activeSection === 'contacts' && filteredContacts.length > 0 ? (
            <ScrollArea className="h-full">
              <div className="divide-border divide-y">
                {filteredContacts.map(f => renderPersonRow(f, 'Following'))}
              </div>
            </ScrollArea>
          ) : activeSection === 'requests' && requestsLoading ? (
            <div className="flex flex-1 items-center justify-center">
              <Loader2 className="text-muted-foreground h-6 w-6 animate-spin" />
            </div>
          ) : activeSection === 'requests' && filteredRequests.length > 0 ? (
            <ScrollArea className="h-full">
              <div className="space-y-3 p-3">{filteredRequests.map(renderRequestCard)}</div>
            </ScrollArea>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center">
              <div className="bg-muted mb-3 flex h-14 w-14 items-center justify-center rounded-full">
                <ListIcon className="text-muted-foreground h-7 w-7" />
              </div>
              <p className="text-foreground text-sm font-semibold">{list.title}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                {activeSection === 'requests' && role !== 'student'
                  ? 'Students who book a 1-on-1 session will appear here'
                  : list.hint}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Detail / chat area */}
      <div className="bg-background/30 flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Chat viewport */}
        <div className="scrollbar-hide flex min-h-0 flex-1 flex-col overflow-y-auto">
          {activeSection === 'settings' ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <ChatSettings prefs={chatPrefs} onChange={updateChatPrefs} />
            </div>
          ) : !selectedConversation ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center">
              <Inbox className="mb-3 h-16 w-16 text-slate-300" />
              <p className="text-foreground text-lg font-bold">
                Select a {activeSection.slice(0, -1)}
              </p>
              <p className="text-muted-foreground mt-1 text-sm">
                Choose an item from the {activeSection} list to view details
              </p>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center">
              <MessageSquare className="mb-3 h-12 w-12 text-slate-300" />
              <p className="text-foreground font-medium">No messages yet</p>
              <p className="text-muted-foreground mt-1 text-sm">Start the conversation!</p>
            </div>
          ) : (
            <ScrollArea className="h-full">
              <div className="space-y-4 p-4">
                {messages.map(msg => {
                  const isMe = msg.senderId === session?.user?.id
                  return (
                    <div
                      key={msg.id}
                      className={cn('flex gap-3', isMe ? 'flex-row-reverse' : 'flex-row')}
                    >
                      <Avatar className="h-8 w-8 shrink-0">
                        <AvatarFallback
                          className={cn(
                            'text-xs font-medium',
                            isMe
                              ? 'bg-indigo-600 text-white'
                              : 'border-border text-muted-foreground border bg-white'
                          )}
                        >
                          {(msg.sender.profile?.name || 'U').charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div
                        className={cn(
                          'max-w-[70%] rounded-2xl p-3.5 text-sm shadow-sm',
                          isMe
                            ? 'rounded-tr-sm bg-indigo-600 text-white'
                            : 'border-border text-foreground rounded-tl-sm border bg-white'
                        )}
                      >
                        <p className="leading-relaxed">{renderMentions(msg.content)}</p>
                        {(chatPrefs.showTimestamps || (msg.read && isMe)) && (
                          <span
                            className={cn(
                              'mt-1.5 block text-[10px] font-medium',
                              isMe ? 'text-indigo-200' : 'text-muted-foreground'
                            )}
                          >
                            {chatPrefs.showTimestamps &&
                              new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            {msg.read && isMe && (chatPrefs.showTimestamps ? ' • Read' : 'Read')}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
                <div ref={messagesEndRef} />
              </div>
            </ScrollArea>
          )}
        </div>

        {/* Message input */}
        <div className="border-border shrink-0 border-t p-4">
          {selectedConversation && typingUserIds.size > 0 && (
            <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-75" />
                <span className="bg-primary-500 relative inline-flex h-2 w-2 rounded-full" />
              </span>
              {typingUserIds.size === 1 ? 'Someone is typing...' : 'Several people are typing...'}
            </div>
          )}
          <div className="flex items-center gap-2">
            <MentionInput
              placeholder="Type a message..."
              value={inputMessage}
              onChange={value => {
                setInputMessage(value)
                if (selectedConversation && value.trim()) {
                  sendTyping(selectedConversation.id, true)
                }
              }}
              onKeyDown={e => {
                if (e.key !== 'Enter' || sending) return
                const shouldSend = chatPrefs.enterToSend ? !e.shiftKey : e.ctrlKey || e.metaKey
                if (shouldSend) {
                  e.preventDefault()
                  sendMessage()
                }
              }}
              disabled={!selectedConversation || sending}
              className="border-border focus-visible:ring-primary-400 min-h-[40px] flex-1 resize-none rounded-lg border px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={sendMessage}
              disabled={!selectedConversation || sending || !inputMessage.trim()}
              className={cn(
                'rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors',
                !selectedConversation || sending || !inputMessage.trim()
                  ? 'cursor-not-allowed bg-blue-400'
                  : 'bg-primary-500 hover:bg-primary-600'
              )}
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
