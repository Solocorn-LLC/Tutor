'use client'

import { useState, useEffect, useCallback } from 'react'
import { useAutoScrollOnExpand } from '@/hooks/use-auto-scroll-on-expand'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import {
  ClipboardCheck,
  Loader2,
  ChevronDown,
  ChevronRight,
  FileQuestion,
  Users,
  CheckCircle2,
  Inbox,
} from 'lucide-react'
import { toast } from 'sonner'
import { SessionCalendarPanel } from '@/components/session-calendar-panel'
import { FollowUpInsightsCard } from '@/components/tutor/follow-up-insights-card'
import { ClassMasteryCard } from '@/components/tutor/class-mastery-card'
import { MathText, hasMath } from '@/components/answer/MathText'
import { cn } from '@/lib/utils'

interface Submission {
  submissionId: string
  taskId: string
  taskTitle: string
  studentId: string
  studentName: string
  status: string
  score: number | null
  maxScore: number
  answers: Record<string, unknown> | null
  tutorFeedback: string | null
  timeSpent: number
  submittedAt: string | null
  gradedAt: string | null
  questionMeta?: Record<
    string,
    {
      questionText?: string
      rubric?: string
      modelAnswer?: string
      marks?: number
      needsReview?: boolean
    }
  >
  /** AI study hints the student received (grounded per-question feedback). */
  aiFeedback?: {
    items?: Array<{
      questionId: string
      explanation: string
      misconception?: string
      nextStep?: string
    }>
  } | null
  /** Follow-up Q&A the student had with the PCI-scoped assistant. */
  followUps?: Array<{
    questionId: string
    question: string
    answer: string
    at?: string
  }> | null
}

type StatusFilter = 'all' | 'submitted' | 'graded'

export default function TutorSubmissionsPage() {
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<StatusFilter>('submitted')
  const [expanded, setExpanded] = useState<string | null>(null)

  const load = useCallback(async (status: StatusFilter) => {
    setLoading(true)
    try {
      const qs = status === 'all' ? '' : `?status=${status}`
      const res = await fetch(`/api/tutor/submissions${qs}`, { credentials: 'include' })
      if (!res.ok) throw new Error('failed')
      const data = await res.json()
      setSubmissions(data?.submissions ?? [])
    } catch {
      setSubmissions([])
      toast.error('Failed to load submissions')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load(tab)
  }, [load, tab])

  const newCount = submissions.filter(s => s.status === 'submitted').length
  const totalCount = submissions.length

  const statusLabel = tab === 'submitted' ? 'Grade' : tab === 'graded' ? 'Graded' : 'All'

  return (
    <div className="flex h-full min-h-full flex-col bg-white px-3 pb-0 lg:px-4">
      {/* Hero — Analytics-style header */}
      <section className="from-role-tutor to-role-tutor-strong relative mb-4 flex-shrink-0 rounded-[20px] border border-white/10 bg-gradient-to-br p-5 shadow-[0_12px_40px_-4px_rgba(0,0,0,0.22)] ring-1 ring-white/20">
        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <h1 className="text-xl font-bold text-white">Grading</h1>
            <p className="mt-1 text-sm text-white/60">Review and grade student submissions</p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 sm:absolute sm:right-5 sm:top-1/2 sm:-translate-y-1/2 sm:justify-end">
            <div
              className={cn(
                'flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 backdrop-blur-sm',
                loading && 'animate-pulse'
              )}
            >
              <Inbox className="h-4 w-4 text-white/80" />
              <span className="text-xs font-medium text-white/80">New</span>
              <span className="text-sm font-bold text-white">{newCount}</span>
            </div>
            <div
              className={cn(
                'flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 backdrop-blur-sm',
                loading && 'animate-pulse'
              )}
            >
              <Users className="h-4 w-4 text-white/80" />
              <span className="text-xs font-medium text-white/80">Total</span>
              <span className="text-sm font-bold text-white">{totalCount}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="px-1">
        <ClassMasteryCard />
        <FollowUpInsightsCard />
      </div>

      {/* Mode selector + tab content */}
      <div className="flex min-h-0 flex-1 flex-col pb-0.5">
        <SessionCalendarPanel
          value={tab}
          onValueChange={v => setTab(v as StatusFilter)}
          variant="charcoal"
          tabs={[
            { value: 'submitted', label: 'Grade', icon: ClipboardCheck },
            { value: 'graded', label: 'Graded', icon: CheckCircle2 },
            { value: 'all', label: 'All', icon: Users },
          ]}
        >
          <TabsContent value="submitted" className="h-full overflow-hidden bg-white">
            <SubmissionList
              submissions={submissions}
              loading={loading}
              emptyMessage="Nothing is waiting to be graded."
              expanded={expanded}
              onToggle={setExpanded}
              onGraded={() => load(tab)}
            />
          </TabsContent>
          <TabsContent value="graded" className="h-full overflow-hidden bg-white">
            <SubmissionList
              submissions={submissions}
              loading={loading}
              emptyMessage="No graded submissions found."
              expanded={expanded}
              onToggle={setExpanded}
              onGraded={() => load(tab)}
            />
          </TabsContent>
          <TabsContent value="all" className="h-full overflow-hidden bg-white">
            <SubmissionList
              submissions={submissions}
              loading={loading}
              emptyMessage="No submissions found."
              expanded={expanded}
              onToggle={setExpanded}
              onGraded={() => load(tab)}
            />
          </TabsContent>
        </SessionCalendarPanel>
      </div>
    </div>
  )
}

function SubmissionList({
  submissions,
  loading,
  emptyMessage,
  expanded,
  onToggle,
  onGraded,
}: {
  submissions: Submission[]
  loading: boolean
  emptyMessage: string
  expanded: string | null
  onToggle: (id: string | null) => void
  onGraded: () => void
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="text-primary-500 h-8 w-8 animate-spin" />
      </div>
    )
  }

  if (submissions.length === 0) {
    return (
      <div className="py-16 text-center">
        <FileQuestion className="mx-auto mb-4 h-12 w-12 text-gray-300" />
        <h3 className="text-foreground text-lg font-medium">No submissions</h3>
        <p className="text-muted-foreground mt-1 text-sm">{emptyMessage}</p>
      </div>
    )
  }

  return (
    <div className="h-full space-y-3 overflow-y-auto pb-4 pr-2">
      {submissions.map(sub => (
        <SubmissionRow
          key={sub.submissionId}
          submission={sub}
          expanded={expanded === sub.submissionId}
          onToggle={() => onToggle(expanded === sub.submissionId ? null : sub.submissionId)}
          onGraded={onGraded}
        />
      ))}
    </div>
  )
}

function SubmissionRow({
  submission,
  expanded,
  onToggle,
  onGraded,
}: {
  submission: Submission
  expanded: boolean
  onToggle: () => void
  onGraded: () => void
}) {
  const contentRef = useAutoScrollOnExpand(expanded, { delay: 150 })
  const [score, setScore] = useState<string>(submission.score?.toString() ?? '')
  const [feedback, setFeedback] = useState<string>(submission.tutorFeedback ?? '')
  const [saving, setSaving] = useState(false)
  // Tutor-triggered AI grade suggestions, keyed by questionId.
  const [aiGrades, setAiGrades] = useState<
    Record<
      string,
      {
        loading?: boolean
        percent?: number
        marks?: number
        feedback?: string
        pciNote?: string
        error?: string
      }
    >
  >({})

  const [gradingAll, setGradingAll] = useState(false)

  // Grade one answer. Accepts a pre-fetched CSRF token so a batch run fetches it
  // once. Returns true on success.
  const gradeOne = async (qid: string, csrfToken?: string | null): Promise<boolean> => {
    setAiGrades(prev => ({ ...prev, [qid]: { loading: true } }))
    try {
      let csrf = csrfToken
      if (csrf === undefined) {
        const csrfRes = await fetch('/api/csrf', { credentials: 'include' })
        csrf = (await csrfRes.json().catch(() => ({})))?.token ?? null
      }
      const res = await fetch(`/api/tutor/submissions/${submission.submissionId}/ai-grade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(csrf && { 'X-CSRF-Token': csrf }) },
        credentials: 'include',
        body: JSON.stringify({ questionId: qid }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setAiGrades(prev => ({ ...prev, [qid]: { error: data?.error ?? 'AI grading failed' } }))
        return false
      }
      setAiGrades(prev => ({
        ...prev,
        [qid]: {
          percent: data.suggestedPercent,
          marks: data.suggestedMarks,
          feedback: data.feedback,
          pciNote: typeof data.pciNote === 'string' ? data.pciNote : undefined,
        },
      }))
      if (data.feedback && !feedback.trim()) setFeedback(data.feedback)
      return true
    } catch {
      setAiGrades(prev => ({ ...prev, [qid]: { error: 'AI grading failed' } }))
      return false
    }
  }

  const handleAiGrade = (qid: string) => {
    void gradeOne(qid)
  }

  // AI-grade every needs-review answer in turn (sequential to stay within AI
  // rate limits); suggestions land per-question for the tutor to accept/edit.
  const handleAiGradeAll = async () => {
    const qids = Object.entries(questionMeta)
      .filter(([, m]) => m?.needsReview)
      .map(([qid]) => qid)
    if (qids.length === 0) return
    setGradingAll(true)
    try {
      const csrfRes = await fetch('/api/csrf', { credentials: 'include' })
      const csrf = (await csrfRes.json().catch(() => ({})))?.token ?? null
      let ok = 0
      for (const qid of qids) {
        if (await gradeOne(qid, csrf)) ok += 1
      }
      toast.success(`AI-graded ${ok} of ${qids.length} answers — review and adjust each.`)
    } finally {
      setGradingAll(false)
    }
  }

  const handleGrade = async () => {
    const numericScore = Number(score)
    if (Number.isNaN(numericScore) || numericScore < 0) {
      toast.error('Enter a valid score')
      return
    }
    setSaving(true)
    try {
      const csrfRes = await fetch('/api/csrf', { credentials: 'include' })
      const csrf = (await csrfRes.json().catch(() => ({})))?.token ?? null

      const res = await fetch(`/api/tutor/submissions/${submission.submissionId}/grade`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(csrf && { 'X-CSRF-Token': csrf }) },
        credentials: 'include',
        body: JSON.stringify({
          score: numericScore,
          maxScore: submission.maxScore,
          feedback: feedback.trim() || undefined,
          approved: true,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        toast.error(data?.error ?? 'Failed to save grade')
        return
      }
      toast.success('Grade saved')
      onGraded()
    } catch {
      toast.error('Failed to save grade')
    } finally {
      setSaving(false)
    }
  }

  const answers = submission.answers ?? {}
  const answerEntries = Object.entries(answers)
  const questionMeta = submission.questionMeta ?? {}
  const reviewCount = Object.values(questionMeta).filter(m => m?.needsReview).length

  return (
    <Card className="overflow-hidden bg-white shadow-[0_14px_45px_rgba(0,0,0,0.12)]">
      <CardHeader
        className="cursor-pointer select-none"
        onClick={onToggle}
        role="button"
        aria-expanded={expanded}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            {expanded ? (
              <ChevronDown className="text-muted-foreground h-4 w-4 shrink-0" />
            ) : (
              <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0" />
            )}
            <div className="min-w-0">
              <CardTitle className="truncate text-base">{submission.taskTitle}</CardTitle>
              <CardDescription className="truncate">
                {submission.studentName}
                {submission.submittedAt &&
                  ` · ${new Date(submission.submittedAt).toLocaleDateString()}`}
              </CardDescription>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {submission.score != null && (
              <span className="text-foreground text-sm font-semibold">
                {Math.round(submission.score)}/{submission.maxScore}
              </span>
            )}
            <Badge
              variant={submission.status === 'graded' ? 'default' : 'outline'}
              className="capitalize"
            >
              {submission.status}
            </Badge>
          </div>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent ref={contentRef} className="space-y-4 border-t pt-4">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <h4 className="text-foreground text-sm font-semibold">Answers</h4>
              {reviewCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                  {reviewCount} need{reviewCount === 1 ? 's' : ''} your review
                </span>
              )}
              {reviewCount > 1 && (
                <button
                  type="button"
                  onClick={handleAiGradeAll}
                  disabled={gradingAll}
                  className="ml-auto inline-flex items-center gap-1 rounded-full border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 transition-colors hover:bg-violet-100 disabled:opacity-60"
                >
                  {gradingAll ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                  {gradingAll ? 'AI-grading all…' : `AI-grade all (${reviewCount})`}
                </button>
              )}
            </div>
            {answerEntries.length === 0 ? (
              <p className="text-muted-foreground text-sm">No structured answers recorded.</p>
            ) : (
              <ul className="space-y-2">
                {answerEntries.map(([qid, ans]) => {
                  const meta = questionMeta[qid]
                  return (
                    <li
                      key={qid}
                      className={`rounded-md p-2 text-sm ${
                        meta?.needsReview ? 'border border-amber-200 bg-amber-50' : 'bg-background'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-muted-foreground font-medium">
                          {meta?.questionText ?? `Q${qid}`}
                        </span>
                        {meta?.needsReview && (
                          <span className="shrink-0 rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Needs review
                          </span>
                        )}
                      </div>
                      {(() => {
                        // An answer may be plain text, a drawing (PNG data URL),
                        // or a mixed { text, drawing } — render whichever parts
                        // are present.
                        const raw = typeof ans === 'string' ? ans : JSON.stringify(ans)
                        let text = raw
                        let converted = ''
                        let drawing = ''
                        if (raw.startsWith('data:image')) {
                          text = ''
                          drawing = raw
                        } else if (raw.startsWith('{')) {
                          try {
                            const o = JSON.parse(raw) as {
                              text?: string
                              converted?: string
                              drawing?: string
                            }
                            if (
                              o &&
                              (typeof o.text === 'string' ||
                                typeof o.drawing === 'string' ||
                                typeof o.converted === 'string')
                            ) {
                              text = String(o.text ?? '')
                              converted = String(o.converted ?? '')
                              drawing = String(o.drawing ?? '')
                            }
                          } catch {
                            /* keep raw as text */
                          }
                        }
                        return (
                          <div className="mt-1">
                            {text && (
                              <div className="text-foreground">
                                <span className="text-muted-foreground">Typed: </span>
                                {hasMath(text) ? (
                                  <MathText text={text} className="text-foreground mt-0.5" />
                                ) : (
                                  <span className="whitespace-pre-wrap">{text}</span>
                                )}
                              </div>
                            )}
                            {converted && (
                              <div className="text-foreground mt-1">
                                <span className="text-muted-foreground">
                                  Handwriting (converted):{' '}
                                </span>
                                <MathText text={converted} className="text-foreground mt-0.5" />
                              </div>
                            )}
                            {drawing && (
                              <div className="mt-1">
                                <span className="text-muted-foreground text-xs">
                                  Handwriting (original):
                                </span>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={drawing}
                                  alt="Student's handwritten answer"
                                  className="border-border mt-1 max-h-72 w-full rounded-md border bg-white object-contain"
                                />
                              </div>
                            )}
                            {!text && !converted && !drawing && (
                              <p className="text-muted-foreground">No answer recorded.</p>
                            )}
                          </div>
                        )
                      })()}
                      {meta?.modelAnswer && (
                        <p className="mt-1 rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">
                          <span className="font-semibold">Model answer:</span> {meta.modelAnswer}
                        </p>
                      )}
                      {meta?.rubric && (
                        <p className="mt-1 rounded bg-sky-50 px-2 py-1 text-xs text-sky-800">
                          <span className="font-semibold">Marking:</span> {meta.rubric}
                          {typeof meta.marks === 'number' ? ` · ${meta.marks} marks` : ''}
                        </p>
                      )}
                      {meta?.needsReview &&
                        (() => {
                          const ai = aiGrades[qid]
                          return (
                            <div className="mt-1.5">
                              <button
                                type="button"
                                onClick={() => handleAiGrade(qid)}
                                disabled={ai?.loading}
                                className="inline-flex items-center gap-1 rounded-full border border-violet-300 bg-violet-50 px-2.5 py-1 text-[11px] font-semibold text-violet-700 transition-colors hover:bg-violet-100 disabled:opacity-60"
                              >
                                {ai?.loading ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                                {ai?.percent != null ? 'Re-run AI grade' : 'AI grade'}
                              </button>
                              {ai?.error && (
                                <span className="ml-2 text-[11px] text-red-600">{ai.error}</span>
                              )}
                              {ai?.percent != null && (
                                <div className="mt-1 rounded bg-violet-50 px-2 py-1 text-xs text-violet-800">
                                  <span className="font-semibold">
                                    AI suggestion: {ai.percent}%
                                    {ai.marks != null && typeof meta.marks === 'number'
                                      ? ` (${ai.marks}/${meta.marks} marks)`
                                      : ''}
                                  </span>
                                  {ai.feedback ? ` — ${ai.feedback}` : ''}
                                  {ai.pciNote && (
                                    <span className="mt-1 block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                                      PCI override: {ai.pciNote}
                                    </span>
                                  )}
                                  <span className="mt-0.5 block text-[10px] text-violet-500">
                                    Suggestion only — set the final score below.
                                  </span>
                                </div>
                              )}
                            </div>
                          )
                        })()}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

          {/* AI layer: what the student was shown/asked by the assistant, so the
              tutor can vet it and see where the student struggled. */}
          {((submission.aiFeedback?.items?.length ?? 0) > 0 ||
            (submission.followUps?.length ?? 0) > 0) && (
            <div className="mb-4 rounded-lg border border-violet-200 bg-violet-50/50 p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-violet-700">
                AI assistant activity
              </p>

              {(submission.aiFeedback?.items?.length ?? 0) > 0 && (
                <div className="mb-3">
                  <p className="text-muted-foreground mb-1 text-xs font-medium">
                    Study hints shown to the student
                  </p>
                  <ul className="space-y-1.5">
                    {submission.aiFeedback!.items!.map((h, i) => (
                      <li key={i} className="text-foreground rounded-md bg-white/70 p-2 text-xs">
                        <span className="text-muted-foreground font-medium">Q{h.questionId}: </span>
                        {h.explanation}
                        {h.misconception && (
                          <span className="text-muted-foreground"> (slip: {h.misconception})</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(submission.followUps?.length ?? 0) > 0 && (
                <div>
                  <p className="text-muted-foreground mb-1 text-xs font-medium">
                    Follow-up questions the student asked
                  </p>
                  <ul className="space-y-1.5">
                    {submission.followUps!.map((f, i) => (
                      <li key={i} className="rounded-md bg-white/70 p-2 text-xs">
                        <p className="text-foreground">
                          <span className="font-medium text-violet-700">
                            Q{f.questionId} · asked:{' '}
                          </span>
                          {f.question}
                        </p>
                        <p className="text-muted-foreground mt-0.5">
                          <span className="text-muted-foreground">assistant: </span>
                          {f.answer}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-[140px_1fr] sm:items-start">
            <div>
              <Label htmlFor={`score-${submission.submissionId}`}>
                Score (/{submission.maxScore})
              </Label>
              <Input
                id={`score-${submission.submissionId}`}
                type="number"
                min={0}
                max={submission.maxScore}
                value={score}
                onChange={e => setScore(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor={`fb-${submission.submissionId}`}>Feedback</Label>
              <Textarea
                id={`fb-${submission.submissionId}`}
                value={feedback}
                onChange={e => setFeedback(e.target.value)}
                placeholder="Feedback for the student…"
                className="mt-1"
                rows={3}
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button onClick={handleGrade} disabled={saving} className="gap-1">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {submission.status === 'graded' ? 'Update grade' : 'Save grade'}
            </Button>
          </div>
        </CardContent>
      )}
    </Card>
  )
}
