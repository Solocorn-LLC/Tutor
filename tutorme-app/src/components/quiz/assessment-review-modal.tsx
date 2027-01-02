'use client'

/**
 * AssessmentReviewModal — read-only review of a submitted assessment.
 *
 * Closes the feedback loop: a student who already submitted can re-open a task
 * and see their score, the tutor's written feedback, and a per-question
 * breakdown (their answer vs the correct answer, points earned) — instead of the
 * one-shot results screen that vanished after the QuizModal closed.
 */

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  CheckCircle,
  XCircle,
  Clock,
  X,
  Sparkles,
  Loader2,
  Lightbulb,
  MessageCircle,
  BookOpen,
  RotateCcw,
} from 'lucide-react'
import type { QuestionResultItem } from './quiz-modal'
import type { AiQuestionFeedbackItem } from '@/lib/feedback/per-question-feedback'

export interface FollowUpTurn {
  role: 'user' | 'assistant'
  content: string
}

/** Per-question follow-up chat: a student asks about one question and the tutor
 *  assistant answers, bounded by the tutor's marking policy. Stateless server-
 *  side — the short history is held here and passed back with each ask. */
/** On-demand worked solution for one question, grounded in the model answer +
 *  rubric + PCI. Fetches once and caches the result in local state. */
function WorkedSolution({
  questionId,
  onWorkedSolution,
}: {
  questionId: string
  onWorkedSolution: (questionId: string) => Promise<string>
}) {
  const [solution, setSolution] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = async () => {
    if (loading || solution) return
    setLoading(true)
    try {
      setSolution(await onWorkedSolution(questionId))
    } catch {
      setSolution('Sorry — a worked solution is not available right now.')
    } finally {
      setLoading(false)
    }
  }

  if (solution) {
    return (
      <div className="mt-2 rounded-lg border border-sky-100 bg-sky-50/60 p-2.5">
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-sky-700">
          Worked solution
        </p>
        <p className="text-foreground whitespace-pre-wrap text-sm leading-relaxed">{solution}</p>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={load}
      disabled={loading}
      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-sky-600 transition-colors hover:text-sky-700 disabled:opacity-60"
    >
      {loading ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Working it out…
        </>
      ) : (
        <>
          <BookOpen className="h-3.5 w-3.5" /> Show worked solution
        </>
      )}
    </button>
  )
}

function FollowUpThread({
  questionId,
  onAsk,
}: {
  questionId: string
  onAsk: (questionId: string, question: string, history: FollowUpTurn[]) => Promise<string>
}) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<FollowUpTurn[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)

  const MAX_USER_TURNS = 6
  const atLimit = messages.filter(m => m.role === 'user').length >= MAX_USER_TURNS

  const send = async () => {
    const q = draft.trim()
    if (!q || sending || atLimit) return
    const history = messages.slice(-6)
    setMessages(prev => [...prev, { role: 'user', content: q }])
    setDraft('')
    setSending(true)
    try {
      const answer = await onAsk(questionId, q, history)
      setMessages(prev => [...prev, { role: 'assistant', content: answer }])
    } catch {
      setMessages(prev => [
        ...prev,
        { role: 'assistant', content: 'Sorry — I could not answer that. Please try again.' },
      ])
    } finally {
      setSending(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-violet-600 transition-colors hover:text-violet-700"
      >
        <MessageCircle className="h-3.5 w-3.5" /> Ask a follow-up
      </button>
    )
  }

  return (
    <div className="border-border bg-background mt-2 rounded-lg border p-2.5">
      {messages.length > 0 && (
        <div className="mb-2 space-y-1.5">
          {messages.map((m, i) => (
            <div key={i} className={m.role === 'user' ? 'text-right' : ''}>
              <span
                className={`inline-block max-w-[85%] rounded-lg px-2 py-1 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-violet-100 text-violet-900'
                    : 'border-border text-foreground border bg-white text-left'
                }`}
              >
                {m.content}
              </span>
            </div>
          ))}
          {sending && <p className="text-xs text-gray-400">Tutor is thinking…</p>}
        </div>
      )}
      {atLimit ? (
        <p className="text-xs text-gray-400">
          You&rsquo;ve reached the follow-up limit here — ask your tutor for more.
        </p>
      ) : (
        <div className="flex items-center gap-1.5">
          <input
            value={draft}
            onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') send()
            }}
            disabled={sending}
            placeholder="Ask about this question…"
            className="text-foreground flex-1 rounded-md border border-gray-300 px-2 py-1 text-xs"
          />
          <Button
            size="sm"
            onClick={send}
            disabled={sending || !draft.trim()}
            className="h-7 px-2.5 text-xs"
          >
            Send
          </Button>
        </div>
      )}
    </div>
  )
}

export interface AssessmentReviewQuestion {
  id: string
  question: string
  options?: string[]
  correctAnswer?: string
  points?: number
}

export interface AssessmentReviewData {
  title: string
  score: number | null
  maxScore?: number | null
  /** True once the tutor has finalized the grade (vs the provisional auto-grade). */
  graded: boolean
  feedback?: string | null
  submittedAt?: string | null
  gradedAt?: string | null
  questions: AssessmentReviewQuestion[]
  answers: Record<string, unknown> | null
  questionResults: QuestionResultItem[] | null
  /** PNG data URL of the whiteboard the student submitted with the task, if any. */
  whiteboard?: string | null
  /** Grounded per-question AI study hints, once generated. */
  aiFeedback?: AiQuestionFeedbackItem[] | null
  /** Tutor's reveal policy — gates worked solutions + practice ('hidden' = off). */
  answerReveal?: string
}

function formatAnswer(value: unknown): string {
  if (value == null || value === '') return '—'
  if (Array.isArray(value)) return value.map(v => String(v)).join(', ')
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

export function AssessmentReviewModal({
  data,
  onClose,
  onRequestHints,
  hintsLoading,
  onAsk,
  onWorkedSolution,
  onPractice,
}: {
  data: AssessmentReviewData
  onClose: () => void
  /** Generate grounded AI study hints for the wrong answers (one call, cached). */
  onRequestHints?: () => void
  hintsLoading?: boolean
  /** Answer a student's follow-up about one question, bounded by the marking policy. */
  onAsk?: (questionId: string, question: string, history: FollowUpTurn[]) => Promise<string>
  /** Generate a grounded step-by-step worked solution for one question. */
  onWorkedSolution?: (questionId: string) => Promise<string>
  /** Re-practise the missed questions (non-graded); receives the wrong question ids. */
  onPractice?: (questionIds: string[]) => void
}) {
  const resultById = new Map<string, QuestionResultItem>()
  for (const r of data.questionResults ?? []) resultById.set(String(r.questionId), r)

  const hintById = new Map<string, AiQuestionFeedbackItem>()
  for (const h of data.aiFeedback ?? []) hintById.set(String(h.questionId), h)

  // Questions the auto-grader marked wrong (and could grade) — the ones AI hints
  // can explain. Offer the button only when there are some and none exist yet.
  const wrongIds = (data.questionResults ?? [])
    .filter(r => r.correct === false && r.needsReview !== true)
    .map(r => String(r.questionId))
  const showHintsButton =
    !!onRequestHints && wrongIds.length > 0 && (data.aiFeedback?.length ?? 0) === 0

  // Worked solutions and practice reveal the correct approach, so honour the
  // tutor's 'hidden' reveal policy — no correct answers means neither is offered.
  const canReveal = data.answerReveal !== 'hidden'
  const showPractice = !!onPractice && canReveal && wrongIds.length > 0

  const scoreTxt = data.score != null ? `${Math.round(data.score)}%` : 'N/A'
  const gradedDate = data.gradedAt ?? data.submittedAt
  const dateTxt = gradedDate ? new Date(gradedDate).toLocaleDateString() : null

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Review of ${data.title}`}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 p-5">
          <div className="min-w-0">
            <h2 className="text-foreground truncate text-lg font-semibold">{data.title}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-primary-500 text-2xl font-bold">{scoreTxt}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  data.graded ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                }`}
              >
                {data.graded ? 'Graded by your tutor' : 'Provisional — awaiting your tutor'}
              </span>
              {dateTxt && (
                <span className="inline-flex items-center gap-1 text-xs text-gray-400">
                  <Clock className="h-3 w-3" />
                  {dateTxt}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review"
            className="hover:bg-muted hover:text-muted-foreground shrink-0 rounded-md p-1 text-gray-400 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* Tutor feedback — the headline of the review when present */}
          {data.feedback && (
            <div className="border-primary-100 bg-primary-50/60 mb-5 rounded-xl border p-4">
              <p className="text-primary-600 mb-1 text-xs font-semibold uppercase tracking-wide">
                Feedback from your tutor
              </p>
              <p className="text-foreground whitespace-pre-wrap text-sm leading-relaxed">
                {data.feedback}
              </p>
            </div>
          )}

          {/* AI study hints — offered once for the wrong answers, grounded in the
              tutor's marking basis. Clearly distinct from the tutor's own word. */}
          {showHintsButton && (
            <button
              type="button"
              onClick={onRequestHints}
              disabled={hintsLoading}
              className="mb-4 inline-flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-medium text-violet-700 transition-colors hover:bg-violet-100 disabled:opacity-60"
            >
              {hintsLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Generating study hints…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" /> Explain what I got wrong
                </>
              )}
            </button>
          )}

          {/* Per-question breakdown */}
          <div className="space-y-3">
            {data.questions.map((q, i) => {
              const result = resultById.get(String(q.id))
              const yourAnswer = data.answers?.[q.id]
              const needsReview = result?.needsReview === true
              const correct = result?.correct === true
              const hint = hintById.get(String(q.id))
              return (
                <div key={q.id} className="border-border rounded-xl border p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-foreground text-sm font-medium">
                      <span className="mr-1 text-gray-400">Q{i + 1}.</span>
                      {q.question}
                    </p>
                    {result &&
                      (needsReview ? (
                        <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                          Tutor review
                        </span>
                      ) : correct ? (
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-700">
                          <CheckCircle className="h-3.5 w-3.5" /> Correct
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-red-500">
                          <XCircle className="h-3.5 w-3.5" /> Incorrect
                        </span>
                      ))}
                  </div>

                  <div className="mt-2 space-y-1 text-sm">
                    <p className="text-foreground">
                      <span className="text-gray-400">Your answer: </span>
                      {formatAnswer(yourAnswer)}
                    </p>
                    {q.correctAnswer != null && q.correctAnswer !== '' && !correct && (
                      <p className="text-emerald-700">
                        <span className="text-gray-400">Correct answer: </span>
                        {q.correctAnswer}
                      </p>
                    )}
                    {result && !needsReview && (
                      <p className="text-xs text-gray-400">
                        {result.pointsEarned}/{result.pointsMax} points
                      </p>
                    )}
                  </div>

                  {/* Grounded AI study hint for a wrong answer */}
                  {hint && (
                    <div className="mt-2.5 rounded-lg border border-violet-100 bg-violet-50/60 p-2.5">
                      <p className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-violet-700">
                        <Lightbulb className="h-3 w-3" /> AI study hint
                      </p>
                      <p className="text-foreground text-sm leading-relaxed">{hint.explanation}</p>
                      {hint.misconception && (
                        <p className="mt-1 text-xs text-gray-500">
                          <span className="text-muted-foreground font-medium">Common slip:</span>{' '}
                          {hint.misconception}
                        </p>
                      )}
                      {hint.nextStep && (
                        <p className="mt-1 text-xs text-violet-700">
                          <span className="font-medium">Next step:</span> {hint.nextStep}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Worked solution + follow-up chat — offered on wrong auto-graded
                      questions (the tutor still owns needsReview). Worked solutions
                      honour the reveal policy. */}
                  {onWorkedSolution && canReveal && result && !correct && !needsReview && (
                    <WorkedSolution questionId={String(q.id)} onWorkedSolution={onWorkedSolution} />
                  )}
                  {onAsk && result && !correct && !needsReview && (
                    <FollowUpThread questionId={String(q.id)} onAsk={onAsk} />
                  )}
                </div>
              )
            })}
          </div>

          {data.whiteboard && (
            <div className="mt-4">
              <p className="text-foreground mb-2 text-sm font-semibold">Your whiteboard</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.whiteboard}
                alt="Submitted whiteboard"
                className="border-border w-full rounded-md border bg-white"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 border-t border-gray-100 p-4">
          {showPractice && (
            <Button
              variant="outline"
              onClick={() => onPractice!(wrongIds)}
              className="flex-1 gap-1.5"
            >
              <RotateCcw className="h-4 w-4" /> Practise the ones I missed
            </Button>
          )}
          <Button onClick={onClose} className="flex-1">
            Done
          </Button>
        </div>
      </div>
    </div>
  )
}
