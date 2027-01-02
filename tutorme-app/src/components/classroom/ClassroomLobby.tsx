'use client'

/**
 * Per-course classroom lobby. Entered before/around a session's time. Shows the
 * next session with a live countdown, past sessions to review, and:
 *  - in-lobby toast alerts at 20/10/5/1 minutes before the next session
 *  - web-push opt-in so reminders reach the user when they're not here
 *  - auto-handoff into the session: a STUDENT is auto-sent in once the session
 *    goes live (tutor present); a TUTOR auto-starts it when its time arrives
 *    while they're in the lobby (their presence takes the class live).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Bell, Calendar, Clock, Loader2, PlayCircle, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

import { ensurePushSubscription, isPushSupported } from '@/lib/push/client'
import { categorizeLobbySessions } from '@/lib/classroom/lobby-sessions'
import { getSessionUiState } from '@/lib/sessions/live-session-status'

interface LobbySession {
  id: string
  title: string
  scheduledAt: string | null
  startedAt: string | null
  endedAt: string | null
  status: string
  isVirtual?: boolean
  durationMinutes?: number
  recordingUrl?: string | null
}

const ALERT_THRESHOLDS = [20, 10, 5, 1] // minutes before start

export function ClassroomLobby({
  courseId,
  role,
}: {
  courseId: string
  role: 'student' | 'tutor'
}) {
  const router = useRouter()
  const params = useParams()
  const locale = (params?.locale as string) || 'en'
  const withLocale = useCallback((p: string) => `/${locale}${p}`, [locale])

  const [sessions, setSessions] = useState<LobbySession[]>([])
  const [courseName, setCourseName] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [now, setNow] = useState(() => Date.now())
  const [starting, setStarting] = useState(false)
  const [pushState, setPushState] = useState<'idle' | 'on' | 'denied' | 'unsupported'>('idle')
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)

  const firedAlerts = useRef<Set<string>>(new Set())
  const handedOff = useRef(false)

  // --- Data: poll the role-appropriate sessions API ---
  const load = useCallback(async () => {
    const url =
      role === 'student'
        ? `/api/student/courses/${courseId}/sessions`
        : // include ended sessions so the tutor can review past ones too
          `/api/tutor/courses/${courseId}/sessions?status=scheduled,active,ended`
    try {
      const res = await fetch(url, { credentials: 'include', cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      setSessions(Array.isArray(data.sessions) ? data.sessions : [])
      if (data.course?.name) setCourseName(data.course.name)
    } catch {
      // keep previous data on transient errors
    } finally {
      setLoading(false)
    }
  }, [courseId, role])

  useEffect(() => {
    load()
    const poll = setInterval(load, 15_000)
    return () => clearInterval(poll)
  }, [load])

  // 1-second clock for the countdown
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  // Opt into web push on entry (best-effort; silent if unsupported).
  useEffect(() => {
    if (!isPushSupported()) {
      setPushState('unsupported')
      return
    }
    ensurePushSubscription().then(r => {
      setPushState(r === 'subscribed' ? 'on' : r === 'denied' ? 'denied' : 'unsupported')
    })
  }, [])

  const { nextSession, pastSessions } = useMemo(
    () => categorizeLobbySessions(sessions, now),
    [sessions, now]
  )

  const msUntilStart =
    nextSession?.scheduledAt != null ? new Date(nextSession.scheduledAt).getTime() - now : null
  const nextState = useMemo(
    () => (nextSession ? getSessionUiState(nextSession, now) : null),
    [nextSession, now]
  )
  const isNextLive = nextState?.isUiLive ?? false

  // Default the session selector to the next/upcoming session, and keep it valid
  // if the list refreshes (e.g. the scheduler activates it and its status changes).
  useEffect(() => {
    const ids = new Set(sessions.map(s => s.id))
    if (selectedSessionId && ids.has(selectedSessionId)) return
    setSelectedSessionId(nextSession?.id ?? null)
  }, [sessions, nextSession, selectedSessionId])

  const selectedSession = useMemo(
    () => sessions.find(s => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId]
  )
  const msUntilSelected =
    selectedSession?.scheduledAt != null
      ? new Date(selectedSession.scheduledAt).getTime() - now
      : null
  const selectedState = useMemo(
    () => (selectedSession ? getSessionUiState(selectedSession, now) : null),
    [selectedSession, now]
  )
  const isSelectedLive = selectedState?.isUiLive ?? false
  const isSelectedJoinOpen = selectedState?.isJoinOpen ?? false
  const isSelectedEnded = selectedSession?.status === 'ended'

  // --- In-lobby countdown alerts (20/10/5/1 min) ---
  useEffect(() => {
    if (!nextSession || msUntilStart == null || msUntilStart <= 0) return
    const minutesLeft = msUntilStart / 60_000
    for (const t of ALERT_THRESHOLDS) {
      const key = `${nextSession.id}:${t}`
      if (minutesLeft <= t && minutesLeft > t - 0.5 && !firedAlerts.current.has(key)) {
        firedAlerts.current.add(key)
        toast.info(`"${nextSession.title}" starts in ${t === 1 ? '1 minute' : `${t} minutes`}.`, {
          icon: <Bell className="h-4 w-4" />,
        })
      }
    }
  }, [nextSession, msUntilStart])

  const goToSession = useCallback(
    (sessionId: string) => {
      router.push(
        withLocale(
          role === 'student'
            ? `/student/feedback?sessionId=${sessionId}`
            : `/tutor/classroom?sessionId=${sessionId}`
        )
      )
    },
    [router, role, withLocale]
  )

  const startAsTutor = useCallback(
    async (sessionId: string) => {
      if (starting) return
      setStarting(true)
      try {
        const csrfRes = await fetch('/api/csrf', { credentials: 'include' })
        const csrf = (await csrfRes.json().catch(() => ({})))?.token ?? null
        const res = await fetch(`/api/tutor/classes/${sessionId}`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
          },
        })
        if (!res.ok) {
          const e = await res.json().catch(() => ({}))
          toast.error(e?.error || 'Failed to start session')
          handedOff.current = false
          return
        }
        goToSession(sessionId)
      } catch {
        toast.error('Failed to start session')
        handedOff.current = false
      } finally {
        setStarting(false)
      }
    },
    [starting, goToSession]
  )

  // --- Auto-handoff ---
  // The backend scheduler activates the session at scheduledAt. Both students
  // and tutors are sent in once the UI considers it live (including the 10-minute
  // pre-start window), without calling a manual start endpoint.
  useEffect(() => {
    if (!nextSession || handedOff.current) return
    if (isNextLive) {
      handedOff.current = true
      toast.success('Your session is live — taking you in…')
      goToSession(nextSession.id)
    }
  }, [nextSession, isNextLive, goToSession])

  const countdownLabel = (ms: number) => {
    const total = Math.max(0, Math.floor(ms / 1000))
    const d = Math.floor(total / 86400)
    const h = Math.floor((total % 86400) / 3600)
    const m = Math.floor((total % 3600) / 60)
    const s = total % 60
    if (d > 0) return `${d}d ${h}h ${m}m`
    if (h > 0) return `${h}h ${m}m ${s}s`
    return `${m}m ${s}s`
  }

  const fmt = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        })
      : 'TBD'

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="text-primary-500 h-6 w-6 animate-spin" />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-foreground text-xl font-semibold">{courseName || 'Classroom'}</h1>
          <p className="text-muted-foreground text-sm">
            {role === 'tutor'
              ? 'Your session starts automatically when you stay here.'
              : "You'll be taken in automatically when the tutor starts."}
          </p>
        </div>
        {pushState !== 'on' && pushState !== 'unsupported' && (
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              ensurePushSubscription().then(r =>
                setPushState(r === 'subscribed' ? 'on' : r === 'denied' ? 'denied' : 'unsupported')
              )
            }
          >
            <Bell className="mr-1.5 h-4 w-4" />
            {pushState === 'denied' ? 'Notifications blocked' : 'Enable reminders'}
          </Button>
        )}
      </div>

      {/* Session selector hero */}
      <div className="border-border rounded-2xl border bg-white p-5 shadow-sm">
        <p className="text-muted-foreground text-xs font-semibold uppercase tracking-wide">
          Session
        </p>
        {sessions.length === 0 ? (
          <p className="text-muted-foreground mt-3 text-sm">No sessions scheduled.</p>
        ) : (
          <>
            <div className="mt-3">
              <Select value={selectedSessionId ?? ''} onValueChange={setSelectedSessionId}>
                <SelectTrigger className="border-border text-foreground w-full bg-white">
                  <SelectValue placeholder="Choose a session" />
                </SelectTrigger>
                <SelectContent
                  position="popper"
                  sideOffset={0}
                  className="border-border text-foreground w-[var(--radix-select-trigger-width)] min-w-0 !bg-white bg-none shadow-lg"
                >
                  {sessions.map(s => {
                    const ui = getSessionUiState(s, now)
                    return (
                      <SelectItem
                        key={s.id}
                        value={s.id}
                        className="text-foreground hover:bg-muted focus-visible:bg-muted data-[highlighted]:bg-muted text-xs"
                      >
                        <span className="text-foreground truncate font-medium">{s.title}</span>
                        <span className="text-muted-foreground ml-2 shrink-0">
                          · {fmt(s.scheduledAt)}
                        </span>
                        {ui.isUiLive ? (
                          <span className="ml-2 inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        ) : s.status === 'ended' ? (
                          <span className="text-muted-foreground ml-2 shrink-0 text-[11px]">
                            (ended)
                          </span>
                        ) : null}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>

            {selectedSession && (
              <>
                <div className="text-muted-foreground mt-3 flex items-center gap-1.5 text-sm">
                  <Calendar className="h-4 w-4" />
                  {fmt(selectedSession.scheduledAt)}
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  {isSelectedLive ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" /> Live
                      now
                    </span>
                  ) : isSelectedEnded ? (
                    <span className="bg-muted text-muted-foreground inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium">
                      <PlayCircle className="h-4 w-4" /> Ended
                    </span>
                  ) : (
                    <span className="text-foreground inline-flex items-center gap-2 text-2xl font-bold tabular-nums">
                      <Clock className="text-muted-foreground h-5 w-5" />
                      {msUntilSelected != null && msUntilSelected > 0
                        ? countdownLabel(msUntilSelected)
                        : '0m 0s'}
                    </span>
                  )}

                  {role === 'tutor' ? (
                    <Button
                      onClick={() =>
                        isSelectedJoinOpen || isSelectedEnded
                          ? goToSession(selectedSession.id)
                          : startAsTutor(selectedSession.id)
                      }
                      disabled={starting}
                    >
                      {starting ? (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      ) : isSelectedJoinOpen ? (
                        <Video className="mr-1.5 h-4 w-4" />
                      ) : isSelectedEnded ? (
                        <PlayCircle className="mr-1.5 h-4 w-4" />
                      ) : (
                        <Video className="mr-1.5 h-4 w-4" />
                      )}
                      {isSelectedJoinOpen
                        ? 'Join now'
                        : isSelectedEnded
                          ? 'Review session'
                          : 'Enter'}
                    </Button>
                  ) : (
                    <Button onClick={() => goToSession(selectedSession.id)}>
                      {isSelectedJoinOpen ? (
                        <>
                          <Video className="mr-1.5 h-4 w-4" /> Join now
                        </>
                      ) : isSelectedEnded ? (
                        <>
                          <PlayCircle className="mr-1.5 h-4 w-4" /> Review session
                        </>
                      ) : (
                        <>
                          <Calendar className="mr-1.5 h-4 w-4" /> Enter
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>

      {/* Past sessions to review */}
      <div className="border-border rounded-2xl border bg-white p-5 shadow-sm">
        <p className="text-muted-foreground text-xs font-semibold uppercase tracking-wide">
          Past sessions — review
        </p>
        {pastSessions.length === 0 ? (
          <p className="text-muted-foreground mt-3 text-sm">No past sessions yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {pastSessions.map(s => (
              <div
                key={s.id}
                className="border-border hover:border-primary-200 hover:bg-primary-50/40 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors"
              >
                <button onClick={() => goToSession(s.id)} className="min-w-0 flex-1 text-left">
                  <p className="text-foreground truncate text-sm font-medium">{s.title}</p>
                  <p className="text-muted-foreground text-xs">{fmt(s.scheduledAt)}</p>
                </button>
                {s.recordingUrl ? (
                  <a
                    href={s.recordingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="bg-primary-50 text-primary-600 hover:bg-primary-100 inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium"
                  >
                    <PlayCircle className="h-3.5 w-3.5" /> Recording
                  </a>
                ) : (
                  <PlayCircle className="h-4 w-4 shrink-0 text-slate-300" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
