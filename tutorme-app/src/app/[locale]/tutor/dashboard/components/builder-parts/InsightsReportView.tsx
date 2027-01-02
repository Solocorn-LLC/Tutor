'use client'

export interface PollResultOption {
  label: string
  count: number
  percent: number
  students: string[]
}

export interface QuestionAnswerEntry {
  studentName: string
  answer: string
}

/** One sent poll + its tallied options. */
export interface PollResultBlock {
  id: string
  question: string
  totalResponses: number
  options: PollResultOption[]
  closed?: boolean
}

/** One sent question + its answers. */
export interface QuestionResultBlock {
  id: string
  prompt: string
  answers: QuestionAnswerEntry[]
  closed?: boolean
}

/**
 * Live poll / free-response results for the active task. Shows the FULL history
 * of polls/questions sent for this task (newest first) — sending a new one no
 * longer hides the previous. All data is real, derived from the deployed task's
 * socket responses (see CourseBuilder). Clicking a student name @-mentions them.
 */
export function InsightsReportView({
  type,
  pollResults = [],
  questionResults = [],
  onMentionStudent,
  onClose,
}: {
  type: 'poll' | 'question'
  pollResults?: PollResultBlock[]
  questionResults?: QuestionResultBlock[]
  onMentionStudent: (studentName: string) => void
  /** Close a poll/question so no more answers can be submitted. */
  onClose?: (type: 'poll' | 'question', id: string) => void
}) {
  const isPoll = type === 'poll'
  const hasData = isPoll ? pollResults.length > 0 : questionResults.length > 0
  const count = isPoll ? pollResults.length : questionResults.length

  return (
    <div className="border-primary-100 flex flex-1 flex-col overflow-hidden rounded-2xl border bg-white/60 p-3 shadow-sm backdrop-blur-md">
      <div className="border-primary-100 mb-3 flex items-center justify-between border-b pb-2">
        <span className="text-primary-600 text-sm font-semibold uppercase tracking-wider">
          {isPoll ? 'Poll Results' : 'Question Results'}
        </span>
        {count > 0 && (
          <span className="bg-primary-50 text-primary-500 rounded-full px-2 py-0.5 text-[11px] font-medium">
            {count} sent
          </span>
        )}
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto pr-2">
        {!hasData ? (
          <p className="text-muted-foreground py-8 text-center text-xs">
            {isPoll
              ? 'No polls sent yet. Send a poll to the class to see results here.'
              : 'No questions sent yet. Ask the class a question to see answers here.'}
          </p>
        ) : isPoll ? (
          pollResults.map(poll => (
            <div
              key={poll.id}
              className="border-primary-100 rounded-2xl border bg-white/70 p-2.5 shadow-sm"
            >
              <div className="mb-2 flex items-start justify-between gap-2">
                <p className="text-foreground text-xs font-semibold">{poll.question}</p>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-muted-foreground text-[11px]">
                    {poll.totalResponses} {poll.totalResponses === 1 ? 'vote' : 'votes'}
                  </span>
                  {poll.closed ? (
                    <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10px] font-medium">
                      Closed
                    </span>
                  ) : (
                    onClose && (
                      <button
                        type="button"
                        onClick={() => onClose('poll', poll.id)}
                        className="border-primary-200 text-primary-500 hover:bg-primary-50 rounded-full border bg-white px-2 py-0.5 text-[10px] font-semibold"
                      >
                        Close
                      </button>
                    )
                  )}
                </div>
              </div>
              <div className="space-y-2.5">
                {poll.options.map((item, i) => (
                  <div
                    key={`${poll.id}-${i}`}
                    className="hover:bg-primary-50/50 rounded-lg p-1.5 transition-colors"
                  >
                    <div className="text-foreground mb-1 flex justify-between text-xs font-medium">
                      <span>{item.label}</span>
                      <span className="text-primary-500">
                        {item.count} ({item.percent}%)
                      </span>
                    </div>
                    <div className="bg-muted h-2 w-full overflow-hidden rounded-full">
                      <div
                        className="bg-primary-500 h-full rounded-full"
                        style={{ width: `${item.percent}%` }}
                      />
                    </div>
                    {item.students.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {item.students.map((s, si) => (
                          <button
                            key={`${poll.id}-${i}-${si}`}
                            type="button"
                            onClick={() => onMentionStudent(s)}
                            className="bg-primary-50 text-primary-500 hover:bg-primary-100 rounded-full px-2 py-0.5 text-[11px]"
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))
        ) : (
          questionResults.map(q => (
            <div
              key={q.id}
              className="border-primary-100 rounded-2xl border bg-white/70 p-2.5 shadow-sm"
            >
              <div className="mb-2 flex items-start justify-between gap-2">
                <p className="text-foreground text-xs font-semibold">{q.prompt}</p>
                {q.closed ? (
                  <span className="bg-muted text-muted-foreground shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium">
                    Closed
                  </span>
                ) : (
                  onClose && (
                    <button
                      type="button"
                      onClick={() => onClose('question', q.id)}
                      className="border-primary-200 text-primary-500 hover:bg-primary-50 shrink-0 rounded-full border bg-white px-2 py-0.5 text-[10px] font-semibold"
                    >
                      Close
                    </button>
                  )
                )}
              </div>
              {q.answers.length === 0 ? (
                <p className="text-muted-foreground text-[11px]">No answers yet.</p>
              ) : (
                <div className="space-y-2">
                  {q.answers.map((a, i) => (
                    <div
                      key={`${q.id}-${a.studentName}-${i}`}
                      className="border-border rounded-xl border bg-white/50 p-2"
                    >
                      <button
                        type="button"
                        onClick={() => onMentionStudent(a.studentName)}
                        className="text-primary-500 text-xs font-semibold hover:underline"
                      >
                        {a.studentName}
                      </button>
                      <p className="text-foreground mt-0.5 whitespace-pre-wrap text-sm">
                        {a.answer}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
