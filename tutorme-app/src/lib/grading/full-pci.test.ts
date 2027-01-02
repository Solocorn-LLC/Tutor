import { beforeEach, describe, expect, it, vi } from 'vitest'

// Only the model call is faked: these tests check what the model is SENT.
const mocks = vi.hoisted(() => ({ generateWithKimi: vi.fn() }))
vi.mock('@/lib/ai/kimi', () => ({
  generateWithKimi: mocks.generateWithKimi,
  generateWithKimiVision: vi.fn(),
}))

import { MAX_PCI_LENGTH, clampPciText, pciSpecToText } from '@/lib/assessment/pci-spec'
import { buildTaskPciDirective } from '@/lib/assessment/task-pci-context'
import { generatePerQuestionFeedback } from '@/lib/feedback/per-question-feedback'
import { gradeAnswerAgainstBasis, renderGradingSpec } from './pci-grader'
import { gradeTaskChatAsk, gradeTaskChatComplete } from './task-chat-grader'

const FOLLOW_UP = 'Never give the final answer; ask a guiding question instead.'
const PARTIAL = 'Give half marks when only the method is right.'
const spec = {
  evaluationLogic: 'Award one mark per valid point. '.repeat(200),
  partialUnderstandingBehavior: PARTIAL,
  followUpBehavior: FOLLOW_UP,
}
// Same text the PCI form saves: the follow-up rule lands well past 6,000 characters.
const pci = pciSpecToText(spec)
const task = { taskId: 't1', title: 'Task', content: 'Explain osmosis.', pci, pciSpec: spec }

const sentPrompt = (): string => String(mocks.generateWithKimi.mock.calls[0]?.[0])

describe('the whole PCI reaches the model', () => {
  beforeEach(() => {
    mocks.generateWithKimi.mockReset()
    mocks.generateWithKimi.mockResolvedValue('{"score": 50, "feedback": "ok"}')
  })

  it('when grading one answer', async () => {
    await gradeAnswerAgainstBasis({ pci, studentAnswer: 'x' })
    expect(sentPrompt()).toContain(FOLLOW_UP)
  })

  it('when grading from the structured spec alone', async () => {
    await gradeAnswerAgainstBasis({ specText: renderGradingSpec(spec), studentAnswer: 'x' })
    expect(sentPrompt()).toContain(PARTIAL)
  })

  it('when responding to task chat answers', async () => {
    await gradeTaskChatComplete(task, ['x'])
    expect(sentPrompt()).toContain(FOLLOW_UP)
  })

  it('when answering a task follow-up question', async () => {
    await gradeTaskChatAsk({ task, question: 'Why?' })
    expect(sentPrompt()).toContain(FOLLOW_UP)
  })

  it('when writing study hints', async () => {
    await generatePerQuestionFeedback({
      pci,
      specText: '',
      questions: [{ questionId: 'q1', questionText: 'Q', studentAnswer: 'x' }],
    })
    expect(sentPrompt()).toContain(FOLLOW_UP)
  })

  it('when guiding a student during a task', () => {
    expect(buildTaskPciDirective(pci)).toContain(FOLLOW_UP)
  })
})

describe('clampPciText', () => {
  it('keeps a policy at the limit whole and clips only beyond it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(clampPciText('a'.repeat(MAX_PCI_LENGTH))).toHaveLength(MAX_PCI_LENGTH)
    expect(warn).not.toHaveBeenCalled()
    expect(clampPciText('a'.repeat(MAX_PCI_LENGTH + 1))).toHaveLength(MAX_PCI_LENGTH)
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('treats missing text as empty', () => {
    expect(clampPciText(null)).toBe('')
  })
})
