'use client'

import {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  forwardRef,
  useImperativeHandle,
  type ComponentProps,
  type ReactNode,
  Fragment,
} from 'react'

/**
 * Recursively sanitize lesson data by removing blob URLs from sourceDocument.fileUrl.
 * Blob URLs are client-side only and become invalid after page refresh.
 * Returns the sanitized data and a list of paths where blob URLs were removed.
 */
function sanitizeBlobUrls(obj: unknown, path = ''): { sanitized: unknown; removedPaths: string[] } {
  const removedPaths: string[] = []

  if (typeof obj === 'string') {
    if (obj.startsWith('blob:')) {
      removedPaths.push(path || '<root>')
      return { sanitized: '', removedPaths }
    }
    return { sanitized: obj, removedPaths }
  }

  if (Array.isArray(obj)) {
    const sanitized: unknown[] = []
    obj.forEach((item, idx) => {
      const result = sanitizeBlobUrls(item, `${path}[${idx}]`)
      sanitized.push(result.sanitized)
      removedPaths.push(...result.removedPaths)
    })
    return { sanitized, removedPaths }
  }

  if (obj !== null && typeof obj === 'object') {
    const sanitized: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(obj)) {
      const newPath = path ? `${path}.${key}` : key
      // Preserve sourceDocument metadata, only clear the blob fileUrl
      if (key === 'sourceDocument' && value !== null && typeof value === 'object') {
        const doc = value as Record<string, unknown>
        const hasBlobUrl = typeof doc.fileUrl === 'string' && doc.fileUrl.startsWith('blob:')
        if (hasBlobUrl) {
          removedPaths.push(`${newPath}.fileUrl`)
          const cleanedDoc = { ...doc, fileUrl: '' }
          const result = sanitizeBlobUrls(cleanedDoc, newPath)
          sanitized[key] = result.sanitized
          removedPaths.push(...result.removedPaths)
          continue
        }
      }
      const result = sanitizeBlobUrls(value, newPath)
      sanitized[key] = result.sanitized
      removedPaths.push(...result.removedPaths)
    }
    return { sanitized, removedPaths }
  }

  return { sanitized: obj, removedPaths }
}

/**
 * Remove duplicate items by `id`, preserving the first occurrence. Used to keep
 * the curriculum panel from rendering the same task/assessment twice when a
 * course has accidentally accumulated duplicate rows (e.g. from repeated PDF
 * splits or copy/paste).
 */
function deduplicateById<T extends { id: string }>(items: T[] | undefined): T[] {
  const seen = new Set<string>()
  return (items || []).filter(item => {
    if (seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

// Editable Likert scale item component
function EditableLikertItem({
  index,
  label,
  onChange,
  onDelete,
  canDelete,
}: {
  index: number
  label: string
  onChange: (index: number, value: string) => void
  onDelete: (index: number) => void
  canDelete: boolean
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState(label)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  const handleSave = () => {
    if (editValue.trim()) {
      onChange(index, editValue.trim())
    }
    setIsEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSave()
    } else if (e.key === 'Escape') {
      setEditValue(label)
      setIsEditing(false)
    }
  }

  if (isEditing) {
    return (
      <div className="border-primary-300 flex h-8 items-center gap-2 rounded-md border bg-white px-2">
        <input
          ref={inputRef}
          type="text"
          value={editValue}
          onChange={e => setEditValue(e.target.value)}
          onBlur={handleSave}
          onKeyDown={handleKeyDown}
          className="text-primary-500 flex-1 bg-transparent text-xs outline-none"
        />
      </div>
    )
  }

  return (
    <div className="border-primary-200 bg-primary-50 group flex h-8 items-center gap-2 rounded-md border px-3">
      <button
        type="button"
        onClick={() => {
          setEditValue(label)
          setIsEditing(true)
        }}
        className="text-primary-500 flex-1 text-center text-xs font-medium"
      >
        {label}
      </button>
      {canDelete && (
        <button
          type="button"
          onClick={() => onDelete(index)}
          className="hover:bg-primary-100 hover:text-primary-500 flex h-5 w-5 items-center justify-center rounded text-blue-400 opacity-0 transition-opacity group-hover:opacity-100"
          aria-label={`Delete ${label}`}
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  )
}

import NextImage from 'next/image'
import { useSession } from 'next-auth/react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  DragStartEvent,
  DragOverEvent,
  DragEndEvent,
  defaultDropAnimationSideEffects,
  DropAnimation,
  useDroppable,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { AutoTextarea } from '@/components/ui/auto-textarea'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  DMI_QUESTION_TYPES,
  DMI_QUESTION_TYPE_LABELS,
  normalizeDmiQuestionType,
  type DmiQuestionType,
} from '@/lib/assessment/question-types'
import { deriveExamContext } from '@/lib/assessment/marking-scheme'
import { getAllCourseCategoryOptions } from '@/lib/data/all-categories'
import { deriveSections, deriveTotalMarks } from '@/lib/assessment/sections'
import { reverifyAssessment, type ReverifyItem } from '@/lib/assessment/assessment-gates'
import { toStudentDmiItem } from '@/lib/assessment/student-dmi'
import { buildStudentDeployPayload, type RawDeployDmiItem } from '@/lib/assessment/deploy-safety'
import { revealPolicyToDeployMode } from '@/lib/assessment/reveal-policy'
import { dmiOptionLetter, dmiSelectedOptionLetters } from '@/lib/assessment/mcq-answer'
import { nextDmiGate } from '@/lib/assessment/dmi-generate-gate'
import { DmiAnswerField, builderDmiToAnswerFieldItem } from '@/components/assessment/DmiAnswerField'
import { resolveDocPaneVisibility } from '@/lib/courses/doc-pane-visibility'
import {
  shouldRehydrateBuilder,
  mergeLoadedWithPendingEdits,
} from '@/lib/courses/course-builder-guards'
import { resolvePciComposition, inferDocumentKindFromProvenance } from '@/lib/ai/guardrails'
import { buildClassroomSummaryRequest } from '@/lib/ai/session-tutor-summary'
import { useMarkingScheme } from './hooks/use-marking-scheme'
import { useDmiEditor } from './hooks/use-dmi-editor'
import { usePci } from './hooks/use-pci'
import { getThread, type PciTarget, type PciThread } from './hooks/pci-reducer'
import { type PciMessage, type PciAuditRecord } from '@/lib/assessment/pci'
import { PCI_SPEC_FIELDS } from '@/lib/assessment/pci-spec'
import { PciQuestionnaire } from './PciQuestionnaire'
import { PciSpecSoFar } from './PciSpecSoFar'
import { TestTaskChat, type TestTaskChatState, type TestTaskChatMsg } from './TestTaskChat'
import type { TaskChatMessagePayload } from '@/lib/socket'
import { splitDocIntoSections } from '@/lib/documents/split-sections'
import { assessmentDmiReadiness } from '@/lib/assessment/dmi-readiness'
import { type AutoGradeResult, type AutoGradeQuestionResult } from '@/lib/grading/auto-grade'
import { Separator } from '@/components/ui/separator'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { SlidingPillTabsList } from '@/components/sliding-pill-tabs'
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable'
import { PanelErrorBoundary } from '@/components/ui/panel-error-boundary'
import { PDFViewer } from '@/components/pdf/PDFViewer'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { scrollElementIntoView } from '@/lib/scroll-into-view'
import { extractTextFromFile } from '@/lib/extract-file-text'
import { toast } from 'sonner'
import { useVideoOverlayStore } from '@/stores/video-overlay-store'
import { fetchWithCsrf } from '@/lib/api/fetch-csrf'
import type { LiveTask } from '@/lib/socket'
import type { LiveStudent, EngagementMetrics } from '@/types/live-session'
import type {
  AudioTrack,
  Video,
  Image,
  Document,
  ImportedLearningResource,
  VisibleDocumentPayload,
  DMIQuestion,
  DMIVersion,
  Task,
  Assessment,
  QuizQuestion,
  Quiz,
  Content,
  DifficultyLevel,
  DifficultyMode,
  DifficultyVariant,
  WithDifficultyVariants,
  Worksheet,
  Lesson,
  CourseBuilderNodeQuiz,
  CourseBuilderNode,
  InsightsSessionOption,
  CourseBuilderInsightsProps,
  CourseBuilderProps,
  CourseBuilderRef,
} from './builder-types'

export type {
  AudioTrack,
  Video,
  Image,
  Document,
  ImportedLearningResource,
  VisibleDocumentPayload,
  DMIQuestion,
  Task,
  Assessment,
  QuizQuestion,
  Quiz,
  Content,
  DifficultyLevel,
  DifficultyMode,
  DifficultyVariant,
  WithDifficultyVariants,
  Worksheet,
  Lesson,
  CourseBuilderNodeQuiz,
  CourseBuilderNode,
  InsightsSessionOption,
  CourseBuilderInsightsProps,
  CourseBuilderProps,
  CourseBuilderRef,
} from './builder-types'

import { AiAssistantPanel } from './AiAssistantPanel'
import type { CourseBuilderMode } from '@/lib/ai/guardrails'
import type { CourseBuilderContext } from '@/lib/ai/course-builder-assistant'
import { AITeachingAssistant } from '@/components/tutor/AITeachingAssistant'
import { MentionTextarea } from '@/components/class/mention-textarea'
import type { MentionItem } from '@/components/class/mention-textarea'
import {
  MatchingPairsEditor,
  ManualQuestionComposer,
  QuestionsPreview,
  TreeItem,
  DroppableHomeworkZone,
  DroppableTaskZone,
  DroppableAssessmentZone,
  DifficultyBadge,
  SortableTreeItem,
  DragHandle,
  StudentPreviewModal,
  PreviewCard,
} from './builder-components'
import { LessonSelectorDialog, NEW_LESSON_VALUE } from './LessonSelectorDialog'
import { TaskSlideTextEditor, type TaskSlideTextEditorRef } from './TaskSlideTextEditor'
import { TaskSlideTextToolbar } from './TaskSlideTextToolbar'
import { SlidePageMenu } from './SlidePageMenu'
import { TimerInput } from './TimerInput'
import { AudioPlayer, type AudioPlayerTrack } from '@/components/task/AudioPlayer'
import { useLinkPreview } from '@/hooks/use-link-preview'
import { LinkPreviewCard } from '@/components/link-preview/LinkPreviewCard'
import { detectUrls, isValidPreviewUrl } from '@/lib/link-preview/detect-urls'
import { removeStandaloneUrlsFromHtml } from '@/lib/link-preview/html'
import type { LinkPreviewItem } from '@/lib/link-preview/types'
import {
  AssessmentBuilderModal,
  TaskBuilderModal,
  HomeworkBuilderModal,
  AssessmentBuilderModalWithSelector,
} from './AssessmentBuilderModal'
import { QuizBuilderModal } from './QuizBuilderModal'
import { ContentBuilderModal } from './ContentBuilderModal'
import { AIAssistAgent } from './AIAssistAgent'
import { NodeBuilderModal } from './NodeBuilderModal'
import { LessonBuilderModal } from './LessonBuilderModal'
import {
  generateId as utilsGenerateId,
  DEFAULT_CONTENT,
  DEFAULT_TASK,
  DEFAULT_HOMEWORK,
  DEFAULT_LESSON,
  DEFAULT_QUIZ,
  DEFAULT_NODE_QUIZ,
  DEFAULT_NODE,
  convertQuizToAssessment,
  normalizeCourseBuilderNodesForAssessments,
  normalizeGeneratedQuestionType,
  mapGeneratedCourseBuilderNodesToBuilder,
  AI_SUGGESTIONS,
  CONTENT_TEMPLATES,
  generateQuestionPaperPDF,
  generateTaskTextPDF,
  generateAssessmentSlidePDF,
  isTaskSlideOverflowing,
  TASK_TEXT_SNAPSHOT_VERSION,
  ASSESSMENT_SLIDE_SNAPSHOT_VERSION,
  resolveSelectedItem,
  stringToColor,
  formatDuration,
  deepCloneSourceDocument,
  hasTaskOrAssessmentContent,
  formatMinutesToHHMM,
} from './builder-utils'
import { buildTaskFlushedNodes, buildAssessmentFlushedNodes } from './builder-flush'

// --- Tiered PCI context helpers -------------------------------------------

function findContainingLesson(
  nodes: CourseBuilderNode[],
  predicate: (lesson: Lesson) => boolean
): { node: CourseBuilderNode; lesson: Lesson; nodeIndex: number; lessonIndex: number } | null {
  for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
    const node = nodes[nIdx]
    for (let lIdx = 0; lIdx < node.lessons.length; lIdx++) {
      const lesson = node.lessons[lIdx]
      if (predicate(lesson)) {
        return { node, lesson, nodeIndex: nIdx, lessonIndex: lIdx }
      }
    }
  }
  return null
}

function buildLessonContext(lesson: Lesson): string {
  const parts: string[] = []
  parts.push(`Lesson: ${lesson.title || 'Untitled lesson'}`)
  if (lesson.description?.trim()) {
    parts.push(`Lesson description: ${lesson.description.trim()}`)
  }
  if (lesson.taskSectionDescription?.trim()) {
    parts.push(`Task section description: ${lesson.taskSectionDescription.trim()}`)
  }
  lesson.docs?.forEach((doc, i) => {
    parts.push(`Doc ${i + 1}: ${doc.title || 'Untitled'} (${doc.type})`)
  })
  lesson.content?.forEach((c, i) => {
    if (c.type === 'text' && c.body?.trim()) {
      parts.push(`Content ${i + 1} (${c.title || 'text'}): ${c.body.trim().slice(0, 8000)}`)
    } else if (c.title?.trim()) {
      parts.push(`Content ${i + 1}: [${c.type}] ${c.title.trim()}`)
    }
  })
  return parts.join('\n')
}

function buildCourseContext(
  courseName: string | undefined,
  courseDescription: string | undefined,
  nodes: CourseBuilderNode[]
): string {
  const parts: string[] = []
  parts.push(`Course: ${courseName?.trim() || 'Untitled course'}`)
  if (courseDescription?.trim()) {
    parts.push(`Course description: ${courseDescription.trim()}`)
  }
  nodes.forEach((node, nIdx) => {
    parts.push(`\nNode ${nIdx + 1}: ${node.title || 'Untitled node'}`)
    if (node.description?.trim()) {
      parts.push(`Node description: ${node.description.trim()}`)
    }
    node.lessons.forEach((lesson, lIdx) => {
      parts.push(`  Lesson ${lIdx + 1}: ${lesson.title || 'Untitled lesson'}`)
      if (lesson.description?.trim()) {
        parts.push(`  Lesson description: ${lesson.description.trim()}`)
      }
      lesson.content?.forEach((c, cIdx) => {
        if (c.type === 'text' && c.body?.trim()) {
          parts.push(
            `  Content ${cIdx + 1} (${c.title || 'text'}): ${c.body.trim().slice(0, 4000)}`
          )
        } else if (c.title?.trim()) {
          parts.push(`  Content ${cIdx + 1}: [${c.type}] ${c.title.trim()}`)
        }
      })
    })
  })
  return parts.join('\n')
}

const generateId = utilsGenerateId

/**
 * When a task/assessment lands in a lesson that already has an item of the same
 * name, append " new" until the title is unique. Shared by the "Move to lesson…"
 * flow, cross-lesson drag, and "Move to homework" so the rule is applied
 * consistently everywhere an item is relocated.
 */
function uniqueMovedTitle(title: string | undefined, existingTitles: Set<string>): string {
  let t = (title || '').trim()
  while (existingTitles.has(t)) t = `${t} new`
  return t
}

import {
  Plus,
  Trash2,
  Copy,
  FileText,
  Video as VideoIcon,
  FileQuestion,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  Save,
  Wand2,
  Layers,
  Upload,
  CheckCircle,
  Clock,
  GraduationCap,
  ListTodo,
  FolderOpen,
  Home,
  BrainCircuit,
  GripVertical,
  MoreVertical,
  X,
  Lightbulb,
  Sparkles,
  RotateCcw,
  Check,
  Zap,
  PenTool,
  Users,
  MonitorPlay,
  Gamepad2,
  Code,
  Send,
  Play,
  Lock,
  Unlock,
  Shield,
  Loader2,
  BarChart3,
  Signal,
  Radio,
  SignalHigh,
  SignalLow,
  Settings,
  Layers2,
  GripHorizontal,
  CornerDownLeft,
  Eye,
  Search,
  TestTube2,
  PencilRuler,
  Pencil,
  Wrench,
  LayoutPanelTop,
  Brain,
  ClipboardList,
  RefreshCw,
  Type,
  Bot,
  Headphones,
} from 'lucide-react'
import { ChevronLeft as ChevronLeftIcon } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { EnhancedWhiteboard } from '@/components/class/enhanced-whiteboard'
import { useCourseBuilderState } from './hooks/useCourseBuilderState'
import {
  InsightsReportView,
  type PollResultBlock,
  type QuestionResultBlock,
} from './builder-parts/InsightsReportView'

// ============================================
// BUILDER MODAL COMPONENTS
// ============================================

// ============================================
// MAIN COURSE BUILDER COMPONENT
// ============================================

// Main Course Builder

// LessonSelectorDialog Removed

// Extended props for modals with lesson selector
// BuilderModalWithCourseBuilderNodesProps Removed

// Types and payload definitions
type PreviewUpdatePayload = Partial<Task> | Partial<Assessment>

/** A warn-only guardrail violation surfaced from the PCI/DMI AI endpoints. */
type GuardrailWarning = {
  ruleId: string
  severity: 'info' | 'warning' | 'error'
  message: string
}

/**
 * Non-blocking banner listing guardrail violations the PCI/DMI endpoints
 * flagged (e.g. an invented retry policy, a paraphrased exam question). Errors
 * render rose, warnings amber. Renders nothing when there are no warnings.
 */
function GuardrailWarningsBanner({ warnings }: { warnings: GuardrailWarning[] }) {
  if (!warnings || warnings.length === 0) return null
  const hasError = warnings.some(w => w.severity === 'error')
  return (
    <div
      className={`mb-px rounded-md border px-2 py-1.5 text-xs ${
        hasError
          ? 'border-rose-200 bg-rose-50 text-rose-700'
          : 'border-amber-200 bg-amber-50 text-amber-800'
      }`}
    >
      <p className="mb-0.5 font-semibold">
        Guardrail {hasError ? 'issues' : 'notes'} — review before relying on this output:
      </p>
      <ul className="list-disc space-y-0.5 pl-4">
        {warnings.map((w, i) => (
          <li key={`${w.ruleId}-${i}`}>
            <span className="font-medium">{w.ruleId}:</span> {w.message}
          </li>
        ))}
      </ul>
    </div>
  )
}

interface PreviewCardProps {
  type: 'task' | 'homework' | 'nodeQuiz' | 'lesson' | 'node'
  item: Task | Assessment | Quiz | Lesson | CourseBuilderNode
  onEdit: () => void
  onDuplicate: () => void
  onRemove: () => void
  onUpdateItem?: (updates: PreviewUpdatePayload) => void
  courseId?: string
  lessonId?: string
  showLiveShareAction?: boolean
  onMakeVisibleToStudents?: (payload: VisibleDocumentPayload) => void
  onSaveAll?: () => void
}

// ============================================
// MAIN COURSE BUILDER COMPONENT
// ============================================

import { MonitoringPanel } from './MonitoringPanel'
import { LessonsPanel } from './LessonsPanel'

// Cache of rendered PDF page images keyed by document URL, so PCI vision messages
// don't re-render the same document on every chat turn.
const pdfPageCache = new Map<string, string[]>()

// Collapsible explainer at the top of a PCI tab. PCI ("how to mark this") is easy
// to confuse with the question content, so this spells out what it is, the flow,
// and concrete things worth telling the assistant — to point tutors the right way.
// Remember the tutor's assessment DMI response-format choice per course, so the
// chooser doesn't re-prompt on every paper in a course that's all one format.
type DmiFormat = 'free_response' | 'multiple_choice'
function readDmiFormatPref(courseKey: string): DmiFormat | null {
  if (typeof window === 'undefined' || !courseKey) return null
  const v = window.localStorage.getItem(`tutor-dmi-format:${courseKey}`)
  return v === 'free_response' || v === 'multiple_choice' ? v : null
}
function writeDmiFormatPref(courseKey: string, value: DmiFormat): void {
  if (typeof window === 'undefined' || !courseKey) return
  try {
    window.localStorage.setItem(`tutor-dmi-format:${courseKey}`, value)
  } catch {
    // ignore storage failures (private mode, quota)
  }
}

function PciGuidance({ kind }: { kind: 'task' | 'assessment' }) {
  const noun = kind === 'assessment' ? 'assessment' : 'task'
  const policyWord = kind === 'task' ? 'policy' : 'rubric'
  return (
    <details
      data-pci-anchor="guidance"
      className="border-primary-200 bg-primary-50/70 text-primary-800 group mb-3 rounded-xl border px-3 py-2 text-xs"
    >
      <summary className="flex cursor-pointer list-none items-center gap-1.5 font-semibold">
        <Lightbulb className="text-primary-500 h-3.5 w-3.5" />
        What is PCI &amp; what to ask
        <span className="ml-auto text-blue-400 group-open:hidden">show</span>
        <span className="ml-auto hidden text-blue-400 group-open:inline">hide</span>
      </summary>
      <div className="mt-2 space-y-2">
        <p>
          <b>PCI is your marking instruction</b> for this {noun} — <i>how</i> you want answers
          marked, not the questions themselves. Chat your rules below; the assistant turns them into
          a finalized <b>{policyWord}</b>. Save it under <b>Current marking policy</b> (use{' '}
          <b>Edit</b> to paste or refine) — it then guides the AI grading suggestions and how an
          uploaded marking scheme is read.
        </p>
        <p className="font-semibold">Things worth telling it:</p>
        <ul className="list-disc space-y-0.5 pl-4">
          <li>&ldquo;Award method marks even if the final answer is wrong.&rdquo;</li>
          <li>&ldquo;Accept any value within &plusmn;0.1, and equivalent fractions.&rdquo;</li>
          <li>&ldquo;Require correct units — deduct 1 mark if missing.&rdquo;</li>
          <li>
            &ldquo;Mark to IB markbands / AP scoring guidelines / Cambridge M&amp;A marks.&rdquo;
          </li>
          <li>&ldquo;One mark per valid point, maximum 4.&rdquo;</li>
        </ul>
        <p className="text-primary-500/80">
          Flow: chat &rarr; the assistant proposes a {policyWord} &rarr; set it as your{' '}
          <b>Current marking policy</b> &rarr; it&rsquo;s saved and used when grading. The answer
          key itself comes from the DMI / an uploaded marking scheme — PCI is the <i>policy</i> on
          top.
        </p>
      </div>
    </details>
  )
}

/** Small PCI readiness indicator shown on task/assessment cards.
 *  Green text + dot = PCI has been applied (instructions non-empty).
 *  Red pulsing dot + text = no PCI yet. */
function PciReadinessBadge({ instructions }: { instructions?: string }) {
  const ready = !!instructions?.trim()
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span
        className={cn(
          'h-1.5 w-1.5 rounded-full',
          ready ? 'bg-emerald-500' : 'animate-pulse bg-red-500'
        )}
        aria-hidden="true"
      />
      <span className={cn('text-xs font-medium', ready ? 'text-emerald-700' : 'text-red-600')}>
        PCI
      </span>
    </span>
  )
}

/**
 * Scale-to-fit host for the locked 1100 x 620 slide canvas. The canvas keeps
 * its fixed design size — so the Test/Live snapshot stays 1:1 and overflow
 * checks stay valid — while the preview is scaled down to fit the available
 * panel, which removes the scrollbars that appear whenever the panel is
 * smaller than the canvas.
 */
function ScaledSlideCanvas({
  canvasClassName,
  children,
}: {
  canvasClassName?: string
  children: ReactNode
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const { width, height } = el.getBoundingClientRect()
      setScale(Math.min(1, width / 1100, height / 620))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={containerRef}
      className="bg-background relative flex h-full w-full items-center justify-center overflow-hidden"
    >
      {/* Layout box at the scaled size; the canvas itself is drawn at the full
          1100 x 620 and shrunk via transform from its top-left corner. */}
      <div className="relative" style={{ width: 1100 * scale, height: 620 * scale }}>
        <div
          className={cn(
            'absolute left-0 top-0 h-[620px] w-[1100px] bg-white shadow-md',
            canvasClassName
          )}
          style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}
        >
          {children}
        </div>
      </div>
    </div>
  )
}

export const CourseBuilder = forwardRef<CourseBuilderRef, CourseBuilderProps>(
  function CourseBuilder(
    {
      courseId,
      courseName,
      courseDescription,
      initialLessons,
      hideCourseNameInTabs = false,
      onSave,
      onMakeVisibleToStudents,
      insightsProps,
      isCollapsed = false,
      onMainTabChange,
      initialMainTab,
      mainTab: mainTabProp,
      leftPanelHidden: leftPanelHiddenProp,
      onLeftPanelHiddenChange,
      hideDirectorySearch = false,
      directoryMenusAlwaysVisible = false,
      saveMode,
      onSaveModeChange,
      courseState,
      isStudentView = false,
      onSyncToLiveSession,
      onUnsyncedChangesChange,
      focusLessonId,
      isDemoSession = false,
      isTestMode = false,
    },
    ref
  ) {
    const { data: session } = useSession()

    // Tutor avatar + username from profile — fetched once on mount.
    const [tutorAvatarUrl, setTutorAvatarUrl] = useState<string | null>(null)
    const [tutorUsername, setTutorUsername] = useState<string | null>(null)
    useEffect(() => {
      if (!session?.user?.id) return
      fetch('/api/user/profile', { credentials: 'include' })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (data?.profile?.avatarUrl) {
            setTutorAvatarUrl(data.profile.avatarUrl)
          }
          if (data?.profile?.username) {
            setTutorUsername(data.profile.username)
          }
        })
        .catch(() => {})
    }, [session?.user?.id])

    // Random preset avatars for test students — assigned once per tab and persisted
    // in a ref so Student 1 and Student 2 keep consistent avatars across remounts.
    const studentAvatarPool = useRef<string[] | null>(null)
    if (studentAvatarPool.current === null) {
      // 20 preset avatars in public/avatars/
      const all = Array.from({ length: 20 }, (_, i) => {
        const num = String(i + 1).padStart(2, '0')
        return `/avatars/avatar-${num}.${i < 10 ? 'jpg' : 'png'}`
      })
      // Shuffle and pick 2
      const shuffled = [...all].sort(() => Math.random() - 0.5)
      studentAvatarPool.current = [shuffled[0], shuffled[1]]
    }

    // Main section tabs (Live, Test PCI vs Builder). Controllable: when the
    // parent passes `mainTab`, that prop is the single source of truth and we
    // never mirror it into local state. Mirroring it (and echoing local changes
    // back up) is what caused the React #185 render loop — see PRs #262/#264.
    // Local state is used only when the component is rendered uncontrolled.
    const isMainTabControlled = mainTabProp !== undefined
    const [mainTabInternal, setMainTabInternal] = useState<'live' | 'builder' | 'test-pci'>(
      initialMainTab ?? 'builder'
    )
    const mainTab = isMainTabControlled
      ? (mainTabProp as 'live' | 'builder' | 'test-pci')
      : mainTabInternal
    const setMainTab = useCallback(
      (next: 'live' | 'builder' | 'test-pci') => {
        if (!isMainTabControlled) setMainTabInternal(next)
        onMainTabChange?.(next)
      },
      [isMainTabControlled, onMainTabChange]
    )

    // Loading state shown while generating a text-only task's PDF snapshot
    // before entering Test/Live so the preview has a real sourceDocument.
    const [preparingTestPreview, setPreparingTestPreview] = useState(false)
    // React-visible mirror of generatingTaskDocRef so the Test Mode task chat
    // can render a loading state instead of falling back to plain text while the
    // snapshot is being created.
    const [isGeneratingTaskTextDoc, setIsGeneratingTaskTextDoc] = useState(false)

    // Global styles for hiding Radix modals during drag
    useEffect(() => {
      const style = document.createElement('style')
      style.innerHTML = `
        body.hide-radix-dialogs-for-drag [data-radix-popper-content-wrapper],
        body.hide-radix-dialogs-for-drag .z-modal-backdrop,
        body.hide-radix-dialogs-for-drag [role="dialog"] {
          opacity: 0 !important;
          pointer-events: none !important;
        }
      `
      document.head.appendChild(style)
      return () => {
        document.head.removeChild(style)
      }
    }, [])

    const resolvedInitialCourseBuilderNodes = useMemo(() => {
      const lessons = initialLessons || []
      const { sanitized: sanitizedLessons } = sanitizeBlobUrls(lessons, 'lessons')
      const safeLessons = Array.isArray(sanitizedLessons) ? sanitizedLessons : lessons
      return safeLessons.map((lesson: any, idx: number) => ({
        id: `node-${lesson.id || idx}`,
        title: lesson.title || `Lesson ${idx + 1}`,
        description: lesson.description || '',
        order: lesson.order || idx,
        isPublished: lesson.isPublished || false,
        difficultyMode: lesson.difficultyMode || 'all',
        variants: lesson.variants || {},
        lessons: [lesson],
        quizzes: [],
      }))
    }, [initialLessons])

    const blobUrlWarning = useMemo(() => {
      if (!initialLessons) return { count: 0, paths: [] as string[] }
      const { removedPaths } = sanitizeBlobUrls(initialLessons, 'lessons')
      return { count: removedPaths.length, paths: removedPaths }
    }, [initialLessons])

    useEffect(() => {
      if (blobUrlWarning.count > 0) {
        console.warn('[CourseBuilder] Removed blob URLs from loaded lessons:', blobUrlWarning.paths)
        toast.error(
          `Some attached documents were not properly saved (blob URLs detected in ${blobUrlWarning.count} location${blobUrlWarning.count === 1 ? '' : 's'}). Please re-upload them.`
        )
      }
    }, [blobUrlWarning])
    const initialCourseBuilderNodesKey = useMemo(() => {
      try {
        return JSON.stringify(resolvedInitialCourseBuilderNodes)
      } catch {
        return String(resolvedInitialCourseBuilderNodes?.length ?? 0)
      }
    }, [resolvedInitialCourseBuilderNodes])
    const lastInitialCourseBuilderNodesKeyRef = useRef<string | null>(null)
    // The course whose loaded data we last hydrated the builder from, so a late/
    // async initial for the SAME course can't clobber in-progress edits.
    const lastHydratedCourseIdRef = useRef<string | null>(null)
    // The course for which we've already absorbed the FIRST real (non-empty) load.
    // Until this is set, the builder's lessons don't yet reflect the DB, so the
    // first real load is MERGED in (not skipped) to preserve any lessons the tutor
    // added during the load window while still capturing the full DB baseline.
    const mergedRealLoadCourseIdRef = useRef<string | null>(null)
    const [builderNodes, setBuilderNodes] = useState<CourseBuilderNode[]>([])
    const [liveNodes, setLiveNodes] = useState<CourseBuilderNode[]>([])

    const cloneNodes = useCallback((value: CourseBuilderNode[]) => {
      if (typeof structuredClone === 'function') {
        return structuredClone(value)
      }
      return JSON.parse(JSON.stringify(value)) as CourseBuilderNode[]
    }, [])

    // Live shows the synced snapshot (liveNodes). But a session opened directly
    // in 'live' mode may never run the switch-triggered sync, leaving liveNodes
    // empty and the lessons "missing" — fall back to builderNodes (the loaded
    // course lessons) whenever the snapshot is empty.
    const nodes = useMemo(
      () => (mainTab === 'live' ? (liveNodes.length > 0 ? liveNodes : builderNodes) : builderNodes),
      [mainTab, liveNodes, builderNodes]
    )

    // Always-current ref to `nodes` so deferred callbacks (e.g. reveal-after-load
    // timeouts) don't read stale state captured before setCourseBuilderNodes ran.
    const nodesRef = useRef(nodes)
    useEffect(() => {
      nodesRef.current = nodes
    }, [nodes])

    useEffect(() => {
      console.log('[CourseBuilder nodes] state sizes', {
        builderNodes: builderNodes.length,
        liveNodes: liveNodes.length,
        nodes: nodes.length,
        mainTab,
      })
    }, [builderNodes.length, liveNodes.length, nodes.length, mainTab])

    const setCourseBuilderNodes = useCallback(
      (updater: React.SetStateAction<CourseBuilderNode[]>) => {
        if (mainTab === 'live') {
          setLiveNodes(updater)
        } else {
          setBuilderNodes(updater)
        }
      },
      [mainTab]
    )
    const [expandedCourseBuilderNodes, setExpandedCourseBuilderNodes] = useState<Set<string>>(
      new Set()
    )

    // When a live session is opened with an assigned lesson, expand + scroll to
    // that lesson exactly once (the existing expand→scroll effect handles the
    // scroll). Guarded by a ref so a tutor's later manual collapse isn't undone.
    const didFocusLessonRef = useRef(false)
    useEffect(() => {
      if (didFocusLessonRef.current) return
      if (!focusLessonId || mainTab !== 'live' || nodes.length === 0) return
      const target = nodes.find(
        n => n.id === focusLessonId || n.lessons.some(l => l.id === focusLessonId)
      )
      if (!target) return
      didFocusLessonRef.current = true
      setExpandedCourseBuilderNodes(prev => new Set(prev).add(target.id))
    }, [focusLessonId, mainTab, nodes])

    const [searchQuery, setSearchQuery] = useState('')
    const [selectedItem, setSelectedItem] = useState<{ type: string; id: string } | null>(null)
    const [outlineModalOpen, setOutlineModalOpen] = useState(false)
    const [aiPanelOpen, setAiPanelOpen] = useState(false)
    const [importTarget, setImportTarget] = useState<{ nodeId: string; lessonId: string } | null>(
      null
    )
    const [courseAssets, setCourseAssets] = useState<
      {
        id: string
        name: string
        content?: string
        url?: string
        fileKey?: string
        mimeType?: string
        folder?: string
        categories?: string[]
      }[]
    >([])
    const assetsLoadedRef = useRef(false)
    const skipNextAssetsSaveRef = useRef(false)
    const [loadAsModalOpen, setLoadAsModalOpen] = useState(false)
    const [isSplittingTasks, setIsSplittingTasks] = useState(false)
    const [isSplittingTaskExtensions, setIsSplittingTaskExtensions] = useState(false)
    const [assetToLoad, setAssetToLoad] = useState<{
      id: string
      name: string
      content?: string
      url?: string
      fileKey?: string
      mimeType?: string
      folder?: string
      categories?: string[]
    } | null>(null)
    const [assetsViewOpen, setAssetsViewOpen] = useState(false)
    const [isDraggingFromModal, setIsDraggingFromModal] = useState(false)
    const [assetPickerTarget, setAssetPickerTarget] = useState<'task' | 'assessment' | null>(null)
    const [pdfRestoreKey, setPdfRestoreKey] = useState(0)
    const [assetViewSearch, setAssetViewSearch] = useState('')
    const [assetViewFolder, setAssetViewFolder] = useState<string>('All')
    type WhiteboardPages = NonNullable<ComponentProps<typeof EnhancedWhiteboard>['pages']>
    type WhiteboardPage = WhiteboardPages[number]
    const createDefaultWhiteboardPages = (): WhiteboardPages => [
      {
        id: 'page-1',
        name: 'Page 1',
        strokes: [],
        texts: [],
        shapes: [],
        formulas: [],
        graphs: [],
        backgroundColor: '#ffffff',
        backgroundStyle: 'solid',
      },
    ]
    const [tutorBoardPages, setTutorBoardPages] = useState<WhiteboardPage[]>(
      createDefaultWhiteboardPages
    )
    const [tutorBoardPageIndex, setTutorBoardPageIndex] = useState(0)

    // Delta-first mirroring: send periodic checkpoints (for late joiners / resync),
    // not full snapshots on every small state change.
    useEffect(() => {
      if (!insightsProps?.socket || !insightsProps?.sessionId) return

      const socket = insightsProps.socket
      const roomId = insightsProps.sessionId
      const MIN_INTERVAL_MS = 2000
      const DEBOUNCE_MS = 1200

      let cancelled = false
      let timeout: ReturnType<typeof setTimeout> | null = null
      let lastSentAt = 0

      const schedule = () => {
        if (timeout) clearTimeout(timeout)
        timeout = setTimeout(() => {
          if (cancelled) return
          const now = Date.now()
          if (now - lastSentAt < MIN_INTERVAL_MS) {
            schedule()
            return
          }
          lastSentAt = now
          socket.emit('tutor:whiteboard:update', {
            roomId,
            board: { pages: tutorBoardPages, pageIndex: tutorBoardPageIndex, updatedAt: now },
          })
        }, DEBOUNCE_MS)
      }

      schedule()
      return () => {
        cancelled = true
        if (timeout) clearTimeout(timeout)
      }
    }, [tutorBoardPages, tutorBoardPageIndex, insightsProps?.socket, insightsProps?.sessionId])

    // On join, request the latest snapshot to avoid waiting for next checkpoint.
    useEffect(() => {
      if (!insightsProps?.socket || !insightsProps?.sessionId) return
      insightsProps.socket.emit('whiteboard:state:request', {
        roomId: insightsProps.sessionId,
        target: 'tutorBoard',
      })
    }, [insightsProps?.socket, insightsProps?.sessionId])
    const designatedFolder = useMemo(() => {
      // Search published courses AND drafts — a course still in draft holds the
      // category chosen at creation, and the Board/Subject must resolve from it.
      const allCourses = [
        ...((insightsProps as any)?.courses ?? []),
        ...((insightsProps as any)?.draftCourses ?? []),
      ]
      const liveCourse = allCourses.find((c: any) => c.id === courseId)
      if (liveCourse && (liveCourse as any).categories?.length > 0) {
        return (liveCourse as any).categories[0]
      }
      return courseName?.trim() || 'Uncategorized'
    }, [
      (insightsProps as any)?.courses,
      (insightsProps as any)?.draftCourses,
      courseId,
      courseName,
    ])

    // Auto-select the designated folder when course changes so users immediately see their relevant assets
    useEffect(() => {
      setAssetViewFolder(designatedFolder !== 'Uncategorized' ? designatedFolder : 'All')
    }, [courseId, designatedFolder])

    // Board & Subject for the PCI Guided form (Model A: the course category is
    // the shared source of truth). `courseCategoryOverride` reflects a change the
    // tutor makes here immediately, before the `courses` prop refetches; the
    // change is also persisted back to the course so Course details picks it up.
    const liveCourseCategories = useMemo(() => {
      const allCourses = [
        ...((insightsProps as any)?.courses ?? []),
        ...((insightsProps as any)?.draftCourses ?? []),
      ]
      const lc = allCourses.find((c: any) => c.id === courseId)
      return Array.isArray(lc?.categories) ? (lc.categories as string[]) : []
    }, [(insightsProps as any)?.courses, (insightsProps as any)?.draftCourses, courseId])
    const [courseCategoryOverride, setCourseCategoryOverride] = useState<string | null>(null)
    const [pciBoardOverride, setPciBoardOverride] = useState<string | null>(null)
    const pciCategory =
      courseCategoryOverride ?? (designatedFolder !== 'Uncategorized' ? designatedFolder : '')
    const pciCategoryOptions = useMemo(() => getAllCourseCategoryOptions(), [])
    // `pciBoard` (the exam Board — AP, IB, SAT…) is derived further down, once the
    // loaded assessment document is available, so it can be auto-detected from the
    // paper itself rather than the course folder. Board applies to assessments only.

    const [assetFoldersList, setAssetFoldersList] = useState<string[]>(() => {
      if (typeof window !== 'undefined') {
        try {
          const saved = localStorage.getItem('tutor-asset-folders')
          return saved ? JSON.parse(saved) : []
        } catch {
          return []
        }
      }
      return []
    })

    const [newFolderName, setNewFolderName] = useState('')
    const [isCreatingFolder, setIsCreatingFolder] = useState(false)
    const [editingFolder, setEditingFolder] = useState<string | null>(null)
    const [editFolderName, setEditFolderName] = useState('')

    // Compute the full list of folders combining custom folders and published course categories
    const computedAssetFolders = useMemo(() => {
      const folders = new Set<string>(assetFoldersList)

      // Add custom folders that assets might already be in
      courseAssets.forEach(a => {
        if (a.folder) folders.add(a.folder)
      })

      // Add designated folder if not already present
      if (designatedFolder !== 'Uncategorized') folders.add(designatedFolder)

      // Add categories from published courses
      if (Array.isArray((insightsProps as any)?.courses)) {
        ;(insightsProps as any).courses.forEach((c: any) => {
          if (c.isPublished && Array.isArray(c.categories)) {
            c.categories.forEach((cat: any) => folders.add(cat))
          }
        })
      }

      return ['All', ...Array.from(folders).sort()]
    }, [courseAssets, assetFoldersList, (insightsProps as any)?.courses, designatedFolder])
    const [loadAsStep, setLoadAsStep] = useState<'main' | 'task-options' | 'assessment-options'>(
      'main'
    )
    const [loadTaskMode, setLoadTaskMode] = useState<'single' | 'multi'>('single')
    const [leftPanelHiddenInternal, setLeftPanelHiddenInternal] = useState(false)
    const leftPanelHidden = leftPanelHiddenProp ?? leftPanelHiddenInternal
    const setLeftPanelHidden = useCallback(
      (value: boolean) => {
        if (onLeftPanelHiddenChange) {
          onLeftPanelHiddenChange(value)
        } else {
          setLeftPanelHiddenInternal(value)
        }
      },
      [onLeftPanelHiddenChange]
    )
    const [rightPanelHidden, setRightPanelHidden] = useState(false)
    const [rightPanelWidth] = useState(400)
    const [leftPanelWidth, setLeftPanelWidth] = useState(400)
    const [viewportWidth, setViewportWidth] = useState(1920)
    // Disable width transition on initial mount to prevent expanding animation
    const [panelsMounted, setPanelsMounted] = useState(false)
    useEffect(() => {
      // Small delay to ensure initial render is complete before enabling transitions
      const timer = setTimeout(() => setPanelsMounted(true), 50)
      return () => clearTimeout(timer)
    }, [])
    // Peek animation state for side panel toggles
    const [isLeftPeeking, setIsLeftPeeking] = useState(false)
    const [isRightPeeking, setIsRightPeeking] = useState(false)
    useEffect(() => {
      const interval = setInterval(() => {
        setIsLeftPeeking(true)
        setIsRightPeeking(true)
        setTimeout(() => {
          setIsLeftPeeking(false)
          setIsRightPeeking(false)
        }, 600)
      }, 8000)
      return () => clearInterval(interval)
    }, [])

    useEffect(() => {
      const handleResize = () => setViewportWidth(window.innerWidth)
      if (typeof window !== 'undefined') {
        setViewportWidth(window.innerWidth)
        window.addEventListener('resize', handleResize)
        return () => window.removeEventListener('resize', handleResize)
      }
    }, [])

    // The builder is rendered inside the inset dashboard area (a fixed sidebar +
    // margins take ~272px), NOT the full window — so sizing the panels from
    // window.innerWidth overshot the real container by ~270px and pushed the
    // right panel off the edge (clipped by the ancestor overflow-hidden). Measure
    // the actual layout row instead so the three fixed-width panels tile exactly,
    // in every host (dashboard, live/insights) and nav state.
    const layoutRowRef = useRef<HTMLDivElement | null>(null)
    const [layoutRowWidth, setLayoutRowWidth] = useState(0)
    useEffect(() => {
      const el = layoutRowRef.current
      if (!el || typeof ResizeObserver === 'undefined') return
      const update = () => setLayoutRowWidth(el.clientWidth)
      update()
      const ro = new ResizeObserver(update)
      ro.observe(el)
      return () => ro.disconnect()
    }, [])

    // clientWidth includes the row's own horizontal padding (pl-[17px] pr-4 = 33px).
    // Fall back to the window measure only until the observer takes its first
    // reading (avoids a 1-frame flash of a negative width during hydration).
    const availableRowWidth = (layoutRowWidth > 0 ? layoutRowWidth : viewportWidth) - 33
    // A hidden side panel collapses to a peek pill and reclaims its width for the
    // center column. The panel's own outer width below uses the same effective
    // value so the flex row stays exact; both animate via a width transition.
    const effLeftPanelWidth = leftPanelHidden ? 0 : leftPanelWidth
    const effRightPanelWidth = rightPanelHidden ? 0 : rightPanelWidth
    const centerColWidth = Math.max(
      320,
      availableRowWidth - effLeftPanelWidth - 24 - effRightPanelWidth - 24
    )

    const [leftPanelResizing, setLeftPanelResizing] = useState(false)
    const leftPanelRef = useRef<HTMLDivElement>(null)
    const [assetsOpen, setAssetsOpen] = useState(() => {
      if (typeof window === 'undefined') return true
      return window.localStorage.getItem('tutor-course-builder-assets-expanded') !== 'false'
    })
    useEffect(() => {
      if (typeof window === 'undefined') return
      window.localStorage.setItem('tutor-course-builder-assets-expanded', String(assetsOpen))
    }, [assetsOpen])
    const [mediaOpen, setMediaOpen] = useState(true)
    const [docsOpen, setDocsOpen] = useState(true)
    const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set())
    const [collapsedTaskExtensions, setCollapsedTaskExtensions] = useState<Set<string>>(new Set())

    const nodeRefs = useRef<Record<string, HTMLElement | null>>({})
    const prevExpandedNodesRef = useRef<Set<string>>(new Set())
    useEffect(() => {
      expandedCourseBuilderNodes.forEach(id => {
        if (!prevExpandedNodesRef.current.has(id)) {
          const el = nodeRefs.current[id]
          if (el) scrollElementIntoView(el, { margin: 16, block: 'start' })
        }
      })
      prevExpandedNodesRef.current = new Set(expandedCourseBuilderNodes)
    }, [expandedCourseBuilderNodes])

    const sectionRefs = useRef<Record<string, HTMLElement | null>>({})
    const prevCollapsedSectionsRef = useRef<Set<string>>(new Set())
    useEffect(() => {
      prevCollapsedSectionsRef.current.forEach(key => {
        if (!collapsedSections.has(key)) {
          const el = sectionRefs.current[key]
          if (el) scrollElementIntoView(el, { margin: 16 })
        }
      })
      prevCollapsedSectionsRef.current = new Set(collapsedSections)
    }, [collapsedSections])

    const extensionRefs = useRef<Record<string, HTMLElement | null>>({})
    const prevCollapsedExtensionsRef = useRef<Set<string>>(new Set())
    useEffect(() => {
      prevCollapsedExtensionsRef.current.forEach(id => {
        if (!collapsedTaskExtensions.has(id)) {
          const el = extensionRefs.current[id]
          if (el) scrollElementIntoView(el, { margin: 16 })
        }
      })
      prevCollapsedExtensionsRef.current = new Set(collapsedTaskExtensions)
    }, [collapsedTaskExtensions])

    const objectUrlsRef = useRef<string[]>([])

    // State for lesson selection dialog
    const [lessonSelectDialog, setLessonSelectDialog] = useState<{
      isOpen: boolean
      type: 'task' | 'assessment' | null
      title: string
    }>({ isOpen: false, type: null, title: '' })

    // Loading a document from its own kebab menu asks which lesson to load into
    // (existing or new) before the "Load as…" modal, instead of forcing Lesson 1.
    const [assetLessonPickerOpen, setAssetLessonPickerOpen] = useState(false)
    const [assetLoadTarget, setAssetLoadTarget] = useState<{
      nodeId: string
      lessonId: string
    } | null>(null)

    // State for editable PCI tabs
    const [testPciTabs, setTestPciTabs] = useState(() =>
      insightsProps
        ? [
            { id: 'classroom', label: 'Classroom' },
            { id: 'student1', label: 'Whiteboards' },
          ]
        : [
            { id: 'classroom', label: 'Classroom' },
            { id: 'student1', label: 'Test Student 1' },
            { id: 'student2', label: 'Test Student 2' },
          ]
    )

    const [editingTabId, setEditingTabId] = useState<string | null>(null)
    const [renamingItemId, setRenamingItemId] = useState<string | null>(null)

    // Builder state for Task and Assessment
    // Task content is always preserved. Extensions have their own content.
    // The PCI (marking policy) is shared: it always lives on the base task and is
    // inherited by every extension. Only content changes when an extension is active.

    const initialTaskBuilderState = {
      title: '',
      taskContent: '', // Base task content (never overwritten by extensions)
      taskPci: '', // Base task PCI (never overwritten by extensions)
      details: '',
      // Extensions have their own content stored separately
      extensions: [],
      activeExtensionId: null, // null = viewing task, string = viewing extension
      linkPreviews: [],
      audioTrack: null,
    } as const

    const [taskBuilder, setTaskBuilder] = useState<{
      title: string
      taskContent: string
      taskPci: string
      details: string
      /** Optional HH:MM time limit shown to students when deployed. */
      timeLimit?: string
      /** Append-only PCI approval audit log (TASK-18). */
      pciHistory?: import('@/lib/assessment/pci').PciAuditRecord[]
      /** Full persisted PCI assistant conversation for the base task (TASK-18+). */
      pciThread?: PciThread
      /** Current approved structured PCI spec (TASK-6). */
      pciSpec?: import('@/lib/assessment/pci-spec').PciSpec
      sourceDocument?: {
        fileName: string
        fileUrl: string
        fileKey?: string
        mimeType: string
        uploadedAt: string
        extractedText?: string
        generatedFromText?: boolean
        snapshotVersion?: number
      }
      extensions: {
        id: string
        name: string
        description?: string
        content: string
        pci: string
        sourceDocument?: any
        /** Optional audio track played alongside this extension slide. */
        audioTrack?: AudioTrack | null
        /** Full persisted PCI assistant conversation for this extension. */
        pciThread?: PciThread
      }[]
      activeExtensionId: string | null
      linkPreviews: LinkPreviewItem[]
      /** Optional audio track played alongside the task slide. */
      audioTrack?: AudioTrack | null
    }>(initialTaskBuilderState as any)

    const initialAssessmentBuilderState = {
      title: '',
      taskContent: '',
      taskPci: '',
      details: '',
      extensions: [],
      activeExtensionId: null,
      pages: [''],
      activePageIndex: 0,
      linkPreviews: [],
    } as const

    const [assessmentBuilder, setAssessmentBuilder] = useState<{
      title: string
      taskContent: string
      taskPci: string
      /** Optional HH:MM time limit shown to students when deployed. */
      timeLimit?: string
      // Current approved structured PCI spec (TASK-6) — persisted at deploy to
      // BuilderTask.pciSpec, mirroring tasks, so the grader gets it too.
      pciSpec?: import('@/lib/assessment/pci-spec').PciSpec
      /** Append-only PCI approval audit log (TASK-18). */
      pciHistory?: import('@/lib/assessment/pci').PciAuditRecord[]
      /** Full persisted PCI assistant conversation for the assessment (TASK-18+). */
      pciThread?: PciThread
      details: string
      sourceDocument?: {
        fileName: string
        fileUrl: string
        fileKey?: string
        mimeType: string
        uploadedAt: string
        extractedText?: string
        generatedFromText?: boolean
        snapshotVersion?: number
      }
      extensions: {
        id: string
        name: string
        description?: string
        content: string
        pci: string
        sourceDocument?: any
      }[]
      activeExtensionId: string | null
      /** Multi-page slide content. `taskContent` is kept as the concatenation of all pages for backward compatibility. */
      pages: string[]
      activePageIndex: number
      /** Examining body detected from the assessment source (no DMI versioning). */
      dmiExamBody?: string
      /** Subject detected from the assessment source (no DMI versioning). */
      dmiSubject?: string
      linkPreviews: LinkPreviewItem[]
    }>(initialAssessmentBuilderState as any)

    // Keep the legacy `taskContent` field in sync with the multi-page slide array
    // so existing consumers (save, preview, DMI generation, AI assist) continue to
    // see the full assessment text without being rewritten.
    useEffect(() => {
      setAssessmentBuilder(prev => {
        const joined = prev.pages.join('\n\n---PAGE BREAK---\n\n')
        if (prev.taskContent === joined) return prev
        return { ...prev, taskContent: joined }
      })
    }, [assessmentBuilder.pages])

    // after its deps such as autoCreateTask are defined). The loaders and the
    // blank-slate reset need its dispatchers before that point, so bridge them
    // through refs that are pointed at the hook once it's created.
    const loadPciMessagesRef = useRef<(target: PciTarget, messages: PciMessage[]) => void>(() => {})
    const resetPciRef = useRef<() => void>(() => {})
    const taskPciScrollRef = useRef<HTMLDivElement>(null)

    // Whether the "Current PCI" box is in edit mode (tutor typing the policy
    // directly instead of via the assistant chat).
    const [editingCurrentPci, setEditingCurrentPci] = useState(false)
    // Which source's guided PCI questionnaire is open ('task' | 'assessment' | null).
    const [pciFormSource, setPciFormSource] = useState<'task' | 'assessment' | null>(null)
    // Directly set the saved PCI (the marking policy used by grading) for the
    // active context. For tasks, the policy is always stored on the base task so
    // the base task and every extension share one PCI. Assessments keep their own.
    // Mirrors where applyTaskPciDraft / applyAssessmentPciDraft write.
    const setCurrentPci = (
      source: 'task' | 'assessment',
      text: string,
      audit?: import('@/lib/assessment/pci').PciAuditRecord
    ) => {
      if (source === 'task') {
        setTaskBuilder(prev => {
          const base = { ...prev, taskPci: text }
          // TASK-18: record the approval (transcript + approved text) on a real
          // "Apply to PCI" — not on a manual edit/clear (which pass no audit).
          // TASK-6: `pciSpec` holds the current approved structured spec.
          return audit
            ? { ...base, pciHistory: [...(prev.pciHistory ?? []), audit], pciSpec: audit.spec }
            : base
        })
      } else {
        // TASK-18: assessments get the same audit log + structured spec parity as tasks.
        setAssessmentBuilder(prev => {
          const base = { ...prev, taskPci: text }
          return audit
            ? { ...base, pciHistory: [...(prev.pciHistory ?? []), audit], pciSpec: audit.spec }
            : base
        })
      }
    }

    const handlePciThreadChange = useCallback((target: PciTarget, thread: PciThread) => {
      if (target.kind === 'task') {
        setTaskBuilder(prev => ({ ...prev, pciThread: thread }))
      } else if (target.kind === 'taskExtension' && target.id) {
        setTaskBuilder(prev => ({
          ...prev,
          extensions: prev.extensions.map(ext =>
            ext.id === target.id ? { ...ext, pciThread: thread } : ext
          ),
        }))
      } else if (target.kind === 'assessment' && target.id) {
        setAssessmentBuilder(prev => ({ ...prev, pciThread: thread }))
      }
    }, [])

    // AI Assist Agent state - separate for task and assessment
    const [aiAssistOpen, setAiAssistOpen] = useState(false)
    const [aiAssistContext, setAiAssistContext] = useState<'task' | 'assessment'>('task')
    const [taskAiMessages, setTaskAiMessages] = useState<
      { role: 'user' | 'assistant'; content: string }[]
    >([])
    const [assessmentAiMessages, setAssessmentAiMessages] = useState<
      { role: 'user' | 'assistant'; content: string }[]
    >([])

    // Uploaded files tracking
    const [taskUploadedFiles, setTaskUploadedFiles] = useState<{ id: string; name: string }[]>([])
    const [assessmentUploadedFiles, setAssessmentUploadedFiles] = useState<
      { id: string; name: string }[]
    >([])
    const [taskSourceDocument, setTaskSourceDocument] = useState<
      ImportedLearningResource | undefined
    >(undefined)
    const [assessmentSourceDocument, setAssessmentSourceDocument] = useState<
      ImportedLearningResource | undefined
    >(undefined)
    // When a DMI is generated from *study material* the tutor's upload stays
    // visible in the builder, but must NOT be deployed to students (they get the
    // generated questions as Classroom content instead). This flag records that
    // "reference-only" state without wiping the document — wiping it previously
    // produced a "No document selected" preview for study material, and for any
    // question paper misclassified as study material (e.g. a large SAT paper
    // whose server-side text extraction fell back to images).
    const [assessmentSourceReferenceOnly, setAssessmentSourceReferenceOnly] = useState(false)

    // Test PCI state
    const [testPciInputs, setTestPciInputs] = useState<Record<string, string>>({
      classroom: '',
      student1: '',
      student2: '',
    })
    const [testPciViewMode, setTestPciViewMode] = useState<string>('pdf')
    const [testPciContent, setTestPciContent] = useState<Record<string, string>>({
      classroom: '',
      student1: '',
      student2: '',
    })
    // AI scoring results for Test PCI
    const [testPciScores, setTestPciScores] = useState<
      Record<string, { score: number; feedback: string }[]>
    >({
      classroom: [],
      student1: [],
      student2: [],
    })
    const [testPciLoading, setTestPciLoading] = useState(false)
    const [testPciActiveTab, setTestPciActiveTab] = useState('classroom')
    // Which question the sample answer is being graded against. '' = grade
    // against the whole scheme (policy test across all questions).
    const [testPciQuestionId, setTestPciQuestionId] = useState<string>('')
    const [isMirroringToStudents, setIsMirroringToStudents] = useState(true)

    // Course sync mode: auto | manual | ask (from localStorage)
    const [syncMode, setSyncMode] = useState<'auto' | 'manual' | 'ask'>('auto')
    const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState(false)
    const [askToastShown, setAskToastShown] = useState(false)
    const syncDebounceRef = useRef<NodeJS.Timeout | null>(null)

    // Load sync mode from localStorage on mount
    useEffect(() => {
      try {
        const raw = localStorage.getItem('tutor-sync-mode')
        if (raw && ['auto', 'manual', 'ask'].includes(raw)) {
          setSyncMode(raw as 'auto' | 'manual' | 'ask')
        }
      } catch {
        // ignore
      }
    }, [])

    const openVideoOverlay = useVideoOverlayStore(s => s.openOverlay)
    // Students whose whiteboards the tutor is currently viewing (multi-view grid).
    const [monitorSelectedStudents, setMonitorSelectedStudents] = useState<
      { id: string; name: string }[]
    >([])
    const toggleMonitorStudent = useCallback((id: string, name: string) => {
      setMonitorSelectedStudents(prev =>
        prev.some(s => s.id === id) ? prev.filter(s => s.id !== id) : [...prev, { id, name }]
      )
    }, [])
    const addMonitorStudent = useCallback((id: string, name: string) => {
      setMonitorSelectedStudents(prev =>
        prev.some(s => s.id === id) ? prev : [...prev, { id, name }]
      )
    }, [])
    const removeMonitorStudent = useCallback((id: string) => {
      setMonitorSelectedStudents(prev => prev.filter(s => s.id !== id))
    }, [])
    const [liveRightPanelTab, setLiveRightPanelTab] = useState<'analytics' | 'insights'>('insights')
    // When entering Live mode, default the Desk to Insights > Lessons.
    useEffect(() => {
      if (mainTab === 'live' && liveRightPanelTab === 'analytics') {
        setLiveRightPanelTab('insights')
      }
    }, [mainTab, liveRightPanelTab])

    const [testPciSource, setTestPciSource] = useState<'task' | 'assessment'>('task')
    // Persists each Test-tab task-chat preview (keyed by task/extension + student
    // tab) across the remounts that happen when switching Test students, so the
    // conversation isn't lost. A ref: writing it must not trigger a re-render.
    // Also backed by localStorage so test data survives mode switches (Test to Build).
    const testTaskChatStore = useRef<Record<string, TestTaskChatState>>(
      (() => {
        try {
          const saved = localStorage.getItem('tutor-test-chat-store-v1')
          return saved ? JSON.parse(saved) : {}
        } catch {
          return {}
        }
      })()
    )
    // Shared state for the Classroom tab — aggregates messages from all student tabs
    // plus tutor messages sent from the classroom view. Keyed by extension id.
    // Must be useState (not ref) so changes trigger re-renders of the Classroom tab.
    // Also backed by localStorage for durability across mode switches.
    const [classroomMessages, setClassroomMessages] = useState<Record<string, TestTaskChatMsg[]>>(
      () => {
        try {
          const saved = localStorage.getItem('tutor-classroom-messages-v1')
          return saved ? JSON.parse(saved) : {}
        } catch {
          return {}
        }
      }
    )
    // Persist classroomMessages to localStorage whenever it changes
    useEffect(() => {
      try {
        localStorage.setItem('tutor-classroom-messages-v1', JSON.stringify(classroomMessages))
      } catch {
        // ignore
      }
    }, [classroomMessages])

    // Shared state for the LIVE classroom chat stream. Keyed by live task id.
    const [liveClassroomMessages, setLiveClassroomMessages] = useState<
      Record<string, TestTaskChatMsg[]>
    >({})

    // Tracks which live tasks have already received the auto-seeded "Session ready."
    // greeting so StrictMode / dependency changes do not append duplicates.
    const liveGreetingSeededRef = useRef<Set<string>>(new Set())

    // Fast lookup for items already deployed to the connected live session.
    const deployedTaskIds = useMemo(
      () => new Set((insightsProps?.liveTasks ?? []).map((t: any) => t.id)),
      [insightsProps?.liveTasks]
    )

    // Tutor chat input for the live classroom tab (mirrors the student live session).
    const [liveClassroomChatInput, setLiveClassroomChatInput] = useState('')
    const sendLiveClassroomChat = () => {
      const text = liveClassroomChatInput.trim()
      if (!text || !insightsProps?.socket || !insightsProps?.sessionId) return
      insightsProps.socket.emit('chat_message', { text })
      setLiveClassroomChatInput('')
    }

    // Render the live classroom tutor chat input row (shown only on the Classroom tab
    // when a live session is connected). Mirrors the student TaskChatPanel design:
    // textarea nested in the viewport with an external blue send button.
    const renderLiveClassroomChatInput = () => {
      return (
        <div className="border-t border-gray-100 p-2">
          <div className="flex items-end gap-2">
            <textarea
              value={liveClassroomChatInput}
              onChange={e => setLiveClassroomChatInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  sendLiveClassroomChat()
                }
              }}
              disabled={false}
              rows={1}
              className={cn(
                'text-foreground max-h-28 min-h-[44px] flex-1 resize-none rounded-xl border bg-white px-3 py-2.5 text-sm focus:outline-none',
                mainTab === 'live' && !isTestMode
                  ? 'border-role-student focus:ring-role-student focus:ring-1'
                  : 'border-[#8B5CF6]'
              )}
            />
            <button
              type="button"
              onClick={sendLiveClassroomChat}
              disabled={!liveClassroomChatInput.trim()}
              title="Send"
              className="bg-primary-500 hover:bg-primary-600 grid h-10 w-10 shrink-0 place-items-center rounded-lg text-white transition-colors disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
        </div>
      )
    }

    // Append a tutor-facing SAI message to the live classroom chat stream.
    const appendLiveClassroomAiMessage = (taskId: string, content: string, name = 'SAI') => {
      setLiveClassroomMessages(prev => ({
        ...prev,
        [taskId]: [
          ...(prev[taskId] ?? []),
          { role: 'ai' as const, name, content, timestamp: Date.now() },
        ],
      }))
    }

    // Accumulator for test-student answers per extension, used to build a class-level
    // SAI summary when a student clicks "Task Complete".
    const classroomStudentAnswers = useRef<
      Record<string, Array<{ studentName: string; answers: string[] }>>
    >({})

    // Current extension key for the Test/Classroom chat preview.
    const getCurrentExtKey = () => {
      const previewExt = taskBuilder.activeExtensionId
        ? taskBuilder.extensions.find(e => e.id === taskBuilder.activeExtensionId)
        : null
      return previewExt ? previewExt.id : 'base'
    }

    // Append a tutor-facing SAI message to the classroom chat stream.
    const appendClassroomAiMessage = (content: string, name = 'SAI') => {
      const key = getCurrentExtKey()
      setClassroomMessages(prev => ({
        ...prev,
        [key]: [
          ...(prev[key] ?? []),
          { role: 'ai' as const, name, content, timestamp: Date.now() },
        ],
      }))
    }

    // Emit student-interaction events that the tutor-facing classroom AI may use to
    // generate automated reports. On 'task-complete' we ask the Session AI to summarize
    // the class's responses; individual per-student feedback is not shown in the
    // classroom stream (that is handled privately in each student tab).
    const emitClassroomAiEvent = async (
      eventType: 'student-answer' | 'student-ask' | 'task-complete',
      payload: Record<string, unknown>
    ) => {
      const key = (payload.extensionId as string) || getCurrentExtKey()
      const studentName = (payload.studentName as string) || 'Student'
      const ext = taskBuilder.activeExtensionId
        ? taskBuilder.extensions.find(e => e.id === taskBuilder.activeExtensionId)
        : null

      if (eventType === 'student-answer') {
        const answer = payload.answer as string
        if (!answer) return
        const bucket = classroomStudentAnswers.current[key] ?? []
        const idx = bucket.findIndex(s => s.studentName === studentName)
        if (idx >= 0) {
          bucket[idx].answers.push(answer)
        } else {
          bucket.push({ studentName, answers: [answer] })
        }
        classroomStudentAnswers.current[key] = bucket
        return
      }

      if (eventType === 'task-complete') {
        const answers = Array.isArray(payload.answers) ? (payload.answers as string[]) : []
        if (answers.length === 0) return
        const bucket = classroomStudentAnswers.current[key] ?? []
        const idx = bucket.findIndex(s => s.studentName === studentName)
        if (idx >= 0) {
          bucket[idx].answers = answers
        } else {
          bucket.push({ studentName, answers })
        }
        classroomStudentAnswers.current[key] = bucket

        const totalStudents = testPciTabs.filter(t => t.id.startsWith('student')).length || 2
        const { message: summaryRequest, context: summaryContext } = buildClassroomSummaryRequest(
          bucket,
          {
            taskId: loadedTaskId || undefined,
            taskName: ext ? ext.name : taskBuilder.title,
            courseName,
            taskContent: ext ? ext.content : taskBuilder.taskContent,
            taskPci: taskBuilder.taskPci,
            taskPciSpec: taskBuilder.pciSpec,
            extensionName: ext?.name ?? null,
            enrolledStudents: totalStudents,
            currentDate: new Date().toLocaleDateString(),
            sessionNumber: 1,
            attendance: totalStudents > 0 ? '100%' : '0%',
          }
        )

        try {
          const res = await fetchWithCsrf('/api/ai/session-tutor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: summaryRequest,
              context: summaryContext,
              history: [],
            }),
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data?.error || 'Failed to summarize')
          appendClassroomAiMessage(data.response || 'Students submitted their answers.', 'SAI')
        } catch (e) {
          console.warn('[emitClassroomAiEvent] summary failed:', e)
          appendClassroomAiMessage(
            `${bucket.length} student(s) submitted ${bucket.reduce((n, s) => n + s.answers.length, 0)} answer(s).`,
            'SAI'
          )
        }
      }
    }

    // Generate the session AI's initial summary whenever a task is loaded into Test mode.
    useEffect(() => {
      if (mainTab !== 'test-pci' || testPciSource !== 'task') return
      const key = getCurrentExtKey()
      if (
        classroomMessages[key]?.some(m => m.role === 'ai' && m.content.startsWith('Session ready.'))
      )
        return
      const summary = [
        'Session ready.',
        '',
        `Course: ${courseName?.trim() || 'Test Course'}`,
        'Enrolled Students: 2',
        `Date: ${new Date().toLocaleDateString()}`,
        'Session Number: 1',
        'Attendance: 100%',
      ].join('\n')
      appendClassroomAiMessage(summary, 'SAI')
    }, [
      mainTab,
      testPciSource,
      taskBuilder.activeExtensionId,
      taskBuilder.extensions,
      taskBuilder.title,
      courseName,
      classroomMessages,
    ])

    // Test-tab-only DEBUG control: grade against all available bases (default) or
    // isolate one (PCI / rubric / model answer) to see its effect alone. Never
    // affects student/production grading — only the tutor's test-grade requests.
    const [testPciBasis, setTestPciBasis] = useState<'all' | 'pci' | 'rubric' | 'model'>('all')
    // Per-question test answers + results for the assessment Test tab, so the
    // tutor tests grading by answering the DMI questions themselves (like a
    // student) instead of a separate free-text box. Keyed `${studentTab}:${itemId}`.
    const [testDmiAnswers, setTestDmiAnswers] = useState<Record<string, string>>({})
    const [testDmiResults, setTestDmiResults] = useState<
      Record<string, { loading?: boolean; score?: number | null; feedback?: string }>
    >({})
    // Deterministic live-style auto-grade preview for DMI answers.
    const [testDmiAutoResults, setTestDmiAutoResults] = useState<
      Record<string, AutoGradeResult & { loading?: boolean }>
    >({})
    // How the last-generated DMI was classified (per source). Lets the tutor
    // override a confidently-wrong call — e.g. numbered study notes read as a
    // question paper — via the "Detected as …" banner, which regenerates.
    const [dmiDocumentKind, setDmiDocumentKind] = useState<{
      task?: 'question_paper' | 'study_material'
      assessment?: 'question_paper' | 'study_material'
    }>({})
    const [alertDialog, setAlertDialog] = useState<{
      open: boolean
      title: string
      message: string
    }>({
      open: false,
      title: '',
      message: '',
    })
    const [sessionScheduledAt] = useState<string | null>(null)
    const [taskDmiItems, setTaskDmiItems] = useState<DMIQuestion[]>([])
    const [assessmentDmiItems, setAssessmentDmiItems] = useState<DMIQuestion[]>([])

    // Assessment Test-mode preview state: shared between the Test Student and
    // Assessment tabs so answers typed in either place are reflected in the other.
    const [assessmentPreviewAnswers, setAssessmentPreviewAnswers] = useState<
      Record<string, string>
    >({})
    // Chat state for the assessment Test-mode "Test Student" tab, keyed by
    // assessment id. Persisted in a ref so switching tabs does not reset the
    // simulated student classroom.
    const assessmentChatStore = useRef<Record<string, TestTaskChatState>>({})
    // Bumps whenever an injected message (e.g. auto-grade result) is added to
    // the ref, forcing the TestTaskChat to remount and pick up the new message.
    const [assessmentChatVersion, setAssessmentChatVersion] = useState(0)
    // Helper: renders just the DMI answer form and Assessment Complete button.
    // Used by the Assessment tab (no inner tab selector).
    const renderAssessmentDmiForm = ({
      showCompleteButton = false,
      showResultBanner = true,
      onComplete,
      result,
    }: {
      showCompleteButton?: boolean
      showResultBanner?: boolean
      onComplete?: () => void
      result?: {
        score: number | null
        questionResults: AutoGradeQuestionResult[] | null
        pointsEarned: number
        pointsPossible: number
      } | null
    }) => {
      const items = assessmentDmiItems
      return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-4">
            {showResultBanner && result && (
              <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
                <p className="font-semibold text-emerald-900">
                  Assessment complete
                  {result.score !== null && <span className="ml-2">— Score: {result.score}%</span>}
                </p>
                <p className="mt-0.5 text-emerald-800">
                  {result.pointsEarned}/{result.pointsPossible} marks
                  {result.questionResults &&
                    ` • ${result.questionResults.filter(r => r.correct).length} correct, ${result.questionResults.filter(r => r.needsReview).length} needs review`}
                </p>
              </div>
            )}

            {items.length === 0 ? (
              <p className="text-sm text-gray-500">
                No questions in this assessment yet. Generate the DMI to preview the student answer
                form.
              </p>
            ) : (
              <div className="mx-auto max-w-3xl space-y-4">
                {items.map((item, idx) => {
                  const qType = normalizeDmiQuestionType(item.questionType)
                  const prevSection = idx > 0 ? items[idx - 1]?.section : undefined
                  const showSection = !!item.section && item.section !== prevSection
                  return (
                    <Fragment key={item.id}>
                      {showSection && (
                        <div className="mt-1 border-b border-indigo-100 pb-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
                          {item.section}
                        </div>
                      )}
                      <div className="border-border rounded-lg border bg-white p-4 shadow-sm">
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <p className="text-foreground text-sm font-medium">
                            {/^\s*(?:question\b|\d)/i.test(item.questionText)
                              ? item.questionText
                              : `${(item.questionLabel ?? item.questionNumber) ? `${item.questionLabel ?? item.questionNumber}. ` : ''}${item.questionText}`}
                          </p>
                          <div className="flex shrink-0 items-center gap-1">
                            {typeof item.marks === 'number' && item.marks > 0 && (
                              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-600">
                                {item.marks} {item.marks === 1 ? 'mark' : 'marks'}
                              </span>
                            )}
                            {qType !== 'long' && (
                              <span className="bg-muted rounded-full px-2 py-0.5 text-[10px] font-medium text-gray-500">
                                {DMI_QUESTION_TYPE_LABELS[qType]}
                              </span>
                            )}
                          </div>
                        </div>
                        <DmiAnswerField
                          item={builderDmiToAnswerFieldItem(item)}
                          value={assessmentPreviewAnswers[item.id] ?? ''}
                          onInteract={() => {
                            // Preview only — no live session side effects.
                          }}
                          onValueChange={next =>
                            setAssessmentPreviewAnswers(prev => ({ ...prev, [item.id]: next }))
                          }
                        />
                      </div>
                    </Fragment>
                  )
                })}
              </div>
            )}
          </div>

          {showCompleteButton && (
            <div className="border-border flex items-center justify-end border-t bg-white p-3">
              <Button
                onClick={onComplete}
                disabled={items.length === 0}
                className="bg-role-student hover:bg-role-student-strong rounded-xl px-5 text-sm font-semibold text-white"
              >
                Assessment Complete
              </Button>
            </div>
          )}
        </div>
      )
    }

    // Reset preview answers/result whenever a new assessment DMI is loaded so
    // the tutor starts from a clean preview.
    const prevAssessmentDmiItemsRef = useRef<DMIQuestion[]>([])
    useEffect(() => {
      const prev = prevAssessmentDmiItemsRef.current
      const next = assessmentDmiItems
      const prevIds = prev.map(d => d.id).join(',')
      const nextIds = next.map(d => d.id).join(',')
      if (prevIds !== nextIds) {
        setAssessmentPreviewAnswers({})
        setAssessmentChatVersion(v => v + 1)
        prevAssessmentDmiItemsRef.current = next
      }
    }, [assessmentDmiItems])

    // DMI Version history (tasks only; assessments have a single DMI)
    const [taskDmiVersions, setTaskDmiVersions] = useState<DMIVersion[]>([])
    const [showDmiVersionList, setShowDmiVersionList] = useState(false)
    const [previewDmiVersion, setPreviewDmiVersion] = useState<DMIVersion | null>(null)
    // Floating "view DMI" modal available from the Classroom (live) view.
    const [showLiveDmiModal, setShowLiveDmiModal] = useState(false)
    // Floating document viewer for live assessment documents shown as chat cards.
    const [liveDocPopup, setLiveDocPopup] = useState<{
      fileName?: string | null
      fileUrl?: string | null
      fileKey?: string | null
      mimeType?: string | null
    } | null>(null)
    // Answer key hidden by default — the tutor's screen is shared with students
    // during live, so reveal answers/rubrics only on explicit toggle.
    const [showLiveDmiAnswers, setShowLiveDmiAnswers] = useState(false)
    const [dmiGenerating, setDmiGenerating] = useState(false)
    // When generate-dmi detects study material (no explicit questions), we ask
    // the tutor which question types + counts to generate before continuing.
    const [dmiSpecDialog, setDmiSpecDialog] = useState<{ type: 'task' | 'assessment' } | null>(null)
    const [dmiSpecRows, setDmiSpecRows] = useState<Array<{ type: DmiQuestionType; count: number }>>(
      []
    )
    // "Is this a question paper?" confirmation — shown when generate-dmi can't be
    // confident of the document kind (model unsure, or its call conflicts with the
    // text signals). `signal` is the code-level paper-signal strength, for a hint.
    const [dmiKindDialog, setDmiKindDialog] = useState<{
      type: 'task' | 'assessment'
      signal: 'strong' | 'weak' | 'none' | null
      isWorksheet?: boolean
    } | null>(null)
    // Content-source chooser: shown when a PDF is attached AND the text box was
    // edited away from the document's own extraction (the two sources disagree).
    const [dmiSourceDialog, setDmiSourceDialog] = useState<{
      type: 'task' | 'assessment'
    } | null>(null)
    // The tutor's content-source pick has to survive the whole DMI resolve chain
    // (source → format → kind → spec), every stage of which re-invokes
    // handleGenerateDMI. Threading it as a param alone fails: each downstream
    // dialog handler drops the arg, which re-opens the source chooser in an
    // endless loop. So we hold it in a ref and reset it only when a fresh,
    // user-initiated generate begins.
    const dmiContentSourceRef = useRef<'document' | 'text' | null>(null)
    // AbortController for the in-flight DMI generation request, so the tutor can
    // cancel a long-running or stuck generation and retry from scratch.
    const dmiAbortControllerRef = useRef<AbortController | null>(null)
    // Track which type of DMI is currently generating so cancellation can clear
    // the right draft state.
    const dmiGeneratingTypeRef = useRef<'task' | 'assessment' | null>(null)
    // Identity (fileKey/fileUrl) of an assessment document the tutor JUST
    // uploaded and for which the DMI should auto-generate. Set by the upload
    // handlers only — so opening an existing assessment (hydration) never
    // triggers a regeneration. Consumed + cleared by the auto-generate effect.
    const pendingAutoGenDmiRef = useRef<string | null>(null)
    // "Edit marks & answers" review modal — lets the tutor set per-question marks
    // and vet/approve the AI-generated answers before deploying.
    const [dmiEditor, setDmiEditor] = useState<{ source: 'task' | 'assessment' } | null>(null)
    // "Upload marking scheme": parse an uploaded scheme and fill each question's
    // answer/rubric by matching question numbers.
    // All deploys now use instant feedback; the answer-reveal dialog has been removed.
    // Tasks still derive the reveal mode from the PCI (free-text instructions or the
    // structured answerRevealPolicy) when available; everything else defaults to instant.
    // Any Deploy action routes through this. All deploys now skip the dialog and run immediately.
    const deployTaskWithDialog = useCallback(
      (payload: LiveTask) => {
        // Attach the tutor's PCI (free-text `instructions` + finalized structured
        // spec) so the server can persist it for the live tutor + grader. Looked
        // up from the source task when the caller didn't supply it. Deploy-only —
        // the server never broadcasts it to students.
        let src: Task | undefined
        let srcAssessment: Assessment | undefined
        let srcLessonId: string | undefined
        for (const mod of nodes) {
          for (const lesson of mod.lessons) {
            const found = lesson.tasks?.find(t => t.id === payload.id)
            if (found) {
              src = found
              srcLessonId = lesson.id
              break
            }
            // Also match assessments/homework so their deploys carry the lesson.
            const foundAssessment =
              lesson.assessments?.find(a => a.id === payload.id) ??
              lesson.homework?.find(h => h.id === payload.id)
            if (foundAssessment) {
              srcAssessment = foundAssessment
              srcLessonId = lesson.id
              break
            }
          }
          if (srcLessonId) break
        }

        // Content guard: do not deploy empty/unedited tasks or assessments.
        if (payload.source === 'task') {
          if (payload.isExtension) {
            const ext = (src?.extensions ?? []).find(e => e.id === payload.id)
            const item = ext
              ? {
                  title: ext.name,
                  source: 'task' as const,
                  sourceDocument: ext.sourceDocument,
                  content: ext.content,
                  description: ext.description,
                }
              : payload
            if (!hasTaskOrAssessmentContent(item)) {
              toast.error('Add content, upload a file, or edit this extension before deploying.')
              return
            }
          } else {
            const taskToCheck = src ?? payload
            const extensionItems = (src?.extensions ?? []).map(ext => ({
              title: ext.name,
              source: 'task' as const,
              sourceDocument: ext.sourceDocument,
              content: ext.content,
              description: ext.description,
            }))
            const items = [taskToCheck, ...extensionItems]
            const emptyItems = items.filter(item => !hasTaskOrAssessmentContent(item))
            if (emptyItems.length > 0) {
              toast.error(
                `Add content, upload a file, or edit ${
                  emptyItems.length === 1 ? 'this item' : `${emptyItems.length} items`
                } before deploying.`
              )
              return
            }
          }
        } else if (payload.source === 'assessment' || payload.source === 'homework') {
          const item = srcAssessment ?? payload
          if (!hasTaskOrAssessmentContent(item)) {
            toast.error('Add content, upload a file, or edit this assessment before deploying.')
            return
          }
        }

        // ASMT-12 gradability gate (assessment-only): the assessment must be
        // internally consistent and fully gradable before deploy — no duplicate
        // question numbers, every open (short/long) question has a rubric
        // pathway, and every closed (mcq/…) question has an answer key. Runs on
        // the RAW items (which still carry answers/rubrics). This blocks, e.g.,
        // deploying a configured MCQ paper before all correct options are set.
        if (payload.source === 'assessment') {
          const issues = reverifyAssessment((payload.dmiItems ?? []) as unknown as ReverifyItem[])
          if (issues.length > 0) {
            const shown = issues
              .slice(0, 3)
              .map(i => i.message)
              .join(' ')
            const more = issues.length > 3 ? ` (+${issues.length - 3} more)` : ''
            toast.error(`Cannot deploy — ${shown}${more}`)
            return
          }
        }

        // Deploy-safety: strip the answer key out of the student-facing dmiItems
        // and carry it separately as `answerKey` (server-only, for grading). Every
        // deploy path routes through here, so this is the single guarantee that
        // answers/rubrics never reach students. Block if anything still leaks.
        const runSafety = (dmiItems?: LiveTask['dmiItems'], providedKey?: LiveTask['answerKey']) =>
          buildStudentDeployPayload(
            dmiItems as unknown as RawDeployDmiItem[] | undefined,
            providedKey
          )

        const basePci =
          payload.pci ??
          (typeof src?.instructions === 'string'
            ? src.instructions
            : typeof srcAssessment?.instructions === 'string'
              ? srcAssessment.instructions
              : undefined)
        const basePciSpec = payload.pciSpec ?? src?.pciSpec ?? srcAssessment?.pciSpec
        const baseLessonId = payload.lessonId ?? srcLessonId

        // Carry the original HTML + link previews for text-generated documents so the
        // live classroom can render clickable links instead of a flattened PDF image.
        const baseHtmlContent =
          payload.htmlContent ??
          (payload.isExtension ? undefined : (src?.description ?? srcAssessment?.description))
        const baseLinkPreviews =
          payload.linkPreviews ??
          (payload.isExtension ? undefined : (src?.linkPreviews ?? srcAssessment?.linkPreviews))
        const baseGeneratedFromText =
          payload.generatedFromText ??
          (payload.isExtension
            ? undefined
            : (src?.sourceDocument?.generatedFromText ??
              srcAssessment?.sourceDocument?.generatedFromText))
        const baseTimeLimit =
          payload.timeLimit ?? src?.timeLimit ?? srcAssessment?.timeLimit ?? undefined

        // For tasks the answer-reveal mode is derived from the PCI, not chosen in
        // a dialog. Fall back to 'instant' to preserve existing behavior.
        const deriveTaskAnswerReveal = (
          pci?: string | null,
          pciSpec?: import('@/lib/assessment/pci-spec').PciSpec | null
        ): 'instant' | 'after_submit' | 'hidden' | 'student_choice' =>
          revealPolicyToDeployMode(pci ?? undefined) ??
          revealPolicyToDeployMode(pciSpec?.answerRevealPolicy ?? undefined) ??
          'instant'

        // Legacy single-extension path, or task with no extensions: deploy as a single item.
        const extensions = src?.extensions ?? []
        if (payload.source !== 'task' || payload.isExtension || extensions.length === 0) {
          const {
            dmiItems: safeDmiItems,
            answerKey,
            leaks,
          } = runSafety(payload.dmiItems, payload.answerKey)
          if (leaks.length > 0) {
            console.error('[deploy] evaluation-layer leak blocked:', leaks)
            toast.error('Answer data was present in the student view. Deploy blocked.')
            return
          }
          const enriched: LiveTask = {
            ...payload,
            dmiItems: safeDmiItems,
            answerKey,
            pci: basePci,
            pciSpec: basePciSpec,
            lessonId: baseLessonId,
            isExtension: payload.isExtension ?? false,
            htmlContent: baseHtmlContent,
            linkPreviews: baseLinkPreviews,
            generatedFromText: baseGeneratedFromText,
            timeLimit: baseTimeLimit,
          }
          // Tasks deploy immediately using the PCI-derived reveal mode.
          const deployTitle = enriched.title || src?.title || srcAssessment?.title || 'Task'
          if (payload.source === 'task') {
            insightsProps?.onDeployTask?.({
              ...enriched,
              title: deployTitle,
              answerReveal: deriveTaskAnswerReveal(basePci, basePciSpec),
            })
            return
          }
          // All non-task sources deploy immediately with instant feedback.
          insightsProps?.onDeployTask?.({
            ...enriched,
            title: deployTitle,
            answerReveal: 'instant',
          })
          return
        }

        // Base task + extensions are deployed as a linked set. The base task's PCI
        // (policy) is inherited by every extension; each extension keeps its own
        // content and document.
        const {
          dmiItems: safeDmiItems,
          answerKey,
          leaks,
        } = runSafety(payload.dmiItems, payload.answerKey)
        if (leaks.length > 0) {
          console.error('[deploy] evaluation-layer leak blocked:', leaks)
          toast.error('Answer data was present in the student view. Deploy blocked.')
          return
        }

        const taskAnswerReveal = deriveTaskAnswerReveal(basePci, basePciSpec)

        const baseTask: LiveTask = {
          ...payload,
          title: payload.title || src?.title || 'Task',
          dmiItems: safeDmiItems,
          answerKey,
          pci: basePci,
          pciSpec: basePciSpec,
          lessonId: baseLessonId,
          parentId: undefined,
          isExtension: false,
          answerReveal: taskAnswerReveal,
          htmlContent: baseHtmlContent,
          linkPreviews: baseLinkPreviews,
          generatedFromText: baseGeneratedFromText,
          timeLimit: baseTimeLimit,
        }

        const extensionTasks: LiveTask[] = extensions.map(ext => ({
          id: ext.id,
          title: ext.name,
          content: ext.content || ext.description || ext.name,
          htmlContent: ext.description,
          generatedFromText: ext.sourceDocument?.generatedFromText,
          source: 'task',
          parentId: payload.id,
          isExtension: true,
          sourceDocument: ext.sourceDocument,
          dmiItems: [],
          answerKey: [],
          polls: [],
          questions: [],
          deployedAt: Date.now(),
          pci: basePci,
          pciSpec: basePciSpec,
          lessonId: baseLessonId,
          answerReveal: taskAnswerReveal,
          timeLimit: baseTimeLimit,
        }))

        const deploySet = [baseTask, ...extensionTasks]
        deploySet.forEach(task => insightsProps?.onDeployTask?.(task))
      },
      [insightsProps, nodes]
    )

    // Active tab tracking for Enter button
    const [taskBuilderActiveTab, setTaskBuilderActiveTab] = useState<'content' | 'pci'>('content')
    const [assessmentBuilderActiveTab, setAssessmentBuilderActiveTab] = useState<'content' | 'pci'>(
      'content'
    )

    // Main builder tab (task vs assessment)
    const [mainBuilderTab, setMainBuilderTab] = useState<'task' | 'assessment'>('task')

    // NOTE: we deliberately do NOT auto-notify the parent of `mainTab` from an
    // effect. The parent (route) is the source of truth; it flows `mainTab` down
    // as a prop and we mirror it locally via the sync effect below. Every genuine
    // LOCAL change already notifies the parent directly at its action site (the
    // Tabs onValueChange and the DMI-load handler both call onMainTabChange).
    // An automatic effect that pushed local→parent raced the parent→local sync
    // one render apart and ping-ponged the tab forever (React #185 — first
    // builder↔test-pci, then test-pci↔live). Direct-notify-only breaks the race.

    // Blank-slate the builder only on the FIRST entry into the Build tab — NOT on
    // every Build click. Re-running it on each visit wiped an in-progress DMI
    // (version history + items) the moment a tutor switched to Test/Classroom and
    // back, because the DMI lives in local state and is only auto-saved once a
    // task is loaded. Resetting once preserves work across tab navigation.
    const didBlankSlateRef = useRef(false)
    const autoLoadedCourseIdRef = useRef<string | null>(null)

    // Reset blank-slate and auto-load tracking when a different course is loaded
    // so the new course gets the same first-task auto-open behavior.
    useEffect(() => {
      didBlankSlateRef.current = false
      autoLoadedCourseIdRef.current = null
    }, [courseId])

    useEffect(() => {
      if (mainTab !== 'builder') return
      if (didBlankSlateRef.current) return
      didBlankSlateRef.current = true
      setLoadedTaskId(null)
      setLoadedAssessmentId(null)
      setTaskBuilder({
        title: '',
        taskContent: '',
        taskPci: '',
        details: '',
        extensions: [],
        activeExtensionId: null,
        linkPreviews: [],
        audioTrack: null,
      })
      setAssessmentBuilder({
        title: '',
        taskContent: '',
        taskPci: '',
        details: '',
        extensions: [],
        activeExtensionId: null,
        pages: [''],
        activePageIndex: 0,
        linkPreviews: [],
      })
      setTaskBuilderActiveTab('content')
      setAssessmentBuilderActiveTab('content')
      setMainBuilderTab('task')
      setSelectedItem(null)
      setTaskSourceDocument(undefined)
      setAssessmentSourceDocument(undefined)
      setAssessmentSourceReferenceOnly(false)
      setTaskDmiItems([])
      setAssessmentDmiItems([])
      setTaskDmiVersions([])
      setShowDmiVersionList(false)
      setPreviewDmiVersion(null)
      resetPciRef.current()
      setAiAssistOpen(false)
      setTaskAiMessages([])
      setAssessmentAiMessages([])
      setTaskUploadedFiles([])
      setAssessmentUploadedFiles([])
    }, [mainTab])

    // Depend on a STABLE boolean, not the insightsProps object. The parent
    // recreates insightsProps on every render, so depending on the object made
    // this effect re-run every render and, because it setStates a fresh array,
    // it looped infinitely (React #185 "Maximum update depth exceeded" — seen
    // when loading a DMI, which switches to the test-pci tab). The body only
    // needs to know whether insights mode is active.
    const insightsActive = !!insightsProps
    useEffect(() => {
      if (!insightsActive) return
      const next =
        mainTab === 'test-pci'
          ? [
              { id: 'classroom', label: 'Classroom' },
              { id: 'student1', label: 'Test Student 1' },
              { id: 'student2', label: 'Test Student 2' },
            ]
          : mainTab === 'live'
            ? [
                { id: 'classroom', label: 'Classroom' },
                { id: 'student1', label: 'Whiteboards' },
                { id: 'student-monitor', label: 'Monitor' },
                { id: 'insights', label: 'Insights' },
              ]
            : null
      if (!next) return
      // Bail if the tab set is unchanged so we never setState a fresh array on
      // every run (the other half of the loop).
      setTestPciTabs(prev =>
        prev.length === next.length &&
        prev.every((t, i) => t.id === next[i].id && t.label === next[i].label)
          ? prev
          : next
      )
    }, [insightsActive, mainTab])

    const visibleTestPciTabs = useMemo(() => {
      const tabs =
        mainTab === 'live' ? testPciTabs.filter(tab => tab.id !== 'insights') : testPciTabs
      if (mainTab === 'test-pci' && testPciSource === 'assessment') {
        return tabs.map(t => {
          if (t.id === 'classroom') return { ...t, label: 'Test Student' }
          if (t.id === 'student1') return { ...t, label: 'Assessment' }
          if (t.id === 'student2') return { ...t, label: 'Editor' }
          return t
        })
      }
      return tabs
    }, [mainTab, testPciSource, testPciTabs])

    useEffect(() => {
      if (mainTab !== 'live') return
      if (testPciActiveTab === 'insights') {
        setTestPciActiveTab('classroom')
      }
    }, [mainTab, testPciActiveTab])

    // Live session context
    const [sessionContext, setSessionContext] = useState<{
      topic: string | null
      objectives: string[] | null
      category: string | null
      nationality: string | null
      languageOfInstruction: string | null
      roomUrl: string | null
      token: string | null
      // 1-on-1 (<=2 seats): both sides transmit, so the tutor's video renders the
      // other participant's camera (see DailyVideoFrame twoWay).
      twoWay: boolean
    } | null>(null)
    // Student roster is maintained upstream in insights/page.tsx (socket handlers)
    // and passed via insightsProps.students so it survives remounts.
    const activeSession = insightsProps?.sessionId
      ? insightsProps.sessions?.find(s => s.id === insightsProps.sessionId)
      : null
    const isSessionActive = activeSession?.status === 'active'

    // Load tutor's default mirroring preferences from localStorage
    useEffect(() => {
      if (!isSessionActive) return
      try {
        const raw = localStorage.getItem('tutor-mirror-preferences')
        if (raw) {
          const parsed = JSON.parse(raw)
          if (parsed.defaultMirrorClass) {
            setIsMirroringToStudents(true)
            setTestPciActiveTab('classroom')
          } else if (parsed.defaultMirrorBoard) {
            setIsMirroringToStudents(true)
            setTestPciActiveTab('student1')
          }
        }
      } catch {
        // ignore
      }
    }, [isSessionActive])

    const [importTypeModalData, setImportTypeModalData] = useState<{
      target: { nodeId: string; lessonId: string }
      items: { questionText: string; pciText: string }[]
    } | null>(null)

    // PPT Upload Option Dialog state
    const [pptUploadDialog, setPptUploadDialog] = useState<{
      isOpen: boolean
      file: File | null
      target: 'task' | 'assessment' | null
    }>({ isOpen: false, file: null, target: null })

    // Track currently loaded item for saving back
    const [loadedTaskId, setLoadedTaskId] = useState<string | null>(null)
    const [loadedAssessmentId, setLoadedAssessmentId] = useState<string | null>(null)

    const handleAssessmentComplete = useCallback(async () => {
      const items = assessmentDmiItems
      if (items.length === 0) return
      try {
        const res = await fetchWithCsrf('/api/tutor/auto-grade-preview', {
          method: 'POST',
          body: JSON.stringify({
            items: items.map(item => ({
              id: item.id,
              answer: item.answer,
              acceptableVariants: item.acceptableVariants,
              questionText: item.questionText,
              marks: item.marks,
            })),
            answers: assessmentPreviewAnswers,
          }),
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: 'Grading failed' }))
          throw new Error(err.error || `Grading failed (${res.status})`)
        }
        const result = (await res.json()) as AutoGradeResult
        // Inject a tutor/AI result summary into the Test Student chat.
        const assessmentKey = loadedAssessmentId || 'preview'
        const assessmentChatPreviewKey = `${assessmentKey}:classroom`
        const resultLines: string[] = []
        resultLines.push(
          result.score !== null
            ? `Assessment complete — ${result.pointsEarned}/${result.pointsPossible} marks (${result.score}%).`
            : `Assessment complete — ${result.pointsEarned}/${result.pointsPossible} marks.`
        )
        if (result.questionResults) {
          const correct = result.questionResults.filter(r => r.correct).length
          const needsReview = result.questionResults.filter(r => r.needsReview).length
          const incorrect = result.questionResults.length - correct - needsReview
          resultLines.push(
            `${correct} correct, ${incorrect} incorrect, ${needsReview} needs review.`
          )
        }
        const resultMsg: TestTaskChatMsg = {
          role: 'ai',
          content: resultLines.join(' '),
          timestamp: Date.now(),
        }
        const existing = assessmentChatStore.current[assessmentChatPreviewKey] ?? {
          messages: [],
          draft: '',
          completed: false,
        }
        assessmentChatStore.current[assessmentChatPreviewKey] = {
          ...existing,
          messages: [...existing.messages, resultMsg],
        }
        try {
          localStorage.setItem(
            'tutor-test-chat-store-v1',
            JSON.stringify(assessmentChatStore.current)
          )
        } catch {
          // ignore
        }
        setAssessmentChatVersion(v => v + 1)
      } catch (err) {
        console.error('[handleAssessmentComplete] preview grading failed:', err)
        toast.error(err instanceof Error ? err.message : 'Failed to grade assessment preview')
      }
    }, [assessmentDmiItems, assessmentPreviewAnswers, loadedAssessmentId])

    // Build a class-level SAI summary for a live chat task after a student submits.
    const summarizeLiveClassroom = useCallback(
      async (taskId: string, studentName: string, answers: string[]) => {
        const task = insightsProps?.liveTasks?.find(t => t.id === taskId)
        if (!task) return
        const enrolledStudents = insightsProps?.students?.length ?? 0
        const { message: summaryRequest, context: summaryContext } = buildClassroomSummaryRequest(
          [{ studentName, answers }],
          {
            taskId,
            taskName: task.title?.trim() || 'Untitled task',
            courseName,
            taskContent: task.content || '',
            taskPci: task.pci,
            taskPciSpec: task.pciSpec,
            extensionName: null,
            enrolledStudents,
            currentDate: new Date().toLocaleDateString(),
            sessionNumber: 1,
            attendance: enrolledStudents > 0 ? '100%' : '0%',
          }
        )
        try {
          const res = await fetchWithCsrf('/api/ai/session-tutor', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: summaryRequest,
              context: summaryContext,
              history: [],
            }),
          })
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw new Error(data?.error || 'Failed to summarize')
          appendLiveClassroomAiMessage(
            taskId,
            data.response || 'Students submitted their answers.',
            'SAI'
          )
        } catch (e) {
          console.warn('[summarizeLiveClassroom] summary failed:', e)
          appendLiveClassroomAiMessage(
            taskId,
            `${studentName || 'A student'} submitted ${answers.length} answer(s).`,
            'SAI'
          )
        }
      },
      [courseName, insightsProps?.liveTasks, insightsProps?.students]
    )

    // Seed the live classroom "Session ready." greeting when a chat task or assessment is selected.
    useEffect(() => {
      if (mainTab !== 'live') return
      const enrolledStudents = insightsProps?.students?.length ?? 0
      if (testPciSource === 'task') {
        const task = insightsProps?.liveTasks?.find(t => t.id === loadedTaskId)
        if (!task) return
        if (task.source !== 'task' || (Array.isArray(task.dmiItems) && task.dmiItems.length > 0))
          return
        if (liveGreetingSeededRef.current.has(task.id)) return
        liveGreetingSeededRef.current.add(task.id)
        const summary = [
          'Session ready.',
          '',
          `Course: ${courseName?.trim() || 'Live Course'}`,
          `Enrolled Students: ${enrolledStudents}`,
          `Date: ${new Date().toLocaleDateString()}`,
          'Session Number: 1',
          `Attendance: ${enrolledStudents > 0 ? '100%' : '0%'}`,
        ].join('\n')
        setLiveClassroomMessages(prev => ({
          ...prev,
          [task.id]: [
            ...(prev[task.id] ?? []),
            { role: 'ai' as const, name: 'SAI', content: summary, timestamp: Date.now() },
          ],
        }))
      } else if (testPciSource === 'assessment') {
        const assessmentId = loadedAssessmentId || ''
        let assessment: Assessment | null = null
        for (const mod of nodes) {
          for (const lesson of mod.lessons) {
            const found = lesson.homework?.find(h => h.id === assessmentId)
            if (found) {
              assessment = found as Assessment
              break
            }
          }
          if (assessment) break
        }
        if (!assessment) return
        if (liveGreetingSeededRef.current.has(assessment.id)) return
        liveGreetingSeededRef.current.add(assessment.id)
        const summary = [
          'Session ready.',
          '',
          `Course: ${courseName?.trim() || 'Live Course'}`,
          `Enrolled Students: ${enrolledStudents}`,
          `Date: ${new Date().toLocaleDateString()}`,
          'Session Number: 1',
          `Attendance: ${enrolledStudents > 0 ? '100%' : '0%'}`,
        ].join('\n')
        setLiveClassroomMessages(prev => ({
          ...prev,
          [assessment.id]: [
            ...(prev[assessment.id] ?? []),
            { role: 'ai' as const, name: 'SAI', content: summary, timestamp: Date.now() },
          ],
        }))
      }
    }, [
      mainTab,
      testPciSource,
      loadedTaskId,
      loadedAssessmentId,
      nodes,
      insightsProps?.liveTasks,
      insightsProps?.students,
      courseName,
    ])

    // Flush room state to Redis when the tutor closes/refreshes the page while
    // inside a live session so tasks/polls/chat/whiteboard are restored on return.
    useEffect(() => {
      if (mainTab !== 'live' || !insightsProps?.socket || !insightsProps?.sessionId) return
      const socket = insightsProps.socket
      const roomId = insightsProps.sessionId
      const handleBeforeUnload = () => {
        try {
          socket.emit('room:flush', { roomId })
        } catch {
          // ignore
        }
      }
      window.addEventListener('beforeunload', handleBeforeUnload)
      return () => window.removeEventListener('beforeunload', handleBeforeUnload)
    }, [mainTab, insightsProps?.socket, insightsProps?.sessionId])

    // Listen for live task-chat messages and completions, and update the tutor
    // classroom stream accordingly.
    useEffect(() => {
      if (!insightsProps?.socket || !insightsProps?.sessionId) return
      const activeLiveChatId = loadedTaskId || loadedAssessmentId
      if (!activeLiveChatId) return
      const socket = insightsProps.socket
      const handleTaskChatMessage = (msg: TaskChatMessagePayload) => {
        if (msg.taskId !== activeLiveChatId) return
        setLiveClassroomMessages(prev => ({
          ...prev,
          [msg.taskId]: [...(prev[msg.taskId] ?? []), msg],
        }))
      }
      const handleTaskCompleted = (payload: {
        taskId: string
        studentId: string
        studentName?: string
        answers?: Record<string, string>
      }) => {
        if (payload.taskId !== activeLiveChatId) return
        const answers = Object.values(payload.answers ?? {})
        if (answers.length === 0) return
        void summarizeLiveClassroom(payload.taskId, payload.studentName || 'A student', answers)
      }
      socket.on('task:chat_message', handleTaskChatMessage)
      socket.on('task:completed', handleTaskCompleted)
      return () => {
        socket.off('task:chat_message', handleTaskChatMessage)
        socket.off('task:completed', handleTaskCompleted)
      }
    }, [
      insightsProps?.socket,
      insightsProps?.sessionId,
      loadedTaskId,
      loadedAssessmentId,
      summarizeLiveClassroom,
    ])

    const canMirrorToStudents = !!(
      insightsProps?.sessionId &&
      insightsProps?.socket &&
      !isStudentView &&
      isSessionActive &&
      isMirroringToStudents
    )

    // Sync tutor's active state to students for "Screen Mirroring"
    useEffect(() => {
      if (!canMirrorToStudents) {
        return
      }

      const activeTab =
        testPciActiveTab === 'student1'
          ? 'whiteboards'
          : testPciActiveTab === 'classroom'
            ? 'classroom'
            : null

      if (!activeTab) return

      // Only sync activeTaskId if the task has been deployed to the session
      const deployedTaskIds = new Set(insightsProps?.liveTasks?.map((t: any) => t.id) ?? [])
      const candidateTaskId = loadedTaskId || loadedAssessmentId || null
      const activeTaskId =
        candidateTaskId && deployedTaskIds.has(candidateTaskId) ? candidateTaskId : null

      const statePayload = {
        activeTab,
        activeTaskId,
      }
      if (!insightsProps?.socket || !insightsProps?.sessionId) {
        return
      }
      insightsProps.socket.emit('insight:send', {
        roomId: insightsProps.sessionId,
        type: 'tutor:state_sync',
        payload: statePayload,
      })
    }, [
      testPciActiveTab,
      loadedTaskId,
      loadedAssessmentId,
      insightsProps?.sessionId,
      insightsProps?.socket,
      isStudentView,
      isSessionActive,
      canMirrorToStudents,
    ])

    const [extractedTextFontSizeMap, setExtractedTextFontSizeMap] = useState<
      Record<string, number>
    >({})
    const activeItemId = mainBuilderTab === 'assessment' ? loadedAssessmentId : loadedTaskId

    // Keep the visible builder tab in sync with the loaded item. When a task or
    // assessment is loaded, its opposite tab is hidden, so the active tab must be
    // the one that matches the loaded item.
    useEffect(() => {
      if (loadedTaskId && !loadedAssessmentId && mainBuilderTab !== 'task') {
        setMainBuilderTab('task')
      } else if (loadedAssessmentId && !loadedTaskId && mainBuilderTab !== 'assessment') {
        setMainBuilderTab('assessment')
      }
    }, [loadedTaskId, loadedAssessmentId, mainBuilderTab])

    const extractedTextFontSize = activeItemId ? (extractedTextFontSizeMap[activeItemId] ?? 18) : 18
    const setExtractedTextFontSize = (val: number) => {
      if (activeItemId) setExtractedTextFontSizeMap(prev => ({ ...prev, [activeItemId]: val }))
    }

    const taskSlideEditorRef = useRef<TaskSlideTextEditorRef | null>(null)
    const assessmentSlideEditorRef = useRef<TaskSlideTextEditorRef | null>(null)
    const taskAudioInputRef = useRef<HTMLInputElement | null>(null)
    const [slideFontFamilyMap, setSlideFontFamilyMap] = useState<Record<string, string>>({})
    const [slideFontSizeMap, setSlideFontSizeMap] = useState<Record<string, number>>({})
    const [slideTextColorMap, setSlideTextColorMap] = useState<Record<string, string>>({})
    const slideFontFamily = activeItemId
      ? (slideFontFamilyMap[activeItemId] ??
        'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif')
      : 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif'
    const slideFontSize = activeItemId ? (slideFontSizeMap[activeItemId] ?? 18) : 18
    const slideTextColor = activeItemId ? (slideTextColorMap[activeItemId] ?? '#000000') : '#000000'
    const setSlideFontFamily = (val: string) => {
      if (activeItemId) setSlideFontFamilyMap(prev => ({ ...prev, [activeItemId]: val }))
    }
    const setSlideFontSize = (val: number) => {
      if (activeItemId) setSlideFontSizeMap(prev => ({ ...prev, [activeItemId]: val }))
    }
    const setSlideTextColor = (val: string) => {
      if (activeItemId) setSlideTextColorMap(prev => ({ ...prev, [activeItemId]: val }))
    }
    // In the LIVE view the poll/question composer targets this task. When no
    // task is loaded in the builder (the common case — the tutor is just running
    // the live session), fall back to the most-recently-deployed live task so the
    // composer has a real target and the Send button isn't permanently disabled.
    const loadedInsightsTaskId = mainBuilderTab === 'assessment' ? loadedAssessmentId : loadedTaskId
    // Fall back to the most-recently-deployed live task whenever one exists, so
    // the poll/question composer has a target and its Send button is active —
    // the composer only shows in a live session, so gating on the exact mainTab
    // value was too strict and left Send permanently disabled.
    const activeInsightsTaskId =
      loadedInsightsTaskId ??
      insightsProps?.liveTasks?.[(insightsProps.liveTasks?.length ?? 0) - 1]?.id ??
      null
    const activeInsightsTask = activeInsightsTaskId
      ? (nodes
          .flatMap(n => n.lessons.flatMap(l => [...l.tasks, ...(l.homework || [])]))
          .find(item => item.id === activeInsightsTaskId) ?? null)
      : null

    // Insights panel state (per item)
    const [insightsTabMap, setInsightsTabMap] = useState<
      Record<string, 'analytics' | 'poll' | 'question'>
    >({})
    // Right Desk panel inner-tabs state: Lessons / Poll / Question
    const [deskInsightsTabMap, setDeskInsightsTabMap] = useState<
      Record<string, 'lessons' | 'poll' | 'question'>
    >({})
    const [pollPromptMap, setPollPromptMap] = useState<Record<string, string>>({})
    // Poll option set per task: 'letters' (A–E), 'tf' (True/False), 'yn' (Yes/No)
    const [pollOptionModeMap, setPollOptionModeMap] = useState<
      Record<string, '1-10' | 'likert' | 'ae' | 'tf' | 'yn'>
    >({})
    const [pollCustomOptionsMap, setPollCustomOptionsMap] = useState<Record<string, string>>({})
    // Custom Likert scale labels per task (global defaults, editable)
    const [pollLikertLabelsMap, setPollLikertLabelsMap] = useState<Record<string, string[]>>({})
    const DEFAULT_LIKERT_LABELS = [
      'Strongly Disagree',
      'Disagree',
      'Neutral',
      'Agree',
      'Strongly Agree',
    ]
    const [questionPromptMap, setQuestionPromptMap] = useState<Record<string, string>>({})
    const [showAIPollMap, setShowAIPollMap] = useState<Record<string, boolean>>({})
    const [pollComposeModeMap, setPollComposeModeMap] = useState<Record<string, boolean>>({})
    const [speedDialOpenMap, setSpeedDialOpenMap] = useState<Record<string, boolean>>({})
    const [showAIQuestionMap, setShowAIQuestionMap] = useState<Record<string, boolean>>({})

    const currentInsightsId =
      mainBuilderTab === 'task' && taskBuilder.activeExtensionId
        ? taskBuilder.activeExtensionId
        : activeInsightsTaskId || 'default'
    const insightsTab = insightsTabMap[currentInsightsId] ?? 'analytics'

    // Right Desk panel inner-tabs state: Lessons / Poll / Question
    const deskInsightsTab = deskInsightsTabMap[currentInsightsId] ?? 'lessons'
    const setDeskInsightsTab = (val: 'lessons' | 'poll' | 'question') =>
      setDeskInsightsTabMap(prev => ({ ...prev, [currentInsightsId]: val }))

    // Real poll/question results for the active task, derived from the live
    // (socket-updated) task's responses — not authored builder content. Feeds
    // InsightsReportView so the Insights tab reflects actual student answers.
    const studentNameById = useMemo(() => {
      const map = new Map<string, string>()
      for (const s of insightsProps?.students ?? []) map.set(s.id, s.name)
      return map
    }, [insightsProps?.students])

    const activeLiveTask = useMemo(
      () => (insightsProps?.liveTasks ?? []).find(t => t.id === activeInsightsTaskId) ?? null,
      [insightsProps?.liveTasks, activeInsightsTaskId]
    )

    // AI Assistant mode: classroom for live sessions, test for preview, then builder
    // sub-states based on whether the course has content and whether this is the
    // tutor's first course.
    const tutorCourseCount = useMemo(
      () =>
        ((insightsProps as any)?.courses?.length ?? 0) +
        ((insightsProps as any)?.draftCourses?.length ?? 0),
      [(insightsProps as any)?.courses, (insightsProps as any)?.draftCourses]
    )

    const assistantMode = useMemo<CourseBuilderMode>(() => {
      if (mainTab === 'live') return 'classroom'
      if (mainTab === 'test-pci') return 'test'
      if (nodes.length === 0) return 'no-course'
      if (tutorCourseCount <= 1) return 'first-course'
      return 'new-course'
    }, [mainTab, nodes.length, tutorCourseCount])

    const assistantContext = useMemo<CourseBuilderContext>(() => {
      const lessons = nodes.map(node => ({
        id: node.id,
        title: node.title || 'Untitled lesson',
        taskCount: node.lessons.reduce(
          (sum, lesson) => sum + (lesson.tasks?.length ?? 0) + (lesson.homework?.length ?? 0),
          0
        ),
        assessmentCount: node.lessons.reduce(
          (sum, lesson) => sum + (lesson.assessments?.length ?? 0),
          0
        ),
      }))
      const totalTasks = lessons.reduce((sum, l) => sum + l.taskCount, 0)
      const totalAssessments = lessons.reduce((sum, l) => sum + l.assessmentCount, 0)

      let loadedItem:
        | { id: string; title: string; type: 'task' | 'assessment' | 'homework' }
        | undefined
      if (mainBuilderTab === 'task' && loadedTaskId) {
        for (const node of nodes) {
          for (const lesson of node.lessons) {
            const task = lesson.tasks?.find(t => t.id === loadedTaskId)
            if (task) {
              loadedItem = {
                id: task.id,
                title: task.title || 'Untitled task',
                type: 'task',
              }
              break
            }
            const homework = lesson.homework?.find(h => h.id === loadedTaskId)
            if (homework) {
              loadedItem = {
                id: homework.id,
                title: homework.title || 'Untitled homework',
                type: 'homework',
              }
              break
            }
          }
          if (loadedItem) break
        }
      } else if (mainBuilderTab === 'assessment' && loadedAssessmentId) {
        for (const node of nodes) {
          for (const lesson of node.lessons) {
            const assessment = lesson.assessments?.find(a => a.id === loadedAssessmentId)
            if (assessment) {
              loadedItem = {
                id: assessment.id,
                title: assessment.title || 'Untitled assessment',
                type: 'assessment',
              }
              break
            }
          }
          if (loadedItem) break
        }
      }

      return {
        mode: assistantMode,
        courseId,
        courseName,
        courseDescription,
        totalLessons: nodes.length,
        totalTasks,
        totalAssessments,
        lessons,
        loadedItem,
        tutorCourseCount,
      }
    }, [
      assistantMode,
      courseId,
      courseName,
      courseDescription,
      nodes,
      loadedTaskId,
      loadedAssessmentId,
      mainBuilderTab,
      tutorCourseCount,
    ])
    const handleCloseInsight = useCallback(
      (kind: 'poll' | 'question', insightId: string) => {
        const socket = insightsProps?.socket
        const roomId = insightsProps?.sessionId
        const taskId = activeLiveTask?.id
        if (!socket || !roomId || !taskId) return
        socket.emit('insight:close', { roomId, taskId, type: kind, insightId })
      },
      [insightsProps?.socket, insightsProps?.sessionId, activeLiveTask?.id]
    )

    // ALL polls for the active task (newest first) so sending a new poll no
    // longer hides the previous ones. Each option's tally is by 0-based index,
    // labelled from the poll's optionLabels (True/False, Yes/No, custom) with an
    // A/B/C… fallback for legacy polls.
    const getPollPlaceholder = (mode: string): string => {
      if (mode === '1-10') return 'On a scale of 1 to 10, how difficult did you find this task?'
      if (mode === 'likert') return 'Did you find this task difficult?'
      if (mode === 'tf') return 'The explanation to your answer was clear and concise?'
      if (mode === 'yn') return 'Did you complete all your homework tasks?'
      return 'Type your poll question here...'
    }

    const pollResults = useMemo<PollResultBlock[]>(() => {
      const polls = activeLiveTask?.polls ?? []
      return polls
        .map(poll => {
          const total = poll.responses.length
          const optionCount = poll.options?.length ?? 0
          return {
            id: poll.id,
            question: poll.question,
            totalResponses: total,
            closed: poll.status === 'closed',
            options: Array.from({ length: optionCount }, (_, i) => {
              const responders = poll.responses.filter(r => r.value === i)
              return {
                label: poll.optionLabels?.[i] ?? `Option ${String.fromCharCode(65 + i)}`,
                count: responders.length,
                percent: total > 0 ? Math.round((responders.length / total) * 100) : 0,
                students: responders.map(r => studentNameById.get(r.studentId) || 'Student'),
              }
            }),
          }
        })
        .reverse()
    }, [activeLiveTask, studentNameById])

    // ALL questions for the active task (newest first), each with its answers.
    const questionResults = useMemo<QuestionResultBlock[]>(() => {
      const questions = activeLiveTask?.questions ?? []
      return questions
        .map(q => ({
          id: q.id,
          prompt: q.prompt,
          closed: (q as { status?: string }).status === 'closed',
          answers: q.responses.map(r => ({
            studentName: studentNameById.get(r.studentId) || 'Student',
            answer: r.answer,
          })),
        }))
        .reverse()
    }, [activeLiveTask, studentNameById])

    const setInsightsTab = (val: 'analytics' | 'poll' | 'question') =>
      setInsightsTabMap(prev => ({ ...prev, [currentInsightsId]: val }))

    const showAIPoll = showAIPollMap[currentInsightsId] ?? false
    const setShowAIPoll = (val: boolean) =>
      setShowAIPollMap(prev => ({ ...prev, [currentInsightsId]: val }))

    const pollComposeMode = pollComposeModeMap[currentInsightsId] ?? true
    const setPollComposeMode = (val: boolean) =>
      setPollComposeModeMap(prev => ({ ...prev, [currentInsightsId]: val }))

    const speedDialOpen = speedDialOpenMap[currentInsightsId] ?? false
    const setSpeedDialOpen = (val: boolean) =>
      setSpeedDialOpenMap(prev => ({ ...prev, [currentInsightsId]: val }))

    const showAIQuestion = showAIQuestionMap[currentInsightsId] ?? false
    const setShowAIQuestion = (val: boolean) =>
      setShowAIQuestionMap(prev => ({ ...prev, [currentInsightsId]: val }))

    const pollOptionMode = pollOptionModeMap[currentInsightsId] ?? '1-10'
    const setPollOptionMode = (val: '1-10' | 'likert' | 'ae' | 'tf' | 'yn') =>
      setPollOptionModeMap(prev => ({ ...prev, [currentInsightsId]: val }))

    const pollPrompt = pollPromptMap[currentInsightsId] ?? getPollPlaceholder(pollOptionMode)
    const setPollPrompt = (val: string) =>
      setPollPromptMap(prev => ({ ...prev, [currentInsightsId]: val }))
    const pollCustomOptions = pollCustomOptionsMap[currentInsightsId] ?? ''
    const setPollCustomOptions = (val: string) =>
      setPollCustomOptionsMap(prev => ({ ...prev, [currentInsightsId]: val }))

    // Likert label helpers
    const likertLabels = pollLikertLabelsMap[currentInsightsId] ?? DEFAULT_LIKERT_LABELS
    const setLikertLabel = (index: number, value: string) => {
      setPollLikertLabelsMap(prev => {
        const current = prev[currentInsightsId] ?? [...DEFAULT_LIKERT_LABELS]
        const updated = [...current]
        updated[index] = value
        return { ...prev, [currentInsightsId]: updated }
      })
    }
    const deleteLikertLabel = (index: number) => {
      setPollLikertLabelsMap(prev => {
        const current = prev[currentInsightsId] ?? [...DEFAULT_LIKERT_LABELS]
        if (current.length <= 2) return prev
        const updated = current.filter((_, i) => i !== index)
        return { ...prev, [currentInsightsId]: updated }
      })
    }
    const addLikertLabel = () => {
      setPollLikertLabelsMap(prev => {
        const current = prev[currentInsightsId] ?? [...DEFAULT_LIKERT_LABELS]
        return { ...prev, [currentInsightsId]: [...current, 'New Option'] }
      })
    }

    const resolvePollOptions = (): string[] | undefined => {
      // '1-10' is the DEFAULT mode; without this case it returned undefined and
      // the server fell back to A–E, so students saw the wrong options.
      if (pollOptionMode === '1-10') return Array.from({ length: 10 }, (_, i) => String(i + 1))
      if (pollOptionMode === 'tf') return ['True', 'False']
      if (pollOptionMode === 'yn') return ['Yes', 'No']
      if (pollOptionMode === 'likert') {
        const custom = pollLikertLabelsMap[currentInsightsId]
        return custom && custom.length >= 2 ? custom : DEFAULT_LIKERT_LABELS
      }
      if (pollOptionMode === 'ae') return ['A', 'B', 'C', 'D', 'E']
      return undefined
    }

    // Shared option-set picker rendered above every poll composer. Preset chips
    // + a custom field (one option per line / comma-separated).
    const POLL_OPTION_PRESETS: {
      id: '1-10' | 'likert' | 'ae' | 'tf' | 'yn'
      label: string
    }[] = [
      { id: '1-10', label: '1–10' },
      { id: 'likert', label: 'Likert' },
      { id: 'ae', label: 'A–E' },
      { id: 'tf', label: 'True/False' },
      { id: 'yn', label: 'Yes/No' },
    ]
    const questionPrompt =
      questionPromptMap[currentInsightsId] ?? 'Do you have a question about this task?'
    const setQuestionPrompt = (val: string) =>
      setQuestionPromptMap(prev => ({ ...prev, [currentInsightsId]: val }))

    const mentionItems: MentionItem[] = useMemo(() => {
      const items: MentionItem[] = []
      nodes.forEach((node, nIdx) => {
        const lesson = node.lessons[0]
        if (!lesson) return
        items.push({
          id: lesson.id,
          type: 'lesson',
          label: lesson.title || `Lesson ${nIdx + 1}`,
          subtitle: `Lesson ${nIdx + 1}`,
        })
        lesson.tasks?.forEach((task, tIdx) => {
          items.push({
            id: task.id,
            type: 'task',
            label: task.title || `Task ${tIdx + 1}`,
            subtitle: `Lesson ${nIdx + 1}, Task ${tIdx + 1}`,
          })
          task.extensions?.forEach((ext, eIdx) => {
            items.push({
              id: ext.id,
              type: 'extension',
              label: ext.name || `Extension ${eIdx + 1}`,
              subtitle: `Lesson ${nIdx + 1}, Task ${tIdx + 1}, Extension ${eIdx + 1}`,
            })
          })
          task.dmiItems?.forEach((dmi, dIdx) => {
            items.push({
              id: dmi.id,
              type: 'dmi',
              label: dmi.questionText || `DMI ${dIdx + 1}`,
              subtitle: `Lesson ${nIdx + 1}, Task ${tIdx + 1}, DMI ${dIdx + 1}`,
            })
          })
        })
        const assessments = (lesson.homework || []).filter(h => h.category === 'assessment')
        assessments.forEach((assessment, aIdx) => {
          items.push({
            id: assessment.id,
            type: 'assessment',
            label: assessment.title || `Assessment ${aIdx + 1}`,
            subtitle: `Lesson ${nIdx + 1}, Assessment ${aIdx + 1}`,
          })
          assessment.dmiItems?.forEach((dmi, dIdx) => {
            items.push({
              id: dmi.id,
              type: 'dmi',
              label: dmi.questionText || `DMI ${dIdx + 1}`,
              subtitle: `Lesson ${nIdx + 1}, Assessment ${aIdx + 1}, DMI ${dIdx + 1}`,
            })
          })
        })
      })
      return items
    }, [nodes])

    const selectedContextLabel = useMemo(() => {
      if (loadedTaskId) {
        for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
          const lesson = nodes[nIdx].lessons[0]
          if (!lesson) continue
          const tIdx = lesson.tasks.findIndex(t => t.id === loadedTaskId)
          if (tIdx !== -1) {
            if (taskBuilder.activeExtensionId) {
              const extIdx = taskBuilder.extensions.findIndex(
                e => e.id === taskBuilder.activeExtensionId
              )
              return `Lesson ${nIdx + 1}, Task ${tIdx + 1}, Extension ${extIdx + 1}`
            }
            return `Lesson ${nIdx + 1}, Task ${tIdx + 1}`
          }
        }
      }
      if (loadedAssessmentId) {
        for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
          const lesson = nodes[nIdx].lessons[0]
          if (!lesson) continue
          const hwItem = (lesson.homework || []).find(h => h.id === loadedAssessmentId)
          if (hwItem) {
            const isHomework = hwItem.category === 'homework'
            const list = (lesson.homework || []).filter(h =>
              isHomework ? h.category === 'homework' : h.category !== 'homework'
            )
            const idx = list.findIndex(h => h.id === loadedAssessmentId)
            return `Lesson ${nIdx + 1}, ${isHomework ? 'Homework' : 'Assessment'} ${idx + 1}`
          }
        }
      }
      // Check for quizzes (nodeQuiz)
      for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
        const qIdx = nodes[nIdx].quizzes?.findIndex((q: any) => q.id === selectedItem?.id)
        if (qIdx !== -1 && qIdx !== undefined) return `Lesson ${nIdx + 1}, Quiz ${qIdx + 1}`
      }
      return null
    }, [
      nodes,
      loadedTaskId,
      loadedAssessmentId,
      taskBuilder.activeExtensionId,
      taskBuilder.extensions,
    ])

    const loadTaskIntoBuilder = useCallback(
      (task: Task, activeExtensionId: string | null = null) => {
        // Avoid reloading the same task/extension: repeated sidebar clicks (and
        // tab switches that land back on the same item) would otherwise reset the
        // document/PDF viewer state and trigger a fresh load of the source doc.
        if (loadedTaskId === task.id && taskBuilder.activeExtensionId === activeExtensionId) {
          // Re-selecting the same task must still flip the Test/Live source to
          // 'task', otherwise a previously loaded assessment can stay active and
          // the wrong content renders in Test mode.
          setTestPciSource('task')
          setMainBuilderTab('task')
          return
        }

        // Prioritize description over sourceDocument - description holds edited content
        const content = task.description || task.sourceDocument?.extractedText || ''
        setTaskBuilder({
          title: task.title || '',
          taskContent: content,
          taskPci: task.instructions || '',
          details: task.shortDescription || '',
          timeLimit: task.timeLimit || task.pciSpec?.timeLimit || '',
          // TASK-18: carry the PCI approval audit log so saves preserve/extend it.
          pciHistory: task.pciHistory,
          // Full persisted PCI conversation thread for the base task.
          pciThread: task.pciThread,
          // TASK-6: carry the current approved structured spec.
          pciSpec: task.pciSpec,
          sourceDocument: task.sourceDocument,
          extensions: (task.extensions || []).map(ext => ({
            ...ext,
            description: ext.description || '',
            sourceDocument: ext.sourceDocument,
            // Full persisted PCI conversation thread for this extension.
            pciThread: ext.pciThread,
          })),
          activeExtensionId,
          linkPreviews: task.linkPreviews || [],
          audioTrack: task.audioTrack || null,
        })
        setTaskDmiItems(task.dmiItems || [])
        // Rehydrate the DMI source kind so the PCI-chat study-material variant
        // applies for a returning tutor, not just in the generation session.
        setDmiDocumentKind(prev => ({
          ...prev,
          // Backfill pre-fix DMIs (no saved kind) from answer provenance.
          task:
            task.documentKind ??
            inferDocumentKindFromProvenance((task.dmiItems ?? []).map(i => i.answerProvenance)),
        }))
        // Normalize persisted versions so `items` is always an array — a legacy /
        // partially-saved version with a missing items array would otherwise crash
        // the DMI version-list / preview dialogs (rendered at the root, outside the
        // panel error boundary, so it dark-screens the whole app).
        setTaskDmiVersions(
          (task.dmiVersions || []).map(v => ({
            ...v,
            items: Array.isArray(v.items) ? v.items : [],
          }))
        )
        setTestPciSource('task')
        if (task.activeDmiVersionId) {
          setTestPciViewMode(`dmi_${task.activeDmiVersionId}`)
        } else {
          setTestPciViewMode('pdf')
        }
        setLoadedTaskId(task.id)
        setTaskUploadedFiles(
          task.sourceDocument ? [{ id: 'source', name: task.sourceDocument.fileName }] : []
        )
        setTaskSourceDocument(task.sourceDocument)
        setTaskBuilderActiveTab('content')
      },
      [loadedTaskId, taskBuilder.activeExtensionId]
    )

    // Load assessment data into assessmentBuilder
    const loadAssessmentIntoBuilder = useCallback(
      (assessment: Assessment) => {
        // Avoid reloading the same assessment: repeated sidebar clicks (and tab
        // switches that land back on the same item) would otherwise reset the
        // document/PDF viewer state and trigger a fresh load of the source doc.
        if (loadedAssessmentId === assessment.id) {
          // Re-selecting the same assessment must still flip the Test/Live source
          // to 'assessment', otherwise a previously loaded task can stay active
          // and the wrong content renders in Test mode.
          setTestPciSource('assessment')
          setMainBuilderTab('assessment')
          return
        }

        const fallbackContent =
          assessment.description || assessment.sourceDocument?.extractedText || ''
        const pages =
          assessment.pages && assessment.pages.length > 0 ? assessment.pages : [fallbackContent]
        // Legacy single-DMI migration: old courses may store the DMI inside a
        // one-entry `dmiVersions` array. Prefer the new flat fields if present.
        const legacyVersion = assessment.dmiVersions?.length
          ? (assessment.dmiVersions.find(v => v.id === assessment.activeDmiVersionId) ??
            assessment.dmiVersions[0])
          : null
        const migratedDmiItems =
          assessment.dmiItems && assessment.dmiItems.length > 0
            ? assessment.dmiItems
            : (legacyVersion?.items ?? [])
        setAssessmentBuilder({
          title: assessment.title || '',
          taskContent: pages.join('\n\n---PAGE BREAK---\n\n'),
          taskPci: assessment.instructions || '',
          timeLimit:
            assessment.timeLimit ||
            assessment.pciSpec?.timeLimit ||
            (assessment.timeLimitMinutes ? formatMinutesToHHMM(assessment.timeLimitMinutes) : '') ||
            '',
          pciSpec: assessment.pciSpec,
          pciHistory: assessment.pciHistory,
          pciThread: assessment.pciThread,
          details: '',
          sourceDocument: assessment.sourceDocument,
          extensions: [],
          activeExtensionId: null,
          pages,
          activePageIndex: 0,
          dmiExamBody: assessment.dmiExamBody ?? legacyVersion?.examBody ?? undefined,
          dmiSubject: assessment.dmiSubject ?? legacyVersion?.subject ?? undefined,
          linkPreviews: assessment.linkPreviews || [],
        })
        setAssessmentDmiItems(migratedDmiItems)
        // Rehydrate the DMI source kind so the PCI-chat study-material variant
        // applies for a returning tutor, not just in the generation session.
        setDmiDocumentKind(prev => ({
          ...prev,
          // Backfill pre-fix DMIs (no saved kind) from answer provenance.
          assessment:
            assessment.documentKind ??
            inferDocumentKindFromProvenance((migratedDmiItems ?? []).map(i => i.answerProvenance)),
        }))
        setTestPciSource('assessment')
        setTestPciViewMode(migratedDmiItems.length > 0 ? 'dmi' : 'pdf')
        setLoadedAssessmentId(assessment.id)
        setAssessmentUploadedFiles(
          assessment.sourceDocument
            ? [{ id: 'source', name: assessment.sourceDocument.fileName }]
            : []
        )
        setAssessmentSourceDocument(assessment.sourceDocument)
        setAssessmentSourceReferenceOnly(false)
        setAssessmentBuilderActiveTab('content')
      },
      [loadedAssessmentId]
    )

    // When a tutor enters the live classroom, clear any previously-loaded item
    // that is no longer deployed in the active session. We intentionally do NOT
    // auto-load the most recently deployed task on entry — the tutor should pick
    // from the Lessons panel or deploy a new task. Previously the entry auto-load
    // caused the same "last deployed" task (e.g. Task 2.28) to keep appearing
    // every time the classroom was opened.
    const liveSessionIdRef = useRef<string | null>(null)
    useEffect(() => {
      if (mainTab !== 'live') return

      const currentSessionId = insightsProps?.sessionId ?? null
      const sessionChanged = currentSessionId !== liveSessionIdRef.current
      if (sessionChanged) {
        liveSessionIdRef.current = currentSessionId
        setLoadedTaskId(null)
        setLoadedAssessmentId(null)
        setTaskBuilder(initialTaskBuilderState as any)
        setAssessmentBuilder(initialAssessmentBuilderState as any)
        return
      }

      if (!currentSessionId || nodes.length === 0) return

      const liveTasks = insightsProps?.liveTasks ?? []
      const deployedIds = new Set(liveTasks.map(t => t.id))

      // If a loaded item is not deployed in this session, clear it.
      if (loadedTaskId && !deployedIds.has(loadedTaskId)) {
        setLoadedTaskId(null)
        setTaskBuilder(initialTaskBuilderState as any)
      }
      if (loadedAssessmentId && !deployedIds.has(loadedAssessmentId)) {
        setLoadedAssessmentId(null)
        setAssessmentBuilder(initialAssessmentBuilderState as any)
      }
    }, [
      mainTab,
      insightsProps?.sessionId,
      insightsProps?.liveTasks,
      nodes,
      loadedTaskId,
      loadedAssessmentId,
      loadTaskIntoBuilder,
      loadAssessmentIntoBuilder,
    ])

    // Keep the live classroom viewport synced to NEW deployments: when a tutor
    // explicitly deploys a task/assessment, load it and reveal it so the tutor sees
    // what students just received. On the initial mount we only record the current
    // last-deployed key and do NOT load, so opening the classroom stays on the
    // tutor's chosen task instead of jumping to the end of the deployed list.
    const lastDeployedRef = useRef<string | null>(null)
    useEffect(() => {
      if (mainTab !== 'live') {
        lastDeployedRef.current = null
        return
      }
      const liveTasks = insightsProps?.liveTasks ?? []
      const lastDeployed = liveTasks[liveTasks.length - 1]
      if (!lastDeployed) return
      const lastKey = `${lastDeployed.source}:${lastDeployed.id}`

      // First time we see this liveTasks list: remember the last deployed key but
      // don't auto-load it. This prevents the "always opens Task 2.28" behavior.
      if (lastDeployedRef.current === null) {
        lastDeployedRef.current = lastKey
        return
      }

      if (lastDeployedRef.current === lastKey) return
      lastDeployedRef.current = lastKey

      for (const mod of nodes) {
        for (const lesson of mod.lessons) {
          if (lastDeployed.source === 'assessment') {
            const assessment = lesson.homework?.find(h => h.id === lastDeployed.id)
            if (assessment) {
              loadAssessmentIntoBuilder(assessment)
              return
            }
          } else {
            const task = lesson.tasks?.find(t => t.id === lastDeployed.id)
            if (task) {
              loadTaskIntoBuilder(task)
              return
            }
          }
        }
      }
    }, [mainTab, insightsProps?.liveTasks, nodes, loadTaskIntoBuilder, loadAssessmentIntoBuilder])

    const addAssessmentPage = useCallback(() => {
      setAssessmentBuilder(prev => {
        const nextIndex = prev.pages.length
        return { ...prev, pages: [...prev.pages, ''], activePageIndex: nextIndex }
      })
    }, [])

    const deleteAssessmentPage = useCallback((index: number) => {
      setAssessmentBuilder(prev => {
        if (prev.pages.length <= 1) return prev
        const newPages = prev.pages.filter((_, i) => i !== index)
        let nextIndex = prev.activePageIndex
        if (nextIndex >= index && nextIndex > 0) {
          nextIndex -= 1
        }
        if (nextIndex >= newPages.length) {
          nextIndex = newPages.length - 1
        }
        return { ...prev, pages: newPages, activePageIndex: nextIndex }
      })
    }, [])

    const setAssessmentActivePageIndex = useCallback((index: number) => {
      setAssessmentBuilder(prev => {
        if (index < 0 || index >= prev.pages.length) return prev
        return { ...prev, activePageIndex: index }
      })
    }, [])

    const updateAssessmentPageContent = useCallback((index: number, content: string) => {
      setAssessmentBuilder(prev => {
        if (index < 0 || index >= prev.pages.length) return prev
        const newPages = [...prev.pages]
        newPages[index] = content
        return { ...prev, pages: newPages }
      })
    }, [])

    // ===========================================================
    // Link preview layer for task/assessment slides
    // ===========================================================
    const activeTaskContentText = useMemo(() => {
      const html = taskBuilder.activeExtensionId
        ? taskBuilder.extensions.find(e => e.id === taskBuilder.activeExtensionId)?.content || ''
        : taskBuilder.taskContent
      return html
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    }, [taskBuilder.activeExtensionId, taskBuilder.extensions, taskBuilder.taskContent])

    const activeAssessmentContentText = useMemo(() => {
      const html = assessmentBuilder.pages[assessmentBuilder.activePageIndex] ?? ''
      return html
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    }, [assessmentBuilder.pages, assessmentBuilder.activePageIndex])

    const taskFetchedPreviews = useLinkPreview(activeTaskContentText)
    const assessmentFetchedPreviews = useLinkPreview(activeAssessmentContentText)

    function applyPreviewMetadata(
      item: LinkPreviewItem,
      meta: import('@/lib/link-preview/types').LinkPreviewMetadata | undefined
    ): LinkPreviewItem {
      if (!meta) return item
      return {
        ...item,
        title: meta.title,
        description: meta.description,
        imageUrl: meta.imageUrl,
        imageWidth: meta.imageWidth,
        imageHeight: meta.imageHeight,
        faviconUrl: meta.faviconUrl,
        siteName: meta.siteName,
        contentType: meta.contentType,
        isFile: meta.isFile,
        fileName: meta.fileName,
        fileType: meta.fileType,
      }
    }

    function isPreviewChanged(a: LinkPreviewItem, b: LinkPreviewItem): boolean {
      return (
        a.title !== b.title ||
        a.description !== b.description ||
        a.imageUrl !== b.imageUrl ||
        a.imageWidth !== b.imageWidth ||
        a.imageHeight !== b.imageHeight ||
        a.faviconUrl !== b.faviconUrl ||
        a.siteName !== b.siteName ||
        a.contentType !== b.contentType ||
        a.isFile !== b.isFile ||
        a.fileName !== b.fileName ||
        a.fileType !== b.fileType
      )
    }

    useEffect(() => {
      setTaskBuilder(prev => {
        let changed = false
        const nextLinkPreviews = prev.linkPreviews.map(existing => {
          const fetched = taskFetchedPreviews.find(p => p.url === existing.url)
          if (!fetched?.metadata) return existing
          const updated = applyPreviewMetadata(existing, fetched.metadata)
          if (isPreviewChanged(existing, updated)) {
            changed = true
            return updated
          }
          return existing
        })
        if (!changed) return prev
        return { ...prev, linkPreviews: nextLinkPreviews }
      })
    }, [taskFetchedPreviews])

    useEffect(() => {
      const urls = detectUrls(activeTaskContentText).filter(u => isValidPreviewUrl(u))
      if (urls.length === 0) return

      setTaskBuilder(prev => {
        const existingUrls = new Set(prev.linkPreviews.map(p => p.url))
        const newUrls: string[] = []
        const newPreviews: LinkPreviewItem[] = []

        urls.forEach((url, idx) => {
          if (existingUrls.has(url)) return
          const fetched = taskFetchedPreviews.find(p => p.url === url)
          if (!fetched || fetched.loading || fetched.error || !fetched.metadata) return
          existingUrls.add(url)
          newUrls.push(url)
          const offset = (idx % 6) * 24
          const meta = fetched.metadata
          newPreviews.push({
            id: utilsGenerateId(),
            url,
            x: 24 + offset,
            y: 24 + offset,
            width: 280,
            height: 160,
            title: meta.title,
            description: meta.description,
            imageUrl: meta.imageUrl,
            imageWidth: meta.imageWidth,
            imageHeight: meta.imageHeight,
            faviconUrl: meta.faviconUrl,
            siteName: meta.siteName,
            contentType: meta.contentType,
            isFile: meta.isFile ?? false,
            fileName: meta.fileName,
            fileType: meta.fileType,
          })
        })

        if (newPreviews.length === 0) return prev

        const activeHtml = prev.activeExtensionId
          ? prev.extensions.find(e => e.id === prev.activeExtensionId)?.content || ''
          : prev.taskContent
        const cleanedHtml = removeStandaloneUrlsFromHtml(activeHtml, newUrls)

        const next = { ...prev }
        if (prev.activeExtensionId) {
          next.extensions = prev.extensions.map(e =>
            e.id === prev.activeExtensionId ? { ...e, content: cleanedHtml } : e
          )
        } else {
          next.taskContent = cleanedHtml
        }

        next.linkPreviews = [...prev.linkPreviews, ...newPreviews]
        return next
      })
    }, [
      activeTaskContentText,
      taskFetchedPreviews,
      taskBuilder.activeExtensionId,
      taskBuilder.extensions,
      taskBuilder.taskContent,
    ])

    useEffect(() => {
      setAssessmentBuilder(prev => {
        let changed = false
        const nextLinkPreviews = prev.linkPreviews.map(existing => {
          const fetched = assessmentFetchedPreviews.find(p => p.url === existing.url)
          if (!fetched?.metadata) return existing
          const updated = applyPreviewMetadata(existing, fetched.metadata)
          if (isPreviewChanged(existing, updated)) {
            changed = true
            return updated
          }
          return existing
        })
        if (!changed) return prev
        return { ...prev, linkPreviews: nextLinkPreviews }
      })
    }, [assessmentFetchedPreviews])

    useEffect(() => {
      const urls = detectUrls(activeAssessmentContentText).filter(u => isValidPreviewUrl(u))
      if (urls.length === 0) return

      setAssessmentBuilder(prev => {
        const existingUrls = new Set(prev.linkPreviews.map(p => p.url))
        const newUrls: string[] = []
        const newPreviews: LinkPreviewItem[] = []

        urls.forEach((url, idx) => {
          if (existingUrls.has(url)) return
          const fetched = assessmentFetchedPreviews.find(p => p.url === url)
          if (!fetched || fetched.loading || fetched.error || !fetched.metadata) return
          existingUrls.add(url)
          newUrls.push(url)
          const offset = (idx % 6) * 24
          const meta = fetched.metadata
          newPreviews.push({
            id: utilsGenerateId(),
            url,
            x: 24 + offset,
            y: 24 + offset,
            width: 280,
            height: 160,
            title: meta.title,
            description: meta.description,
            imageUrl: meta.imageUrl,
            imageWidth: meta.imageWidth,
            imageHeight: meta.imageHeight,
            faviconUrl: meta.faviconUrl,
            siteName: meta.siteName,
            contentType: meta.contentType,
            isFile: meta.isFile ?? false,
            fileName: meta.fileName,
            fileType: meta.fileType,
          })
        })

        if (newPreviews.length === 0) return prev

        const activeHtml = prev.pages[prev.activePageIndex] ?? ''
        const cleanedHtml = removeStandaloneUrlsFromHtml(activeHtml, newUrls)

        const next = { ...prev, linkPreviews: [...prev.linkPreviews, ...newPreviews] }
        next.pages = [...prev.pages]
        next.pages[prev.activePageIndex] = cleanedHtml
        return next
      })
    }, [
      activeAssessmentContentText,
      assessmentFetchedPreviews,
      assessmentBuilder.pages,
      assessmentBuilder.activePageIndex,
    ])

    // Defensive cleanup: if a URL already has a link preview, make sure the URL
    // text is not still sitting in the slide HTML. This covers races where the
    // creation effect above did not manage to strip the URL before the browser
    // painted.
    useEffect(() => {
      if (taskBuilder.linkPreviews.length === 0) return
      setTaskBuilder(prev => {
        const activeHtml = prev.activeExtensionId
          ? prev.extensions.find(e => e.id === prev.activeExtensionId)?.content || ''
          : prev.taskContent
        const previewUrls = prev.linkPreviews.map(p => p.url)
        const cleanedHtml = removeStandaloneUrlsFromHtml(activeHtml, previewUrls)
        if (cleanedHtml === activeHtml) return prev
        const next = { ...prev }
        if (prev.activeExtensionId) {
          next.extensions = prev.extensions.map(e =>
            e.id === prev.activeExtensionId ? { ...e, content: cleanedHtml } : e
          )
        } else {
          next.taskContent = cleanedHtml
        }
        return next
      })
    }, [
      taskBuilder.linkPreviews,
      taskBuilder.activeExtensionId,
      taskBuilder.extensions,
      taskBuilder.taskContent,
    ])

    useEffect(() => {
      if (assessmentBuilder.linkPreviews.length === 0) return
      setAssessmentBuilder(prev => {
        const activeHtml = prev.pages[prev.activePageIndex] ?? ''
        const previewUrls = prev.linkPreviews.map(p => p.url)
        const cleanedHtml = removeStandaloneUrlsFromHtml(activeHtml, previewUrls)
        if (cleanedHtml === activeHtml) return prev
        const next = { ...prev, pages: [...prev.pages] }
        next.pages[prev.activePageIndex] = cleanedHtml
        return next
      })
    }, [assessmentBuilder.linkPreviews, assessmentBuilder.pages, assessmentBuilder.activePageIndex])

    // Load tutor assets from API on mount
    useEffect(() => {
      const loadAssets = async () => {
        try {
          const res = await fetch('/api/tutor/assets', { credentials: 'include' })
          if (res.ok) {
            const data = await res.json()
            assetsLoadedRef.current = true
            if (data.assets && Array.isArray(data.assets)) {
              skipNextAssetsSaveRef.current = true
              setCourseAssets(prev => {
                const merged = new Map<string, any>()
                prev.forEach(a => merged.set(a.id, a))
                data.assets.forEach((a: any) => {
                  merged.set(a.id, {
                    ...a,
                    fileKey: a.fileKey || undefined,
                    folder:
                      (a.metadata?.folder as string) ||
                      (a.metadata?.folderName as string) ||
                      undefined,
                    categories: Array.isArray(a.metadata?.categories)
                      ? (a.metadata.categories as string[])
                      : undefined,
                  })
                })
                return Array.from(merged.values())
              })
            }
          }
        } catch (error) {
          console.error('Failed to load tutor assets:', error)
        }
      }
      loadAssets()
    }, [])

    useEffect(() => {
      if (!insightsProps?.sessionId) return
      let cancelled = false
      const loadSession = async () => {
        try {
          const res = await fetch(`/api/tutor/classes/${insightsProps.sessionId}`, {
            credentials: 'include',
          })
          if (!res.ok) return
          const data = await res.json()
          if (cancelled) return
          setSessionContext({
            topic: data?.session?.topic ?? null,
            objectives: data?.session?.objectives ?? null,
            category: data?.session?.category ?? null,
            nationality: data?.session?.nationality ?? null,
            languageOfInstruction: data?.session?.languageOfInstruction ?? null,
            roomUrl: data?.session?.roomUrl ?? null,
            token: data?.session?.token ?? null,
            twoWay: (data?.session?.maxStudents ?? 0) <= 2,
          })
          // Student roster maintained upstream in insights/page.tsx
        } catch {
          // ignore
        }
      }
      loadSession()
      return () => {
        cancelled = true
      }
    }, [insightsProps?.sessionId])

    // Student roster is maintained upstream in insights/page.tsx via socket
    // onStudentJoined / onStudentLeft / onRoomState so it survives CourseBuilder remounts.

    // Countdown timer removed — kept in CourseBuilderInsightsRoute header instead

    // Save tutor assets to API when they change (debounced)
    const saveAssetsTimeoutRef = useRef<NodeJS.Timeout | null>(null)
    const saveAssetsToApi = useCallback(
      async (assets: typeof courseAssets) => {
        try {
          const payloadAssets = assets.map(a => {
            const metadata: Record<string, unknown> = {}
            if (a.folder) metadata.folder = a.folder
            if (a.categories?.length) metadata.categories = a.categories
            return {
              ...a,
              metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
            }
          })

          const res = await fetchWithCsrf('/api/tutor/assets', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ assets: payloadAssets }),
          })

          if (!res.ok) {
            console.error('Failed to save tutor assets')
            return
          }

          const data = await res.json().catch(() => ({}))
          if (Array.isArray(data.blockedDeletions) && data.blockedDeletions.length > 0) {
            const names = data.blockedDeletions
              .map((b: { name?: string }) => b.name)
              .filter(Boolean)
              .slice(0, 3)
              .join(', ')
            const extra =
              data.blockedDeletions.length > 3
                ? ` and ${data.blockedDeletions.length - 3} more`
                : ''
            toast.error(
              `Some assets are still used in courses and were not deleted: ${names}${extra}`
            )
          }
        } catch (error) {
          console.error('Error saving tutor assets:', error)
        }
      },
      // No reactive deps: the callback only reads its `assets` argument and the
      // module-level fetchWithCsrf. A stale `[insightsProps]` here re-created the
      // callback every render and needlessly re-armed the debounced save timer.
      []
    )

    // Explicit asset deletion. The API blocks deletion if the underlying file is
    // referenced by any course, so we call it first and only remove the asset from
    // local state when the server confirms deletion is safe.
    const deleteAsset = useCallback(
      async (assetId: string, assetName: string): Promise<boolean> => {
        try {
          const res = await fetchWithCsrf(`/api/tutor/assets?id=${encodeURIComponent(assetId)}`, {
            method: 'DELETE',
          })

          if (res.status === 409) {
            const data = await res.json().catch(() => ({}))
            const courses = Array.isArray(data.courses) ? data.courses : []
            const list = courses.slice(0, 3).join(', ')
            const extra = courses.length > 3 ? ` and ${courses.length - 3} more` : ''
            toast.error(`Cannot delete "${assetName}" — used in: ${list}${extra}`)
            return false
          }

          if (!res.ok) {
            toast.error(`Failed to delete "${assetName}"`)
            return false
          }

          setCourseAssets(prev => prev.filter(a => a.id !== assetId))
          toast.success(`Deleted "${assetName}"`)
          return true
        } catch (error) {
          console.error('Error deleting asset:', error)
          toast.error(`Failed to delete "${assetName}"`)
          return false
        }
      },
      []
    )

    // Debounced assets save
    useEffect(() => {
      if (!assetsLoadedRef.current) return
      if (skipNextAssetsSaveRef.current) {
        skipNextAssetsSaveRef.current = false
        return
      }
      if (saveAssetsTimeoutRef.current) {
        clearTimeout(saveAssetsTimeoutRef.current)
      }
      saveAssetsTimeoutRef.current = setTimeout(() => {
        saveAssetsToApi(courseAssets)
      }, 2000) // Save after 2 seconds of inactivity

      return () => {
        if (saveAssetsTimeoutRef.current) {
          clearTimeout(saveAssetsTimeoutRef.current)
        }
      }
    }, [courseAssets, saveAssetsToApi])

    // Auto-save task on the fly. Runs immediately when task builder state changes
    // so the lesson tree is never stale when the tutor hits Save. The helper
    // returns the previous array reference when nothing changed, keeping the
    // live-session unsynced-changes detector stable.
    useEffect(() => {
      if (!canEdit) return
      if (!loadedTaskId) return

      setCourseBuilderNodes(prev => {
        const { nextNodes, changed } = buildTaskFlushedNodes(
          prev,
          loadedTaskId,
          taskBuilder,
          taskDmiItems,
          taskDmiVersions,
          dmiDocumentKind.task,
          testPciSource,
          testPciViewMode
        )
        return changed ? nextNodes : prev
      })
    }, [
      taskBuilder.title,
      taskBuilder.details,
      taskBuilder.taskContent,
      taskBuilder.taskPci,
      taskBuilder.timeLimit,
      taskBuilder.pciHistory,
      taskBuilder.pciSpec,
      taskBuilder.pciThread,
      taskBuilder.extensions,
      taskBuilder.sourceDocument,
      taskBuilder.linkPreviews,
      taskBuilder.audioTrack,
      taskDmiItems,
      taskDmiVersions,
      dmiDocumentKind.task,
      testPciSource,
      testPciViewMode,
      loadedTaskId,
    ])

    // Auto-save assessment on the fly. Runs immediately when assessment builder
    // state changes so the lesson tree is never stale when the tutor hits Save.
    // The helper returns the previous array reference when nothing changed, keeping
    // the live-session unsynced-changes detector stable.
    useEffect(() => {
      if (!canEdit) return
      if (!loadedAssessmentId) return

      setCourseBuilderNodes(prev => {
        const { nextNodes, changed } = buildAssessmentFlushedNodes(
          prev,
          loadedAssessmentId,
          assessmentBuilder,
          assessmentDmiItems,
          dmiDocumentKind.assessment
        )
        return changed ? nextNodes : prev
      })
    }, [
      assessmentBuilder.title,
      assessmentBuilder.taskContent,
      assessmentBuilder.taskPci,
      assessmentBuilder.timeLimit,
      assessmentBuilder.pciHistory,
      assessmentBuilder.pciSpec,
      assessmentBuilder.pciThread,
      assessmentBuilder.sourceDocument,
      assessmentBuilder.pages,
      assessmentBuilder.dmiExamBody,
      assessmentBuilder.dmiSubject,
      assessmentBuilder.linkPreviews,
      assessmentDmiItems,
      dmiDocumentKind.assessment,
      testPciSource,
      testPciViewMode,
      loadedAssessmentId,
    ])

    // Sync active builder content to classroom tab when in insights mode
    useEffect(() => {
      if (!insightsActive) return
      if (mainTab !== 'test-pci') return

      let contentToDisplay: string | null = null
      if (mainBuilderTab === 'task' && loadedTaskId) {
        const activeTaskExtension = taskBuilder.activeExtensionId
          ? taskBuilder.extensions.find(ext => ext.id === taskBuilder.activeExtensionId)
          : null
        contentToDisplay = activeTaskExtension
          ? activeTaskExtension.content
          : taskBuilder.taskContent
      } else if (mainBuilderTab === 'assessment' && loadedAssessmentId) {
        contentToDisplay = assessmentBuilder.taskContent
      }
      if (contentToDisplay == null) return
      const classroom = contentToDisplay || ''
      // Bail when unchanged so we don't setState a new object every render
      // (depending on the unstable insightsProps object caused React #185).
      setTestPciContent(prev => (prev.classroom === classroom ? prev : { ...prev, classroom }))
    }, [
      mainBuilderTab,
      loadedTaskId,
      taskBuilder.activeExtensionId,
      taskBuilder.taskContent,
      taskBuilder.extensions,
      loadedAssessmentId,
      assessmentBuilder.taskContent,
      insightsActive,
      mainTab,
    ])

    // Dev mode state for saving (declared early for ref access)
    const [devMode, setDevMode] = useState<'single' | 'multi'>('single')
    const [previewDifficulty, setPreviewDifficulty] = useState<
      'all' | 'beginner' | 'intermediate' | 'advanced'
    >('all')

    // State for course properties (name, description)
    const [coursePropsModal, setCoursePropsModal] = useState({
      isOpen: false,
      name: courseName || '',
      description: courseDescription || '',
      isLive: false,
    })

    // Editing is allowed in all modes (tutors can edit even during live sessions)
    const canEdit = true

    // Sync external course description into modal state when course changes
    useEffect(() => {
      setCoursePropsModal(prev => ({
        ...prev,
        name: courseName !== undefined ? courseName : prev.name,
        description: courseDescription !== undefined ? courseDescription : prev.description,
      }))
    }, [courseName, courseDescription])

    const doSave = useCallback(
      (isAutoSave = false) => {
        // If courseName is missing (e.g. builder-draft), prompt for properties
        if (!courseName?.trim() && !coursePropsModal.name?.trim()) {
          setCoursePropsModal(prev => ({ ...prev, isOpen: true }))
          return
        }

        if (onSave) {
          // Flush any pending task/assessment builder edits into the lesson tree
          // before serializing, so a manual Save can never lose edits that haven't
          // been synced yet.
          const taskFlushed = buildTaskFlushedNodes(
            nodes,
            loadedTaskId,
            taskBuilder,
            taskDmiItems,
            taskDmiVersions,
            dmiDocumentKind.task,
            testPciSource,
            testPciViewMode
          )
          const flushedNodes = buildAssessmentFlushedNodes(
            taskFlushed.nextNodes,
            loadedAssessmentId,
            assessmentBuilder,
            assessmentDmiItems,
            dmiDocumentKind.assessment
          ).nextNodes

          const lessonsToSave = flushedNodes.flatMap(n => n.lessons || [])
          console.log(
            '[CourseBuilder doSave] nodes count:',
            nodes.length,
            'lessons count:',
            lessonsToSave.length
          )
          console.log(
            '[CourseBuilder doSave] lesson ids:',
            lessonsToSave.map((l: any) => l.id)
          )
          console.log(
            '[CourseBuilder doSave] task counts per lesson:',
            lessonsToSave.map((l: any) => (l.tasks || []).length)
          )
          console.log(
            '[CourseBuilder doSave] homework counts per lesson:',
            lessonsToSave.map((l: any) => (l.homework || []).length)
          )

          return onSave(lessonsToSave, {
            developmentMode: devMode,
            previewDifficulty,
            courseName: coursePropsModal.name || courseName,
            courseDescription: coursePropsModal.description,
            isLive: coursePropsModal.isLive,
            isAutoSave,
          })
        }
      },
      [
        nodes,
        courseName,
        coursePropsModal.name,
        coursePropsModal.description,
        devMode,
        previewDifficulty,
        onSave,
        loadedTaskId,
        taskBuilder,
        taskDmiItems,
        taskDmiVersions,
        dmiDocumentKind,
        testPciSource,
        testPciViewMode,
        loadedAssessmentId,
        assessmentBuilder,
        assessmentDmiItems,
      ]
    )

    // Declared above triggerSync so the sync can record the node ref it produces,
    // preventing the sync's own liveNodes clone from being re-detected as a fresh
    // unsynced edit (which previously caused an infinite save/sync toast loop).
    const prevNodesRef = useRef(nodes)

    const handleSyncToLive = useCallback(
      (sourceNodes?: CourseBuilderNode[]) => {
        const cloned = cloneNodes(sourceNodes ?? builderNodes)
        setLiveNodes(cloned)
        return cloned
      },
      [builderNodes, cloneNodes, setLiveNodes]
    )

    // When the active tab enters "live", refresh the live snapshot from the
    // current builder content so edits made in Build don't vanish on Live. This
    // covers parent-driven mode changes (the floating Controls panel) where the
    // change does not pass through the Tabs onValueChange below. Direct Tab
    // clicks sync synchronously in onValueChange and bump prevMainTabRef so this
    // effect skips the redundant second sync. No tab state is mirrored here, so
    // there is no prop/local desync to loop on.
    const prevMainTabRef = useRef<'live' | 'builder' | 'test-pci'>(initialMainTab ?? 'builder')
    useEffect(() => {
      if (mainTab === 'live' && prevMainTabRef.current !== 'live') {
        handleSyncToLive()
        // Entering the live classroom should always land on the Lessons Desk tab.
        setDeskInsightsTabMap(prev => ({ ...prev, [currentInsightsId]: 'lessons' }))
      }
      prevMainTabRef.current = mainTab
    }, [mainTab, handleSyncToLive, currentInsightsId, setDeskInsightsTabMap])

    // Trigger full sync: save → sync to live → emit to session.
    // isAuto suppresses the save/sync toasts so background auto-sync is silent.
    const triggerSync = useCallback(
      async (isAuto = false) => {
        // Wait for the builder save (PUT of builderData) to commit BEFORE
        // emitting course:sync. The server's course:sync handler re-reads
        // builderData from the DB, so emitting before the save resolves would
        // sync the previous content — making edits appear one save behind.
        await doSave(isAuto)

        // In live mode the current `nodes` are liveNodes, which already contain
        // the tutor's latest edits (e.g. an asset loaded during the session).
        // builderNodes may still hold the pre-edit snapshot; cloning builderNodes
        // into liveNodes would overwrite those edits and make the loaded asset
        // disappear. Keep builderNodes in sync with liveNodes and use liveNodes
        // as the sync source.
        let cloned: CourseBuilderNode[]
        if (mainTab === 'live') {
          setBuilderNodes(nodes)
          cloned = handleSyncToLive(nodes)
        } else {
          cloned = handleSyncToLive()
        }
        // In live mode `nodes` becomes this clone; record it so the effect below
        // doesn't treat the sync as a new edit and re-arm another auto-sync.
        prevNodesRef.current = cloned
        onSyncToLiveSession?.(isAuto)
        setHasUnsyncedChanges(false)
        setAskToastShown(false)
      },
      [doSave, handleSyncToLive, onSyncToLiveSession, mainTab, nodes]
    )

    // Track when nodes change during an active session to mark unsynced changes
    useEffect(() => {
      if (!isSessionActive) return
      if (!onSyncToLiveSession) return
      if (nodes === prevNodesRef.current) return
      prevNodesRef.current = nodes
      setHasUnsyncedChanges(true)
    }, [nodes, isSessionActive, onSyncToLiveSession])

    // Notify parent route of unsynced-changes state for the floating Controls panel.
    useEffect(() => {
      onUnsyncedChangesChange?.(hasUnsyncedChanges)
    }, [hasUnsyncedChanges, onUnsyncedChangesChange])

    // Auto-sync effect: watches for content changes and syncs based on mode
    useEffect(() => {
      if (!isSessionActive) return
      if (!onSyncToLiveSession) return
      if (!hasUnsyncedChanges) return

      // Clear any existing timer
      if (syncDebounceRef.current) {
        clearTimeout(syncDebounceRef.current)
        syncDebounceRef.current = null
      }

      if (syncMode === 'auto') {
        // Debounced auto-sync: 3 seconds after last change (silent — no toasts)
        syncDebounceRef.current = setTimeout(() => {
          triggerSync(true)
        }, 3000)
      } else if (syncMode === 'ask' && !askToastShown) {
        // Show confirmation toast once per editing burst
        setAskToastShown(true)
        toast.info('Sync changes to live session?', {
          duration: 10000,
          action: {
            label: 'Sync Now',
            onClick: () => triggerSync(),
          },
          cancel: {
            label: 'Later',
            onClick: () => {
              // Keep hasUnsyncedChanges true, allow re-prompt later
              setAskToastShown(false)
            },
          },
          onDismiss: () => setAskToastShown(false),
        })
      }

      return () => {
        if (syncDebounceRef.current) {
          clearTimeout(syncDebounceRef.current)
        }
      }
    }, [
      hasUnsyncedChanges,
      syncMode,
      isSessionActive,
      onSyncToLiveSession,
      askToastShown,
      triggerSync,
    ])

    // Expose save method via ref
    useImperativeHandle(
      ref,
      () => ({
        save: doSave,
        // When a session is open, the manual Save button must also push the
        // edits into the live session. Otherwise Save persists to the DB but
        // the live view keeps showing stale content (it only refreshes on a
        // course:sync emit). triggerSync saves AND emits course:sync. Gate on
        // sessionId (not status === 'active'), since a stale session list could
        // otherwise silently suppress the sync on an explicit save.
        saveAll: (isAuto = false) =>
          insightsProps?.sessionId && onSyncToLiveSession ? triggerSync(isAuto) : doSave(isAuto),
        syncToLive: handleSyncToLive,
        getLessons: () => {
          // Return the lesson tree with any pending task/assessment builder edits
          // applied, so callers (e.g. template creation) see the latest state.
          const taskFlushed = buildTaskFlushedNodes(
            nodes,
            loadedTaskId,
            taskBuilder,
            taskDmiItems,
            taskDmiVersions,
            dmiDocumentKind.task,
            testPciSource,
            testPciViewMode
          )
          const flushedNodes = buildAssessmentFlushedNodes(
            taskFlushed.nextNodes,
            loadedAssessmentId,
            assessmentBuilder,
            assessmentDmiItems,
            dmiDocumentKind.assessment
          ).nextNodes
          return flushedNodes.flatMap(n => n.lessons || [])
        },
        openVideo: () => {
          if (!sessionContext?.roomUrl) return
          openVideoOverlay({
            roomUrl: sessionContext.roomUrl,
            token: sessionContext.token,
            autoRecord: !isStudentView,
            isTutor: true,
            twoWay: sessionContext.twoWay,
          })
        },
        triggerSync: () => {
          if (onSyncToLiveSession) triggerSync()
        },
      }),
      [
        doSave,
        handleSyncToLive,
        nodes,
        insightsProps?.sessionId,
        onSyncToLiveSession,
        triggerSync,
        sessionContext?.roomUrl,
        sessionContext?.token,
        isStudentView,
        openVideoOverlay,
        loadedTaskId,
        taskBuilder,
        taskDmiItems,
        taskDmiVersions,
        dmiDocumentKind,
        testPciSource,
        testPciViewMode,
        loadedAssessmentId,
        assessmentBuilder,
        assessmentDmiItems,
      ]
    )

    const trackObjectUrl = useCallback((url: string) => {
      if (url.startsWith('blob:')) {
        objectUrlsRef.current.push(url)
      }
      return url
    }, [])

    /**
     * Best-effort GCS cleanup for orphaned file keys.
     * Called when documents are replaced or removed client-side.
     */
    const cleanupGcsFiles = useCallback(async (keys: string[]) => {
      if (keys.length === 0) return
      try {
        await fetchWithCsrf('/api/uploads/cleanup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ keys }),
        })
      } catch {
        // Best-effort: ignore cleanup failures
      }
    }, [])

    /**
     * Collect all fileKey values from a task and its extensions.
     */
    const collectTaskFileKeys = useCallback((task: Task): string[] => {
      const keys: string[] = []
      if (task.sourceDocument?.fileKey) keys.push(task.sourceDocument.fileKey)
      if (task.audioTrack?.fileKey) keys.push(task.audioTrack.fileKey)
      for (const ext of task.extensions || []) {
        if (ext.sourceDocument?.fileKey) keys.push(ext.sourceDocument.fileKey)
        if (ext.audioTrack?.fileKey) keys.push(ext.audioTrack.fileKey)
      }
      return keys
    }, [])

    /**
     * Collect all fileKey values from an assessment/homework.
     */
    const collectAssessmentFileKeys = useCallback((assessment: Assessment): string[] => {
      const keys: string[] = []
      if (assessment.sourceDocument?.fileKey) keys.push(assessment.sourceDocument.fileKey)
      return keys
    }, [])

    /**
     * Collect all fileKey values from a lesson (tasks, assessments, content, docs).
     */
    const collectLessonFileKeys = useCallback(
      (lesson: Lesson): string[] => {
        const keys: string[] = []
        for (const task of lesson.tasks || []) {
          keys.push(...collectTaskFileKeys(task))
        }
        for (const assessment of lesson.homework || []) {
          keys.push(...collectAssessmentFileKeys(assessment))
        }
        for (const content of lesson.content || []) {
          if (content.sourceDocument?.fileKey) keys.push(content.sourceDocument.fileKey)
        }
        return keys
      },
      [collectTaskFileKeys, collectAssessmentFileKeys]
    )

    const cloneTask = (task: Task): Task => ({
      ...task,
      id: `task-${generateId()}`,
      sourceDocument: deepCloneSourceDocument(task.sourceDocument),
      extensions: (task.extensions || []).map(ext => ({
        ...ext,
        id: `ext-${generateId()}`,
        sourceDocument: deepCloneSourceDocument(ext.sourceDocument),
      })),
    })

    const cloneAssessment = (assessment: Assessment): Assessment => ({
      ...assessment,
      id: `homework-${generateId()}`,
      sourceDocument: deepCloneSourceDocument(assessment.sourceDocument),
    })

    const findTaskById = useCallback(
      (id: string): Task | null => {
        for (const mod of nodes) {
          for (const lesson of mod.lessons) {
            const task = lesson.tasks?.find(t => t.id === id)
            if (task) return task
          }
        }
        return null
      },
      [nodes]
    )

    // The lesson id that contains a given task/assessment/homework item, so a
    // deploy can be tagged with the real lesson (not "Lesson 1").
    const findLessonIdForItem = useCallback(
      (id: string): string | undefined => {
        for (const mod of nodes) {
          for (const lesson of mod.lessons) {
            if (
              lesson.tasks?.some(t => t.id === id) ||
              lesson.assessments?.some(a => a.id === id) ||
              lesson.homework?.some(h => h.id === id)
            ) {
              return lesson.id
            }
          }
        }
        return undefined
      },
      [nodes]
    )

    const findAssessmentById = useCallback(
      (id: string): Assessment | null => {
        const search = (list: CourseBuilderNode[]) => {
          for (const mod of list) {
            for (const lesson of mod.lessons) {
              const assessment = lesson.homework?.find(h => h.id === id)
              if (assessment) return assessment
            }
          }
          return null
        }
        // In live mode, `nodes` reflects liveNodes. A tutor may upload an
        // assessment directly in the classroom before auto-sync has promoted it
        // to liveNodes, so fall back to builderNodes when missing.
        return search(nodes) || search(builderNodes)
      },
      [nodes, builderNodes]
    )

    // The DMI currently loaded in the live Classroom — preferred from the
    // builder state, else from the loaded task/assessment. Hoisted to the
    // component scope so both the Classroom toolbar "View DMI" button and the
    // modal below can use it.
    const liveDmiItems: DMIQuestion[] =
      mainTab === 'live'
        ? assessmentDmiItems.length > 0
          ? assessmentDmiItems
          : taskDmiItems.length > 0
            ? taskDmiItems
            : (testPciSource === 'assessment'
                ? findAssessmentById(loadedAssessmentId || '')?.dmiItems
                : findTaskById(loadedTaskId || '')?.dmiItems) || []
        : []

    const moveToHomework = useCallback(
      (nodeId: string, lessonId: string, type: 'task' | 'assessment', item: Task | Assessment) => {
        const base = DEFAULT_HOMEWORK(
          nodes.flatMap(m => m.lessons.flatMap(l => l.homework || [])).length,
          'homework'
        )
        // Rename on collision with the target lesson's existing homework (the
        // moved item itself is excluded — it's removed below).
        const targetHwTitles = new Set<string>(
          (nodes.find(m => m.id === nodeId)?.lessons.find(l => l.id === lessonId)?.homework || [])
            .filter(h => h.id !== item.id)
            .map(h => (h.title || '').trim())
        )
        const landedTitle = uniqueMovedTitle(item.title || 'Task', targetHwTitles)
        const homeworkItem: Assessment =
          type === 'task'
            ? {
                ...base,
                id: `hw-${generateId()}`,
                title: landedTitle,
                description: (item as Task).description || '',
                instructions: (item as Task).instructions || '',
                dmiItems: (item as Task).dmiItems || [],
                sourceDocument: deepCloneSourceDocument((item as Task).sourceDocument),
              }
            : {
                ...cloneAssessment(item as Assessment),
                id: `hw-${generateId()}`,
                title: landedTitle,
                category: 'homework' as const,
              }
        setCourseBuilderNodes(prev =>
          prev.map(mod => {
            if (mod.id !== nodeId) return mod
            return {
              ...mod,
              lessons: mod.lessons.map(les => {
                if (les.id !== lessonId) return les
                if (type === 'task') {
                  const newTasks = (les.tasks || []).filter(t => t.id !== item.id)
                  return {
                    ...les,
                    tasks: newTasks,
                    homework: [...(les.homework || []), homeworkItem],
                  }
                }
                const newAssessments = (les.assessments || []).filter(a => a.id !== item.id)
                const newHwList = (les.homework || [])
                  .filter(h => h.id !== item.id)
                  .concat([homeworkItem])
                return { ...les, assessments: newAssessments, homework: newHwList }
              }),
            }
          })
        )
        if (type === 'task') {
          if (loadedTaskId === item.id) {
            setSelectedItem({ type: 'homework', id: homeworkItem.id })
            loadAssessmentIntoBuilder(homeworkItem)
            setMainBuilderTab('assessment')
          }
          setLoadedTaskId(null)
          setTaskBuilder({
            title: '',
            taskContent: '',
            taskPci: '',
            details: '',
            extensions: [],
            activeExtensionId: null,
            linkPreviews: [],
            audioTrack: null,
          })
        } else {
          if (loadedAssessmentId === item.id) {
            setSelectedItem({ type: 'homework', id: homeworkItem.id })
            loadAssessmentIntoBuilder(homeworkItem)
          }
          setLoadedAssessmentId(null)
          setAssessmentBuilder({
            title: '',
            taskContent: '',
            taskPci: '',
            details: '',
            extensions: [],
            activeExtensionId: null,
            pages: [''],
            activePageIndex: 0,
            linkPreviews: [],
          })
        }

        // Auto-deploy to student homework folder
        if (insightsProps?.onDeployTask) {
          deployTaskWithDialog({
            id: homeworkItem.id,
            title: homeworkItem.title || 'Homework',
            content: homeworkItem.description || '',
            source: 'homework',
            // Student-safe projection (strips answer key incl. matching pairs /
            // hotspot regions). See toStudentDmiItem.
            dmiItems: homeworkItem.dmiItems?.map(toStudentDmiItem) || [],
            // Answer key + marks for server-side grading (never sent to students).
            answerKey:
              homeworkItem.dmiItems?.map(i => ({
                id: i.id,
                answer: i.answer,
                acceptableVariants: i.acceptableVariants,
                marks: i.marks,
              })) || [],
            answerReveal: 'instant',
            deployedAt: Date.now(),
            polls: [],
            questions: [],
            sourceDocument: homeworkItem.sourceDocument
              ? {
                  fileName: homeworkItem.sourceDocument.fileName,
                  fileUrl: homeworkItem.sourceDocument.fileUrl,
                  fileKey: homeworkItem.sourceDocument.fileKey,
                  mimeType: homeworkItem.sourceDocument.mimeType || 'application/pdf',
                }
              : undefined,
          })
        }

        // Also emit direct homework assignment event for real-time student notification
        if (insightsProps?.socket && insightsProps?.sessionId) {
          insightsProps.socket.emit('homework:assigned', {
            roomId: insightsProps.sessionId,
            homework: {
              id: homeworkItem.id,
              title: homeworkItem.title || 'Homework',
              content: homeworkItem.description || '',
              dmiItems: homeworkItem.dmiItems || [],
              sourceDocument: homeworkItem.sourceDocument,
            },
          })
        }

        toast.success('Moved to homework')
      },
      [cloneAssessment, loadAssessmentIntoBuilder, nodes, insightsProps]
    )

    const cloneLesson = (lesson: Lesson, order: number): Lesson => ({
      ...lesson,
      id: `lesson-${generateId()}`,
      order,
      tasks: (lesson.tasks || []).map(cloneTask),
      homework: (lesson.homework || []).map(cloneAssessment),
    })

    // Grade a single assessment DMI question's test answer against THAT
    // question's basis (its rubric + model answer + the assessment PCI), honoring
    // the "Test with" basis debug filter. Mirrors production per-question grading;
    // result is shown inline under the question.
    const gradeTestDmiItem = async (item: DMIQuestion) => {
      const key = `${testPciActiveTab}:${item.id}`
      const answer = (testDmiAnswers[key] || '').trim()
      if (!answer) return
      setTestDmiResults(prev => ({ ...prev, [key]: { loading: true } }))

      const usesPci = testPciBasis === 'all' || testPciBasis === 'pci'
      const usesRubric = testPciBasis === 'all' || testPciBasis === 'rubric'
      const usesModel = testPciBasis === 'all' || testPciBasis === 'model'
      try {
        const res = await fetchWithCsrf('/api/tutor/test-grade', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pci: usesPci ? assessmentBuilder.taskPci : '',
            pciSpec: usesPci ? assessmentBuilder.pciSpec : undefined,
            rubric: usesRubric ? item.rubric || '' : '',
            modelAnswer: usesModel ? item.answer || '' : '',
            questionText: item.questionText || '',
            responseType: typeof item.responseType === 'string' ? item.responseType : undefined,
            sourceDependencies: Array.isArray(item.sourceDependencies)
              ? item.sourceDependencies
              : undefined,
            answer,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data?.error || 'Failed to grade')
        if (!data.hasBasis) {
          const noPolicy = 'No policy was set for this class'
          setTestDmiResults(prev => ({
            ...prev,
            [key]: { feedback: noPolicy },
          }))
          appendClassroomAiMessage(noPolicy, 'SAI')
          return
        }
        setTestDmiResults(prev => ({
          ...prev,
          [key]: { score: data.score ?? null, feedback: data.feedback || 'Graded.' },
        }))
      } catch (e) {
        setTestDmiResults(prev => ({
          ...prev,
          [key]: { feedback: e instanceof Error ? e.message : 'Failed to grade' },
        }))
      }
    }

    // Live-style deterministic auto-grade preview for a single DMI answer.
    // This matches the socket `task:complete` grading path used in live sessions.
    const autoGradeTestDmiItem = async (item: DMIQuestion) => {
      const key = `${testPciActiveTab}:${item.id}`
      const answer = (testDmiAnswers[key] || '').trim()
      if (!answer) return
      setTestDmiAutoResults(prev => ({
        ...prev,
        [key]: {
          loading: true,
          score: null,
          questionResults: null,
          gradable: 0,
          correct: 0,
          needsReview: 0,
          pointsPossible: 0,
          pointsEarned: 0,
        },
      }))
      try {
        const res = await fetchWithCsrf('/api/tutor/auto-grade-preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: [
              {
                id: String(item.id),
                answer: item.answer || '',
                marks: item.marks,
                questionText: item.questionText,
              },
            ],
            answers: { [String(item.id)]: answer },
          }),
        })
        const data = (await res.json().catch(() => ({}))) as AutoGradeResult
        if (!res.ok)
          throw new Error((data as unknown as { error?: string }).error || 'Failed to auto-grade')
        setTestDmiAutoResults(prev => ({ ...prev, [key]: { ...data, loading: false } }))
      } catch (e) {
        setTestDmiAutoResults(prev => ({
          ...prev,
          [key]: {
            loading: false,
            score: null,
            questionResults: null,
            gradable: 0,
            correct: 0,
            needsReview: 0,
            pointsPossible: 0,
            pointsEarned: 0,
          },
        }))
        toast.error(e instanceof Error ? e.message : 'Failed to auto-grade')
      }
    }

    // Handle Test PCI answer submission with AI scoring
    const handleTestPciSubmit = async () => {
      const currentInput = testPciInputs[testPciActiveTab] || ''
      if (!currentInput.trim() || testPciLoading) return

      const answer = currentInput.trim()
      setTestPciInputs(prev => ({ ...prev, [testPciActiveTab]: '' }))
      setTestPciLoading(true)

      // Get PCI content from the active task. Extensions share the base task's
      // marking policy, so always read from the base task's PCI.
      const pciContent = testPciSource === 'task' ? taskBuilder.taskPci : assessmentBuilder.taskPci

      // Determine which tabs to update
      const tabsToUpdate: string[] = []
      if (testPciActiveTab === 'classroom') {
        // Classroom goes to both students
        tabsToUpdate.push('classroom', 'student1', 'student2')
      } else {
        // Individual student tab
        tabsToUpdate.push(testPciActiveTab)
      }

      // Update content for all affected tabs
      setTestPciContent(prev => {
        const newContent = { ...prev }
        tabsToUpdate.forEach(tab => {
          newContent[tab] = (newContent[tab] ? newContent[tab] + '\n' : '') + `Tutor: ${answer}`
        })
        return newContent
      })

      // The FULL marking basis for this item — the same one production grading
      // uses: free-text PCI + structured spec + the DMI rubric/model answers.
      const pciSpec =
        testPciSource === 'task'
          ? // Extensions carry only a free-text PCI (no structured spec).
            taskBuilder.activeExtensionId
            ? undefined
            : taskBuilder.pciSpec
          : assessmentBuilder.pciSpec
      const dmiItems = testPciSource === 'task' ? taskDmiItems : assessmentDmiItems
      const label = (d: DMIQuestion) => d.questionLabel || d.questionText || ''
      const qid = (d: DMIQuestion) => String(d.id ?? d.questionNumber ?? '')
      // When the tutor picked a specific question, grade against THAT question's
      // basis only — exactly like production per-question grading. Otherwise fall
      // back to the whole scheme (a policy test across every question).
      const selectedItem = testPciQuestionId
        ? dmiItems.find(d => qid(d) === testPciQuestionId)
        : undefined
      const rubric = selectedItem
        ? selectedItem.rubric || ''
        : dmiItems
            .map(d => (d.rubric ? `${label(d)}: ${d.rubric}`.trim() : ''))
            .filter(Boolean)
            .join('\n')
      const modelAnswer = selectedItem
        ? selectedItem.answer || ''
        : dmiItems
            .map(d => (d.answer ? `${label(d)}: ${d.answer}`.trim() : ''))
            .filter(Boolean)
            .join('\n')
      // Per-question metadata (only meaningful for a single selected question).
      const questionText = selectedItem?.questionText || ''
      const responseType =
        selectedItem && typeof selectedItem.responseType === 'string'
          ? selectedItem.responseType
          : undefined
      const sourceDependencies =
        selectedItem && Array.isArray(selectedItem.sourceDependencies)
          ? selectedItem.sourceDependencies
          : undefined

      // Append an "AI Coach: …" line to the affected tabs' transcripts.
      const recordNote = (note: string) =>
        setTestPciContent(prev => {
          const newContent = { ...prev }
          tabsToUpdate.forEach(tab => {
            newContent[tab] =
              (newContent[tab] ? newContent[tab] + '\n\n' : '') + `AI Coach: ${note}`
          })
          return newContent
        })
      // Only real grades go into the scores list — no fabricated 0/50 for the
      // no-basis / couldn't-grade cases.
      const recordScore = (score: number, feedback: string) => {
        recordNote(feedback)
        setTestPciScores(prev => {
          const newScores = { ...prev }
          tabsToUpdate.forEach(tab => {
            newScores[tab] = [
              ...(newScores[tab] || []),
              { score, feedback: `Answer: ${answer}\n${feedback}` },
            ]
          })
          return newScores
        })
      }

      // DEBUG basis isolation (test-tab only): drop the bases the tutor didn't
      // pick so grading rests on just the selected one. 'all' keeps everything.
      const usesPci = testPciBasis === 'all' || testPciBasis === 'pci'
      const usesRubric = testPciBasis === 'all' || testPciBasis === 'rubric'
      const usesModel = testPciBasis === 'all' || testPciBasis === 'model'

      try {
        // Grade through the shared engine — identical to what students get.
        const response = await fetchWithCsrf('/api/tutor/test-grade', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pci: usesPci ? pciContent : '',
            pciSpec: usesPci ? pciSpec : undefined,
            rubric: usesRubric ? rubric : '',
            modelAnswer: usesModel ? modelAnswer : '',
            questionText,
            responseType,
            sourceDependencies,
            answer,
          }),
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data?.error || 'Failed to grade')

        if (!data.hasBasis) {
          const noPolicy = 'No policy was set for this class'
          appendClassroomAiMessage(noPolicy, 'SAI')
          toast.warning(noPolicy)
          return
        }
        if (data.aiUnavailable) {
          recordNote('AI grading is unavailable right now — please try again.')
          toast.error('AI grading is unavailable right now.')
          return
        }
        if (typeof data.score !== 'number') {
          recordNote('Couldn’t grade this answer — run it again.')
          toast.error('Couldn’t grade — please try again.')
          return
        }

        recordScore(data.score, data.feedback || 'No feedback provided')
        toast.success(`Answer scored: ${data.score}%`)
        // Tutor-only: the PCI-override note + any guardrail warnings (never shown
        // to students) so the tutor can vet the grading during testing.
        if (data.pciNote) toast.message(`PCI note: ${data.pciNote}`)
        if (Array.isArray(data.guardrailWarnings)) {
          for (const w of data.guardrailWarnings) {
            toast.warning(`Guardrail ${w.ruleId}: ${w.message}`)
          }
        }
      } catch (error) {
        recordNote(`Error - ${error instanceof Error ? error.message : 'Unknown error'}`)
        toast.error('Failed to score answer')
      } finally {
        setTestPciLoading(false)
      }
    }

    // Build a same-origin proxy URL for fetching a stored file. Prefer the by-key
    // streaming path (?key=) when we have the storage key: it downloads via the
    // service account's read access and is resilient to signed-URL problems — a
    // missing signBlob permission makes "signed" URLs fall back to public URLs
    // that 403 under uniform bucket-level access (the cause of "Failed to fetch
    // PDF"). Fall back to ?url= for non-GCS or keyless sources.
    const proxyFetchUrl = (fileUrl: string, fileKey?: string): string => {
      if (
        fileKey &&
        /^(?:(?:documents|assets|resources|messages|audio)\/|tutors\/[^/]+\/resources\/)/.test(
          fileKey
        ) &&
        !fileKey.includes('..')
      ) {
        return `/api/proxy-file?key=${encodeURIComponent(fileKey)}`
      }
      if (fileUrl.startsWith('http://') || fileUrl.startsWith('https://')) {
        return `/api/proxy-file?url=${encodeURIComponent(fileUrl)}`
      }
      return fileUrl
    }

    // Helper: render PDF pages to base64 JPEG images.
    // scale/quality can be raised for scanned/image-only PDFs so small worksheet
    // text and math notation remain readable for the vision model.
    const renderPdfToImages = async (
      pdfUrl: string,
      maxPages = 3,
      fileKey?: string,
      options?: { scale?: number; quality?: number }
    ): Promise<string[]> => {
      const { scale = 1.0, quality = 0.8 } = options ?? {}
      try {
        // Proxy through our API to avoid CORS issues (e.g. GCS); by key when possible.
        const fetchUrl = proxyFetchUrl(pdfUrl, fileKey)
        const response = await fetch(fetchUrl)
        if (!response.ok) throw new Error('Failed to fetch PDF')
        const arrayBuffer = await response.arrayBuffer()
        const pdfjs = await import('pdfjs-dist')
        if (typeof window !== 'undefined') {
          const opts = (pdfjs as { GlobalWorkerOptions?: { workerSrc?: string } })
            .GlobalWorkerOptions
          if (opts && !opts.workerSrc) {
            opts.workerSrc = '/pdf.worker.min.mjs'
          }
        }
        const doc = await pdfjs.getDocument({ data: arrayBuffer }).promise
        const images: string[] = []
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas context not available')

        for (let i = 1; i <= Math.min(maxPages, doc.numPages); i++) {
          const page = await doc.getPage(i)
          const viewport = page.getViewport({ scale })
          canvas.width = viewport.width
          canvas.height = viewport.height
          await page.render({ canvasContext: ctx, viewport }).promise
          images.push(canvas.toDataURL('image/jpeg', quality))
        }
        return images
      } catch (error) {
        console.error('PDF to image conversion error:', error)
        throw error
      }
    }

    // Downscale an image (data / object URL) to a bounded JPEG data URL so a
    // high-resolution scan or embedded figure stays well under the payload/token
    // budget. Uses window.Image because the bare `Image` identifier is a type in
    // this module.
    const imageSrcToBoundedDataUrl = (src: string, maxDim = 2000): Promise<string> =>
      new Promise((resolve, reject) => {
        const img = new window.Image()
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1))
          const canvas = document.createElement('canvas')
          canvas.width = Math.max(1, Math.round(img.width * scale))
          canvas.height = Math.max(1, Math.round(img.height * scale))
          const ctx = canvas.getContext('2d')
          if (!ctx) return reject(new Error('Canvas context not available'))
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
          resolve(canvas.toDataURL('image/jpeg', 0.8))
        }
        img.onerror = () => reject(new Error('Image could not be loaded'))
        img.src = src
      })

    // Figure images for a NON-PDF document, so the vision model can see diagrams
    // that text/OCR extraction drops:
    //   • image document → the image itself (one page), downscaled
    //   • Word .docx     → the raster images embedded in it (word/media/*)
    // Returns [] for anything we can't render, leaving generation on text alone.
    const renderNonPdfFigures = async (doc: {
      fileUrl?: string
      fileKey?: string
      mimeType?: string
      fileName?: string
    }): Promise<string[]> => {
      const isImage = !!doc.mimeType?.startsWith('image/')
      const isOffice =
        doc.mimeType === 'application/msword' ||
        doc.mimeType === 'application/vnd.ms-powerpoint' ||
        doc.mimeType ===
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        doc.mimeType ===
          'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
        /\.(docx?|pptx?)$/i.test(doc.fileName || '')

      if (isImage) {
        const response = await fetch(proxyFetchUrl(doc.fileUrl || '', doc.fileKey))
        if (!response.ok) throw new Error('Failed to fetch image')
        const objectUrl = URL.createObjectURL(await response.blob())
        try {
          return [await imageSrcToBoundedDataUrl(objectUrl)]
        } finally {
          URL.revokeObjectURL(objectUrl)
        }
      }

      // Word / PowerPoint (modern or legacy .doc/.ppt) — convert to PDF on the
      // server via LibreOffice, which renders the TRUE document (text, raster
      // images, AND vector shapes / hand-drawn diagrams, and reads legacy
      // binaries), then rasterise the pages. This captures figures the OOXML
      // media folder can't. Needs a durable fileKey to read from storage.
      if (isOffice && doc.fileKey) {
        const res = await fetchWithCsrf('/api/ai/office-to-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileKey: doc.fileKey, fileName: doc.fileName }),
        })
        if (!res.ok) throw new Error(`Office-to-PDF conversion failed (${res.status})`)
        const objectUrl = URL.createObjectURL(await res.blob())
        try {
          return await renderPdfToImages(objectUrl, 8)
        } finally {
          URL.revokeObjectURL(objectUrl)
        }
      }

      return []
    }

    // Extract the selectable text of EVERY page of a PDF. Used in preference to
    // page-images for digital papers so a long multi-page question paper is fully
    // captured (image analysis is capped at a few pages). Returns '' if the PDF
    // has no extractable text (e.g. a scan) so the caller can fall back to images.
    const extractPdfText = async (
      pdfUrl: string,
      maxPages = 30,
      fileKey?: string
    ): Promise<string> => {
      try {
        const fetchUrl = proxyFetchUrl(pdfUrl, fileKey)
        const response = await fetch(fetchUrl)
        if (!response.ok) throw new Error('Failed to fetch PDF')
        const arrayBuffer = await response.arrayBuffer()
        const pdfjs = await import('pdfjs-dist')
        if (typeof window !== 'undefined') {
          const opts = (pdfjs as { GlobalWorkerOptions?: { workerSrc?: string } })
            .GlobalWorkerOptions
          if (opts && !opts.workerSrc) opts.workerSrc = '/pdf.worker.min.mjs'
        }
        const doc = await pdfjs.getDocument({ data: arrayBuffer }).promise
        const parts: string[] = []
        for (let i = 1; i <= Math.min(maxPages, doc.numPages); i++) {
          const page = await doc.getPage(i)
          const tc = await page.getTextContent()
          const pageText = (tc.items as Array<{ str?: string }>)
            .map(it => it.str ?? '')
            .join(' ')
            .replace(/[ \t]+/g, ' ')
            .trim()
          if (pageText) parts.push(`--- Page ${i} ---\n${pageText}`)
        }
        return parts.join('\n\n')
      } catch (error) {
        console.error('PDF text extraction error:', error)
        return ''
      }
    }

    // Past papers often open with cover pages, a table of contents, and exam
    // instructions before any questions (e.g. an AP practice exam's questions
    // start ~page 23 of 110). Drop that leading front matter so the real
    // questions reach the model instead of being crowded out of the token
    // budget — and so the classifier isn't biased toward "study material" by
    // pages of administrative prose. Anchored on the first TRUE multiple-choice
    // item (a number followed by lettered options); a table-of-contents listing
    // won't match this, so it's safe.
    const focusOnQuestions = (raw: string): string => {
      if (raw.length < 6000) return raw
      const firstMcq = raw.search(
        /(?:^|\n)\s*\d{1,3}\.\s[\s\S]{0,600}?\(A\)[\s\S]{0,500}?\(B\)[\s\S]{0,500}?\(C\)/
      )
      // Only trim when there's substantial front matter before the questions.
      return firstMcq > 1500 ? raw.slice(firstMcq) : raw
    }

    // Per-question DMI edits, row add/remove, and the board/subject context
    // all live in their own hook (reextractRefs is kept available there).
    const { applyDmiEdit, removeDmiItem, addDmiItem, setExamContext } = useDmiEditor({
      taskDmiItems,
      assessmentDmiItems,
      setTaskDmiItems,
      setAssessmentDmiItems,
      setTaskDmiVersions,
      setAssessmentExamContext: patch => setAssessmentBuilder(prev => ({ ...prev, ...patch })),
      testPciViewMode,
    })

    // Marking-scheme upload (extract → parse → fill/append) lives in its own hook.
    const {
      markingSchemeLoading,
      markingSchemeInputRef,
      recentlyAddedRowIds,
      dmiRowsRef,
      handleMarkingSchemeFile,
    } = useMarkingScheme({
      taskDmiItems,
      assessmentDmiItems,
      setTaskDmiItems,
      setAssessmentDmiItems,
      taskDmiVersions,
      setTaskDmiVersions,
      assessmentDmiExamBody: assessmentBuilder.dmiExamBody,
      assessmentDmiSubject: assessmentBuilder.dmiSubject,
      testPciViewMode,
      taskBuilder,
      assessmentBuilder,
      designatedFolder,
      courseName,
      setExamContext,
    })

    // Persist the Guided-form Subject back to the course's categories so it
    // reflects on the Course details page (Model A, item 5). Replaces the
    // primary category, preserving any additional ones. Best-effort — the local
    // override already reflects it in the form. The PATCH route is auth-only.
    const persistCourseCategory = useCallback(
      async (cat: string) => {
        if (!courseId || !cat) return
        const next =
          liveCourseCategories.length > 0
            ? [cat, ...liveCourseCategories.slice(1).filter(c => c !== cat)]
            : [cat]
        try {
          await fetchWithCsrf(`/api/tutor/courses/${courseId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ categories: next }),
          })
        } catch {
          // best-effort — the form already reflects it via the local override
        }
      },
      [courseId, liveCourseCategories]
    )

    // Board/Subject changes from the PCI Guided form. Subject (a course category)
    // drives the DMI exam context AND writes back to the course; Board overrides
    // the derived examBody on the DMI.
    const handlePciExamContextChange = useCallback(
      (source: 'task' | 'assessment', patch: { category?: string; board?: string }) => {
        if (patch.category !== undefined) {
          const cat = patch.category
          const derived = deriveExamContext(cat || null, courseName)
          setCourseCategoryOverride(cat)
          setPciBoardOverride(null) // re-derive the board from the new subject
          setExamContext(source, { examBody: derived.examBody, subject: derived.subject ?? cat })
          void persistCourseCategory(cat)
        }
        if (patch.board !== undefined) {
          setPciBoardOverride(patch.board)
          setExamContext(source, { examBody: patch.board })
        }
      },
      [courseName, setExamContext, persistCourseCategory]
    )

    // Generate DMI using AI from content or PDF images with versioning.
    // `questionSpec` is supplied (via the spec dialog) when the source is study
    // material and the tutor has chosen which question types/counts to generate.
    const handleGenerateDMI = async (
      type: 'task' | 'assessment',
      questionSpec?: Array<{ type: DmiQuestionType; count: number }>,
      documentKindOverride?: 'question_paper' | 'study_material',
      skipFormatPrompt?: boolean,
      contentSourceOverride?: 'document' | 'text'
    ) => {
      const isTask = type === 'task'
      const builder = isTask ? taskBuilder : assessmentBuilder
      const activeExt =
        isTask && taskBuilder.activeExtensionId
          ? taskBuilder.extensions.find(e => e.id === taskBuilder.activeExtensionId)
          : null
      const content = activeExt ? activeExt.content : builder.taskContent
      const sourceDoc = isTask
        ? activeExt?.sourceDocument || taskSourceDocument || taskBuilder.sourceDocument
        : currentAssessmentDocument

      const hasContent = content.trim().length > 0
      // Accept a fileKey-only PDF (assets stored by storage key with an empty
      // fileUrl): the extractor/renderer below already fall back to the by-key
      // proxy. Requiring fileUrl here silently skipped PDF reading for
      // asset-library uploads, so auto-generation produced nothing.
      const hasPdf =
        sourceDoc?.mimeType === 'application/pdf' && !!(sourceDoc.fileUrl || sourceDoc.fileKey)

      if (!hasContent && !hasPdf) {
        toast.error('Please add Assessment content or load a PDF first')
        return
      }

      // Detect a source disagreement up front (used by the chooser below), and
      // on a fresh, user-initiated generate (no in-flight dialog choices) clear
      // any remembered content-source pick so a stale one can't leak into the new
      // run. Every downstream re-invocation carries a spec/kind/skip/source arg,
      // so the pick stays alive through the rest of the chain.
      const normalizeText = (s: string) => s.replace(/\s+/g, ' ').trim()
      const docExtractedText = normalizeText(sourceDoc?.extractedText || '')
      const typedText = normalizeText(content)
      const sourcesDisagree = !!hasPdf && typedText.length > 0 && typedText !== docExtractedText
      if (!questionSpec && !documentKindOverride && !skipFormatPrompt && !contentSourceOverride) {
        dmiContentSourceRef.current = null
      }

      // Route the pre-generation dialog chain via the tested pure gate. Format
      // BEFORE source: a multiple-choice paper is built locally and never reads
      // the content, so it returns at the format step and is never asked which
      // source to use. Free-response then asks the source chooser only when a PDF
      // is attached AND the text box was edited away from the document's own
      // extraction (the two genuinely disagree) and no pick has been made yet.
      // The pick persists in a ref across the rest of the resolve chain
      // (kind → spec). See dmi-generate-gate.ts + its tests for the invariants.
      const contentSource = contentSourceOverride ?? dmiContentSourceRef.current ?? undefined
      const dmiGate = nextDmiGate({
        type,
        hasQuestionSpec: !!questionSpec,
        hasDocumentKindOverride: !!documentKindOverride,
        skipFormatPrompt: !!skipFormatPrompt,
        contentSource,
        sourcesDisagree,
      })
      if (dmiGate === 'source') {
        setDmiSourceDialog({ type })
        return
      }
      // 'text' → generate from the typed text and skip the PDF file entirely.
      const effectiveHasPdf = hasPdf && contentSource !== 'text'

      setDmiGenerating(true)
      dmiGeneratingTypeRef.current = type
      const dmiController = new AbortController()
      dmiAbortControllerRef.current = dmiController
      try {
        let pdfPages: string[] | undefined
        let pdfText: string | undefined
        let isImageOnlyPdf = false
        if (effectiveHasPdf) {
          toast.info('Analyzing PDF with AI...')
          // Prefer full-text extraction so EVERY page of a multi-page paper is
          // captured (image analysis is capped at a few pages and would miss
          // later questions). Read enough pages to clear any front matter and
          // reach the questions, then drop the leading cover/instructions so the
          // budget is spent on the actual questions. Fall back to page images
          // for scanned PDFs.
          const extracted = await extractPdfText(sourceDoc.fileUrl, 60, sourceDoc.fileKey)
          const extractedTrimmed = extracted.trim()
          const priorText = (sourceDoc.extractedText || '').trim()
          isImageOnlyPdf = extractedTrimmed.length <= 200 && priorText.length <= 200
          if (extractedTrimmed.length > 200) {
            pdfText = focusOnQuestions(extracted).slice(0, 70000)
          } else if (priorText.length > 200) {
            // Server-side re-extraction came back thin (large/complex PDF, slow
            // proxy), but we already captured solid text at upload time. Prefer
            // that over a handful of page images — real text carries the
            // question/MCQ markers the classifier needs, so a genuine question
            // paper (e.g. a large SAT) isn't misread as study material.
            pdfText = focusOnQuestions(priorText).slice(0, 70000)
          } else {
            try {
              // Scanned / photographed worksheet: render more pages at higher
              // resolution so small text, sub-parts, and answer blanks are legible.
              pdfPages = await renderPdfToImages(sourceDoc.fileUrl, 12, sourceDoc.fileKey, {
                scale: 2.0,
                quality: 0.9,
              })
            } catch (fetchErr) {
              // The stored PDF couldn't be fetched (e.g. a broken/expired storage
              // link). Rather than failing outright with "Failed to fetch PDF",
              // fall back to the text we already extracted from the document at
              // upload time so DMI generation still proceeds.
              console.error('PDF fetch for DMI failed; falling back to extracted text:', fetchErr)
              const fallbackText = (sourceDoc.extractedText || content || '').trim()
              if (fallbackText.length > 40) {
                pdfText = focusOnQuestions(fallbackText).slice(0, 70000)
                toast.info('Could not read the PDF file; using the document text instead.')
              } else {
                throw fetchErr
              }
            }
          }

          // Diagram-aware generation: when the document supports figure analysis,
          // ALSO render page images and send them with the extracted text. A text-only
          // model can't see a geometry figure or graph a question refers to; the page
          // images give the vision model that visual context, while the full text still
          // guarantees complete question coverage. Skipped when we already fell back
          // to images (scanned PDF) or have no text. Non-fatal: if rendering fails,
          // generation proceeds on text alone.
          if (docSupportsFigureAnalysis(sourceDoc) && pdfText && !pdfPages) {
            try {
              toast.info('Rendering diagrams for analysis...')
              pdfPages = await renderPdfToImages(sourceDoc.fileUrl, 8, sourceDoc.fileKey)
            } catch (figErr) {
              console.warn('Diagram rendering for DMI failed; using text only:', figErr)
            }
          }
        }

        // Non-PDF documents (an image scan, a Word or PowerPoint file) lose their
        // figures to OCR/text extraction too. When the document supports figure
        // analysis, attach the visual so the model can see them — the image itself,
        // or a doc's embedded images — alongside the extracted text (still sent as
        // the authoritative content). Non-fatal: on failure, generation proceeds on
        // text alone.
        if (
          docSupportsFigureAnalysis(sourceDoc) &&
          !effectiveHasPdf &&
          !pdfPages &&
          sourceDoc &&
          isImageOrOfficeDoc(sourceDoc)
        ) {
          try {
            toast.info('Rendering diagrams for analysis...')
            const figures = await renderNonPdfFigures(sourceDoc)
            if (figures.length > 0) {
              pdfPages = figures
              // A photographed worksheet uploaded as an image file has no useful
              // extracted text, so the vision model must read it directly.
              if (sourceDoc.mimeType?.startsWith('image/')) isImageOnlyPdf = true
            }
          } catch (figErr) {
            console.warn('Diagram rendering for DMI failed; using text only:', figErr)
          }
        }

        const response = await fetch('/api/ai/generate-dmi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: dmiController.signal,
          body: JSON.stringify({
            type,
            title: builder.title,
            content: pdfText ?? (!effectiveHasPdf && hasContent ? content : undefined),
            pdfPages,
            questionSpec,
            documentKindOverride,
            isImageOnlyPdf,
            // Board override is the only context sent; subject and course category
            // are intentionally omitted so the model infers everything from the
            // uploaded document rather than relying on course metadata.
            examBody: pciBoardOverride || undefined,
          }),
        })

        if (!response.ok) {
          const errorBody = await response.json().catch(() => ({ error: 'Unknown error' }))
          throw new Error(errorBody.error || `Failed to generate DMI (${response.status})`)
        }

        const data = await response.json()

        // If the tutor cancelled while the request was in flight, discard the
        // response so no partial/late DMI state is applied.
        if (dmiController.signal.aborted) return

        // Ambiguous document kind: ask the tutor to confirm "question paper vs
        // study material" before proceeding, instead of silently treating it as a
        // paper. On confirm we re-run with an explicit override.
        if (data.needsKindConfirmation && !documentKindOverride) {
          setDmiKindDialog({
            type,
            signal: data.documentSignal ?? null,
            isWorksheet: isImageOnlyPdf,
          })
          return
        }

        // Study material with no explicit questions: ask the tutor which question
        // types + counts to generate, then re-run with that spec.
        if (data.needsQuestionSpec && !questionSpec) {
          setDmiSpecRows([{ type: 'short', count: 3 }])
          setDmiSpecDialog({ type })
          return
        }

        const questions = data.questions || []

        // Surface warn-only assessment guardrail violations (e.g. a question that
        // may not match the source verbatim) as toasts so the tutor can verify.
        const dmiWarnings: GuardrailWarning[] = Array.isArray(data.guardrailWarnings)
          ? data.guardrailWarnings
          : []
        for (const w of dmiWarnings) {
          const notify = w.severity === 'error' ? toast.error : toast.warning
          notify(`Guardrail ${w.ruleId}: ${w.message}`)
        }

        // ASMT-2: warn the tutor when the document parsed with low/medium
        // confidence so they verify before proceeding ("pause" on Low).
        const confidence = data.confidence as
          | { level: 'High' | 'Medium' | 'Low'; reasons?: string[] }
          | null
          | undefined
        if (confidence && confidence.level !== 'High') {
          const reason = confidence.reasons?.[0] ? ` ${confidence.reasons[0]}` : ''
          const msg = `${confidence.level} confidence parsing this document — please verify the extracted questions.${reason}`
          if (confidence.level === 'Low') toast.error(msg)
          else toast.warning(msg)
        }

        if (questions.length === 0) {
          toast.warning('No questions could be generated. Try adding more content.')
          return
        }

        console.log('[handleGenerateDMI] questions from API:', questions.length)
        const items: DMIQuestion[] = questions.map((q: any) => ({
          id: `dmi-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          questionNumber: q.questionNumber || 1,
          questionLabel: typeof q.questionLabel === 'string' ? q.questionLabel : undefined,
          questionText: q.questionText || 'Question',
          answer: q.answer || '',
          // Per-question marks (auto-total + weighted grading) and the marking
          // rubric / model answer for open-ended items (tutor-only).
          marks: typeof q.marks === 'number' && q.marks > 0 ? q.marks : undefined,
          rubric: typeof q.rubric === 'string' && q.rubric.trim() ? q.rubric.trim() : undefined,
          // Carry the answer-input type + choice options through to the deployed
          // DMI so the student sees the right control (short/mcq/etc.).
          questionType: q.questionType,
          options: Array.isArray(q.options) ? q.options : undefined,
          pairs: Array.isArray(q.pairs) ? q.pairs : undefined,
          rows: Array.isArray(q.rows) ? q.rows : undefined,
          columns: Array.isArray(q.columns) ? q.columns : undefined,
          answers: Array.isArray(q.answers) ? q.answers : undefined,
          hotspotImageUrl: q.hotspotImageUrl,
          regions: Array.isArray(q.regions) ? q.regions : undefined,
          // Paper section this part belongs to (ASMT-4), when present.
          section: typeof q.section === 'string' && q.section.trim() ? q.section.trim() : undefined,
          // Expected answer format + source-material dependencies (ASMT-4).
          responseType:
            typeof q.responseType === 'string' && q.responseType.trim()
              ? q.responseType.trim()
              : undefined,
          sourceDependencies: Array.isArray(q.sourceDependencies)
            ? q.sourceDependencies
            : undefined,
        }))

        // Study material: students see the GENERATED questions (with options) on
        // the Classroom side; the DMI on the right keeps ONLY a short "Question N"
        // label + its input control. A question paper keeps the DMI label as-is
        // (it already references the deployed paper).
        const isStudyMaterial =
          data.documentKind === 'study_material' || (questionSpec?.length ?? 0) > 0

        let dmiItems = items
        if (isStudyMaterial) {
          const generatedClassroomContent = items
            .map(q => {
              let block = `${q.questionLabel ?? q.questionNumber}. ${q.questionText}`
              // Choice questions: list options as a) b) c) … under the stem.
              if (Array.isArray(q.options) && q.options.length > 0) {
                block +=
                  '\n' +
                  q.options.map((o, i) => `   ${String.fromCharCode(97 + i)}) ${o}`).join('\n')
              }
              return block
            })
            .join('\n\n')
          // The DMI shows only the reference; the full question lives in Classroom.
          dmiItems = items.map(q => ({
            ...q,
            questionText: `Question ${q.questionLabel ?? q.questionNumber}`,
          }))
          if (isTask) {
            setTaskBuilder(prev => ({
              ...prev,
              taskContent: generatedClassroomContent,
              sourceDocument: undefined,
            }))
            setTaskSourceDocument(undefined)
          } else {
            // Keep the uploaded document visible in the builder; mark it
            // reference-only so it isn't deployed to students.
            setAssessmentBuilder(prev => ({
              ...prev,
              taskContent: generatedClassroomContent,
            }))
            setAssessmentSourceReferenceOnly(true)
          }
          toast.info(
            'Generated questions set as the Classroom content; the original material will not be deployed.'
          )
        } else if (!isTask) {
          // Question paper (or a re-run that reclassified): the document IS the
          // deliverable, so clear any stale reference-only marker.
          setAssessmentSourceReferenceOnly(false)
        }

        // Infer board/subject from the uploaded document itself so a Cambridge
        // IGCSE paper is not mislabelled by the course category. Only a manual
        // board override is honoured; course category is no longer a fallback.
        const docProbe = [
          sourceDoc?.fileName,
          builder.title,
          (sourceDoc?.extractedText || '').slice(0, 1200),
        ]
          .filter(Boolean)
          .join('\n')
        const inferredExam = deriveExamContext(docProbe || null)
        const examBody = pciBoardOverride || inferredExam.examBody || undefined
        const subject = inferredExam.subject || undefined

        // Remember how this DMI was classified so the tutor can override a wrong
        // call (see the "Detected as …" banner) without needing the model to be
        // unsure. study_material is inferred when the tutor supplied a question spec.
        const detectedKind: 'question_paper' | 'study_material' =
          data.documentKind === 'study_material' || (questionSpec?.length ?? 0) > 0
            ? 'study_material'
            : 'question_paper'
        setDmiDocumentKind(prev => ({ ...prev, [type]: detectedKind }))

        if (isTask) {
          const nextVersionNumber = taskDmiVersions.length + 1
          const newVersion: DMIVersion = {
            id: `dmi-version-${Date.now()}`,
            versionNumber: nextVersionNumber,
            items: dmiItems,
            createdAt: Date.now(),
            taskId: loadedTaskId || undefined,
            examBody,
            subject,
            // ASMT-4: section grouping + total marks derived from the questions.
            sections: deriveSections(dmiItems),
            totalMarks: deriveTotalMarks(dmiItems),
            timeLimit: builder.timeLimit,
          }
          setTaskDmiItems(dmiItems)
          setTaskDmiVersions(prev => [...prev, newVersion])
          setTestPciSource('task')
          setTestPciViewMode(`dmi_${newVersion.id}`)
          toast.success('DMI complete')
        } else {
          console.log('[handleGenerateDMI] setting assessmentDmiItems:', dmiItems.length)
          setAssessmentDmiItems(dmiItems)
          setAssessmentBuilder(prev => ({
            ...prev,
            dmiExamBody: examBody,
            dmiSubject: subject,
          }))
          setTestPciSource('assessment')
          setTestPciViewMode('dmi')
          toast.success('DMI complete')
        }

        // Open the DMI editor so the tutor can review and edit the AI-prepopulated
        // answers/rubrics. For study material this also vets the generated questions;
        // for question papers it vets the inferred answer key before deployment.
        if (type === 'assessment') {
          setDmiEditor({ source: isTask ? 'task' : 'assessment' })
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          // Cancelled by the tutor via handleCancelDmiGeneration; nothing to report.
          return
        }
        const message = error instanceof Error ? error.message : 'Failed to generate DMI'
        toast.error(message)
      } finally {
        dmiAbortControllerRef.current = null
        dmiGeneratingTypeRef.current = null
        setDmiGenerating(false)
      }
    }

    // Confirm the study-material question spec and re-run generation with it.
    const handleConfirmDmiSpec = () => {
      if (!dmiSpecDialog) return
      const spec = dmiSpecRows.filter(r => r.count > 0)
      if (spec.length === 0) {
        toast.error('Add at least one question type with a count above zero.')
        return
      }
      const { type } = dmiSpecDialog
      setDmiSpecDialog(null)
      void handleGenerateDMI(type, spec)
    }

    // Content-source choice → re-run generation forcing the picked source.
    // The source chooser is shown only after the format step is resolved, so
    // re-run with skipFormatPrompt=true to avoid re-opening the format chooser.
    const handleChooseDmiDocument = () => {
      const type = dmiSourceDialog?.type
      setDmiSourceDialog(null)
      dmiContentSourceRef.current = 'document'
      if (type) void handleGenerateDMI(type, undefined, undefined, true, 'document')
    }
    const handleChooseDmiTypedText = () => {
      const type = dmiSourceDialog?.type
      setDmiSourceDialog(null)
      dmiContentSourceRef.current = 'text'
      if (type) void handleGenerateDMI(type, undefined, undefined, true, 'text')
    }

    // Cancel an in-flight DMI generation, ignore any late response, and clear the
    // partial draft so the tutor can retry from scratch.
    const handleCancelDmiGeneration = () => {
      const controller = dmiAbortControllerRef.current
      if (controller) {
        controller.abort()
        dmiAbortControllerRef.current = null
      }
      const type = dmiGeneratingTypeRef.current
      if (type === 'assessment') {
        setAssessmentDmiItems([])
      } else if (type === 'task') {
        setTaskDmiItems([])
      }
      dmiGeneratingTypeRef.current = null
      // Clear the auto-generate flag so cancellation doesn't immediately re-trigger
      // another generation on the same freshly uploaded document.
      pendingAutoGenDmiRef.current = null
      setDmiGenerating(false)
      toast.info('DMI generation cancelled. You can try again.')
    }

    // Load a specific DMI version (task DMI versions only; assessments have a
    // single editable DMI).
    const handleLoadDmiVersion = (version: DMIVersion) => {
      setTaskDmiItems(version.items || [])
      setShowDmiVersionList(false)

      // Also open the Test tab and display this DMI
      const content = taskBuilder.taskContent
      setTestPciScores({})
      setTestPciInputs({ classroom: '', student1: '', student2: '' })
      setTestPciContent({
        classroom: content,
        student1: content,
        student2: content,
      })
      setTestPciSource('task')
      setTestPciViewMode(`dmi_${version.id}`)
      setTestPciActiveTab('classroom')
      // Switch to the Test tab. setMainTab notifies the parent route; with
      // `mainTab` fully controlled there is no local mirror to desync.
      setMainTab('test-pci')

      toast.success(`Loaded DMI version ${version.versionNumber}`)
    }

    // Delete a DMI version (task DMI versions only).
    const handleDeleteDmiVersion = (versionId: string) => {
      setTaskDmiVersions(prev => prev.filter(v => v.id !== versionId))
    }

    useEffect(() => {
      return () => {
        for (const url of objectUrlsRef.current) {
          try {
            URL.revokeObjectURL(url)
          } catch {
            // ignore
          }
        }
        objectUrlsRef.current = []
      }
    }, [])

    // Modal states
    const [activeModal, setActiveModal] = useState<{
      type: 'node' | 'lesson' | 'task' | 'homework' | 'nodeQuiz' | 'content'
      isOpen: boolean
      nodeId?: string
      lessonId?: string
      itemId?: string
    }>({ type: 'node', isOpen: false })

    const [editingData, setEditingData] = useState<any>(null)
    const [activeDragId, setActiveDragId] = useState<string | null>(null)
    // "Move to lesson…" dialog (kebab flow). sourceNodeId is excluded from the
    // target list so the item isn't "moved" to the lesson it already lives in.
    const [moveDialog, setMoveDialog] = useState<{
      itemType: 'task' | 'assessment'
      itemId: string
      itemTitle: string
      sourceNodeId: string
    } | null>(null)
    const [moveTarget, setMoveTarget] = useState<string>('')

    useEffect(() => {
      console.log('[CourseBuilder hydration] effect run', {
        courseId,
        initialLessonsLength: initialLessons?.length,
        resolvedNodesLength: resolvedInitialCourseBuilderNodes.length,
        key: initialCourseBuilderNodesKey,
        lastKey: lastInitialCourseBuilderNodesKeyRef.current,
      })
      if (lastInitialCourseBuilderNodesKeyRef.current === initialCourseBuilderNodesKey) {
        console.log('[CourseBuilder hydration] skipping: same key')
        return
      }
      lastInitialCourseBuilderNodesKeyRef.current = initialCourseBuilderNodesKey

      const courseChanged = lastHydratedCourseIdRef.current !== (courseId ?? null)
      lastHydratedCourseIdRef.current = courseId ?? null

      const normalized = normalizeCourseBuilderNodesForAssessments(
        resolvedInitialCourseBuilderNodes
      )
      const hydrateLive = (nodes: CourseBuilderNode[]) =>
        setLiveNodes(isStudentView || saveMode !== 'draft' ? cloneNodes(nodes) : [])

      if (courseChanged) {
        console.log(
          '[CourseBuilder hydration] course changed; replacing builderNodes with',
          normalized.length
        )
        mergedRealLoadCourseIdRef.current = normalized.length > 0 ? (courseId ?? null) : null
        setBuilderNodes(normalized)
        hydrateLive(normalized)
        return
      }

      if (normalized.length > 0 && mergedRealLoadCourseIdRef.current !== (courseId ?? null)) {
        console.log('[CourseBuilder hydration] merging loaded with pending edits', {
          loaded: normalized.length,
          pending: builderNodes.length,
        })
        mergedRealLoadCourseIdRef.current = courseId ?? null
        const merged = mergeLoadedWithPendingEdits(normalized, builderNodes)
        setBuilderNodes(merged)
        hydrateLive(merged)
        return
      }

      if (!shouldRehydrateBuilder(courseChanged, builderNodes.length)) {
        console.log('[CourseBuilder hydration] rehydrate blocked', {
          courseChanged,
          builderNodesLength: builderNodes.length,
        })
        return
      }
      console.log('[CourseBuilder hydration] rehydrating builderNodes with', normalized.length)
      setBuilderNodes(normalized)
      hydrateLive(normalized)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [courseId, initialCourseBuilderNodesKey, resolvedInitialCourseBuilderNodes])

    // Helper to get effective value based on difficulty mode and preview
    const getEffectiveValue = <T extends WithDifficultyVariants>(
      item: T,
      field: keyof DifficultyVariant
    ): any => {
      if (devMode === 'single' || previewDifficulty === 'all' || item.difficultyMode === 'all') {
        return item[field as keyof T]
      }

      if (item.difficultyMode === 'fixed' && item.fixedDifficulty) {
        // If previewing a different difficulty than fixed, show base with warning indicator
        return item[field as keyof T]
      }

      // Adaptive mode - show variant for previewed difficulty
      const variant = item.variants?.[previewDifficulty]
      return variant?.[field] ?? item[field as keyof T]
    }

    // Dnd-kit sensors — disabled in live/published mode
    const pointerSensor = useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    })
    const keyboardSensor = useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
    const sensors = useSensors(...(canEdit ? [pointerSensor, keyboardSensor] : []))

    const toggleCourseBuilderNode = (nodeId: string) => {
      const newSet = new Set(expandedCourseBuilderNodes)
      if (newSet.has(nodeId)) {
        newSet.delete(nodeId)
      } else {
        newSet.add(nodeId)
      }
      setExpandedCourseBuilderNodes(newSet)
    }

    const toggleSection = (nodeId: string, section: 'task' | 'assessment' | 'homework') => {
      const key = `${nodeId}:${section}`
      setCollapsedSections(prev => {
        const next = new Set(prev)
        if (next.has(key)) {
          next.delete(key)
        } else {
          next.add(key)
        }
        return next
      })
    }

    const isSectionCollapsed = (nodeId: string, section: 'task' | 'assessment' | 'homework') =>
      collapsedSections.has(`${nodeId}:${section}`)

    const ensureSectionExpanded = useCallback(
      (nodeId: string, section: 'task' | 'assessment' | 'homework') => {
        setExpandedCourseBuilderNodes(prev => {
          const next = new Set(prev)
          next.add(nodeId)
          return next
        })
        setCollapsedSections(prev => {
          const next = new Set(prev)
          next.delete(`${nodeId}:${section}`)
          return next
        })
      },
      [setExpandedCourseBuilderNodes, setCollapsedSections]
    )

    // Reveal an item in the Curriculum panel after a document load: select it,
    // expand its node + section, then scroll its row to the top of the Curriculum
    // panel. React may need more than one frame to commit a newly created row or
    // expanded section, so we retry the DOM lookup for up to ~1s before giving up.
    const revealCurriculumItem = useCallback(
      (type: 'task' | 'homework', id: string) => {
        setSelectedItem({ type, id })

        const scrollToItem = () => {
          // Expand the item's node/section first (no-op if already expanded).
          const resolved = resolveSelectedItem({ type, id }, nodesRef.current)
          if (resolved) {
            let section: 'task' | 'assessment' | 'homework' =
              type === 'task' ? 'task' : 'assessment'
            if (
              type === 'homework' &&
              'category' in resolved.item &&
              (resolved.item as any).category === 'homework'
            ) {
              section = 'homework'
            }
            ensureSectionExpanded(resolved.nodeId, section)
          }

          // Wait for the DOM to reflect the expansion, then scroll with retries.
          window.setTimeout(() => {
            let attempts = 0
            const tryScroll = () => {
              const el = document.querySelector(
                `[data-curriculum-item="${type}:${id}"]`
              ) as HTMLElement | null
              if (el) {
                scrollElementToTopOfCurriculum(el)
                return
              }
              attempts += 1
              if (attempts <= 16) {
                window.setTimeout(tryScroll, 60)
              }
            }
            tryScroll()
          }, 80)
        }

        window.setTimeout(scrollToItem, 50)
      },
      [setSelectedItem, ensureSectionExpanded]
    )

    // In the live classroom, keep the Curriculum panel open on whichever deployed
    // task/assessment is currently loaded in the viewport.
    useEffect(() => {
      if (mainTab !== 'live') return
      if (loadedTaskId && deployedTaskIds.has(loadedTaskId)) {
        revealCurriculumItem('task', loadedTaskId)
      } else if (loadedAssessmentId && deployedTaskIds.has(loadedAssessmentId)) {
        revealCurriculumItem('homework', loadedAssessmentId)
      }
    }, [mainTab, loadedTaskId, loadedAssessmentId, deployedTaskIds, revealCurriculumItem])

    const scrollElementToTopOfCurriculum = (el: HTMLElement) => {
      const viewport = document.querySelector(
        '[data-curriculum-viewport] > [data-radix-scroll-area-viewport]'
      ) as HTMLElement | null
      if (viewport) {
        const relativeTop = el.getBoundingClientRect().top - viewport.getBoundingClientRect().top
        const targetScrollTop = Math.max(0, viewport.scrollTop + relativeTop - 16)
        viewport.scrollTo({ top: targetScrollTop, behavior: 'smooth' })
      } else {
        el.scrollIntoView({ block: 'start', behavior: 'smooth' })
      }
    }

    // Scroll a newly created lesson node to the top of the curriculum panel.
    const revealCurriculumNode = useCallback(
      (nodeId: string) => {
        setSelectedItem({ type: 'node', id: nodeId })
        setExpandedCourseBuilderNodes(prev => {
          const next = new Set(prev)
          next.add(nodeId)
          return next
        })

        window.setTimeout(() => {
          let attempts = 0
          const tryScroll = () => {
            const el = document.querySelector(
              `[data-curriculum-node="${nodeId}"]`
            ) as HTMLElement | null
            if (el) {
              scrollElementToTopOfCurriculum(el)
              return
            }
            attempts += 1
            if (attempts <= 16) {
              window.setTimeout(tryScroll, 60)
            }
          }
          tryScroll()
        }, 80)
      },
      [setSelectedItem, setExpandedCourseBuilderNodes]
    )

    // Add handlers
    // Next lesson number = one past the HIGHEST existing "Lesson N" — not the
    // count. So after deleting Lesson 3 (leaving 1, 2, 4) a new lesson is "Lesson
    // 5", never colliding with 4 or silently refilling the gap. The gap at 3 only
    // fills when a tutor manually renames a lesson to "Lesson 3".
    const nextLessonNumber = (mods: CourseBuilderNode[]): number => {
      let max = 0
      for (const mod of mods) {
        const m = /^Lesson\s+(\d+)/i.exec(mod.title || '')
        if (m) max = Math.max(max, parseInt(m[1], 10))
      }
      return max + 1
    }

    const addCourseBuilderNode = () => {
      // Create a new lesson directly without opening modal
      const newOrder = nodes.length
      const newCourseBuilderNode = DEFAULT_NODE(newOrder)
      // Number by the next available (highest+1), preserving any gaps.
      const num = nextLessonNumber(nodes)
      newCourseBuilderNode.title = `Lesson ${num}`
      newCourseBuilderNode.lessons[0].title = `Lesson ${num}`

      setCourseBuilderNodes([...nodes, newCourseBuilderNode])
      setExpandedCourseBuilderNodes(
        new Set([...expandedCourseBuilderNodes, newCourseBuilderNode.id])
      )
      revealCurriculumNode(newCourseBuilderNode.id)
      // Do NOT open modal - just create directly
      return newCourseBuilderNode.id
    }

    const addTask = (nodeId: string, lessonId: string) => {
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      if (nodeIndex === -1) return
      let lessonIndex = nodes[nodeIndex].lessons.findIndex(l => l.id === lessonId)
      if (lessonIndex === -1) {
        const fallbackLesson = DEFAULT_LESSON(nodes[nodeIndex].lessons.length)
        const newCourseBuilderNodes = [...nodes]
        newCourseBuilderNodes[nodeIndex].lessons.push(fallbackLesson)
        setCourseBuilderNodes(newCourseBuilderNodes)
        lessonIndex = newCourseBuilderNodes[nodeIndex].lessons.length - 1
      }

      const isFirstTask = nodes[nodeIndex].lessons[lessonIndex].tasks.length === 0
      const newTask = DEFAULT_TASK(nodes[nodeIndex].lessons[lessonIndex].tasks.length)
      const newCourseBuilderNodes = [...nodes]
      newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks.push(newTask)
      setCourseBuilderNodes(newCourseBuilderNodes)
      if (isFirstTask) ensureSectionExpanded(nodeId, 'task')
      setEditingData(newTask)
      revealCurriculumItem('task', newTask.id)
      loadTaskIntoBuilder(newTask)
      setMainBuilderTab('task')
      setSelectedItem({ type: 'task', id: newTask.id })
      setActiveModal({ type: 'task', isOpen: true, nodeId, lessonId })
    }

    const addContent = (nodeId: string, lessonId: string) => {
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      if (nodeIndex === -1) return
      const lessonIndex = nodes[nodeIndex].lessons.findIndex(l => l.id === lessonId)
      if (lessonIndex === -1) return

      const newContent = DEFAULT_CONTENT(nodes[nodeIndex].lessons[lessonIndex].content?.length || 0)
      const newCourseBuilderNodes = [...nodes]
      if (!newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].content) {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].content = []
      }
      newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].content.push(newContent)
      setCourseBuilderNodes(newCourseBuilderNodes)
      setEditingData(newContent)
      setActiveModal({ type: 'content', isOpen: true, nodeId, lessonId })
    }

    const addAssessment = (nodeId: string, lessonId: string) => {
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      if (nodeIndex === -1) return
      let lessonIndex = nodes[nodeIndex].lessons.findIndex(l => l.id === lessonId)
      if (lessonIndex === -1) {
        const fallbackLesson = DEFAULT_LESSON(nodes[nodeIndex].lessons.length)
        const newCourseBuilderNodes = [...nodes]
        newCourseBuilderNodes[nodeIndex].lessons.push(fallbackLesson)
        setCourseBuilderNodes(newCourseBuilderNodes)
        lessonIndex = newCourseBuilderNodes[nodeIndex].lessons.length - 1
      }

      const isFirstAssessment = nodes[nodeIndex].lessons[lessonIndex].homework.length === 0
      const newAssessment = DEFAULT_HOMEWORK(
        nodes[nodeIndex].lessons[lessonIndex].homework.length,
        'assessment'
      )
      const newCourseBuilderNodes = [...nodes]
      newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework.push(newAssessment)
      setCourseBuilderNodes(newCourseBuilderNodes)
      if (isFirstAssessment) ensureSectionExpanded(nodeId, 'assessment')
      revealCurriculumItem('homework', newAssessment.id)
      loadAssessmentIntoBuilder(newAssessment)
      setMainBuilderTab('assessment')
      setSelectedItem({ type: 'homework', id: newAssessment.id })
      // Just add to list without opening modal - same as addTask behavior
      toast.success('Assessment added')
    }

    const addCourseExam = () => {
      const workingCourseBuilderNodes = nodes.length > 0 ? [...nodes] : [DEFAULT_NODE(0)]
      const lastCourseBuilderNodeIndex = workingCourseBuilderNodes.length - 1
      const lastCourseBuilderNode = workingCourseBuilderNodes[lastCourseBuilderNodeIndex]
      const newExam = {
        ...DEFAULT_NODE_QUIZ(lastCourseBuilderNode.quizzes.length),
        title: 'Final Exam',
        description: 'Comprehensive course-end assessment.',
      }
      workingCourseBuilderNodes[lastCourseBuilderNodeIndex] = {
        ...lastCourseBuilderNode,
        quizzes: [...(lastCourseBuilderNode.quizzes || []), newExam],
      }
      setCourseBuilderNodes(workingCourseBuilderNodes)
      setExpandedCourseBuilderNodes(
        new Set([
          ...expandedCourseBuilderNodes,
          workingCourseBuilderNodes[lastCourseBuilderNodeIndex].id,
        ])
      )
      setEditingData(newExam)
      setActiveModal({
        type: 'nodeQuiz',
        isOpen: true,
        nodeId: workingCourseBuilderNodes[lastCourseBuilderNodeIndex].id,
      })
      toast.success('Final exam added to end of course')
    }

    const ensureFirstLessonContext = useCallback(() => {
      let nextCourseBuilderNodes = [...nodes]
      if (nextCourseBuilderNodes.length === 0) {
        nextCourseBuilderNodes = [DEFAULT_NODE(0)]
      }
      if (nextCourseBuilderNodes[0].lessons.length === 0) {
        nextCourseBuilderNodes[0] = {
          ...nextCourseBuilderNodes[0],
          lessons: [DEFAULT_LESSON(0)],
        }
      }
      setCourseBuilderNodes(nextCourseBuilderNodes)
      setExpandedCourseBuilderNodes(
        new Set([...expandedCourseBuilderNodes, nextCourseBuilderNodes[0].id])
      )
      return {
        nodeId: nextCourseBuilderNodes[0].id,
        lessonId: nextCourseBuilderNodes[0].lessons[0].id,
      }
    }, [expandedCourseBuilderNodes, nodes])

    // Create a fresh "Lesson N" and return its ids (for the "New lesson" choice
    // when loading a document from its kebab menu).
    const createNewLessonTarget = useCallback((): { nodeId: string; lessonId: string } => {
      const newOrder = nodes.length
      const newNode = DEFAULT_NODE(newOrder)
      // Next available number (highest+1), preserving gaps — see nextLessonNumber.
      let maxNum = 0
      for (const mod of nodes) {
        const m = /^Lesson\s+(\d+)/i.exec(mod.title || '')
        if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10))
      }
      newNode.title = `Lesson ${maxNum + 1}`
      newNode.lessons[0].title = `Lesson ${maxNum + 1}`
      setCourseBuilderNodes([...nodes, newNode])
      setExpandedCourseBuilderNodes(new Set([...expandedCourseBuilderNodes, newNode.id]))
      return { nodeId: newNode.id, lessonId: newNode.lessons[0].id }
    }, [expandedCourseBuilderNodes, nodes, setCourseBuilderNodes])

    // Where a document load should land: the lesson the tutor picked from the
    // kebab flow, else the first lesson (the previous always-Lesson-1 behavior).
    const resolveAssetLoadTarget = useCallback(
      () => assetLoadTarget ?? ensureFirstLessonContext(),
      [assetLoadTarget, ensureFirstLessonContext]
    )

    // Auto-create task when typing in Task Builder without loaded task
    const autoCreateTask = useCallback(() => {
      const { nodeId, lessonId } = ensureFirstLessonContext()
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      const lessonIndex = nodes[nodeIndex]?.lessons.findIndex(l => l.id === lessonId)
      if (nodeIndex === -1 || lessonIndex === -1) return null

      const isFirstTask = nodes[nodeIndex].lessons[lessonIndex].tasks.length === 0
      const newTask = DEFAULT_TASK(nodes[nodeIndex].lessons[lessonIndex].tasks.length)
      const newCourseBuilderNodes = [...nodes]
      newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks.push(newTask)
      setCourseBuilderNodes(newCourseBuilderNodes)
      if (isFirstTask) ensureSectionExpanded(nodeId, 'task')
      setLoadedTaskId(newTask.id)
      setMainBuilderTab('task')
      setTestPciSource('task')
      setTaskBuilder({
        title: newTask.title,
        taskContent: '',
        taskPci: '',
        details: newTask.shortDescription || '',
        extensions: [],
        activeExtensionId: null,
        linkPreviews: [],
        audioTrack: null,
      })
      toast.success('New task created')
      return newTask
    }, [nodes, ensureFirstLessonContext, setMainBuilderTab, setTestPciSource])

    // Auto-create assessment when typing in Assessment Builder without loaded assessment
    const autoCreateAssessment = useCallback(() => {
      const { nodeId, lessonId } = ensureFirstLessonContext()
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      const lessonIndex = nodes[nodeIndex]?.lessons.findIndex(l => l.id === lessonId)
      if (nodeIndex === -1 || lessonIndex === -1) return null

      const isFirstAssessment = nodes[nodeIndex].lessons[lessonIndex].homework.length === 0
      const newAssessment = DEFAULT_HOMEWORK(
        nodes[nodeIndex].lessons[lessonIndex].homework.length,
        'assessment'
      )
      const newCourseBuilderNodes = [...nodes]
      newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework.push(newAssessment)
      setCourseBuilderNodes(newCourseBuilderNodes)
      if (isFirstAssessment) ensureSectionExpanded(nodeId, 'assessment')
      setLoadedAssessmentId(newAssessment.id)
      setMainBuilderTab('assessment')
      setTestPciSource('assessment')
      setAssessmentBuilder({
        title: newAssessment.title,
        taskContent: '',
        taskPci: '',
        details: '',
        extensions: [],
        activeExtensionId: null,
        pages: [''],
        activePageIndex: 0,
        linkPreviews: [],
      })
      toast.success('New assessment created')
      return newAssessment
    }, [nodes, ensureFirstLessonContext, setMainBuilderTab, setTestPciSource])

    // Auto-load the first task/assessment when a course is loaded into the
    // builder. If the course has neither, create a default task and save it.
    // This effect intentionally reads from `initialLessons` / the resolved
    // initial nodes, not from the current `nodes` state, because the hydration
    // effect may not have committed its state update when this effect fires. Using
    // `nodes` caused a race where the loaded lessons were overwritten by a blank
    // default task.
    useEffect(() => {
      if (mainTab !== 'builder') return
      if (!didBlankSlateRef.current) return
      if (!courseId) return
      if (initialLessons === undefined) return
      if (loadedTaskId || loadedAssessmentId) return
      if (autoLoadedCourseIdRef.current === courseId) return

      autoLoadedCourseIdRef.current = courseId

      const hasLoadedLessons = Array.isArray(initialLessons) && initialLessons.length > 0

      // No DB/local draft content yet — seed a default task so the builder is never
      // stuck on an empty state.
      if (!hasLoadedLessons) {
        const newTask = DEFAULT_TASK(0)
        const newLesson = DEFAULT_LESSON(0)
        const newNode = DEFAULT_NODE(0)

        setBuilderNodes(prev => {
          if (prev.length > 0) return prev
          return [{ ...newNode, lessons: [{ ...newLesson, tasks: [newTask] }] }]
        })
        setExpandedCourseBuilderNodes(prev => new Set([...prev, newNode.id]))
        loadTaskIntoBuilder(newTask)
        setMainBuilderTab('task')
        ensureSectionExpanded(newNode.id, 'task')
        setSelectedItem({ type: 'task', id: newTask.id })
        revealCurriculumItem('task', newTask.id)
        window.setTimeout(() => {
          doSave(true)
        }, 0)
        return
      }

      // initialLessons has content. Resolve the first task or assessment from the
      // loaded data (not the still-empty `nodes` state) and load it into the builder.
      const firstNode = resolvedInitialCourseBuilderNodes[0]
      const firstLesson = firstNode?.lessons?.[0]
      if (firstLesson?.tasks && firstLesson.tasks.length > 0) {
        const firstTask = firstLesson.tasks[0]
        loadTaskIntoBuilder(firstTask)
        setMainBuilderTab('task')
        ensureSectionExpanded(firstNode.id, 'task')
        setSelectedItem({ type: 'task', id: firstTask.id })
        return
      }

      const assessments = (firstLesson?.homework || []).filter(
        (h: any) => h.category !== 'homework'
      )
      if (assessments.length > 0) {
        const firstAssessment = assessments[0]
        loadAssessmentIntoBuilder(firstAssessment)
        setMainBuilderTab('assessment')
        ensureSectionExpanded(firstNode.id, 'assessment')
        setSelectedItem({ type: 'homework', id: firstAssessment.id })
        return
      }

      // Loaded lessons exist but have no tasks/assessments yet. Seed a default task
      // so the user sees something actionable.
      const newTask = DEFAULT_TASK(0)
      setBuilderNodes(prev => {
        const next = [...prev]
        if (next.length === 0) {
          const newLesson = DEFAULT_LESSON(0)
          const newNode = DEFAULT_NODE(0)
          return [{ ...newNode, lessons: [{ ...newLesson, tasks: [newTask] }] }]
        }
        next[0] = { ...next[0] }
        next[0].lessons = next[0].lessons.map((lesson, idx) =>
          idx === 0 ? { ...lesson, tasks: [...lesson.tasks, newTask] } : lesson
        )
        return next
      })
      const targetNodeId = resolvedInitialCourseBuilderNodes[0]?.id || newTask.id
      setExpandedCourseBuilderNodes(prev => new Set([...prev, targetNodeId]))
      loadTaskIntoBuilder(newTask)
      setMainBuilderTab('task')
      ensureSectionExpanded(targetNodeId, 'task')
      setSelectedItem({ type: 'task', id: newTask.id })
      revealCurriculumItem('task', newTask.id)
      window.setTimeout(() => {
        doSave(true)
      }, 0)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      mainTab,
      courseId,
      initialLessons,
      resolvedInitialCourseBuilderNodes,
      loadedTaskId,
      loadedAssessmentId,
      loadTaskIntoBuilder,
      loadAssessmentIntoBuilder,
      setMainBuilderTab,
      setSelectedItem,
      setBuilderNodes,
      setExpandedCourseBuilderNodes,
      ensureSectionExpanded,
      revealCurriculumItem,
      doSave,
    ])

    // When a task has only manually-typed text (no uploaded PDF), generate a PDF
    // from that text and upload it so the task behaves identically to a loaded
    // document in Test mode and in live classrooms.
    const generatingTaskDocRef = useRef(false)
    const ensureTaskTextDocument = useCallback(async () => {
      if (generatingTaskDocRef.current) return
      if (!loadedTaskId) return

      const isExtension = !!taskBuilder.activeExtensionId
      const content = isExtension
        ? taskBuilder.extensions.find(e => e.id === taskBuilder.activeExtensionId)?.content || ''
        : taskBuilder.taskContent
      const trimmed = content.trim()
      if (!trimmed) return

      const existingDoc = isExtension
        ? taskBuilder.extensions.find(e => e.id === taskBuilder.activeExtensionId)?.sourceDocument
        : taskBuilder.sourceDocument
      // If a real uploaded document is present, never overwrite it.
      if (existingDoc && !existingDoc.generatedFromText) return
      // Already generated and content hasn't changed AND snapshot version matches → nothing to do.
      if (
        existingDoc?.generatedFromText &&
        existingDoc.extractedText === content &&
        existingDoc.snapshotVersion === TASK_TEXT_SNAPSHOT_VERSION
      )
        return

      generatingTaskDocRef.current = true
      setIsGeneratingTaskTextDoc(true)
      try {
        const { blob, fileName, snapshotVersion } = await generateTaskTextPDF(
          taskBuilder.title || 'Task',
          content
        )
        const file = new File([blob], fileName, { type: 'application/pdf' })
        const formData = new FormData()
        formData.append('file', file)

        const res = await fetchWithCsrf('/api/uploads/documents', {
          method: 'POST',
          body: formData,
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          toast.error(data.error || `Failed to upload ${fileName}`)
          return
        }
        const data = await res.json()
        const newDoc = {
          fileName: data.name || fileName,
          fileUrl: data.url || '',
          fileKey: data.key || '',
          mimeType: data.type || 'application/pdf',
          uploadedAt: new Date().toISOString(),
          extractedText: content,
          generatedFromText: true,
          snapshotVersion,
        }

        if (isExtension) {
          setTaskBuilder(prev => ({
            ...prev,
            extensions: prev.extensions.map(ext =>
              ext.id === prev.activeExtensionId ? { ...ext, sourceDocument: newDoc } : ext
            ),
          }))
        } else {
          setTaskSourceDocument(newDoc)
          setTaskUploadedFiles([{ id: 'source', name: newDoc.fileName }])
          setTaskBuilder(prev => ({ ...prev, sourceDocument: newDoc }))
        }

        setCourseBuilderNodes(prev =>
          prev.map(mod => ({
            ...mod,
            lessons: mod.lessons.map(lesson => ({
              ...lesson,
              tasks: lesson.tasks.map(task => {
                if (task.id !== loadedTaskId) return task
                if (isExtension) {
                  return {
                    ...task,
                    extensions: (task.extensions || []).map(ext =>
                      ext.id === taskBuilder.activeExtensionId
                        ? { ...ext, sourceDocument: newDoc }
                        : ext
                    ),
                  }
                }
                return { ...task, sourceDocument: newDoc, description: content }
              }),
            })),
          }))
        )
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to convert text to PDF')
      } finally {
        generatingTaskDocRef.current = false
        setIsGeneratingTaskTextDoc(false)
      }
    }, [
      loadedTaskId,
      taskBuilder.activeExtensionId,
      taskBuilder.extensions,
      taskBuilder.sourceDocument,
      taskBuilder.taskContent,
      taskBuilder.title,
    ])

    // When an assessment has only manually-typed slide pages (no uploaded PDF),
    // generate a multi-page PDF from those pages and upload it so the assessment
    // behaves identically to a loaded document in Test mode and in live classrooms.
    const generatingAssessmentDocRef = useRef(false)
    const ensureAssessmentDocument = useCallback(async () => {
      if (generatingAssessmentDocRef.current) return
      if (!loadedAssessmentId) return

      const pages = assessmentBuilder.pages
      if (pages.length === 0) return
      const joinedContent = pages.map(p => p.trim()).join('\n')
      if (!joinedContent) return

      const existingDoc = assessmentBuilder.sourceDocument
      // If a real uploaded document is present, never overwrite it.
      if (existingDoc && !existingDoc.generatedFromText) return
      // Already generated and content hasn't changed AND snapshot version matches → nothing to do.
      if (
        existingDoc?.generatedFromText &&
        existingDoc.extractedText === joinedContent &&
        existingDoc.snapshotVersion === ASSESSMENT_SLIDE_SNAPSHOT_VERSION
      )
        return

      generatingAssessmentDocRef.current = true
      try {
        const { blob, fileName, snapshotVersion } = await generateAssessmentSlidePDF(
          assessmentBuilder.title || 'Assessment',
          pages
        )
        const file = new File([blob], fileName, { type: 'application/pdf' })
        const formData = new FormData()
        formData.append('file', file)

        const res = await fetchWithCsrf('/api/uploads/documents', {
          method: 'POST',
          body: formData,
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          toast.error(data.error || `Failed to upload ${fileName}`)
          return
        }
        const data = await res.json()
        const newDoc = {
          fileName: data.name || fileName,
          fileUrl: data.url || '',
          fileKey: data.key || '',
          mimeType: data.type || 'application/pdf',
          uploadedAt: new Date().toISOString(),
          extractedText: joinedContent,
          generatedFromText: true,
          snapshotVersion,
        }

        setAssessmentSourceDocument(newDoc)
        setAssessmentUploadedFiles([{ id: 'source', name: newDoc.fileName }])
        setAssessmentBuilder(prev => ({ ...prev, sourceDocument: newDoc }))

        setCourseBuilderNodes(prev =>
          prev.map(mod => ({
            ...mod,
            lessons: mod.lessons.map(lesson => ({
              ...lesson,
              homework: lesson.homework.map(hw => {
                if (hw.id !== loadedAssessmentId) return hw
                return { ...hw, sourceDocument: newDoc, pages }
              }),
            })),
          }))
        )
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to convert assessment to PDF')
      } finally {
        generatingAssessmentDocRef.current = false
      }
    }, [
      loadedAssessmentId,
      assessmentBuilder.pages,
      assessmentBuilder.sourceDocument,
      assessmentBuilder.title,
    ])

    // Ref so effects can reach the latest generation helper without taking a
    // dependency on the taskBuilder closure (which changes on every keystroke).
    const ensureTaskTextDocumentRef = useRef(ensureTaskTextDocument)
    useEffect(() => {
      ensureTaskTextDocumentRef.current = ensureTaskTextDocument
    }, [ensureTaskTextDocument])

    const ensureAssessmentDocumentRef = useRef(ensureAssessmentDocument)
    useEffect(() => {
      ensureAssessmentDocumentRef.current = ensureAssessmentDocument
    }, [ensureAssessmentDocument])

    // If a text-only task is selected while already in Test or Live mode,
    // generate its PDF snapshot so the preview sees a real document.
    // handleMainTabChange covers switching *into* Test/Live; this covers
    // switching tasks within those modes.
    useEffect(() => {
      if (mainTab !== 'test-pci' && mainTab !== 'live') return
      if (mainBuilderTab !== 'task') return
      if (!loadedTaskId) return
      ensureTaskTextDocumentRef.current()
    }, [mainTab, mainBuilderTab, loadedTaskId])

    useEffect(() => {
      if (mainTab !== 'test-pci' && mainTab !== 'live') return
      if (mainBuilderTab !== 'assessment') return
      if (!loadedAssessmentId) return
      ensureAssessmentDocumentRef.current()
    }, [mainTab, mainBuilderTab, loadedAssessmentId])

    // Generate the PDF snapshot the first time a text-only task is selected in
    // the builder. Persisted snapshots are skipped by the existing guard.
    useEffect(() => {
      if (mainBuilderTab !== 'task') return
      if (!loadedTaskId) return
      ensureTaskTextDocumentRef.current()
    }, [loadedTaskId, mainBuilderTab])

    useEffect(() => {
      if (mainBuilderTab !== 'assessment') return
      if (!loadedAssessmentId) return
      ensureAssessmentDocumentRef.current()
    }, [loadedAssessmentId, mainBuilderTab])

    const handleMainTabChange = useCallback(
      async (v: string) => {
        const next = v as 'live' | 'builder' | 'test-pci'
        // Switching to Live shows liveNodes, a snapshot separate from the
        // builderNodes the Build tab edits. Sync the latest builder content
        // into it first so edits made in Build don't vanish on the Live tab.
        // Bump prevMainTabRef so the transition effect skips a redundant sync.
        if (next === 'live') {
          // If the active task only has typed text, generate its PDF snapshot
          // before syncing it into the live preview so the classroom sees a
          // real, clickable sourceDocument just like an uploaded PDF.
          if (mainBuilderTab === 'task') {
            setPreparingTestPreview(true)
            await ensureTaskTextDocument()
            setPreparingTestPreview(false)
          }
          // If the active assessment only has typed slide pages, generate its
          // multi-page PDF snapshot before syncing to live.
          if (mainBuilderTab === 'assessment') {
            setPreparingTestPreview(true)
            await ensureAssessmentDocument()
            setPreparingTestPreview(false)
          }
          handleSyncToLive()
          prevMainTabRef.current = 'live'
        }
        // If the active task only has typed text, generate its PDF document
        // before switching to Test so the preview sees a real, clickable
        // sourceDocument just like an uploaded PDF.
        if (next === 'test-pci' && mainBuilderTab === 'task') {
          setPreparingTestPreview(true)
          await ensureTaskTextDocument()
          setPreparingTestPreview(false)
        }
        // If the active assessment only has typed slide pages, generate its
        // multi-page PDF document before switching to Test.
        if (next === 'test-pci' && mainBuilderTab === 'assessment') {
          setPreparingTestPreview(true)
          await ensureAssessmentDocument()
          setPreparingTestPreview(false)
        }
        setMainTab(next)
      },
      [
        ensureTaskTextDocument,
        ensureAssessmentDocument,
        handleSyncToLive,
        mainBuilderTab,
        setMainTab,
      ]
    )

    const assetsLesson = nodes[0]?.lessons?.[0] ?? null

    const applyTemplate = useCallback(
      (template: (typeof CONTENT_TEMPLATES)[number]) => {
        if (template.category === 'lesson') {
          addCourseBuilderNode()
          toast.success(`Template applied: ${template.name}`)
          return
        }
        const { nodeId, lessonId } = ensureFirstLessonContext()
        if (template.category === 'quiz') {
          addAssessment(nodeId, lessonId)
          toast.success(`Template applied: ${template.name}`)
          return
        }
        if (template.category === 'assessment' || template.category === 'activity') {
          addTask(nodeId, lessonId)
          toast.success(`Template applied: ${template.name}`)
          return
        }
        toast.success(`Template selected: ${template.name}`)
      },
      [addAssessment, addCourseBuilderNode, addTask, ensureFirstLessonContext]
    )

    // Drag & Drop handlers
    const handleDragStart = (event: DragStartEvent) => {
      setActiveDragId(event.active.id as string)
    }

    // Update lesson positions after reordering WITHOUT renaming. Lesson numbers
    // are the tutor's to set — they must stay stable (and any gaps persist) until
    // a tutor manually renames, so reordering only changes `order`, not the title.
    const renumberCourseBuilderNodes = (mods: CourseBuilderNode[]): CourseBuilderNode[] => {
      return mods.map((mod, idx) => ({
        ...mod,
        order: idx,
      }))
    }

    const handleDragEnd = (event: DragEndEvent) => {
      const { active, over } = event
      setActiveDragId(null)

      if (!over || active.id === over.id) return

      const activeId = active.id as string
      const overId = over.id as string

      const findTaskLocation = (id: string) => {
        for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
          for (let lIdx = 0; lIdx < nodes[nIdx].lessons.length; lIdx++) {
            const taskIndex = nodes[nIdx].lessons[lIdx].tasks.findIndex(t => t.id === id)
            if (taskIndex !== -1) return { nIdx, lIdx, taskIndex }
          }
        }
        return null
      }

      const findHomeworkLocation = (id: string) => {
        for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
          for (let lIdx = 0; lIdx < nodes[nIdx].lessons.length; lIdx++) {
            const hwIndex = nodes[nIdx].lessons[lIdx].homework.findIndex(h => h.id === id)
            if (hwIndex !== -1) return { nIdx, lIdx, hwIndex }
          }
        }
        return null
      }

      const findLessonByCourseBuilderNodeId = (id: string) => {
        const nodeIndex = nodes.findIndex(m => m.id === id)
        if (nodeIndex === -1) return null
        return { nIdx: nodeIndex, lIdx: 0 }
      }

      // Drop onto Homework folder (move task/assessment to that lesson's homework)
      if (typeof overId === 'string' && overId.startsWith('drop-hw-')) {
        const rest = overId.slice('drop-hw-'.length)
        const sep = rest.indexOf('::')
        const targetCourseBuilderNodeId = sep >= 0 ? rest.slice(0, sep) : rest
        const targetLessonId = sep >= 0 ? rest.slice(sep + 2) : ''
        if (targetCourseBuilderNodeId && targetLessonId) {
          const taskLoc = findTaskLocation(activeId)
          const hwLoc = findHomeworkLocation(activeId)
          if (taskLoc) {
            const task = nodes[taskLoc.nIdx].lessons[taskLoc.lIdx].tasks[taskLoc.taskIndex]
            moveToHomework(targetCourseBuilderNodeId, targetLessonId, 'task', task)
            setCourseBuilderNodes(prev =>
              prev.map((mod, nIdx) => {
                if (nIdx !== taskLoc.nIdx) return mod
                return {
                  ...mod,
                  lessons: mod.lessons.map((les, lIdx) => {
                    if (lIdx !== taskLoc.lIdx) return les
                    return { ...les, tasks: les.tasks.filter(t => t.id !== activeId) }
                  }),
                }
              })
            )
            return
          }
          if (hwLoc) {
            const hw = nodes[hwLoc.nIdx].lessons[hwLoc.lIdx].homework[hwLoc.hwIndex]
            moveToHomework(targetCourseBuilderNodeId, targetLessonId, 'assessment', hw)
            setCourseBuilderNodes(prev =>
              prev.map((mod, nIdx) => {
                if (nIdx !== hwLoc.nIdx) return mod
                return {
                  ...mod,
                  lessons: mod.lessons.map((les, lIdx) => {
                    if (lIdx !== hwLoc.lIdx) return les
                    return { ...les, homework: les.homework.filter(h => h.id !== activeId) }
                  }),
                }
              })
            )
            return
          }
        }
      }

      // Drag from Homework to Tasks: convert homework (assessment) to task and add to target lesson's tasks
      if (typeof overId === 'string' && overId.startsWith('drop-task-')) {
        const rest = overId.slice('drop-task-'.length)
        const sep = rest.indexOf('::')
        const targetCourseBuilderNodeId = sep >= 0 ? rest.slice(0, sep) : rest
        const targetLessonId = sep >= 0 ? rest.slice(sep + 2) : ''
        // Dragging a TASK onto another lesson's task section → move it there
        // (keeps it a task; carries extensions; renames on name collision).
        const taskLoc = findTaskLocation(activeId)
        if (taskLoc && targetCourseBuilderNodeId && targetLessonId) {
          const srcLessonId = nodes[taskLoc.nIdx].lessons[taskLoc.lIdx].id
          if (srcLessonId !== targetLessonId) {
            void moveItemToLesson('task', activeId, {
              kind: 'existing',
              nodeId: targetCourseBuilderNodeId,
            })
            return
          }
        }
        const hwLoc = findHomeworkLocation(activeId)
        if (hwLoc && targetCourseBuilderNodeId && targetLessonId) {
          const hw = nodes[hwLoc.nIdx].lessons[hwLoc.lIdx].homework[hwLoc.hwIndex]
          const newTask: Task = {
            id: `task-${generateId()}`,
            title: hw.title || 'Task',
            description: hw.description || '',
            instructions: hw.instructions || '',
            dmiItems: hw.dmiItems || [],
            estimatedMinutes: hw.estimatedMinutes ?? 15,
            points: hw.points ?? 10,
            submissionType: 'text',
            isAiGraded: false,
            difficultyMode: 'all',
            sourceDocument: deepCloneSourceDocument(hw.sourceDocument),
          }
          const srcModId = nodes[hwLoc.nIdx].id
          const srcLesId = nodes[hwLoc.nIdx].lessons[hwLoc.lIdx].id
          setCourseBuilderNodes(prev =>
            prev.map(mod => {
              if (mod.id !== targetCourseBuilderNodeId) {
                if (mod.id !== srcModId) return mod
                return {
                  ...mod,
                  lessons: mod.lessons.map(les =>
                    les.id === srcLesId
                      ? { ...les, homework: les.homework.filter(h => h.id !== activeId) }
                      : les
                  ),
                }
              }
              return {
                ...mod,
                lessons: mod.lessons.map(les => {
                  let next = les
                  if (les.id === srcLesId)
                    next = { ...next, homework: next.homework.filter(h => h.id !== activeId) }
                  if (les.id === targetLessonId)
                    next = { ...next, tasks: [...(next.tasks || []), newTask] }
                  return next
                }),
              }
            })
          )
          if (loadedAssessmentId === activeId) {
            setLoadedAssessmentId(null)
            setSelectedItem({ type: 'task', id: newTask.id })
            loadTaskIntoBuilder(newTask, null)
            setMainBuilderTab('task')
          }
          toast.success('Moved to tasks')
          return
        }
      }

      // Drag from Homework to Assessments: move homework item to target lesson as assessment (category !== homework)
      if (typeof overId === 'string' && overId.startsWith('drop-assessment-')) {
        const rest = overId.slice('drop-assessment-'.length)
        const sep = rest.indexOf('::')
        const targetCourseBuilderNodeId = sep >= 0 ? rest.slice(0, sep) : rest
        const targetLessonId = sep >= 0 ? rest.slice(sep + 2) : ''
        const hwLoc = findHomeworkLocation(activeId)
        if (hwLoc && targetCourseBuilderNodeId && targetLessonId) {
          const hw = nodes[hwLoc.nIdx].lessons[hwLoc.lIdx].homework[hwLoc.hwIndex]
          // Rename on collision with the target lesson's existing homework/assessments.
          const targetNode = nodes.find(m => m.id === targetCourseBuilderNodeId)
          const targetHwTitles = new Set<string>(
            (targetNode?.lessons.find(l => l.id === targetLessonId)?.homework || [])
              .filter(h => h.id !== hw.id)
              .map(h => (h.title || '').trim())
          )
          const asAssessment = {
            ...cloneAssessment(hw),
            title: uniqueMovedTitle(hw.title, targetHwTitles),
            category: 'assessment' as const,
            id: `a-${generateId()}`,
          }
          setCourseBuilderNodes(prev =>
            prev.map(mod => {
              if (mod.id === nodes[hwLoc.nIdx].id) {
                return {
                  ...mod,
                  lessons: mod.lessons.map((les, lIdx) =>
                    lIdx === hwLoc.lIdx
                      ? { ...les, homework: les.homework.filter(h => h.id !== activeId) }
                      : les
                  ),
                }
              }
              if (mod.id !== targetCourseBuilderNodeId) return mod
              return {
                ...mod,
                lessons: mod.lessons.map(les =>
                  les.id !== targetLessonId
                    ? les
                    : { ...les, homework: [...(les.homework || []), asAssessment] }
                ),
              }
            })
          )
          if (loadedAssessmentId === activeId) {
            setSelectedItem({ type: 'homework', id: asAssessment.id })
            loadAssessmentIntoBuilder(asAssessment)
          }
          toast.success('Moved to assessments')
          return
        }
      }

      // Check if dragging a lesson
      const activeCourseBuilderNodeIndex = nodes.findIndex(m => m.id === activeId)
      const overCourseBuilderNodeIndex = nodes.findIndex(m => m.id === overId)

      if (activeCourseBuilderNodeIndex !== -1 && overCourseBuilderNodeIndex !== -1) {
        const movedCourseBuilderNodes = arrayMove(
          nodes,
          activeCourseBuilderNodeIndex,
          overCourseBuilderNodeIndex
        )
        setCourseBuilderNodes(renumberCourseBuilderNodes(movedCourseBuilderNodes))
        return
      }

      // Check if dragging a lesson
      for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
        const activeLessonIndex = nodes[nIdx].lessons.findIndex(l => l.id === activeId)
        const overLessonIndex = nodes[nIdx].lessons.findIndex(l => l.id === overId)

        if (activeLessonIndex !== -1 && overLessonIndex !== -1) {
          const newCourseBuilderNodes = [...nodes]
          const movedLessons = arrayMove(
            newCourseBuilderNodes[nIdx].lessons,
            activeLessonIndex,
            overLessonIndex
          )
          // Reposition only — keep each lesson's title stable (no auto-renumber).
          newCourseBuilderNodes[nIdx].lessons = movedLessons.map((lesson, idx) => ({
            ...lesson,
            order: idx,
          }))
          setCourseBuilderNodes(newCourseBuilderNodes)
          return
        }
      }

      // Check if dragging content within a lesson
      for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
        for (let lIdx = 0; lIdx < nodes[nIdx].lessons.length; lIdx++) {
          const lesson = nodes[nIdx].lessons[lIdx]
          const activeContentIndex = lesson.content?.findIndex(c => c.id === activeId) ?? -1
          const overContentIndex = lesson.content?.findIndex(c => c.id === overId) ?? -1

          if (activeContentIndex !== -1 && overContentIndex !== -1) {
            const newCourseBuilderNodes = [...nodes]
            newCourseBuilderNodes[nIdx].lessons[lIdx].content = arrayMove(
              newCourseBuilderNodes[nIdx].lessons[lIdx].content,
              activeContentIndex,
              overContentIndex
            ).map((content, idx) => ({ ...content, order: idx }))
            setCourseBuilderNodes(newCourseBuilderNodes)
            return
          }
        }
      }

      // Check if dragging a task within a lesson
      for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
        for (let lIdx = 0; lIdx < nodes[nIdx].lessons.length; lIdx++) {
          const lesson = nodes[nIdx].lessons[lIdx]
          const activeTaskIndex = lesson.tasks?.findIndex(t => t.id === activeId) ?? -1
          const overTaskIndex = lesson.tasks?.findIndex(t => t.id === overId) ?? -1

          if (activeTaskIndex !== -1 && overTaskIndex !== -1) {
            const newCourseBuilderNodes = [...nodes]
            newCourseBuilderNodes[nIdx].lessons[lIdx].tasks = arrayMove(
              newCourseBuilderNodes[nIdx].lessons[lIdx].tasks,
              activeTaskIndex,
              overTaskIndex
            )
            setCourseBuilderNodes(newCourseBuilderNodes)
            return
          }
        }
      }

      // Move task across lessons
      const taskSource = findTaskLocation(activeId)
      if (taskSource) {
        const targetTaskLocation = findTaskLocation(overId)
        const targetLesson = targetTaskLocation
          ? { nIdx: targetTaskLocation.nIdx, lIdx: targetTaskLocation.lIdx }
          : findLessonByCourseBuilderNodeId(overId)
        if (
          targetLesson &&
          (taskSource.nIdx !== targetLesson.nIdx || taskSource.lIdx !== targetLesson.lIdx)
        ) {
          const newCourseBuilderNodes = [...nodes]
          const sourceTasks = newCourseBuilderNodes[taskSource.nIdx].lessons[taskSource.lIdx].tasks
          const [movedTask] = sourceTasks.splice(taskSource.taskIndex, 1)
          const targetTasks =
            newCourseBuilderNodes[targetLesson.nIdx].lessons[targetLesson.lIdx].tasks
          const insertIndex = targetTaskLocation
            ? targetTasks.findIndex(t => t.id === overId)
            : targetTasks.length
          targetTasks.splice(insertIndex === -1 ? targetTasks.length : insertIndex, 0, movedTask)
          setCourseBuilderNodes(newCourseBuilderNodes)
          return
        }
      }

      // Check if dragging homework within a lesson
      for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
        for (let lIdx = 0; lIdx < nodes[nIdx].lessons.length; lIdx++) {
          const lesson = nodes[nIdx].lessons[lIdx]
          const activeHwIndex = lesson.homework?.findIndex(h => h.id === activeId) ?? -1
          const overHwIndex = lesson.homework?.findIndex(h => h.id === overId) ?? -1

          if (activeHwIndex !== -1 && overHwIndex !== -1) {
            const newCourseBuilderNodes = [...nodes]
            newCourseBuilderNodes[nIdx].lessons[lIdx].homework = arrayMove(
              newCourseBuilderNodes[nIdx].lessons[lIdx].homework,
              activeHwIndex,
              overHwIndex
            )
            setCourseBuilderNodes(newCourseBuilderNodes)
            return
          }
        }
      }

      // Move homework/assessment across lessons
      const hwSource = findHomeworkLocation(activeId)
      if (hwSource) {
        const targetHwLocation = findHomeworkLocation(overId)
        const targetLesson = targetHwLocation
          ? { nIdx: targetHwLocation.nIdx, lIdx: targetHwLocation.lIdx }
          : findLessonByCourseBuilderNodeId(overId)
        if (
          targetLesson &&
          (hwSource.nIdx !== targetLesson.nIdx || hwSource.lIdx !== targetLesson.lIdx)
        ) {
          const newCourseBuilderNodes = [...nodes]
          const sourceHomework =
            newCourseBuilderNodes[hwSource.nIdx].lessons[hwSource.lIdx].homework
          const [movedHw] = sourceHomework.splice(hwSource.hwIndex, 1)
          const targetHomework =
            newCourseBuilderNodes[targetLesson.nIdx].lessons[targetLesson.lIdx].homework
          const insertIndex = targetHwLocation
            ? targetHomework.findIndex(h => h.id === overId)
            : targetHomework.length
          targetHomework.splice(
            insertIndex === -1 ? targetHomework.length : insertIndex,
            0,
            movedHw
          )
          setCourseBuilderNodes(newCourseBuilderNodes)
          return
        }
      }
    }

    // Save handlers
    const handleSaveCourseBuilderNode = async (data: any) => {
      const nextNodes = activeModal.itemId
        ? nodes.map(m => (m.id === activeModal.itemId ? { ...m, ...data } : m))
        : nodes.map(m => (m.id === editingData.id ? { ...m, ...data } : m))
      setCourseBuilderNodes(nextNodes)
      setActiveModal({ type: 'node', isOpen: false })
      toast.success('Lesson saved')
      if (mainTab !== 'live') await saveNodesIfPossible(nextNodes)
    }

    const handleSaveLesson = async (data: any) => {
      const nodeIndex = nodes.findIndex(m => m.id === activeModal.nodeId)
      if (nodeIndex === -1) return

      const newCourseBuilderNodes = [...nodes]
      const lessonIndex = newCourseBuilderNodes[nodeIndex].lessons.findIndex(
        l => l.id === editingData.id
      )
      if (lessonIndex !== -1) {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex] = {
          ...newCourseBuilderNodes[nodeIndex].lessons[lessonIndex],
          ...data,
        }
      }
      setCourseBuilderNodes(newCourseBuilderNodes)
      setActiveModal({ type: 'lesson', isOpen: false })
      toast.success('Lesson saved')
      if (mainTab !== 'live') await saveNodesIfPossible(newCourseBuilderNodes)
    }

    const handleSaveTask = async (
      data: any,
      targetCourseBuilderNodeId?: string,
      targetLessonId?: string
    ) => {
      const nodeId = targetCourseBuilderNodeId || activeModal.nodeId
      const lessonId = targetLessonId || activeModal.lessonId
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      const lessonIndex = nodes[nodeIndex]?.lessons.findIndex(l => l.id === lessonId)
      if (nodeIndex === -1 || lessonIndex === -1) return

      const newCourseBuilderNodes = [...nodes]
      const taskIndex = newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks.findIndex(
        t => t.id === editingData?.id
      )
      if (taskIndex !== -1) {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks[taskIndex] = data
      } else {
        // Add new task if not found
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks.push(data)
        revealCurriculumItem('task', data.id)
      }
      setCourseBuilderNodes(newCourseBuilderNodes)
      setActiveModal({ type: 'task', isOpen: false })
      toast.success('Task saved')
      if (mainTab !== 'live') await saveNodesIfPossible(newCourseBuilderNodes)
    }

    const handleSaveContent = async (data: Content) => {
      const nodeIndex = nodes.findIndex(m => m.id === activeModal.nodeId)
      const lessonIndex = nodes[nodeIndex]?.lessons.findIndex(l => l.id === activeModal.lessonId)
      if (nodeIndex === -1 || lessonIndex === -1) return

      const newCourseBuilderNodes = [...nodes]
      const contentIndex = newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].content?.findIndex(
        c => c.id === editingData?.id
      )
      if (contentIndex !== undefined && contentIndex !== -1) {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].content[contentIndex] = data
      } else {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].content.push(data)
      }
      setCourseBuilderNodes(newCourseBuilderNodes)
      setActiveModal({ type: 'content', isOpen: false })
      toast.success('Content saved')
      if (mainTab !== 'live') await saveNodesIfPossible(newCourseBuilderNodes)
    }

    const handleSaveAssessment = async (
      data: any,
      targetCourseBuilderNodeId?: string,
      targetLessonId?: string
    ) => {
      const nodeId = targetCourseBuilderNodeId || activeModal.nodeId
      const lessonId = targetLessonId || activeModal.lessonId
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      const lessonIndex = nodes[nodeIndex]?.lessons.findIndex(l => l.id === lessonId)
      if (nodeIndex === -1 || lessonIndex === -1) return

      const newCourseBuilderNodes = [...nodes]
      const hwIndex = newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework.findIndex(
        h => h.id === editingData?.id
      )
      if (hwIndex !== -1) {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework[hwIndex] = data
      } else {
        // Add new homework/assessment if not found
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework.push(data)
        revealCurriculumItem('homework', data.id)
      }
      setCourseBuilderNodes(newCourseBuilderNodes)
      setActiveModal({ type: 'homework', isOpen: false })
      toast.success(data.category === 'homework' ? 'Homework saved' : 'Assessment saved')
      if (mainTab !== 'live') await saveNodesIfPossible(newCourseBuilderNodes)
    }

    const handleSaveCourseBuilderNodeQuiz = async (data: any) => {
      const nodeIndex = nodes.findIndex(m => m.id === activeModal.nodeId)
      if (nodeIndex === -1) return

      const newCourseBuilderNodes = [...nodes]
      const quizIndex = newCourseBuilderNodes[nodeIndex].quizzes.findIndex(
        q => q.id === editingData.id
      )
      if (quizIndex !== -1) {
        newCourseBuilderNodes[nodeIndex].quizzes[quizIndex] = data
      }
      setCourseBuilderNodes(newCourseBuilderNodes)
      setActiveModal({ type: 'nodeQuiz', isOpen: false })
      toast.success('Exam saved')
      if (mainTab !== 'live') await saveNodesIfPossible(newCourseBuilderNodes)
    }

    const saveNodesIfPossible = async (nextNodes: CourseBuilderNode[]) => {
      if (isStudentView) return
      if (!onSave) return
      if (!courseName?.trim() && !coursePropsModal.name?.trim()) {
        setCoursePropsModal(prev => ({ ...prev, isOpen: true }))
        return
      }

      // Flush any pending task/assessment builder edits into the tree before
      // serializing, so modal saves (lesson/task/assessment) don't lose the
      // latest builder state.
      const taskFlushed = buildTaskFlushedNodes(
        nextNodes,
        loadedTaskId,
        taskBuilder,
        taskDmiItems,
        taskDmiVersions,
        dmiDocumentKind.task,
        testPciSource,
        testPciViewMode
      )
      const flushedNodes = buildAssessmentFlushedNodes(
        taskFlushed.nextNodes,
        loadedAssessmentId,
        assessmentBuilder,
        assessmentDmiItems,
        dmiDocumentKind.assessment
      ).nextNodes

      const lessonsToSave = flushedNodes.flatMap(n => n.lessons || [])
      console.log(
        '[CourseBuilder saveNodesIfPossible] nodes count:',
        nextNodes.length,
        'lessons count:',
        lessonsToSave.length
      )
      console.log(
        '[CourseBuilder saveNodesIfPossible] lesson ids:',
        lessonsToSave.map((l: any) => l.id)
      )
      console.log(
        '[CourseBuilder saveNodesIfPossible] task counts per lesson:',
        lessonsToSave.map((l: any) => (l.tasks || []).length)
      )
      console.log(
        '[CourseBuilder saveNodesIfPossible] homework counts per lesson:',
        lessonsToSave.map((l: any) => (l.homework || []).length)
      )

      await onSave(lessonsToSave, {
        developmentMode: devMode,
        previewDifficulty,
        courseName: coursePropsModal.name || courseName,
        courseDescription: coursePropsModal.description,
        isLive: coursePropsModal.isLive,
      })
    }

    // Block deleting a lesson that has had material deployed from it in a live
    // class. Returns true when deletion is allowed (or the check can't run).
    const ensureLessonsDeletable = async (lessonIds: string[]): Promise<boolean> => {
      const ids = lessonIds.filter(Boolean)
      if (!courseId || ids.length === 0) return true
      try {
        const res = await fetch(`/api/tutor/courses/${courseId}/lessons/usage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ lessonIds: ids }),
        })
        if (!res.ok) return true // never block on a failed check
        const data = await res.json().catch(() => ({}))
        const usage = (data?.usage ?? {}) as Record<string, { deployedCount?: number }>
        const blocked = ids.some(id => (usage[id]?.deployedCount ?? 0) > 0)
        if (blocked) {
          toast.error(
            'This lesson has material deployed from it in a class and can’t be deleted. Remove or reassign its deployed tasks/assessments first.'
          )
          return false
        }
        return true
      } catch {
        return true
      }
    }

    // Reset the task / assessment builder panels. Used when the open item — or a
    // lesson/module that contains it — is deleted, so its content doesn't linger
    // in the editor after removal.
    const resetTaskBuilderState = useCallback(() => {
      setLoadedTaskId(null)
      setTaskBuilder({
        title: '',
        taskContent: '',
        taskPci: '',
        details: '',
        timeLimit: '',
        extensions: [],
        activeExtensionId: null,
        linkPreviews: [],
        audioTrack: null,
      })
      setTaskDmiItems([])
      setTaskDmiVersions([])
      setTaskSourceDocument(undefined)
    }, [])
    const resetAssessmentBuilderState = useCallback(() => {
      setLoadedAssessmentId(null)
      setAssessmentBuilder({
        title: '',
        taskContent: '',
        taskPci: '',
        details: '',
        timeLimit: '',
        extensions: [],
        activeExtensionId: null,
        pages: [''],
        activePageIndex: 0,
        linkPreviews: [],
      })
      setAssessmentDmiItems([])
      setAssessmentSourceDocument(undefined)
      setAssessmentSourceReferenceOnly(false)
    }, [])

    const deleteCourseBuilderNode = async (nodeId: string) => {
      const nodeToDelete = nodes.find(m => m.id === nodeId)
      const lessonIds = nodeToDelete?.lessons.map(l => l.id) ?? []
      if (!(await ensureLessonsDeletable(lessonIds))) return
      if (nodeToDelete) {
        const keys = nodeToDelete.lessons.flatMap(l => collectLessonFileKeys(l))
        if (keys.length > 0) await cleanupGcsFiles(keys)
      }
      const nextNodes = nodes.filter(m => m.id !== nodeId)
      setCourseBuilderNodes(nextNodes)
      if (mainTab !== 'live') await saveNodesIfPossible(nextNodes)
      // If the open task/assessment lived in this module, clear the editor too.
      if (nodeToDelete?.lessons.some(l => l.tasks?.some(t => t.id === loadedTaskId))) {
        resetTaskBuilderState()
        setSelectedItem(null)
      }
      if (nodeToDelete?.lessons.some(l => l.homework?.some(h => h.id === loadedAssessmentId))) {
        resetAssessmentBuilderState()
        setSelectedItem(null)
      }
      toast.success('Lesson deleted')
    }

    const deleteLesson = async (nodeId: string, lessonId: string) => {
      if (!(await ensureLessonsDeletable([lessonId]))) return
      const lessonToDelete = nodes.find(m => m.id === nodeId)?.lessons.find(l => l.id === lessonId)
      if (lessonToDelete) {
        const keys = collectLessonFileKeys(lessonToDelete)
        if (keys.length > 0) await cleanupGcsFiles(keys)
      }
      const nextNodes = nodes.map(m =>
        m.id === nodeId ? { ...m, lessons: m.lessons.filter(l => l.id !== lessonId) } : m
      )
      setCourseBuilderNodes(nextNodes)
      if (mainTab !== 'live') await saveNodesIfPossible(nextNodes)
      // If the open task/assessment lived in this lesson, clear the editor too.
      if (lessonToDelete?.tasks?.some(t => t.id === loadedTaskId)) {
        resetTaskBuilderState()
        setSelectedItem(null)
      }
      if (lessonToDelete?.homework?.some(h => h.id === loadedAssessmentId)) {
        resetAssessmentBuilderState()
        setSelectedItem(null)
      }
      toast.success('Lesson deleted')
    }

    const deleteTask = async (nodeId: string, lessonId: string, taskId: string) => {
      const taskToDelete = nodes
        .find(m => m.id === nodeId)
        ?.lessons.find(l => l.id === lessonId)
        ?.tasks?.find(t => t.id === taskId)
      if (taskToDelete) {
        const keys = collectTaskFileKeys(taskToDelete)
        if (keys.length > 0) await cleanupGcsFiles(keys)
      }
      const nextNodes = nodes.map(m =>
        m.id === nodeId
          ? {
              ...m,
              lessons: m.lessons.map(l =>
                l.id === lessonId
                  ? { ...l, tasks: (l.tasks || []).filter(t => t.id !== taskId) }
                  : l
              ),
            }
          : m
      )
      setCourseBuilderNodes(nextNodes)
      if (mainTab !== 'live') await saveNodesIfPossible(nextNodes)
      // If the deleted task is the one currently open in the builder, clear it so
      // its content doesn't stay displayed after removal.
      if (taskId === loadedTaskId) resetTaskBuilderState()
      setSelectedItem(null)
      toast.success('Task removed')
    }

    const deleteAssessment = async (nodeId: string, lessonId: string, hwId: string) => {
      const assessmentToDelete = nodes
        .find(m => m.id === nodeId)
        ?.lessons.find(l => l.id === lessonId)
        ?.homework?.find(h => h.id === hwId)
      if (assessmentToDelete) {
        const keys = collectAssessmentFileKeys(assessmentToDelete)
        if (keys.length > 0) await cleanupGcsFiles(keys)
      }
      const nextNodes = nodes.map(m =>
        m.id === nodeId
          ? {
              ...m,
              lessons: m.lessons.map(l =>
                l.id === lessonId
                  ? { ...l, homework: (l.homework || []).filter(h => h.id !== hwId) }
                  : l
              ),
            }
          : m
      )
      setCourseBuilderNodes(nextNodes)
      if (mainTab !== 'live') await saveNodesIfPossible(nextNodes)
      // If the deleted assessment is the one currently open in the builder, clear
      // it so its content doesn't stay displayed after removal.
      if (hwId === loadedAssessmentId) resetAssessmentBuilderState()
      setSelectedItem(null)
      toast.success('Assessment removed')
    }

    // Move a task/assessment from its lesson to another lesson (or a brand-new
    // one). Tasks carry their extensions (they live inline on the Task object).
    // If the target lesson already has an item of the same name, the moved item
    // gets a "new" suffix. Used by both the kebab "Move to lesson…" flow and the
    // cross-lesson drag-and-drop.
    const moveItemToLesson = async (
      itemType: 'task' | 'assessment',
      itemId: string,
      target: { kind: 'existing'; nodeId: string } | { kind: 'new' }
    ) => {
      const arrKey = itemType === 'task' ? 'tasks' : 'homework'
      // Locate the item in its source node/lesson.
      let srcN = -1
      let srcL = -1
      let item: any = null
      for (let n = 0; n < nodes.length && !item; n++) {
        for (let l = 0; l < nodes[n].lessons.length; l++) {
          const list = (nodes[n].lessons[l] as any)[arrKey] || []
          const idx = list.findIndex((x: any) => x.id === itemId)
          if (idx !== -1) {
            srcN = n
            srcL = l
            item = list[idx]
            break
          }
        }
      }
      if (!item) {
        toast.error('Could not find that item to move')
        return
      }

      // Resolve the target node (creating a new "Lesson N" when requested).
      let working = nodes
      let tgtN = -1
      if (target.kind === 'new') {
        const newNode = DEFAULT_NODE(nodes.length)
        let maxNum = 0
        for (const mod of nodes) {
          const m = /^Lesson\s+(\d+)/i.exec(mod.title || '')
          if (m) maxNum = Math.max(maxNum, parseInt(m[1], 10))
        }
        newNode.title = `Lesson ${maxNum + 1}`
        newNode.lessons[0].title = `Lesson ${maxNum + 1}`
        working = [...nodes, newNode]
        tgtN = working.length - 1
      } else {
        tgtN = nodes.findIndex(m => m.id === target.nodeId)
      }
      if (tgtN === -1) {
        toast.error('Could not find the target lesson')
        return
      }

      const tgtL = 0 // each node maps to a single lesson in the UI
      if (working[srcN].lessons[srcL].id === working[tgtN].lessons[tgtL].id) {
        toast('Already in that lesson')
        return
      }

      // Name-collision handling: append " new" until unique in the target lesson.
      const targetList = (working[tgtN].lessons[tgtL] as any)[arrKey] || []
      const existingTitles = new Set<string>(targetList.map((x: any) => (x.title || '').trim()))
      const title = uniqueMovedTitle(
        item.title || (itemType === 'task' ? 'Task' : 'Assessment'),
        existingTitles
      )
      const movedItem = { ...item, title }
      const targetLessonTitle = working[tgtN].title

      const next = working.map((mod, n) => {
        if (n !== srcN && n !== tgtN) return mod
        const lessons = mod.lessons.map((les, l) => {
          let cur: any = les
          if (n === srcN && l === srcL) {
            cur = { ...cur, [arrKey]: (cur[arrKey] || []).filter((x: any) => x.id !== itemId) }
          }
          if (n === tgtN && l === tgtL) {
            cur = { ...cur, [arrKey]: [...(cur[arrKey] || []), movedItem] }
          }
          return cur
        })
        return { ...mod, lessons }
      })

      setCourseBuilderNodes(next)
      if (mainTab !== 'live') await saveNodesIfPossible(next)
      setSelectedItem(null)
      toast.success(
        title === (item.title || '').trim()
          ? `Moved to ${targetLessonTitle}`
          : `Moved to ${targetLessonTitle} as “${title}”`
      )
    }

    const openMoveDialog = (
      itemType: 'task' | 'assessment',
      itemId: string,
      itemTitle: string,
      sourceNodeId: string
    ) => {
      setMoveTarget('')
      setMoveDialog({ itemType, itemId, itemTitle, sourceNodeId })
    }

    const confirmMoveDialog = async () => {
      if (!moveDialog || !moveTarget) return
      const target =
        moveTarget === '__new__'
          ? ({ kind: 'new' } as const)
          : ({ kind: 'existing', nodeId: moveTarget } as const)
      await moveItemToLesson(moveDialog.itemType, moveDialog.itemId, target)
      setMoveDialog(null)
      setMoveTarget('')
    }

    const deleteCourseBuilderNodeQuiz = async (nodeId: string, quizId: string) => {
      const nextNodes = nodes.map(m =>
        m.id === nodeId ? { ...m, quizzes: (m.quizzes || []).filter(q => q.id !== quizId) } : m
      )
      setCourseBuilderNodes(nextNodes)
      if (mainTab !== 'live') await saveNodesIfPossible(nextNodes)
      setSelectedItem(null)
      toast.success('Exam removed')
    }

    const duplicateTask = (nodeId: string, lessonId: string, task: Task) => {
      const copy: Task = {
        ...task,
        id: `task-${generateId()}`,
        title: `${task.title} (copy)`,
        questions: task.questions?.map(q => ({ ...q, id: `q-${generateId()}` })),
      }
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      if (nodeIndex === -1) return
      const lessonIndex = nodes[nodeIndex].lessons.findIndex(l => l.id === lessonId)
      if (lessonIndex === -1) return
      const newCourseBuilderNodes = [...nodes]
      newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks = [
        ...(newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks || []),
        copy,
      ]
      setCourseBuilderNodes(newCourseBuilderNodes)
      setSelectedItem({ type: 'task', id: copy.id })
      revealCurriculumItem('task', copy.id)
      toast.success('Task duplicated')
    }

    const duplicateAssessment = (nodeId: string, lessonId: string, hw: Assessment) => {
      const copy: Assessment = {
        ...hw,
        id: `homework-${generateId()}`,
        title: `${hw.title} (copy)`,
        questions: hw.questions?.map(q => ({ ...q, id: `q-${generateId()}` })),
      }
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      if (nodeIndex === -1) return
      const lessonIndex = nodes[nodeIndex].lessons.findIndex(l => l.id === lessonId)
      if (lessonIndex === -1) return
      const newCourseBuilderNodes = [...nodes]
      newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework = [
        ...(newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework || []),
        copy,
      ]
      setCourseBuilderNodes(newCourseBuilderNodes)
      setSelectedItem({ type: 'homework', id: copy.id })
      revealCurriculumItem('homework', copy.id)
      toast.success('Assessment duplicated')
    }

    const duplicateCourseBuilderNodeQuiz = (nodeId: string, quiz: CourseBuilderNodeQuiz) => {
      const copy: CourseBuilderNodeQuiz = {
        ...quiz,
        id: `quiz-${generateId()}`,
        title: `${quiz.title} (copy)`,
        questions: quiz.questions?.map(q => ({ ...q, id: `q-${generateId()}` })),
      }
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      if (nodeIndex === -1) return
      const newCourseBuilderNodes = [...nodes]
      newCourseBuilderNodes[nodeIndex].quizzes = [
        ...(newCourseBuilderNodes[nodeIndex].quizzes || []),
        copy,
      ]
      setCourseBuilderNodes(newCourseBuilderNodes)
      setSelectedItem({ type: 'nodeQuiz', id: copy.id })
      toast.success('Exam duplicated')
    }

    const duplicateLesson = (nodeId: string, lesson: Lesson) => {
      const copy: Lesson = {
        ...lesson,
        id: `lesson-${generateId()}`,
        title: `${lesson.title} (copy)`,
        tasks: lesson.tasks?.map(t => ({
          ...t,
          id: `task-${generateId()}`,
          questions: t.questions?.map(q => ({ ...q, id: `q-${generateId()}` })),
        })),
        homework: lesson.homework?.map(h => ({
          ...h,
          id: `homework-${generateId()}`,
          questions: h.questions?.map(q => ({ ...q, id: `q-${generateId()}` })),
        })),
      }
      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      if (nodeIndex === -1) return
      const newCourseBuilderNodes = [...nodes]
      newCourseBuilderNodes[nodeIndex].lessons = [
        ...(newCourseBuilderNodes[nodeIndex].lessons || []),
        copy,
      ]
      setCourseBuilderNodes(newCourseBuilderNodes)
      setSelectedItem({ type: 'lesson', id: copy.id })
      toast.success('Lesson duplicated')
    }

    const duplicateCourseBuilderNode = (node: CourseBuilderNode) => {
      const copy: CourseBuilderNode = {
        ...node,
        id: `node-${generateId()}`,
        title: `${node.title} (copy)`,
        lessons: node.lessons?.map(l => ({
          ...l,
          id: `lesson-${generateId()}`,
          tasks: l.tasks?.map(t => ({
            ...t,
            id: `task-${generateId()}`,
            questions: t.questions?.map(q => ({ ...q, id: `q-${generateId()}` })),
          })),
          homework: l.homework?.map(h => ({
            ...h,
            id: `homework-${generateId()}`,
            questions: h.questions?.map(q => ({ ...q, id: `q-${generateId()}` })),
          })),
        })),
        quizzes: node.quizzes?.map(q => ({
          ...q,
          id: `quiz-${generateId()}`,
          questions: q.questions?.map(qu => ({ ...qu, id: `q-${generateId()}` })),
        })),
      }
      setCourseBuilderNodes([...nodes, copy])
      setSelectedItem({ type: 'node', id: copy.id })
      toast.success('Lesson duplicated')
    }

    const getAllLessons = () => {
      return nodes.flatMap(m => m.lessons)
    }

    // File upload handlers for Media and Docs — persist via API instead of blob URLs
    const handleMediaUpload = async (
      nodeId: string,
      lessonId: string,
      files: FileList | null,
      type: 'video' | 'image'
    ) => {
      if (!files || files.length === 0) return

      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      const lessonIndex = nodes[nodeIndex]?.lessons.findIndex(l => l.id === lessonId)
      if (nodeIndex === -1 || lessonIndex === -1) return

      const uploadedItems: Array<
        | { id: string; title: string; url: string; duration: number }
        | { id: string; title: string; url: string }
      > = []

      for (const file of Array.from(files)) {
        const uploadForm = new FormData()
        uploadForm.append('file', file)

        try {
          const uploadRes = await fetchWithCsrf('/api/uploads/documents', {
            method: 'POST',
            body: uploadForm,
          })
          if (!uploadRes.ok) {
            toast.error(`Failed to upload ${file.name}`)
            continue
          }
          const uploadData = await uploadRes.json()
          const url = uploadData.url || ''

          if (!url) {
            toast.error(`Failed to get URL for ${file.name}`)
            continue
          }

          if (type === 'video') {
            uploadedItems.push({
              id: `video-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
              title: file.name,
              url,
              duration: 0,
            })
          } else {
            uploadedItems.push({
              id: `image-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
              title: file.name,
              url,
            })
          }
        } catch {
          toast.error(`Upload failed for ${file.name}`)
        }
      }

      if (uploadedItems.length === 0) return

      const newCourseBuilderNodes = [...nodes]
      for (const item of uploadedItems) {
        if ('duration' in item) {
          newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].media.videos.push(item)
        } else {
          newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].media.images.push(item)
        }
      }

      setCourseBuilderNodes(newCourseBuilderNodes)
      toast.success(`${uploadedItems.length} ${type}(s) uploaded`)
    }

    const handleDocUpload = async (nodeId: string, lessonId: string, files: FileList | null) => {
      if (!files || files.length === 0) return

      const nodeIndex = nodes.findIndex(m => m.id === nodeId)
      const lessonIndex = nodes[nodeIndex]?.lessons.findIndex(l => l.id === lessonId)
      if (nodeIndex === -1 || lessonIndex === -1) return

      const uploadedDocs: Array<{
        id: string
        title: string
        url: string
        type: 'pdf' | 'doc' | 'ppt' | 'other'
      }> = []

      for (const file of Array.from(files)) {
        const ext = file.name.split('.').pop()?.toLowerCase()
        const docType =
          ext === 'pdf'
            ? 'pdf'
            : ext === 'doc' || ext === 'docx'
              ? 'doc'
              : ext === 'ppt' || ext === 'pptx'
                ? 'ppt'
                : 'other'

        const uploadForm = new FormData()
        uploadForm.append('file', file)

        try {
          const uploadRes = await fetchWithCsrf('/api/uploads/documents', {
            method: 'POST',
            body: uploadForm,
          })
          if (!uploadRes.ok) {
            toast.error(`Failed to upload ${file.name}`)
            continue
          }
          const uploadData = await uploadRes.json()
          const url = uploadData.url || ''

          if (!url) {
            toast.error(`Failed to get URL for ${file.name}`)
            continue
          }

          uploadedDocs.push({
            id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
            title: file.name,
            url,
            type: docType as 'pdf' | 'doc' | 'ppt' | 'other',
          })
        } catch {
          toast.error(`Upload failed for ${file.name}`)
        }
      }

      if (uploadedDocs.length === 0) return

      const newCourseBuilderNodes = [...nodes]
      for (const doc of uploadedDocs) {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].docs.push(doc)
      }

      setCourseBuilderNodes(newCourseBuilderNodes)
      toast.success(`${uploadedDocs.length} document(s) uploaded`)
    }

    /**
     * Upload an audio file for the currently loaded task (base task or extension).
     * Replaces any existing audio track for the active slide after best-effort cleanup.
     */
    const handleTaskAudioUpload = useCallback(
      async (files: FileList | null) => {
        if (!files || files.length === 0) return
        const file = files[0]
        const uploadForm = new FormData()
        uploadForm.append('file', file)

        try {
          const uploadRes = await fetchWithCsrf('/api/uploads/audio', {
            method: 'POST',
            body: uploadForm,
          })
          if (!uploadRes.ok) {
            const data = await uploadRes.json().catch(() => ({}))
            toast.error(data.error || `Failed to upload ${file.name}`)
            return
          }
          const uploadData = await uploadRes.json()
          const url = uploadData.url || ''
          const key = uploadData.key || ''
          if (!url || !key) {
            toast.error(`Failed to get URL for ${file.name}`)
            return
          }

          const newTrack: AudioTrack = {
            fileName: file.name,
            mimeType: uploadData.mimeType || file.type || 'audio/mpeg',
            fileUrl: url,
            fileKey: key,
            uploadedAt: new Date().toISOString(),
          }

          setTaskBuilder(prev => {
            const oldTrack = prev.activeExtensionId
              ? prev.extensions.find(e => e.id === prev.activeExtensionId)?.audioTrack
              : prev.audioTrack
            if (oldTrack?.fileKey) {
              cleanupGcsFiles([oldTrack.fileKey])
            }
            if (prev.activeExtensionId) {
              return {
                ...prev,
                extensions: prev.extensions.map(ext =>
                  ext.id === prev.activeExtensionId ? { ...ext, audioTrack: newTrack } : ext
                ),
              }
            }
            return { ...prev, audioTrack: newTrack }
          })
          toast.success('Audio track uploaded')
        } catch {
          toast.error(`Upload failed for ${file.name}`)
        }
      },
      [cleanupGcsFiles]
    )

    const handleRemoveTaskAudio = useCallback(() => {
      setTaskBuilder(prev => {
        const oldTrack = prev.activeExtensionId
          ? prev.extensions.find(e => e.id === prev.activeExtensionId)?.audioTrack
          : prev.audioTrack
        if (oldTrack?.fileKey) {
          cleanupGcsFiles([oldTrack.fileKey])
        }
        if (prev.activeExtensionId) {
          return {
            ...prev,
            extensions: prev.extensions.map(ext =>
              ext.id === prev.activeExtensionId ? { ...ext, audioTrack: null } : ext
            ),
          }
        }
        return { ...prev, audioTrack: null }
      })
    }, [cleanupGcsFiles])

    const handleAssetsMediaUpload = async (files: FileList | null, type: 'video' | 'image') => {
      const { nodeId, lessonId } = ensureFirstLessonContext()
      await handleMediaUpload(nodeId, lessonId, files, type)
    }

    const handleAssetsDocUpload = async (files: FileList | null) => {
      const { nodeId, lessonId } = ensureFirstLessonContext()
      await handleDocUpload(nodeId, lessonId, files)
    }

    const handleDeleteAssetMedia = (mediaType: 'video' | 'image', mediaId: string) => {
      const { nodeId, lessonId } = ensureFirstLessonContext()
      setCourseBuilderNodes(prev =>
        prev.map(node => {
          if (node.id !== nodeId) return node
          return {
            ...node,
            lessons: node.lessons.map(lesson => {
              if (lesson.id !== lessonId) return lesson
              return {
                ...lesson,
                media: {
                  ...lesson.media,
                  videos:
                    mediaType === 'video'
                      ? (lesson.media?.videos || []).filter(v => v.id !== mediaId)
                      : lesson.media?.videos || [],
                  images:
                    mediaType === 'image'
                      ? (lesson.media?.images || []).filter(i => i.id !== mediaId)
                      : lesson.media?.images || [],
                },
              }
            }),
          }
        })
      )
    }

    const handleDeleteAssetDoc = (docId: string) => {
      const { nodeId, lessonId } = ensureFirstLessonContext()
      setCourseBuilderNodes(prev =>
        prev.map(node => {
          if (node.id !== nodeId) return node
          return {
            ...node,
            lessons: node.lessons.map(lesson => {
              if (lesson.id !== lessonId) return lesson
              return {
                ...lesson,
                docs: (lesson.docs || []).filter(doc => doc.id !== docId),
              }
            }),
          }
        })
      )
    }

    const getAssetIcon = (name: string) => {
      const ext = name.split('.').pop()?.toLowerCase() || ''
      if (['doc', 'docx'].includes(ext)) return <FileText className="text-primary-500 h-4 w-4" />
      if (['pdf'].includes(ext)) return <FileText className="h-4 w-4 text-red-600" />
      if (['xls', 'xlsx', 'csv'].includes(ext))
        return <FileText className="h-4 w-4 text-green-700" />
      if (['ppt', 'pptx'].includes(ext)) return <FileText className="h-4 w-4 text-orange-700" />
      if (['png', 'jpg', 'jpeg', 'gif'].includes(ext))
        return <FileText className="h-4 w-4 text-purple-600" />
      if (['mp4', 'mov', 'webm'].includes(ext))
        return <FileText className="h-4 w-4 text-pink-600" />
      return <FileText className="h-4 w-4 text-slate-500" />
    }

    // Helper to check if file is PowerPoint
    const isPowerPointFile = (file: File): boolean => {
      const name = file.name.toLowerCase()
      const type = file.type
      return (
        type === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
        type === 'application/vnd.ms-powerpoint' ||
        name.endsWith('.pptx') ||
        name.endsWith('.ppt')
      )
    }

    const handleDragFiles = async (
      e: React.DragEvent<HTMLTextAreaElement | HTMLDivElement>,
      onText: (t: string) => void,
      target?: 'task' | 'assessment'
    ) => {
      // First, try internal JSON asset drop from left panel
      try {
        const assetData = e.dataTransfer.getData('application/json')
        if (assetData) {
          const { type, asset } = JSON.parse(assetData)
          if (type === 'asset' && asset) {
            e.preventDefault()
            e.stopPropagation()

            if (target === 'assessment') {
              if (!asset.url && !asset.fileKey) {
                toast.error(
                  `The document '${asset.name}' has no file URL or storage key. Please delete and upload it again.`
                )
                return
              }

              let currentId = loadedAssessmentId
              if (!currentId) {
                const created = autoCreateAssessment()
                if (!created) {
                  toast.error('Failed to create assessment')
                  return
                }
                currentId = created.id
              }
              revealCurriculumItem('homework', currentId)

              const extractedText = asset.content || `[Asset: ${asset.name}]`
              const newDoc = {
                fileName: asset.name,
                fileUrl: asset.url || '',
                fileKey: asset.fileKey,
                mimeType: asset.mimeType || 'application/pdf',
                uploadedAt: new Date().toISOString(),
                extractedText,
              }

              setAssessmentSourceDocument(newDoc)
              setAssessmentUploadedFiles([{ id: 'source', name: asset.name }])
              setAssessmentBuilder(prev => ({
                ...prev,
                sourceDocument: newDoc,
                taskContent: extractedText,
              }))

              setCourseBuilderNodes(prev =>
                prev.map(mod => ({
                  ...mod,
                  lessons: mod.lessons.map(lesson => ({
                    ...lesson,
                    homework: lesson.homework.map(hw =>
                      hw.id === currentId
                        ? { ...hw, sourceDocument: newDoc, description: extractedText }
                        : hw
                    ),
                  })),
                }))
              )
              toast.success(`Loaded '${asset.name}' into Assessment`)
              // DMI-first: auto-generate the DMI once the new document commits to
              // state (handled by the auto-generate effect, which reads fresh
              // state instead of a stale setTimeout closure).
              pendingAutoGenDmiRef.current = newDoc.fileKey || newDoc.fileUrl || null
            } else {
              // For tasks, load document and text
              if (!asset.url && !asset.fileKey) {
                toast.error(
                  `The document '${asset.name}' has no file URL or storage key. Please delete and upload it again.`
                )
                return
              }

              let currentId = loadedTaskId
              if (!currentId) {
                const created = autoCreateTask()
                if (!created) {
                  toast.error('Failed to create task')
                  return
                }
                currentId = created.id
              }
              revealCurriculumItem('task', currentId)

              const extractedText = asset.content || `[Asset: ${asset.name}]`
              const newDoc = {
                fileName: asset.name,
                fileUrl: asset.url || '',
                fileKey: asset.fileKey,
                mimeType: asset.mimeType || 'application/pdf',
                uploadedAt: new Date().toISOString(),
                extractedText,
              }

              setTaskSourceDocument(newDoc)
              setTaskUploadedFiles([{ id: 'source', name: asset.name }])
              setTaskBuilder(prev => {
                if (prev.activeExtensionId) {
                  return {
                    ...prev,
                    extensions: prev.extensions.map(ext =>
                      ext.id === prev.activeExtensionId ? { ...ext, sourceDocument: newDoc } : ext
                    ),
                  }
                }
                return { ...prev, sourceDocument: newDoc }
              })
              onText(extractedText)

              setCourseBuilderNodes(prev =>
                prev.map(mod => ({
                  ...mod,
                  lessons: mod.lessons.map(lesson => ({
                    ...lesson,
                    tasks: lesson.tasks.map(task =>
                      task.id === currentId
                        ? { ...task, sourceDocument: newDoc, description: extractedText }
                        : task
                    ),
                  })),
                }))
              )
              toast.success(`Loaded '${asset.name}' into Task`)
            }
            return
          }
        }
      } catch (err) {
        // ignore and fall through to native files
      }

      const files = Array.from(e.dataTransfer.files || [])
      if (files.length > 0) {
        e.preventDefault()

        // Check parsing preference once
        const parsePref =
          typeof window !== 'undefined'
            ? localStorage.getItem('tutor-parse-documents') === 'true'
            : false

        if (target === 'assessment') {
          const f = files[0]
          if (!f) return
          toast.info(`Uploading '${f.name}'...`)

          let extractedText = ''
          if (parsePref) {
            try {
              extractedText = (await extractTextFromFile(f)) || ''
            } catch {
              extractedText = ''
            }
          }

          let fileUrl = ''
          let fileKey = ''
          let fileMimeType = 'application/pdf'
          try {
            const uploadForm = new FormData()
            uploadForm.append('file', f)

            const uploadRes = await fetchWithCsrf('/api/uploads/documents', {
              method: 'POST',
              body: uploadForm,
            })
            if (uploadRes.ok) {
              const uploadData = await uploadRes.json()
              fileUrl = uploadData.url || ''
              fileKey = uploadData.key || ''
              fileMimeType = uploadData.isPdf
                ? 'application/pdf'
                : uploadData.type || 'application/pdf'
            } else {
              // Surface the server's reason (e.g. "File too large (max 20MB)")
              // instead of a generic failure, so load problems are diagnosable.
              const reason = await uploadRes
                .json()
                .then(d => d?.error)
                .catch(() => null)
              toast.error(
                reason ? `Upload failed: ${reason}` : `Upload failed (${uploadRes.status})`
              )
              return
            }
          } catch {
            toast.error('Failed to upload document')
            return
          }

          if (!fileUrl) {
            toast.error('Failed to retrieve document URL')
            return
          }

          const newAsset = {
            id: `asset-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
            name: f.name,
            content: extractedText || `[Imported ${f.name}]`,
            url: fileUrl,
            fileKey,
            mimeType: fileMimeType,
            folder: designatedFolder !== 'Uncategorized' ? designatedFolder : undefined,
            categories: liveCourseCategories.length > 0 ? [...liveCourseCategories] : undefined,
          }

          setCourseAssets(prev => [...prev, newAsset])

          let currentId = loadedAssessmentId
          if (!currentId) {
            const created = autoCreateAssessment()
            if (!created) {
              toast.error('Failed to create assessment')
              return
            }
            currentId = created.id
          }
          revealCurriculumItem('homework', currentId)

          const newDoc = {
            fileName: newAsset.name,
            fileUrl: newAsset.url,
            fileKey: newAsset.fileKey,
            mimeType: newAsset.mimeType,
            uploadedAt: new Date().toISOString(),
            extractedText: newAsset.content,
          }

          setAssessmentSourceDocument(newDoc)
          setAssessmentSourceReferenceOnly(false)
          setAssessmentUploadedFiles([{ id: 'source', name: newAsset.name }])
          setAssessmentBuilder(prev => ({
            ...prev,
            sourceDocument: newDoc,
            taskContent: newAsset.content || '',
          }))

          setCourseBuilderNodes(prev =>
            prev.map(mod => ({
              ...mod,
              lessons: mod.lessons.map(lesson => ({
                ...lesson,
                homework: lesson.homework.map(hw =>
                  hw.id === currentId
                    ? { ...hw, sourceDocument: newDoc, description: newAsset.content || '' }
                    : hw
                ),
              })),
            }))
          )
          toast.success(`Loaded '${newAsset.name}' into Assessment`)
          // Auto-generate the DMI from the freshly uploaded document.
          pendingAutoGenDmiRef.current = newDoc.fileKey || newDoc.fileUrl || null
          return
        }

        // Check if any file is a PowerPoint
        const pptFile = files.find(isPowerPointFile)
        if (pptFile && target) {
          // Show PPT upload options dialog
          setPptUploadDialog({ isOpen: true, file: pptFile, target })
          // Process non-PPT files normally
          const otherFiles = files.filter(f => !isPowerPointFile(f))
          if (otherFiles.length > 0) {
            let combined = ''
            for (const f of otherFiles) {
              if (parsePref) {
                try {
                  const extracted = await extractTextFromFile(f)
                  if (extracted) {
                    combined += extracted + '\n\n'
                  } else {
                    combined += `[Imported ${f.name}]\n\n`
                  }
                } catch {
                  combined += `[Imported ${f.name}]\n\n`
                }
              } else {
                combined += `[Imported ${f.name}]\n\n`
              }
            }
            onText(combined.trim())
          }
          return
        }

        let combined = ''
        for (const f of files) {
          if (parsePref) {
            try {
              // If it's a lightweight text file, parse as text directly. For PDF, DOCX, PPTX parse via extractTextFromFile
              const extracted = await extractTextFromFile(f)
              if (extracted) {
                combined += extracted + '\n\n'
              } else {
                combined += `[Imported ${f.name}]\n\n`
              }
            } catch {
              combined += `[Imported ${f.name}]\n\n`
            }
          } else {
            combined += `[Imported ${f.name}]\n\n`
          }
        }
        // Upload first file as source document for tasks
        if (target === 'task' && files.length > 0) {
          const firstFile = files[0]
          if (firstFile) {
            let fileUrl = ''
            let fileKey = ''
            let fileMimeType = 'application/pdf'
            try {
              const uploadForm = new FormData()
              uploadForm.append('file', firstFile)

              const uploadRes = await fetchWithCsrf('/api/uploads/documents', {
                method: 'POST',
                body: uploadForm,
              })
              if (uploadRes.ok) {
                const uploadData = await uploadRes.json()
                fileUrl = uploadData.url || ''
                fileKey = uploadData.key || ''
                fileMimeType = uploadData.isPdf
                  ? 'application/pdf'
                  : uploadData.type || 'application/pdf'
              }
            } catch {
              toast.error('Failed to upload document')
            }

            if (fileUrl) {
              let currentId = loadedTaskId
              if (!currentId) {
                const created = autoCreateTask()
                if (created) currentId = created.id
              }

              if (currentId) {
                revealCurriculumItem('task', currentId)
                const newAsset = {
                  id: `asset-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
                  name: firstFile.name,
                  content: combined || `[Imported ${firstFile.name}]`,
                  url: fileUrl,
                  fileKey,
                  mimeType: fileMimeType,
                  folder: designatedFolder !== 'Uncategorized' ? designatedFolder : undefined,
                  categories:
                    liveCourseCategories.length > 0 ? [...liveCourseCategories] : undefined,
                }
                setCourseAssets(prev => [...prev, newAsset])

                const newDoc = {
                  fileName: firstFile.name,
                  fileUrl,
                  fileKey,
                  mimeType: fileMimeType,
                  uploadedAt: new Date().toISOString(),
                  extractedText: combined || '',
                }

                setTaskSourceDocument(newDoc)
                setTaskUploadedFiles([{ id: 'source', name: firstFile.name }])
                setTaskBuilder(prev => {
                  if (prev.activeExtensionId) {
                    return {
                      ...prev,
                      extensions: prev.extensions.map(ext =>
                        ext.id === prev.activeExtensionId ? { ...ext, sourceDocument: newDoc } : ext
                      ),
                    }
                  }
                  return { ...prev, sourceDocument: newDoc }
                })

                setCourseBuilderNodes(prev =>
                  prev.map(mod => ({
                    ...mod,
                    lessons: mod.lessons.map(lesson => ({
                      ...lesson,
                      tasks: lesson.tasks.map(task =>
                        task.id === currentId ? { ...task, sourceDocument: newDoc } : task
                      ),
                    })),
                  }))
                )
              }
            }
          }
        }

        onText(combined.trim())
        toast.success(parsePref ? 'File(s) parsed and loaded' : 'File(s) loaded')
      }
    }

    // Handle PPT upload option selection
    const handlePptOption = async (option: 'extract' | 'embed') => {
      const { file, target } = pptUploadDialog
      if (!file || !target) return

      if (option === 'extract') {
        // Extract text content
        try {
          const extracted = await extractTextFromFile(file)
          const text = extracted || `[Imported ${file.name}]`
          if (target === 'task') {
            setTaskBuilder(prev => {
              if (prev.activeExtensionId) {
                const ext = prev.extensions.find(x => x.id === prev.activeExtensionId)
                const combined = ext ? ext.content + (ext.content ? '\n\n' : '') + text : text
                return {
                  ...prev,
                  extensions: prev.extensions.map(e =>
                    e.id === prev.activeExtensionId ? { ...e, content: combined } : e
                  ),
                }
              }
              return {
                ...prev,
                taskContent: prev.taskContent + (prev.taskContent ? '\n\n' : '') + text,
              }
            })
          } else {
            setAssessmentBuilder(prev => ({
              ...prev,
              taskContent: prev.taskContent + (prev.taskContent ? '\n\n' : '') + text,
            }))
          }
          toast.success('PowerPoint text extracted and loaded')
        } catch {
          toast.error('Failed to extract text from PowerPoint')
        }
      } else {
        // Embed as presentation reference
        const embedText = `[PowerPoint Presentation: ${file.name}]\n[File will be displayed as slides during class]`
        if (target === 'task') {
          setTaskBuilder(prev => {
            if (prev.activeExtensionId) {
              const ext = prev.extensions.find(x => x.id === prev.activeExtensionId)
              const combined = ext
                ? ext.content + (ext.content ? '\n\n' : '') + embedText
                : embedText
              return {
                ...prev,
                extensions: prev.extensions.map(e =>
                  e.id === prev.activeExtensionId ? { ...e, content: combined } : e
                ),
              }
            }
            return {
              ...prev,
              taskContent: prev.taskContent + (prev.taskContent ? '\n\n' : '') + embedText,
            }
          })
        } else {
          setAssessmentBuilder(prev => ({
            ...prev,
            taskContent: prev.taskContent + (prev.taskContent ? '\n\n' : '') + embedText,
          }))
        }
        toast.success('PowerPoint marked for presentation display')
      }

      setPptUploadDialog({ isOpen: false, file: null, target: null })
    }

    const loadAssetAsAssessment = (
      asset: {
        id: string
        name: string
        content?: string
        url?: string
        fileKey?: string
        mimeType?: string
        folder?: string
        categories?: string[]
      } | null
    ) => {
      if (!asset) return

      let nodeIndex = -1
      let lessonIndex = -1
      let existingAssess: Assessment | undefined

      if (loadedAssessmentId && !assetLoadTarget) {
        for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
          for (let lIdx = 0; lIdx < nodes[nIdx].lessons.length; lIdx++) {
            const hw = nodes[nIdx].lessons[lIdx].homework.find(h => h.id === loadedAssessmentId)
            if (hw) {
              existingAssess = hw
              nodeIndex = nIdx
              lessonIndex = lIdx
              break
            }
          }
          if (existingAssess) break
        }
      }

      if (nodeIndex === -1 || lessonIndex === -1) {
        const { nodeId, lessonId } = resolveAssetLoadTarget()
        nodeIndex = nodes.findIndex(m => m.id === nodeId)
        lessonIndex = nodes[nodeIndex].lessons.findIndex(l => l.id === lessonId)
      }

      let targetAssess: Assessment

      if (existingAssess) {
        targetAssess = { ...existingAssess }
      } else {
        targetAssess = DEFAULT_HOMEWORK(
          nodes[nodeIndex].lessons[lessonIndex].homework.length,
          'assessment'
        )
      }

      const extractedText = asset.content || `[Asset: ${asset.name}]`
      targetAssess.description = extractedText
      // A durable fileKey is enough to display/deploy the doc (the
      // viewer streams it via the by-key proxy), so don't require a
      // signed url — it can come back empty when the assets API
      // fails to refresh an expired presigned URL, which silently
      // left the assessment with no source document ("No document
      // selected", no error).
      // A durable fileKey is enough (the viewer streams it via the
      // by-key proxy), so don't require a signed url. But with NO
      // stored file at all, there is nothing to preview or deploy —
      // abort instead of creating an empty assessment and then
      // (mis)reporting "Loaded …". This happens for stale/broken
      // assets whose upload never stored a file; the tutor must
      // re-upload the document to get a working asset.
      if (!asset.url && !asset.fileKey) {
        toast.error('This document has no stored file — please re-upload it before loading.')
        setLoadAsModalOpen(false)
        setAssetToLoad(null)
        return
      }

      targetAssess.sourceDocument = {
        fileName: asset.name,
        fileUrl: asset.url || '',
        fileKey: asset.fileKey,
        mimeType: asset.mimeType || 'application/pdf',
        uploadedAt: new Date().toISOString(),
        extractedText,
      }

      const newCourseBuilderNodes = [...nodes]

      if (existingAssess) {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework = newCourseBuilderNodes[
          nodeIndex
        ].lessons[lessonIndex].homework.map(h => (h.id === loadedAssessmentId ? targetAssess : h))
      } else {
        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].homework.push(targetAssess)
      }

      setCourseBuilderNodes(newCourseBuilderNodes)
      setMainBuilderTab('assessment')
      setSelectedItem({ type: 'assessment', id: targetAssess.id })
      loadAssessmentIntoBuilder(targetAssess)
      revealCurriculumItem('homework', targetAssess.id)

      // Show PDF by default, hide text
      setAssessmentPdfVisibleMap(prev => ({ ...prev, [targetAssess.id]: true }))
      setAssessmentTextVisibleMap(prev => ({ ...prev, [targetAssess.id]: false }))

      toast.success(`Loaded '${asset?.name}' into Assessment`)
      setLoadAsModalOpen(false)
      setAssetToLoad(null)

      // DMI-first: auto-generate the DMI once the loaded assessment commits.
      // Flag it for the auto-generate effect (which reads FRESH state) rather
      // than a stale-closure setTimeout that read the previously-open
      // assessment's state — that was why loading a paper from the asset library
      // never generated anything.
      pendingAutoGenDmiRef.current = asset.fileKey || asset.url || null
    }

    /**
     * Locate a sourceDocument in any active builder/course state by its
     * fileUrl/fileKey. Used by the restore flow to know which document is being
     * repaired and whether it carries split-page parent metadata.
     */
    const findSourceDocumentByRef = useCallback(
      (fileUrl: string, fileKey?: string): ImportedLearningResource | null => {
        const matches = (doc: ImportedLearningResource | undefined) => {
          if (!doc) return false
          if (fileKey && doc.fileKey === fileKey) return true
          if (doc.fileUrl === fileUrl) return true
          return false
        }

        if (matches(taskSourceDocument)) return taskSourceDocument!
        if (matches(assessmentSourceDocument)) return assessmentSourceDocument!
        if (matches(taskBuilder.sourceDocument)) return taskBuilder.sourceDocument!
        for (const ext of taskBuilder.extensions || []) {
          if (matches(ext.sourceDocument)) return ext.sourceDocument!
        }
        if (matches(assessmentBuilder.sourceDocument)) return assessmentBuilder.sourceDocument!
        for (const node of nodes) {
          for (const lesson of node.lessons) {
            for (const task of lesson.tasks || []) {
              if (matches(task.sourceDocument)) return task.sourceDocument!
              for (const ext of task.extensions || []) {
                if (matches(ext.sourceDocument)) return ext.sourceDocument!
              }
            }
            for (const hw of lesson.homework || []) {
              if (matches(hw.sourceDocument)) return hw.sourceDocument!
            }
            for (const c of lesson.content || []) {
              if (matches(c.sourceDocument)) return c.sourceDocument!
            }
          }
        }
        return null
      },
      [nodes, taskBuilder, assessmentBuilder, taskSourceDocument, assessmentSourceDocument]
    )

    /**
     * Apply a sourceDocument transformation to every occurrence that matches the
     * given fileUrl/fileKey across builder and persisted course state.
     */
    const applySourceDocumentRestore = useCallback(
      (
        fileUrl: string,
        fileKey: string | undefined,
        updater: (doc: ImportedLearningResource) => ImportedLearningResource
      ) => {
        const matches = (doc: ImportedLearningResource | undefined) => {
          if (!doc) return false
          if (fileKey && doc.fileKey === fileKey) return true
          if (doc.fileUrl === fileUrl) return true
          return false
        }

        setTaskSourceDocument(prev => (matches(prev) ? updater(prev!) : prev))
        setAssessmentSourceDocument(prev => (matches(prev) ? updater(prev!) : prev))

        setTaskBuilder(prev => {
          const next: typeof prev = { ...prev }
          if (matches(prev.sourceDocument)) {
            next.sourceDocument = updater(prev.sourceDocument!)
          }
          next.extensions = (prev.extensions || []).map(ext =>
            matches(ext.sourceDocument)
              ? { ...ext, sourceDocument: updater(ext.sourceDocument!) }
              : ext
          )
          return next
        })

        setAssessmentBuilder(prev => {
          if (matches(prev.sourceDocument)) {
            return { ...prev, sourceDocument: updater(prev.sourceDocument!) }
          }
          return prev
        })

        setCourseBuilderNodes(prevNodes =>
          prevNodes.map(node => ({
            ...node,
            lessons: node.lessons.map(lesson => ({
              ...lesson,
              tasks: (lesson.tasks || []).map(task => {
                const nextTask: Task = { ...task }
                if (matches(task.sourceDocument)) {
                  nextTask.sourceDocument = updater(task.sourceDocument!)
                }
                nextTask.extensions = (task.extensions || []).map(ext =>
                  matches(ext.sourceDocument)
                    ? { ...ext, sourceDocument: updater(ext.sourceDocument!) }
                    : ext
                )
                return nextTask
              }),
              homework: (lesson.homework || []).map(hw =>
                matches(hw.sourceDocument)
                  ? { ...hw, sourceDocument: updater(hw.sourceDocument!) }
                  : hw
              ),
              content: (lesson.content || []).map(c =>
                matches(c.sourceDocument) ? { ...c, sourceDocument: updater(c.sourceDocument!) } : c
              ),
            })),
          }))
        )
      },
      []
    )

    /**
     * Try to restore a missing PDF by:
     *  1. Simple retry if the stored file was found.
     *  2. Deterministic re-extraction when the task stores parentFileKey/pageNumber.
     *  3. Heuristic: parse "Name (Page N)" from fileName, find the parent asset,
     *     and re-extract that page.
     *  4. Fall back to the Assets picker so the tutor can manually re-attach a file.
     */
    const handleRestoreDocument = useCallback(
      async ({
        found,
        checkedKey,
        reason,
        fileUrl,
        fileKey,
      }: {
        found: boolean
        checkedKey?: string | null
        reason?: string
        fileUrl: string
        fileKey?: string
      }) => {
        if (found) {
          toast.success(
            checkedKey
              ? `Retrying original document (${checkedKey})…`
              : 'Retrying original document…'
          )
          setPdfRestoreKey(prev => prev + 1)
          return
        }

        const doc = findSourceDocumentByRef(fileUrl, fileKey)

        // Deterministic restore: we know the parent PDF and exact page number.
        if (
          doc?.isSplitPage &&
          doc.parentFileKey &&
          typeof doc.pageNumber === 'number' &&
          doc.pageNumber >= 1
        ) {
          try {
            const res = await fetchWithCsrf('/api/tutor/documents/split', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                key: doc.parentFileKey,
                fileName: doc.parentFileName,
                pageNumbers: [doc.pageNumber],
              }),
            })
            if (!res.ok) {
              const errData = await res.json().catch(() => ({}))
              throw new Error(errData.error || `Split failed (${res.status})`)
            }
            const { pages } = (await res.json()) as {
              pages: Array<{ pageNumber: number; url: string; key: string; name: string }>
            }
            if (pages.length === 0) {
              throw new Error('Requested page not found in parent document')
            }
            const sp = pages[0]
            applySourceDocumentRestore(fileUrl, fileKey, prev => ({
              ...prev,
              fileUrl: sp.url,
              fileKey: sp.key,
              mimeType: 'application/pdf',
              uploadedAt: new Date().toISOString(),
            }))
            setPdfRestoreKey(prev => prev + 1)
            toast.success(`Restored page ${doc.pageNumber} from parent PDF`)
            return
          } catch (err) {
            console.error('Deterministic restore failed:', err)
            toast.error(
              `Could not re-extract page ${doc.pageNumber}: ${
                err instanceof Error ? err.message : 'Unknown error'
              }`
            )
          }
        }

        // Heuristic restore: parse "Name (Page N)" and search current assets.
        if (doc?.fileName) {
          const match = doc.fileName.match(/^(.+?)\s*\(Page\s+(\d+)\)$/i)
          if (match) {
            const parentName = match[1].trim()
            const pageNumber = parseInt(match[2], 10)
            const parentAsset = courseAssets.find(a => a.name.trim() === parentName)
            if (parentAsset && (parentAsset.fileKey || parentAsset.url)) {
              try {
                const res = await fetchWithCsrf('/api/tutor/documents/split', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    key: parentAsset.fileKey,
                    url: parentAsset.url,
                    fileName: parentAsset.name,
                    pageNumbers: [pageNumber],
                  }),
                })
                if (!res.ok) {
                  const errData = await res.json().catch(() => ({}))
                  throw new Error(errData.error || `Split failed (${res.status})`)
                }
                const { pages } = (await res.json()) as {
                  pages: Array<{ pageNumber: number; url: string; key: string; name: string }>
                }
                if (pages.length === 0) {
                  throw new Error('Requested page not found in parent document')
                }
                const sp = pages[0]
                applySourceDocumentRestore(fileUrl, fileKey, prev => ({
                  ...prev,
                  fileUrl: sp.url,
                  fileKey: sp.key,
                  mimeType: 'application/pdf',
                  uploadedAt: new Date().toISOString(),
                }))
                setPdfRestoreKey(prev => prev + 1)
                toast.success(`Restored page ${pageNumber} from '${parentName}'`)
                return
              } catch (err) {
                console.error('Heuristic restore failed:', err)
                toast.error(
                  `Could not restore from '${parentName}': ${
                    err instanceof Error ? err.message : 'Unknown error'
                  }`
                )
              }
            }
          }
        }

        toast.error(reason || 'Original document not found in storage. Replace it from Assets.')
        const source = mainBuilderTab === 'assessment' ? 'assessment' : 'task'
        setAssetPickerTarget(source)
        setAssetsViewOpen(true)
      },
      [mainBuilderTab, courseAssets, findSourceDocumentByRef, applySourceDocumentRestore]
    )

    // When an asset is loaded into a course, tag it with that course's categories
    // so the Assets dialog can show every course category that has used it.
    const recordAssetCourseUsage = useCallback(
      (assetId: string) => {
        const categoriesToAdd = liveCourseCategories.length > 0 ? liveCourseCategories : []
        if (categoriesToAdd.length === 0) return
        setCourseAssets(prev =>
          prev.map(a => {
            if (a.id !== assetId) return a
            const existing = new Set(a.categories ?? [])
            let changed = false
            for (const cat of categoriesToAdd) {
              if (!existing.has(cat)) {
                existing.add(cat)
                changed = true
              }
            }
            if (!changed && a.folder) return a
            const categories = Array.from(existing)
            const folder = a.folder || categoriesToAdd[0]
            return { ...a, categories, folder }
          })
        )
      },
      [liveCourseCategories]
    )

    const handleLoadAsset = (
      asset: {
        id: string
        name: string
        content?: string
        url?: string
        fileKey?: string
        mimeType?: string
        folder?: string
        categories?: string[]
      },
      // Explicit target context. The document's own kebab passes `null` so it
      // always shows the lesson picker; the task/assessment "+" doc-picker rows
      // pass the current `assetPickerTarget` (the default). Passing it explicitly
      // avoids relying on `assetPickerTarget` state, which is never reset and
      // would otherwise stay stuck and hide the picker on later kebab loads.
      target: 'task' | 'assessment' | null = assetPickerTarget
    ) => {
      setAssetToLoad(asset)
      // Start every load flow with no explicit target. The kebab "Load" picker
      // sets it later (to the chosen lesson); the task/assessment "+" flows leave
      // it null so resolveAssetLoadTarget() falls back to the open item / Lesson 1.
      setAssetLoadTarget(null)

      // Tag the asset with the current course's categories so the Assets dialog
      // reflects every course that has used this file.
      if (asset.id) {
        recordAssetCourseUsage(asset.id)
      }

      // If we came from an assessment/task "+" picker, the target context is known,
      // so skip the 'main' choice and go straight to options.
      if (target === 'assessment') {
        loadAssetAsAssessment(asset)
        return
      } else if (target === 'task') {
        setLoadAsStep('task-options')
        setLoadAsModalOpen(true)
      } else {
        // Document's own kebab "Load": let the tutor pick which lesson to load
        // into (existing or new) before the "Load as…" step, rather than always
        // defaulting to Lesson 1.
        setLoadAsStep('main')
        setAssetLoadTarget(null)
        setAssetLessonPickerOpen(true)
      }
    }

    const recentAssets = useMemo(() => courseAssets.slice(-2).reverse(), [courseAssets])

    // Persist folder list to localStorage
    useEffect(() => {
      if (typeof window !== 'undefined') {
        localStorage.setItem('tutor-asset-folders', JSON.stringify(assetFoldersList))
      }
    }, [assetFoldersList])

    const assetFolders = computedAssetFolders

    const filteredViewAssets = useMemo(() => {
      let list = courseAssets
      if (assetViewFolder !== 'All') {
        list = list.filter(
          a => a.folder === assetViewFolder || (a.categories ?? []).includes(assetViewFolder)
        )
      }
      if (assetViewSearch.trim()) {
        const q = assetViewSearch.toLowerCase()
        list = list.filter(a => a.name.toLowerCase().includes(q))
      }
      return list
    }, [courseAssets, assetViewFolder, assetViewSearch])

    const renderAssetsFolder = () => (
      <div className="mb-3 mt-3 rounded-xl border border-emerald-500 bg-white shadow-sm">
        {/* Header row matching image 1 — clickable to toggle the folder */}
        <div
          className="relative flex cursor-pointer select-none items-center justify-center px-3 py-2"
          onClick={() => setAssetsOpen(prev => !prev)}
        >
          <span className="text-sm font-semibold text-emerald-500">Assets</span>
          <div
            className="absolute right-3 flex items-center gap-3"
            onClick={e => e.stopPropagation()}
          >
            <button
              className="-translate-x-[3px] text-sm font-medium text-emerald-700 hover:text-emerald-700"
              onClick={e => {
                e.stopPropagation()
                setAssetViewSearch('')
                setAssetViewFolder('All')
                setAssetsViewOpen(true)
              }}
              title="View all assets"
            >
              <FolderOpen className="h-4 w-4" />
            </button>
            {canEdit && (
              <label className="cursor-pointer">
                <input
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.rtf,.csv,.xls,.xlsx,.png,.jpg,.jpeg,.gif,.mp4,.mov,.webm"
                  className="hidden"
                  onChange={async (e: any) => {
                    const files = Array.from(e.target.files || []) as File[]
                    const parsePref =
                      typeof window !== 'undefined'
                        ? localStorage.getItem('tutor-parse-documents') === 'true'
                        : false
                    const results = await Promise.all(
                      files.map(async (f: File) => {
                        let textContent = ''
                        if (parsePref) {
                          try {
                            const extracted = await extractTextFromFile(f)
                            textContent = extracted || `[Imported ${f.name}]`
                          } catch {
                            textContent = `[Imported ${f.name}]`
                          }
                        } else {
                          textContent = `[Imported ${f.name}]`
                        }

                        // Upload to server. A failed upload must NOT silently
                        // create a file-less asset (that later fails to load with
                        // "no stored file") — surface the real reason instead.
                        try {
                          const uploadForm = new FormData()
                          uploadForm.append('file', f)

                          const uploadRes = await fetchWithCsrf('/api/uploads/documents', {
                            method: 'POST',
                            body: uploadForm,
                          })
                          if (!uploadRes.ok) {
                            const reason = await uploadRes
                              .json()
                              .then(d => d?.error)
                              .catch(() => null)
                            return {
                              ok: false as const,
                              name: f.name,
                              error: reason || `upload failed (${uploadRes.status})`,
                            }
                          }
                          const uploadData = await uploadRes.json()
                          const fileUrl = uploadData.url || ''
                          const fileKey = uploadData.key || ''
                          if (!fileUrl && !fileKey) {
                            return {
                              ok: false as const,
                              name: f.name,
                              error: 'upload returned no file reference',
                            }
                          }
                          return {
                            ok: true as const,
                            asset: {
                              id: `asset-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`,
                              name: f.name,
                              content: textContent,
                              url: fileUrl || undefined,
                              fileKey: fileKey || undefined,
                              mimeType: uploadData.isPdf
                                ? 'application/pdf'
                                : uploadData.type || 'application/pdf',
                              folder:
                                designatedFolder !== 'Uncategorized' ? designatedFolder : undefined,
                              categories:
                                liveCourseCategories.length > 0
                                  ? [...liveCourseCategories]
                                  : undefined,
                            },
                          }
                        } catch (err: any) {
                          return {
                            ok: false as const,
                            name: f.name,
                            error: err?.message || 'network error',
                          }
                        }
                      })
                    )
                    const okAssets = results.flatMap(r => (r.ok ? [r.asset] : []))
                    const failures = results.filter(r => !r.ok)
                    if (okAssets.length > 0) {
                      setCourseAssets(prev => [...prev, ...okAssets])
                      toast.success(`${okAssets.length} asset(s) imported`)
                    }
                    for (const fail of failures) {
                      toast.error(`Could not import '${fail.name}': ${fail.error}`)
                    }
                    e.target.value = ''
                  }}
                />
                <span
                  className="flex items-center text-sm font-medium text-emerald-700 hover:text-emerald-700"
                  title="Upload Asset"
                  onClick={e => e.stopPropagation()}
                >
                  <Plus className="h-4 w-4" />
                </span>
              </label>
            )}
          </div>
        </div>

        <AnimatePresence initial={false}>
          {assetsOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.25, 0.1, 0.25, 1] }}
              className="overflow-hidden"
            >
              {/* Only show 2 most recent files */}
              <div className="flex flex-col gap-2 px-2 pb-2">
                {recentAssets.length === 0 ? (
                  <p className="text-muted-foreground w-full py-2 text-center text-xs">
                    No assets imported.
                  </p>
                ) : (
                  recentAssets.map(asset => (
                    <div
                      key={asset.id}
                      draggable={!assetPickerTarget}
                      onDragStart={e => {
                        if (assetPickerTarget) {
                          e.preventDefault()
                          return
                        }
                        e.dataTransfer.setData(
                          'application/json',
                          JSON.stringify({ type: 'asset', asset })
                        )
                      }}
                      onClick={() => {
                        if (assetPickerTarget) {
                          handleLoadAsset(asset)
                        }
                      }}
                      className={cn(
                        'flex items-center justify-between rounded-xl bg-emerald-500/50 px-3 py-2.5 transition-colors hover:bg-emerald-500/60',
                        assetPickerTarget
                          ? 'cursor-pointer ring-2 ring-transparent hover:ring-blue-400'
                          : 'cursor-grab active:cursor-grabbing'
                      )}
                    >
                      {' '}
                      <div className="mr-2 flex flex-1 items-center gap-2 overflow-hidden">
                        <FileText className="h-4 w-4 shrink-0 text-white" />
                        <span className="flex-1 truncate text-sm font-medium text-white">
                          {asset.name}
                        </span>
                      </div>
                      <div
                        className="flex shrink-0 items-center gap-2"
                        onClick={e => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-white hover:bg-white/20 hover:text-white"
                              aria-label="Asset actions"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="z-[100]">
                            <DropdownMenuItem
                              onSelect={() => {
                                // Document's own kebab → always show the lesson picker.
                                setTimeout(() => handleLoadAsset(asset, null), 50)
                              }}
                            >
                              Load
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-red-600 focus:text-red-600"
                              onClick={() => {
                                void deleteAsset(asset.id, asset.name)
                              }}
                            >
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Load-as Modal */}
        <Dialog
          open={loadAsModalOpen}
          onOpenChange={open => {
            setLoadAsModalOpen(open)
            if (!open) {
              setLoadAsStep('main')
              setAssetToLoad(null)
              setAssetLoadTarget(null)
            }
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-xl font-semibold">Load as...</DialogTitle>
            </DialogHeader>
            <div className="pt-4">
              <div className="text-foreground flex flex-col gap-4 rounded-[14px] border border-[rgba(226,232,240,0.9)] bg-white p-5 shadow-[0_10px_24px_rgba(15,23,42,0.16)]">
                <p className="text-foreground text-sm font-medium">
                  Select how you would like to load &quot;{assetToLoad?.name}&quot;:
                </p>

                {/* Option 1: Tasks (One task per page) — hidden when loading as an assessment */}
                {loadAsStep !== 'assessment-options' && (
                  <Button
                    className="border-border hover:bg-background h-auto w-full justify-start gap-3 rounded-xl bg-white py-4 shadow-sm hover:border-slate-300"
                    variant="outline"
                    disabled={isSplittingTasks}
                    onClick={async () => {
                      if (!assetToLoad) return

                      let nodeIndex = -1
                      let lessonIndex = -1
                      let existingTaskIndex = -1
                      let existingTask: Task | null = null

                      if (loadedTaskId && !assetLoadTarget) {
                        for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
                          for (let lIdx = 0; lIdx < nodes[nIdx].lessons.length; lIdx++) {
                            const t = nodes[nIdx].lessons[lIdx].tasks.find(
                              task => task.id === loadedTaskId
                            )
                            if (t) {
                              nodeIndex = nIdx
                              lessonIndex = lIdx
                              existingTaskIndex = nodes[nIdx].lessons[lIdx].tasks.findIndex(
                                task => task.id === loadedTaskId
                              )
                              existingTask = t
                              break
                            }
                          }
                          if (nodeIndex !== -1) break
                        }
                      }

                      if (nodeIndex === -1 || lessonIndex === -1) {
                        const { nodeId, lessonId } = resolveAssetLoadTarget()
                        nodeIndex = nodes.findIndex(m => m.id === nodeId)
                        lessonIndex = nodes[nodeIndex].lessons.findIndex(l => l.id === lessonId)
                      }

                      const textToInsert = assetToLoad.content || `[Asset: ${assetToLoad.name}]`

                      const pages: string[] = splitDocIntoSections(textToInsert)
                      if (pages.length === 0) pages.push(textToInsert)

                      setIsSplittingTasks(true)
                      const newTasks: Task[] = []
                      const newCourseBuilderNodes = [...nodes]
                      const startIndex =
                        newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks.length
                      const groupNumber =
                        existingTaskIndex !== -1 ? existingTaskIndex + 1 : startIndex + 1
                      const updatedTasks = [
                        ...newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks,
                      ]
                      let updatedExistingTask: Task | null = null

                      try {
                        const isPdf =
                          assetToLoad.mimeType === 'application/pdf' ||
                          assetToLoad.name.toLowerCase().endsWith('.pdf')

                        let pdfSplitSucceeded = false
                        let pdfSplitError: string | null = null

                        if (isPdf && (assetToLoad.url || assetToLoad.fileKey)) {
                          // Split + store every page in ONE server request (avoids the
                          // per-page upload burst that tripped the rate limiter).
                          try {
                            const splitRes = await fetchWithCsrf('/api/tutor/documents/split', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                key: assetToLoad.fileKey,
                                url: assetToLoad.url,
                                fileName: assetToLoad.name,
                              }),
                            })
                            if (!splitRes.ok) {
                              const errData = await splitRes.json().catch(() => ({}))
                              throw new Error(errData.error || `Split failed (${splitRes.status})`)
                            }
                            const { pages: splitPages } = (await splitRes.json()) as {
                              pages: Array<{ pageNumber: number; url: string; key: string }>
                            }

                            for (let i = 0; i < splitPages.length; i++) {
                              const sp = splitPages[i]
                              const desc = pages[i] || `Page ${i + 1} from ${assetToLoad.name}`
                              const sourceDocument = {
                                fileName: `${assetToLoad.name} (Page ${sp.pageNumber})`,
                                fileUrl: sp.url,
                                fileKey: sp.key,
                                mimeType: 'application/pdf',
                                uploadedAt: new Date().toISOString(),
                                extractedText: desc,
                                isSplitPage: true,
                                parentFileKey: assetToLoad.fileKey,
                                parentFileName: assetToLoad.name,
                                pageNumber: sp.pageNumber,
                              }
                              if (existingTask && existingTaskIndex !== -1 && i === 0) {
                                updatedExistingTask = {
                                  ...existingTask,
                                  description: desc,
                                  sourceDocument,
                                }
                                updatedTasks[existingTaskIndex] = updatedExistingTask
                              } else {
                                const newTask = DEFAULT_TASK(startIndex + i)
                                newTask.title = `Task ${groupNumber}.${i + 1}`
                                newTask.description = desc
                                newTask.sourceDocument = sourceDocument
                                newTasks.push(newTask)
                              }
                            }
                            pdfSplitSucceeded = true
                          } catch (splitErr) {
                            console.error('PDF split failed:', splitErr)
                            pdfSplitError =
                              splitErr instanceof Error
                                ? splitErr.message
                                : 'Failed to split PDF into pages'
                          }
                        }

                        if (
                          isPdf &&
                          (assetToLoad.url || assetToLoad.fileKey) &&
                          !pdfSplitSucceeded
                        ) {
                          // Splitting the stored PDF into per-page files failed (e.g. the
                          // link is broken/expired or the object is unreadable). Don't
                          // abort — fall back to splitting the extracted text into
                          // sections below so the tutor still gets multiple tasks.
                          toast.warning(
                            `Couldn't split '${assetToLoad.name}' by page${
                              pdfSplitError ? ` (${pdfSplitError})` : ''
                            } — split it into sections from the text instead.`
                          )
                        }

                        if (!pdfSplitSucceeded) {
                          // Text-based split for non-PDF (or url-less) assets, and the
                          // fallback when a PDF page-split failed: one task per section.
                          pages.forEach((pageContent, idx) => {
                            if (existingTask && existingTaskIndex !== -1 && idx === 0) {
                              updatedExistingTask = {
                                ...existingTask,
                                description: pageContent,
                                sourceDocument:
                                  (assetToLoad.url || assetToLoad.fileKey) && assetToLoad.mimeType
                                    ? {
                                        fileName: assetToLoad.name,
                                        fileUrl:
                                          assetToLoad.url ||
                                          (assetToLoad.fileKey
                                            ? `/api/proxy-file?key=${encodeURIComponent(assetToLoad.fileKey)}`
                                            : ''),
                                        fileKey: assetToLoad.fileKey,
                                        mimeType: assetToLoad.mimeType,
                                        uploadedAt: new Date().toISOString(),
                                        extractedText: pageContent,
                                      }
                                    : existingTask.sourceDocument,
                              }
                              updatedTasks[existingTaskIndex] = updatedExistingTask
                            } else {
                              const newTask = DEFAULT_TASK(startIndex + idx)
                              newTask.title = `Task ${groupNumber}.${existingTask ? idx + 1 : idx + 1}`
                              newTask.description = pageContent
                              if (
                                (assetToLoad.url || assetToLoad.fileKey) &&
                                assetToLoad.mimeType
                              ) {
                                newTask.sourceDocument = {
                                  fileName: assetToLoad.name,
                                  fileUrl:
                                    assetToLoad.url ||
                                    (assetToLoad.fileKey
                                      ? `/api/proxy-file?key=${encodeURIComponent(assetToLoad.fileKey)}`
                                      : ''),
                                  fileKey: assetToLoad.fileKey,
                                  mimeType: assetToLoad.mimeType,
                                  uploadedAt: new Date().toISOString(),
                                  extractedText: pageContent,
                                }
                              }
                              newTasks.push(newTask)
                            }
                          })
                        }

                        if (existingTask && existingTaskIndex !== -1) {
                          updatedTasks.splice(existingTaskIndex + 1, 0, ...newTasks)
                          newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks = updatedTasks
                        } else {
                          newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks.push(
                            ...newTasks
                          )
                        }

                        setCourseBuilderNodes(newCourseBuilderNodes)
                        setMainBuilderTab('task')

                        if (updatedExistingTask) {
                          const taskId = updatedExistingTask.id
                          setSelectedItem({ type: 'task', id: updatedExistingTask.id })
                          loadTaskIntoBuilder(updatedExistingTask)
                          revealCurriculumItem('task', taskId)
                          setTaskPdfVisibleMap(prev => ({ ...prev, [taskId]: true }))
                          setTaskTextVisibleMap(prev => ({ ...prev, [taskId]: false }))
                        } else if (newTasks.length > 0) {
                          const firstNew = newTasks[0]
                          setSelectedItem({ type: 'task', id: firstNew.id })
                          loadTaskIntoBuilder(firstNew)
                          revealCurriculumItem('task', firstNew.id)

                          setTaskPdfVisibleMap(prev => ({ ...prev, [firstNew.id]: true }))
                          setTaskTextVisibleMap(prev => ({ ...prev, [firstNew.id]: false }))

                          setTimeout(() => {
                            handlePciSend(
                              'task',
                              `I just uploaded a document named '${assetToLoad?.name}'. First, give me a brief summary of what the document actually is and what it contains. Only mention diagrams or images if they are genuinely present — do not assume there are any. Then ask me to confirm the summary is correct (or tell you what to fix), and do NOT ask any marking-policy questions yet — wait until I confirm the summary is right. Once I confirm, then help me build the marking policy by asking ONE simple question at a time, using clear, simple language and a small example each time.`
                            )
                          }, 500)
                        }

                        toast.success(
                          updatedExistingTask
                            ? `Updated Task and created ${newTasks.length} Task(s) from '${assetToLoad?.name}'`
                            : `Created ${newTasks.length} Task(s) from '${assetToLoad?.name}'`
                        )
                        setLoadAsModalOpen(false)
                        setAssetToLoad(null)
                      } catch (err: any) {
                        console.error('PDF splitting error:', err)
                        toast.error(err.message || 'Failed to split PDF')
                      } finally {
                        setIsSplittingTasks(false)
                      }
                    }}
                  >
                    {isSplittingTasks ? (
                      <Loader2 className="mt-1 h-5 w-5 shrink-0 animate-spin text-orange-500" />
                    ) : (
                      <ListTodo className="mt-1 h-5 w-5 shrink-0 text-orange-500" />
                    )}
                    <div className="flex flex-col items-start text-left">
                      <span className="text-foreground font-semibold">Tasks</span>
                      <span className="mt-1 text-xs font-normal text-slate-500">
                        {isSplittingTasks
                          ? 'Processing and splitting PDF...'
                          : 'Extract text and create one task per page'}
                      </span>
                    </div>
                  </Button>
                )}

                {/* Option 2: Task + Extensions — hidden when loading as an assessment */}
                {loadAsStep !== 'assessment-options' && (
                  <Button
                    className="border-border hover:bg-background h-auto w-full justify-start gap-3 rounded-xl bg-white py-4 shadow-sm hover:border-slate-300"
                    variant="outline"
                    disabled={isSplittingTaskExtensions}
                    onClick={async () => {
                      if (!assetToLoad) return
                      setIsSplittingTaskExtensions(true)

                      try {
                        const textToInsert = assetToLoad.content || `[Asset: ${assetToLoad.name}]`

                        let pages: string[] = []
                        const pdfPagesUrls: string[] = []
                        const pdfPageKeys: string[] = []

                        const isPdf =
                          assetToLoad.mimeType === 'application/pdf' ||
                          assetToLoad.name.toLowerCase().endsWith('.pdf')

                        let pdfSplitSucceeded = false

                        if (isPdf && (assetToLoad.url || assetToLoad.fileKey)) {
                          // Split + store every page in ONE server request (avoids the
                          // per-page upload burst that tripped the rate limiter).
                          try {
                            const splitRes = await fetchWithCsrf('/api/tutor/documents/split', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                key: assetToLoad.fileKey,
                                url: assetToLoad.url,
                                fileName: assetToLoad.name,
                              }),
                            })
                            if (!splitRes.ok) {
                              const errData = await splitRes.json().catch(() => ({}))
                              throw new Error(errData.error || `Split failed (${splitRes.status})`)
                            }
                            const { pages: splitPages } = (await splitRes.json()) as {
                              pages: Array<{ pageNumber: number; url: string; key: string }>
                            }

                            for (const sp of splitPages) {
                              pdfPagesUrls.push(sp.url)
                              pdfPageKeys.push(sp.key)
                            }

                            // Dummy text to represent pages since we use physical PDF URLs
                            pages = Array(splitPages.length)
                              .fill('')
                              .map((_, i) => `Page ${i + 1} from ${assetToLoad.name}`)
                            pdfSplitSucceeded = true
                          } catch (splitErr) {
                            console.error('PDF split failed:', splitErr)
                          }
                        }

                        if (!pdfSplitSucceeded) {
                          // No per-page PDFs (e.g. a .docx, or the page-split failed):
                          // split the extracted text into sections so a structured
                          // document still becomes multiple extensions, not one task.
                          pages = splitDocIntoSections(textToInsert)
                          if (pages.length === 0) pages = [textToInsert]
                        }

                        let nodeIndex = -1
                        let lessonIndex = -1
                        let existingTaskIndex = -1
                        let existingTask: Task | null = null

                        if (loadedTaskId && !assetLoadTarget) {
                          for (let nIdx = 0; nIdx < nodes.length; nIdx++) {
                            for (let lIdx = 0; lIdx < nodes[nIdx].lessons.length; lIdx++) {
                              const t = nodes[nIdx].lessons[lIdx].tasks.find(
                                task => task.id === loadedTaskId
                              )
                              if (t) {
                                nodeIndex = nIdx
                                lessonIndex = lIdx
                                existingTaskIndex = nodes[nIdx].lessons[lIdx].tasks.findIndex(
                                  task => task.id === loadedTaskId
                                )
                                existingTask = t
                                break
                              }
                            }
                            if (nodeIndex !== -1) break
                          }
                        }

                        if (nodeIndex === -1 || lessonIndex === -1) {
                          const { nodeId, lessonId } = resolveAssetLoadTarget()
                          nodeIndex = nodes.findIndex(m => m.id === nodeId)
                          lessonIndex = nodes[nodeIndex].lessons.findIndex(l => l.id === lessonId)
                        }

                        const newTask =
                          existingTask && existingTaskIndex !== -1
                            ? ({ ...existingTask } as Task)
                            : DEFAULT_TASK(nodes[nodeIndex].lessons[lessonIndex].tasks.length)

                        newTask.description = pages[0] || textToInsert

                        if (isPdf && pdfPagesUrls.length > 0) {
                          newTask.sourceDocument = {
                            fileName: `${assetToLoad.name} (Page 1)`,
                            fileUrl: pdfPagesUrls[0],
                            fileKey: pdfPageKeys[0],
                            mimeType: 'application/pdf',
                            uploadedAt: new Date().toISOString(),
                            extractedText: pages[0] || textToInsert,
                            isSplitPage: true,
                            parentFileKey: assetToLoad.fileKey,
                            parentFileName: assetToLoad.name,
                            pageNumber: 1,
                          }
                        } else if (
                          (assetToLoad.url || assetToLoad.fileKey) &&
                          assetToLoad.mimeType
                        ) {
                          newTask.sourceDocument = {
                            fileName: assetToLoad.name,
                            fileUrl:
                              assetToLoad.url ||
                              (assetToLoad.fileKey
                                ? `/api/proxy-file?key=${encodeURIComponent(assetToLoad.fileKey)}`
                                : ''),
                            fileKey: assetToLoad.fileKey,
                            mimeType: assetToLoad.mimeType,
                            uploadedAt: new Date().toISOString(),
                            extractedText: pages[0] || textToInsert,
                          }
                        }

                        const extensions = pages.slice(1).map((pageContent, idx) => {
                          const ext: any = {
                            id: `ext-${Date.now()}-${idx}`,
                            name: `Extension ${idx + 1}`,
                            description: '',
                            content: pageContent,
                            pci: '',
                          }

                          if (isPdf && pdfPagesUrls[idx + 1]) {
                            ext.sourceDocument = {
                              fileName: `${assetToLoad.name} (Page ${idx + 2})`,
                              fileUrl: pdfPagesUrls[idx + 1],
                              fileKey: pdfPageKeys[idx + 1],
                              mimeType: 'application/pdf',
                              uploadedAt: new Date().toISOString(),
                              extractedText: pageContent,
                              isSplitPage: true,
                              parentFileKey: assetToLoad.fileKey,
                              parentFileName: assetToLoad.name,
                              pageNumber: idx + 2,
                            }
                          }

                          return ext
                        })

                        newTask.extensions = [...(newTask.extensions || []), ...extensions]

                        const newCourseBuilderNodes = [...nodes]
                        if (existingTask && existingTaskIndex !== -1) {
                          const updatedTasks = [
                            ...newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks,
                          ]
                          updatedTasks[existingTaskIndex] = newTask
                          newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks = updatedTasks
                        } else {
                          newCourseBuilderNodes[nodeIndex].lessons[lessonIndex].tasks.push(newTask)
                        }
                        setCourseBuilderNodes(newCourseBuilderNodes)
                        setMainBuilderTab('task')
                        setSelectedItem({ type: 'task', id: newTask.id })
                        loadTaskIntoBuilder(newTask)
                        revealCurriculumItem('task', newTask.id)

                        // Show PDF by default, hide text
                        setTaskPdfVisibleMap(prev => ({ ...prev, [newTask.id]: true }))
                        setTaskTextVisibleMap(prev => ({ ...prev, [newTask.id]: false }))

                        toast.success(
                          existingTask && existingTaskIndex !== -1
                            ? `Loaded into existing task with ${extensions.length} extension(s) from '${assetToLoad?.name}'`
                            : `Created Task with ${extensions.length} extension(s) from '${assetToLoad?.name}'`
                        )
                        setLoadAsModalOpen(false)
                        setAssetToLoad(null)

                        // Auto-send first PCI message
                        setTimeout(() => {
                          handlePciSend(
                            'task',
                            `I just uploaded a document named '${assetToLoad?.name}'. First, give me a brief summary of what the document actually is and what it contains. Only mention diagrams or images if they are genuinely present — do not assume there are any. Then ask me to confirm the summary is correct (or tell you what to fix), and do NOT ask any marking-policy questions yet — wait until I confirm the summary is right. Once I confirm, then help me build the marking policy by asking ONE simple question at a time, using clear, simple language and a small example each time.`
                          )
                        }, 500)
                      } catch (err: any) {
                        console.error('Task + Extensions splitting error:', err)
                        toast.error(err.message || 'Failed to process document')
                      } finally {
                        setIsSplittingTaskExtensions(false)
                      }
                    }}
                  >
                    {isSplittingTaskExtensions ? (
                      <Loader2 className="mt-1 h-5 w-5 shrink-0 animate-spin text-green-500" />
                    ) : (
                      <Layers2 className="mt-1 h-5 w-5 shrink-0 text-green-500" />
                    )}
                    <div className="flex flex-col items-start text-left">
                      <span className="text-foreground font-semibold">Task + Extensions</span>
                      <span className="mt-1 text-xs font-normal text-slate-500">
                        {isSplittingTaskExtensions
                          ? 'Processing and splitting PDF...'
                          : 'First page as task, remaining as extensions'}
                      </span>
                    </div>
                  </Button>
                )}

                {/* Option 3: Assessment (whole document, never split) — hidden when loading as a task */}
                {loadAsStep !== 'task-options' && (
                  <Button
                    className="border-border hover:bg-background h-auto w-full justify-start gap-3 rounded-xl bg-white py-4 shadow-sm hover:border-slate-300"
                    variant="outline"
                    onClick={() => loadAssetAsAssessment(assetToLoad)}
                  >
                    <FileQuestion className="mt-1 h-5 w-5 shrink-0 text-purple-500" />
                    <div className="flex flex-col items-start text-left">
                      <span className="text-foreground font-semibold">Assessment</span>
                      <span className="mt-1 text-xs font-normal text-slate-500">
                        Load entire document into {loadedAssessmentId ? 'current' : 'a new'}{' '}
                        assessment
                      </span>
                    </div>
                  </Button>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Assets View Modal */}
        <Dialog open={assetsViewOpen} onOpenChange={setAssetsViewOpen}>
          <DialogContent
            className={cn(
              'max-w-4xl rounded-2xl border-0 bg-gray-200/90 p-5 shadow-2xl backdrop-blur-sm transition-opacity duration-200',
              isDraggingFromModal && 'pointer-events-none opacity-0'
            )}
          >
            <div className="flex h-[520px] flex-col gap-4">
              {/* Modal Header — centered title and subtitle */}
              <div className="text-center">
                <h3 className="text-foreground text-lg font-bold">Assets</h3>
                <p className="text-xs text-gray-500">
                  View, organize, and load uploaded assets available in this course.
                </p>
              </div>

              {/* Toolbar — aligned with the two panels below */}
              <div className="flex gap-4">
                <div className="w-64 shrink-0">
                  {isCreatingFolder ? (
                    <div className="flex gap-2">
                      <Input
                        autoFocus
                        placeholder="Folder name..."
                        className="h-9 flex-1 rounded-full border-gray-300 bg-white text-sm shadow-sm"
                        value={newFolderName}
                        onChange={e => setNewFolderName(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            const trimmed = newFolderName.trim()
                            if (trimmed && !computedAssetFolders.includes(trimmed)) {
                              setAssetFoldersList(prev => [...prev, trimmed])
                              toast.success(`Folder "${trimmed}" created`)
                            } else if (trimmed) {
                              toast.error(`Folder "${trimmed}" already exists`)
                            }
                            setNewFolderName('')
                            setIsCreatingFolder(false)
                          }
                          if (e.key === 'Escape') {
                            setNewFolderName('')
                            setIsCreatingFolder(false)
                          }
                        }}
                      />
                      <Button
                        size="sm"
                        className="h-9 rounded-full bg-emerald-700 px-3 text-white hover:bg-emerald-800"
                        onClick={() => {
                          const trimmed = newFolderName.trim()
                          if (trimmed && !computedAssetFolders.includes(trimmed)) {
                            setAssetFoldersList(prev => [...prev, trimmed])
                            toast.success(`Folder "${trimmed}" created`)
                          } else if (trimmed) {
                            toast.error(`Folder "${trimmed}" already exists`)
                          }
                          setNewFolderName('')
                          setIsCreatingFolder(false)
                        }}
                      >
                        <Check className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="hover:bg-muted hover:text-foreground h-9 w-9 rounded-full p-0 text-gray-500"
                        onClick={() => {
                          setNewFolderName('')
                          setIsCreatingFolder(false)
                        }}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full gap-1 rounded-full border-0 bg-emerald-700 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-white hover:text-emerald-600"
                      onClick={() => setIsCreatingFolder(true)}
                    >
                      <Plus className="h-4 w-4" /> Folder
                    </Button>
                  )}
                </div>
                <div className="relative flex-1">
                  <Search className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
                  <Input
                    placeholder="Search assets..."
                    className="h-9 rounded-full border-gray-300 bg-white pl-9 text-sm shadow-sm"
                    value={assetViewSearch}
                    onChange={e => setAssetViewSearch(e.target.value)}
                  />
                </div>
              </div>

              {/* Body: folders left, assets right — both as white rounded cards */}
              <div className="flex flex-1 gap-4 overflow-hidden">
                {/* Folder list card */}
                <div className="flex w-64 shrink-0 flex-col rounded-xl bg-white p-3 shadow-sm">
                  <ScrollArea className="flex-1">
                    <div className="space-y-1">
                      {assetFolders.map(folder => (
                        <div key={folder}>
                          {editingFolder === folder ? (
                            <div className="flex items-center gap-1 px-2 py-1.5">
                              <Input
                                autoFocus
                                className="h-7 flex-1 rounded-md border-gray-300 bg-white text-sm"
                                value={editFolderName}
                                onChange={e => setEditFolderName(e.target.value)}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') {
                                    const trimmed = editFolderName.trim()
                                    if (
                                      trimmed &&
                                      trimmed !== folder &&
                                      !computedAssetFolders.includes(trimmed)
                                    ) {
                                      setAssetFoldersList(prev =>
                                        prev.map(f => (f === folder ? trimmed : f))
                                      )
                                      setCourseAssets(prev =>
                                        prev.map(a =>
                                          a.folder === folder ? { ...a, folder: trimmed } : a
                                        )
                                      )
                                      toast.success(`Folder renamed to "${trimmed}"`)
                                    } else if (trimmed && trimmed !== folder) {
                                      toast.error(`Folder "${trimmed}" already exists`)
                                    }
                                    setEditingFolder(null)
                                    setEditFolderName('')
                                  }
                                  if (e.key === 'Escape') {
                                    setEditingFolder(null)
                                    setEditFolderName('')
                                  }
                                }}
                              />
                              <Button
                                size="icon"
                                className="h-7 w-7 rounded-md bg-emerald-700 text-white hover:bg-emerald-800"
                                onClick={() => {
                                  const trimmed = editFolderName.trim()
                                  if (
                                    trimmed &&
                                    trimmed !== folder &&
                                    !computedAssetFolders.includes(trimmed)
                                  ) {
                                    setAssetFoldersList(prev =>
                                      prev.map(f => (f === folder ? trimmed : f))
                                    )
                                    setCourseAssets(prev =>
                                      prev.map(a =>
                                        a.folder === folder ? { ...a, folder: trimmed } : a
                                      )
                                    )
                                    toast.success(`Folder renamed to "${trimmed}"`)
                                  } else if (trimmed && trimmed !== folder) {
                                    toast.error(`Folder "${trimmed}" already exists`)
                                  }
                                  setEditingFolder(null)
                                  setEditFolderName('')
                                }}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="hover:bg-muted hover:text-foreground h-7 w-7 rounded-md text-gray-500"
                                onClick={() => {
                                  setEditingFolder(null)
                                  setEditFolderName('')
                                }}
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <button
                              className={cn(
                                'flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition-colors',
                                assetViewFolder === folder
                                  ? 'bg-primary-50 text-primary-500 font-medium'
                                  : 'text-muted-foreground hover:bg-background'
                              )}
                              onClick={() => setAssetViewFolder(folder)}
                            >
                              <span className="flex items-center gap-2">
                                {assetViewFolder === folder ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                                <span
                                  className={
                                    assetViewFolder === folder
                                      ? 'text-primary-500'
                                      : 'text-foreground'
                                  }
                                >
                                  {folder}
                                </span>
                              </span>
                              <span className="flex items-center gap-1">
                                {folder !== 'All' && (
                                  <>
                                    <button
                                      className="text-muted-foreground hover:bg-muted hover:text-foreground rounded p-0.5"
                                      onClick={e => {
                                        e.stopPropagation()
                                        setEditingFolder(folder)
                                        setEditFolderName(folder)
                                      }}
                                      title="Rename folder"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                    <button
                                      className="text-muted-foreground rounded p-0.5 hover:bg-red-50 hover:text-red-500"
                                      onClick={e => {
                                        e.stopPropagation()
                                        const assetCount = courseAssets.filter(
                                          a => a.folder === folder
                                        ).length
                                        const msg =
                                          assetCount > 0
                                            ? `Are you sure? ${assetCount} asset${assetCount > 1 ? 's' : ''} in this folder will become Uncategorized.`
                                            : 'Are you sure you want to delete this folder?'
                                        if (confirm(msg)) {
                                          setAssetFoldersList(prev =>
                                            prev.filter(f => f !== folder)
                                          )
                                          setCourseAssets(prev =>
                                            prev.map(a =>
                                              a.folder === folder ? { ...a, folder: undefined } : a
                                            )
                                          )
                                          if (assetViewFolder === folder) {
                                            setAssetViewFolder('All')
                                          }
                                          toast.success(`Folder "${folder}" deleted`)
                                        }
                                      }}
                                      title="Delete folder"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </>
                                )}
                                <span className="bg-muted rounded-md px-1.5 py-0.5 text-[10px] font-medium text-gray-500">
                                  {folder === 'All'
                                    ? courseAssets.length
                                    : courseAssets.filter(
                                        a =>
                                          a.folder === folder ||
                                          (a.categories ?? []).includes(folder)
                                      ).length}
                                </span>
                              </span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </div>

                {/* Asset list card */}
                <div className="flex flex-1 flex-col rounded-xl bg-white p-4 shadow-sm">
                  <ScrollArea className="flex-1">
                    <div className="space-y-2">
                      {filteredViewAssets.length === 0 ? (
                        <p className="text-muted-foreground py-8 text-center text-sm">
                          No assets in this folder.
                        </p>
                      ) : (
                        filteredViewAssets.map(asset => (
                          <div
                            key={asset.id}
                            draggable={!assetPickerTarget}
                            onDragStart={e => {
                              if (assetPickerTarget) {
                                e.preventDefault()
                                return
                              }
                              e.dataTransfer.setData(
                                'application/json',
                                JSON.stringify({ type: 'asset', asset })
                              )
                              // Hide modal visually so user can drop onto the builder
                              setIsDraggingFromModal(true)
                              document.body.classList.add('hide-radix-dialogs-for-drag')
                            }}
                            onDragEnd={() => {
                              if (assetPickerTarget) return
                              setIsDraggingFromModal(false)
                              document.body.classList.remove('hide-radix-dialogs-for-drag')
                              setAssetsViewOpen(false)
                            }}
                            onClick={() => {
                              if (assetPickerTarget) {
                                setAssetsViewOpen(false)
                                setTimeout(() => handleLoadAsset(asset), 50)
                              }
                            }}
                            className={cn(
                              'flex items-center justify-between rounded-xl px-4 py-3 transition-colors',
                              assetPickerTarget
                                ? 'cursor-pointer bg-emerald-500/50 ring-2 ring-transparent hover:bg-emerald-500/60 hover:ring-blue-400'
                                : 'cursor-grab bg-emerald-500/50 hover:bg-emerald-500/60 active:cursor-grabbing'
                            )}
                          >
                            <div className="mr-3 flex flex-1 items-center gap-3 overflow-hidden">
                              <FileText className="h-5 w-5 shrink-0 text-white" />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-white">
                                  {asset.name}
                                </p>
                              </div>
                            </div>
                            <div
                              className="flex shrink-0 items-center gap-2"
                              onClick={e => e.stopPropagation()}
                            >
                              {/* Course category badges auto-assigned from usage.
                                  When a specific folder is selected, show that folder name
                                  so the badge reflects the category being viewed. */}
                              <div className="flex flex-wrap items-center justify-end gap-1">
                                {(() => {
                                  const folderMatch =
                                    assetViewFolder !== 'All' &&
                                    (asset.folder === assetViewFolder ||
                                      (asset.categories ?? []).includes(assetViewFolder))
                                  const badges = folderMatch
                                    ? [assetViewFolder]
                                    : asset.categories?.length
                                      ? asset.categories
                                      : asset.folder
                                        ? [asset.folder]
                                        : ['Uncategorized']
                                  const extra = badges.length > 3 ? badges.length - 3 : 0
                                  return (
                                    <>
                                      {badges.slice(0, 3).map(cat => (
                                        <span
                                          key={cat}
                                          className="rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-medium text-emerald-700"
                                        >
                                          {cat}
                                        </span>
                                      ))}
                                      {extra > 0 && (
                                        <span className="rounded-full bg-white/70 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                                          +{extra}
                                        </span>
                                      )}
                                    </>
                                  )
                                })()}
                              </div>

                              {/* Kebab menu for Load / Delete */}
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-7 w-7 text-white hover:bg-white/20 hover:text-white"
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="z-[600]">
                                  <DropdownMenuItem
                                    onSelect={() => {
                                      setAssetsViewOpen(false)
                                      // Document's own kebab → always show the lesson picker.
                                      setTimeout(() => handleLoadAsset(asset, null), 50)
                                    }}
                                  >
                                    Load
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-red-600 focus:text-red-600"
                                    onClick={() => {
                                      void deleteAsset(asset.id, asset.name)
                                    }}
                                  >
                                    Delete
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </ScrollArea>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    )

    const updateSelectedItem = (updates: PreviewUpdatePayload) => {
      if (!selectedItem) return
      const target = resolveSelectedItem(selectedItem, nodes)
      if (!target?.lessonId) return

      setCourseBuilderNodes(prev =>
        prev.map(mod => {
          if (mod.id !== target.nodeId) return mod
          return {
            ...mod,
            lessons: mod.lessons.map(lesson => {
              if (lesson.id !== target.lessonId) return lesson
              if (selectedItem.type === 'task') {
                const taskUpdates = updates as Partial<Task>
                return {
                  ...lesson,
                  tasks: lesson.tasks.map(task =>
                    task.id === selectedItem.id ? { ...task, ...taskUpdates } : task
                  ),
                }
              }
              if (selectedItem.type === 'homework') {
                const homeworkUpdates = updates as Partial<Assessment>
                return {
                  ...lesson,
                  homework: lesson.homework.map(hw =>
                    hw.id === selectedItem.id ? { ...hw, ...homeworkUpdates } : hw
                  ),
                }
              }
              return lesson
            }),
          }
        })
      )
    }

    const activeTaskExtension = taskBuilder.activeExtensionId
      ? taskBuilder.extensions.find(ext => ext.id === taskBuilder.activeExtensionId)
      : null

    // An extension is its own item: when one is active, show ONLY its document
    // (a new extension has none) — do not fall back to the parent task's, which
    // made extensions look like they inherited the task's content.
    const currentTaskDocument = activeTaskExtension
      ? activeTaskExtension.sourceDocument
      : taskSourceDocument || taskBuilder.sourceDocument
    const hasTaskDocument = !!currentTaskDocument
    const hasUploadedTaskDocument = !!currentTaskDocument && !currentTaskDocument.generatedFromText

    const currentAssessmentDocument = assessmentSourceDocument || assessmentBuilder.sourceDocument

    // Auto-generate the DMI the moment a freshly uploaded assessment document
    // commits to state. Gated on `pendingAutoGenDmiRef` (set only by the upload
    // handlers) so opening an EXISTING assessment never triggers it, and it reads
    // fresh state (unlike the old stale-closure setTimeout).
    //
    // Crucially: only CLEAR the flag when we actually fire (or the doc can never
    // qualify). A transient `!canEdit` / `dmiGenerating` on the first render must
    // NOT consume the flag — otherwise the auto-generate is silently cancelled
    // before conditions settle. That was the bug that stopped it firing at all.
    useEffect(() => {
      const doc = currentAssessmentDocument
      const docId = doc?.fileKey || doc?.fileUrl || null
      if (!docId || pendingAutoGenDmiRef.current !== docId) return
      // Non-PDF can't be auto-read — retire the flag and bail (no retry).
      if (doc?.mimeType !== 'application/pdf') {
        pendingAutoGenDmiRef.current = null
        return
      }
      // Wait WITHOUT clearing until editing is allowed and nothing is generating,
      // so a transient state doesn't cancel the pending auto-generate.
      if (!canEdit || dmiGenerating) return
      pendingAutoGenDmiRef.current = null
      void handleGenerateDMI('assessment')
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentAssessmentDocument, dmiGenerating, canEdit])

    // An image scan or an Office file (Word / PowerPoint, modern or legacy) —
    // documents whose figures text/OCR extraction drops, but that we can turn
    // into images for the vision model (Office files via server-side rendering).
    const isImageOrOfficeDoc = (doc?: { mimeType?: string; fileName?: string }): boolean =>
      !!doc &&
      (!!doc.mimeType?.startsWith('image/') ||
        doc.mimeType === 'application/msword' ||
        doc.mimeType === 'application/vnd.ms-powerpoint' ||
        doc.mimeType ===
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        doc.mimeType ===
          'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
        /\.(docx?|pptx?)$/i.test(doc.fileName || ''))
    // Documents that support figure analysis: PDFs (page-rendered) plus image
    // scans and Office files (Word / PowerPoint). These always send rendered images
    // to the AI so it can read diagrams and figures the extracted text can't capture.
    const docSupportsFigureAnalysis = (doc?: { mimeType?: string; fileName?: string }): boolean =>
      !!doc && (doc.mimeType === 'application/pdf' || isImageOrOfficeDoc(doc))
    const hasAssessmentDocument = !!currentAssessmentDocument

    // Auto-detect the exam Board from the ASSESSMENT itself — its file name,
    // title, and the start of its extracted text — so it reflects THIS paper
    // (e.g. an SAT paper reads "SAT") instead of being fixed to the course
    // folder. Falls back to the course category, and the tutor can always
    // override it in the Guided form. Board applies to assessments only.
    const detectedAssessmentBoard = useMemo(() => {
      const probe = [
        currentAssessmentDocument?.fileName,
        assessmentBuilder.title,
        (currentAssessmentDocument?.extractedText || '').slice(0, 1200),
      ]
        .filter(Boolean)
        .join('\n')
      return deriveExamContext(probe || null).examBody || ''
    }, [currentAssessmentDocument, assessmentBuilder.title])
    const pciBoard =
      pciBoardOverride ??
      (detectedAssessmentBoard || deriveExamContext(pciCategory || null, courseName).examBody || '')

    // DMI-first gate: an assessment's marking-policy (PCI) chat unlocks only once
    // the DMI exists with questions, marks, and an answer key/rubric (the "basic"
    // bar). Per-question gaps are surfaced but don't block. See assessmentDmiReadiness.
    const { totalMarks: assessmentDmiTotalMarks, ready: assessmentDmiReady } =
      assessmentDmiReadiness(assessmentDmiItems)

    // Build tiered context for the PCI assistant: the whole course, the specific
    // lesson that contains the active task/assessment, and the task itself. This
    // is sent on the first PCI turn only so the model does not hallucinate from
    // the filename.
    const { courseContext, lessonContext } = useMemo(() => {
      const courseCtx = buildCourseContext(courseName, courseDescription, nodes)
      let lessonCtx = ''
      if (loadedTaskId) {
        const found = findContainingLesson(nodes, lesson =>
          lesson.tasks.some(t => t.id === loadedTaskId)
        )
        if (found) lessonCtx = buildLessonContext(found.lesson)
      } else if (loadedAssessmentId) {
        const found = findContainingLesson(nodes, lesson =>
          lesson.homework.some(h => h.id === loadedAssessmentId)
        )
        if (found) lessonCtx = buildLessonContext(found.lesson)
      }
      return {
        courseContext: courseCtx.slice(0, 50000),
        lessonContext: lessonCtx.slice(0, 30000),
      }
    }, [courseName, courseDescription, nodes, loadedTaskId, loadedAssessmentId])

    // PCI assistant state + actions, consolidated into a reducer-backed hook.
    // Called late (all deps below are defined by here); the two early consumers
    // (task/assessment loaders and the blank-slate reset) reach it via the
    // stable refs assigned just below.
    const pciApi = usePci({
      loadedTaskId,
      loadedAssessmentId,
      taskBuilder,
      assessmentBuilder,
      setCurrentPci,
      taskSourceDocument,
      currentAssessmentDocument,
      courseContext,
      lessonContext,
      autoCreateTask,
      autoCreateAssessment,
      renderPdfToImages,
      pdfPageCache,
      // Persisted server-side threads live in the lesson JSON and survive reloads.
      initialTaskThread: taskBuilder.pciThread,
      initialExtensionThreads: Object.fromEntries(
        taskBuilder.extensions
          .filter(ext => ext.pciThread)
          .map(ext => [ext.id, ext.pciThread as PciThread])
      ),
      initialAssessmentThread: assessmentBuilder.pciThread,
      onThreadChange: handlePciThreadChange,
      // DMI digest sent to the PCI assistant. Includes answers so the assistant can
      // summarize the generated assessment and support conversational editing.
      assessmentMarkingScheme: assessmentDmiItems
        .map(q => {
          const label = q.questionLabel || `Q${q.questionNumber ?? ''}`
          const text =
            q.questionText && q.questionText.trim() && q.questionText.trim() !== label
              ? ` ${q.questionText.trim()}`
              : ''
          const type = q.questionType ? ` (type: ${q.questionType})` : ''
          const marks =
            typeof q.marks === 'number' && q.marks > 0
              ? ` [${q.marks} mark${q.marks === 1 ? '' : 's'}]`
              : ''
          const answer = q.answer?.trim() ? `\n  answer: ${q.answer.trim()}` : ''
          const variants =
            q.acceptableVariants && q.acceptableVariants.length > 0
              ? `\n  acceptable variants: ${q.acceptableVariants.join(', ')}`
              : ''
          const options =
            q.options && q.options.length > 0 ? `\n  options: ${q.options.join(', ')}` : ''
          const pairs =
            q.pairs && q.pairs.length > 0
              ? `\n  matching pairs: ${q.pairs.map(p => `${p.left}→${p.right}`).join(', ')}`
              : ''
          const rubric = q.rubric?.trim() ? `\n  rubric: ${q.rubric.trim()}` : ''
          const provenance = q.answerProvenance ? `\n  provenance: ${q.answerProvenance}` : ''
          return `${label}:${text}${type}${marks}${answer}${variants}${options}${pairs}${rubric}${provenance}`
        })
        .join('\n'),
      // Conversational DMI editing callbacks for the assessment PCI chat. The
      // assistant returns `dmiEdits` with question references; we resolve them to
      // item ids and apply the mutations.
      onAssessmentDmiUpdate: (questionRef, patch) => {
        const ref = questionRef.trim().toLowerCase()
        const item = assessmentDmiItems.find(
          q =>
            q.questionLabel?.trim().toLowerCase() === ref ||
            String(q.questionNumber) === questionRef.trim()
        )
        if (!item) {
          toast.error(`Could not find question "${questionRef}" to update.`)
          return
        }
        applyDmiEdit('assessment', item.id, patch)
        toast.success(`Updated question ${questionRef}.`)
      },
      onAssessmentDmiRemove: questionRef => {
        const ref = questionRef.trim().toLowerCase()
        const item = assessmentDmiItems.find(
          q =>
            q.questionLabel?.trim().toLowerCase() === ref ||
            String(q.questionNumber) === questionRef.trim()
        )
        if (!item) {
          toast.error(`Could not find question "${questionRef}" to remove.`)
          return
        }
        removeDmiItem('assessment', item.id)
        toast.success(`Removed question ${questionRef}.`)
      },
      onAssessmentDmiAdd: partial => {
        addDmiItem('assessment', partial)
        toast.success('Added new question.')
      },
      // Per-type steering for the assessment PCI chat: composition from the DMI
      // question mix, source from the resolved documentKind. Forwarded as
      // context.variant; undefined fields simply fall back to the base prompt.
      assessmentPciVariant: {
        composition: resolvePciComposition(assessmentDmiItems.map(q => q.questionType)),
        documentKind: dmiDocumentKind.assessment,
      },
      // Task steering: source only (task answering is free-form, no composition).
      taskPciVariant: {
        documentKind: dmiDocumentKind.task,
      },
    })
    const { pci, handlePciSend, applyTaskPciDraft, applyAssessmentPciDraft, setPciInput } = pciApi
    const editSpecSoFar = pciApi.editSpecSoFar
    loadPciMessagesRef.current = pciApi.loadPciMessages
    resetPciRef.current = pciApi.resetPci

    // Reconstruct the old per-context views the render reads, from the reducer.
    const activeTaskTarget: PciTarget = taskBuilder.activeExtensionId
      ? { kind: 'taskExtension', id: taskBuilder.activeExtensionId }
      : { kind: 'task' }
    const activeTaskThread = getThread(pci, activeTaskTarget)
    const taskPciLoading = activeTaskThread.loading
    const taskPciErrorHint = activeTaskThread.errorHint
    const taskPciDraft = activeTaskThread.draft
    const taskPciGuardrailWarnings = activeTaskThread.guardrailWarnings
    // Assessment threads keyed by id (render reads these as maps with `|| default`).
    const assessmentPciMessagesMap = Object.fromEntries(
      Object.entries(pci.assessments).map(([k, t]) => [k, t.messages])
    )
    const assessmentPciInputMap = Object.fromEntries(
      Object.entries(pci.assessments).map(([k, t]) => [k, t.input])
    )
    const assessmentPciLoadingMap = Object.fromEntries(
      Object.entries(pci.assessments).map(([k, t]) => [k, t.loading])
    )
    const assessmentPciErrorHintMap = Object.fromEntries(
      Object.entries(pci.assessments).map(([k, t]) => [k, t.errorHint])
    )
    const assessmentPciDraftMap = Object.fromEntries(
      Object.entries(pci.assessments).map(([k, t]) => [k, t.draft])
    )
    const assessmentPciGuardrailWarningsMap = Object.fromEntries(
      Object.entries(pci.assessments).map(([k, t]) => [k, t.guardrailWarnings])
    )
    const assessmentPciSpecSoFarMap = Object.fromEntries(
      Object.entries(pci.assessments).map(([k, t]) => [k, t.specSoFar])
    )

    // Auto-scroll the assessment PCI chat to the latest message / loading indicator.
    const assessmentPciMessagesRef = useRef<HTMLDivElement>(null)
    useEffect(() => {
      const el = assessmentPciMessagesRef.current
      if (!el) return
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
    }, [
      assessmentPciMessagesMap[loadedAssessmentId || '']?.length,
      assessmentPciLoadingMap[loadedAssessmentId || ''],
    ])

    const activeTaskPciMessages = activeTaskThread.messages
    // The saved PCI (marking policy) for tasks. Extensions share the base task's
    // policy, so always read from the base task.
    const activeTaskPci = taskBuilder.taskPci
    // Small status badge showing whether the PCI is empty, finalized, or has a
    // draft conversation in progress. Helps tutors know the state at a glance
    // when they reopen a task after leaving the course.
    const PciStatusBadge = ({
      value,
      history,
      thread,
    }: {
      value: string
      history?: PciAuditRecord[]
      thread?: PciThread
    }) => {
      const hasFinalized = value.trim().length > 0 && (history?.length ?? 0) > 0
      const hasDraft = (thread?.messages?.length ?? 0) > 0 || !!thread?.draft
      let label = 'No PCI set'
      let className = 'bg-muted text-muted-foreground'
      if (hasFinalized) {
        label = 'PCI finalized'
        className = 'bg-emerald-100 text-emerald-700'
      } else if (hasDraft) {
        label = 'PCI draft in progress'
        className = 'bg-amber-100 text-amber-700'
      } else if (value.trim()) {
        label = 'PCI set (manual)'
        className = 'bg-primary-100 text-primary-500'
      }
      return (
        <span
          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${className}`}
        >
          {label}
        </span>
      )
    }
    // Summarize DMI/PCI completion for the course-builder AI assistant.
    // Computed here so it can read the PCI reducer state, then merged into the
    // assistant context prop at the AiAssistantPanel call sites.
    const dmiPciInfo = useMemo(
      () => ({
        hasGeneratedDmi: taskDmiItems.length > 0 || assessmentDmiItems.length > 0,
        dmiQuestionCount: taskDmiItems.length + assessmentDmiItems.length,
        hasCompletedPci: !!(
          taskBuilder.taskPci.trim().length > 0 ||
          taskPciDraft.trim().length > 0 ||
          assessmentBuilder.taskPci.trim().length > 0 ||
          (loadedAssessmentId &&
            (assessmentPciDraftMap[loadedAssessmentId] || '').trim().length > 0)
        ),
      }),
      [
        taskDmiItems,
        assessmentDmiItems,
        taskBuilder.taskPci,
        taskPciDraft,
        assessmentBuilder.taskPci,
        assessmentPciDraftMap,
        loadedAssessmentId,
      ]
    )

    // Read-only-with-edit "Current marking policy" box shown atop a PCI tab.
    const renderCurrentPci = (source: 'task' | 'assessment', value: string) => (
      <div
        data-pci-anchor="current-pci"
        className="border-border bg-background mb-2 rounded-lg border px-3 py-2 text-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-foreground font-semibold">Current marking policy (PCI)</span>
            <PciStatusBadge
              value={value}
              history={source === 'task' ? taskBuilder.pciHistory : assessmentBuilder.pciHistory}
              thread={
                source === 'task'
                  ? activeTaskThread
                  : loadedAssessmentId
                    ? pci.assessments[loadedAssessmentId]
                    : undefined
              }
            />
          </div>
          <div className="flex items-center gap-2">
            {value.trim() && canEdit && (
              <button
                type="button"
                onClick={() => setCurrentPci(source, '')}
                className="text-muted-foreground hover:text-red-600"
              >
                Clear
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setPciFormSource(prev => (prev === source ? null : source))}
                className="font-semibold text-indigo-700 hover:underline"
              >
                {pciFormSource === source ? 'Hide PCI form' : 'Guided PCI form'}
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                data-pci-anchor="edit-pci"
                onClick={() => setEditingCurrentPci(v => !v)}
                className="text-primary-500 font-semibold hover:underline"
              >
                {editingCurrentPci ? 'Done' : 'Edit'}
              </button>
            )}
          </div>
        </div>
        {pciFormSource === source && (
          // Manual, structured alternative to the conversational PCI assistant chat
          // (the single conversational surface). No competing chat here.
          <PciQuestionnaire
            source={source}
            title={source === 'task' ? taskBuilder.title : assessmentBuilder.title}
            content={source === 'task' ? taskBuilder.taskContent : assessmentBuilder.taskContent}
            currentPci={value}
            // The official marking scheme (DMI) loaded in "Edit marks & answers",
            // distilled to its policy-bearing bits (no answers) so the AI can
            // infer award conventions from it.
            markingScheme={(source === 'task' ? taskDmiItems : assessmentDmiItems)
              .map(q => ({
                label: q.questionLabel,
                marks: typeof q.marks === 'number' ? q.marks : undefined,
                rubric: q.rubric?.trim() || undefined,
                responseType: q.responseType?.trim() || undefined,
                hasVariants: (q.acceptableVariants?.length ?? 0) > 0,
              }))
              .filter(q => q.rubric || typeof q.marks === 'number' || q.hasVariants)}
            board={pciBoard}
            subject={pciCategory}
            categoryOptions={pciCategoryOptions}
            onExamContextChange={patch => handlePciExamContextChange(source, patch)}
            canEdit={canEdit}
            dmiItems={source === 'task' ? taskDmiItems : assessmentDmiItems}
            onConfirmWordLimits={limits => {
              const items = source === 'task' ? taskDmiItems : assessmentDmiItems
              for (const q of items) {
                if (q.id in limits && q.wordLimit !== limits[q.id]) {
                  applyDmiEdit(source, q.id, { wordLimit: limits[q.id] })
                }
              }
            }}
            onSave={(specText, spec) => {
              setCurrentPci(source, specText, {
                approvedPci: specText,
                spec,
                transcript: [],
                approvedAt: Date.now(),
              })
              setPciFormSource(null)
              toast.success('Marking policy saved to PCI')
            }}
            onClose={() => setPciFormSource(null)}
          />
        )}
        {editingCurrentPci ? (
          <>
            <textarea
              value={value}
              readOnly={!canEdit}
              onChange={e => setCurrentPci(source, e.target.value)}
              placeholder="The marking policy used when grading… (chat below to draft one, then paste/refine it here)"
              className="text-foreground mt-1.5 min-h-[80px] w-full resize-y rounded-md border border-gray-300 p-2 text-xs"
            />
            <p className="mt-1 text-[11px] leading-snug text-slate-500">
              <span className="font-semibold">Tip:</span> put scoring specifics — correct answers,
              acceptable variants, marks, per-question rubric — in the{' '}
              {source === 'assessment' ? 'marking scheme (DMI)' : 'question rubric'}. Use the PCI
              for cross-cutting <span className="font-semibold">policy</span>: method marks,
              accepted equivalents, unit penalties, tone, and retries. The PCI{' '}
              <span className="font-semibold">overrides</span> the rubric where they conflict, so
              avoid restating the same rules in both.
            </p>
          </>
        ) : value.trim() ? (
          <p className="text-foreground mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap">
            {value}
          </p>
        ) : (
          <p className="text-muted-foreground mt-1 italic">
            None yet — chat below to draft one, then click <b>Edit</b> to paste or type it here.
            This is what guides AI grading.
          </p>
        )}
        {/* TASK-6: the structured specification mirror, when one was finalized. */}
        {(() => {
          const activeSpec = source === 'task' ? taskBuilder.pciSpec : assessmentBuilder.pciSpec
          if (!activeSpec || editingCurrentPci) return null
          return (
            <div className="border-border mt-2 border-t pt-2">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Structured specification
              </p>
              <dl className="space-y-1">
                {PCI_SPEC_FIELDS.filter(f => activeSpec[f.key]).map(f => (
                  <div key={f.key} className="grid grid-cols-[minmax(0,9rem)_1fr] gap-2">
                    <dt className="text-slate-500">{f.label}</dt>
                    <dd className="text-foreground">{activeSpec[f.key]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )
        })()}
      </div>
    )
    const activeTaskPciInput = activeTaskThread.input
    const taskHeaderTitle = activeTaskExtension
      ? `${taskBuilder.title || 'Task'} ${activeTaskExtension.name}`
      : taskBuilder.title || 'Task'
    const taskHeaderDescription = activeTaskExtension
      ? activeTaskExtension.description || 'Add a short description'
      : taskBuilder.details || 'Add a short description'

    const [taskTextVisibleMap, setTaskTextVisibleMap] = useState<Record<string, boolean>>({})
    const [taskPdfVisibleMap, setTaskPdfVisibleMap] = useState<Record<string, boolean>>({})

    const [assessmentTextVisibleMap, setAssessmentTextVisibleMap] = useState<
      Record<string, boolean>
    >({})
    const [assessmentPdfVisibleMap, setAssessmentPdfVisibleMap] = useState<Record<string, boolean>>(
      {}
    )

    // Which content panes show (text editor / document preview / both). The rule
    // — including the invariant that a document-less item ALWAYS shows the text
    // editor so a stale view preference can't strand the tutor — lives in the
    // tested resolveDocPaneVisibility helper.
    const taskView = resolveDocPaneVisibility({
      hasDocument: hasUploadedTaskDocument,
      savedTextVisible: loadedTaskId ? taskTextVisibleMap[loadedTaskId] : undefined,
      savedPdfVisible: loadedTaskId ? taskPdfVisibleMap[loadedTaskId] : undefined,
    })
    const taskTextVisible = taskView.textVisible
    const taskPdfVisible = taskView.pdfVisible

    const setTaskTextVisible = (val: boolean) => {
      if (loadedTaskId) setTaskTextVisibleMap(prev => ({ ...prev, [loadedTaskId]: val }))
    }
    const setTaskPdfVisible = (val: boolean) => {
      if (loadedTaskId) setTaskPdfVisibleMap(prev => ({ ...prev, [loadedTaskId]: val }))
    }

    // Same rule for the assessment builder, via the same tested helper.
    const assessmentView = resolveDocPaneVisibility({
      hasDocument: hasAssessmentDocument,
      savedTextVisible: loadedAssessmentId
        ? assessmentTextVisibleMap[loadedAssessmentId]
        : undefined,
      savedPdfVisible: loadedAssessmentId ? assessmentPdfVisibleMap[loadedAssessmentId] : undefined,
    })
    const assessmentTextVisible = assessmentView.textVisible
    const assessmentPdfVisible = assessmentView.pdfVisible

    const setAssessmentTextVisible = (val: boolean) => {
      if (loadedAssessmentId)
        setAssessmentTextVisibleMap(prev => ({ ...prev, [loadedAssessmentId]: val }))
    }
    const setAssessmentPdfVisible = (val: boolean) => {
      if (loadedAssessmentId)
        setAssessmentPdfVisibleMap(prev => ({ ...prev, [loadedAssessmentId]: val }))
    }

    // Auto-switch task panels based on whether there is an uploaded document.
    // Generated-from-text snapshots are intentionally treated as "no document"
    // in the Slide builder so the tutor only sees the editable slide canvas there.
    useEffect(() => {
      if (loadedTaskId) {
        setTaskTextVisibleMap(prev => {
          const expected = !hasUploadedTaskDocument
          if (prev[loadedTaskId] === expected) return prev
          return { ...prev, [loadedTaskId]: expected }
        })
        setTaskPdfVisibleMap(prev => {
          const expected = hasUploadedTaskDocument
          if (prev[loadedTaskId] === expected) return prev
          return { ...prev, [loadedTaskId]: expected }
        })
      }
    }, [loadedTaskId, hasUploadedTaskDocument])

    // Silent first-turn kickoff for assessment PCI: once the DMI is ready and the
    // chat is empty, ask the server to greet the tutor by name, summarize the
    // assessment from the DMI, and offer to continue in another language. No fake
    // user message is shown in the UI.
    const pciKickoffRef = useRef<Set<string>>(new Set())
    useEffect(() => {
      const id = loadedAssessmentId
      if (!id || !assessmentDmiReady || !canEdit) return
      const thread = getThread(pci, { kind: 'assessment', id })
      if (thread.messages.length > 0 || thread.loading) return
      if (pciKickoffRef.current.has(id)) return
      pciKickoffRef.current.add(id)
      // Defer to the next microtask so the render finishes and the once-per-target
      // guard survives React Strict Mode's double effect run.
      queueMicrotask(() => {
        handlePciSend('assessment', 'Please begin.', true, {
          init: true,
          tutorUsername: tutorUsername ?? session?.user?.email?.split('@')[0] ?? 'tutor',
        })
      })
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [loadedAssessmentId, assessmentDmiReady, canEdit])

    // Task PCI first-open kickoff: when the tutor opens the PCI tab for a task
    // (or task extension) and no user message has been sent yet, auto-request the
    // grounded summary so the tutor does not have to type a first message. Saved
    // assistant-only policy is ignored because it is not a conversation turn.
    // Fires once per target.
    useEffect(() => {
      if (taskBuilderActiveTab !== 'pci') return
      const taskId = loadedTaskId
      if (!taskId) return
      const extId = taskBuilder.activeExtensionId
      const targetId = extId ? `ext:${extId}` : `task:${taskId}`
      const hasUserMessage = activeTaskThread.messages.some(m => m.role === 'user')
      if (hasUserMessage || activeTaskThread.loading) return
      if (pciKickoffRef.current.has(targetId)) return
      pciKickoffRef.current.add(targetId)
      // Defer to the next microtask so the render finishes and the once-per-target
      // guard survives React Strict Mode's double effect run. With setTimeout, the
      // first cleanup would clear the pending timeout and the second run would see
      // the target already in the ref, so the kickoff would never fire in dev.
      queueMicrotask(() => {
        handlePciSend(
          'task',
          'Please summarize this task based on the provided context, including its role in the lesson and course.',
          true
        )
      })
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [taskBuilderActiveTab, loadedTaskId, taskBuilder.activeExtensionId])

    // Auto-scroll the task PCI chat so new messages / the loading indicator
    // stays pinned to the bottom without manual scrolling. Also re-pin when the
    // PCI tab becomes active, so the tutor always lands on the latest turn.
    useEffect(() => {
      const el = taskPciScrollRef.current
      if (!el) return
      const scroll = () => {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
      }
      // Defer one frame so the DOM has finished laying out the new message.
      const raf = requestAnimationFrame(() => {
        scroll()
        // Some browsers measure scrollHeight before layout; give a second chance.
        const t = setTimeout(scroll, 50)
        return () => clearTimeout(t)
      })
      return () => cancelAnimationFrame(raf)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTaskPciMessages.length, taskPciLoading, taskBuilderActiveTab])

    // Auto-switch assessment panels based on document presence
    useEffect(() => {
      if (loadedAssessmentId) {
        setAssessmentTextVisibleMap(prev => {
          const expected = !hasAssessmentDocument
          if (prev[loadedAssessmentId] === expected) return prev
          return { ...prev, [loadedAssessmentId]: expected }
        })
        setAssessmentPdfVisibleMap(prev => {
          const expected = hasAssessmentDocument
          if (prev[loadedAssessmentId] === expected) return prev
          return { ...prev, [loadedAssessmentId]: expected }
        })
      }
    }, [loadedAssessmentId, hasAssessmentDocument])

    const handleSaveAll = () => {
      if (!onSave) return

      // Flush any pending task/assessment builder edits into the lesson tree
      // before the manual Save serializes it, preventing newly loaded DMIs from
      // being dropped when the tutor saves quickly after editing.
      const taskFlushed = buildTaskFlushedNodes(
        nodes,
        loadedTaskId,
        taskBuilder,
        taskDmiItems,
        taskDmiVersions,
        dmiDocumentKind.task,
        testPciSource,
        testPciViewMode
      )
      const flushedNodes = buildAssessmentFlushedNodes(
        taskFlushed.nextNodes,
        loadedAssessmentId,
        assessmentBuilder,
        assessmentDmiItems,
        dmiDocumentKind.assessment
      ).nextNodes

      onSave(
        flushedNodes.flatMap(n => n.lessons || []),
        { developmentMode: devMode, previewDifficulty }
      )
    }

    const isExtensionsCollapsed = (taskId: string) => collapsedTaskExtensions.has(taskId)

    const toggleExtensions = (taskId: string) => {
      setCollapsedTaskExtensions(prev => {
        const next = new Set(prev)
        if (next.has(taskId)) next.delete(taskId)
        else next.add(taskId)
        return next
      })
    }

    const leftResizeStartX = useRef(0)
    const leftResizeStartW = useRef(340)
    useEffect(() => {
      if (!leftPanelResizing) return
      const onMove = (e: MouseEvent) => {
        const delta = e.clientX - leftResizeStartX.current
        const newW = Math.max(300, Math.min(560, leftResizeStartW.current + delta))
        setLeftPanelWidth(newW)
      }
      const onUp = () => setLeftPanelResizing(false)
      document.addEventListener('mousemove', onMove)
      document.addEventListener('mouseup', onUp)
      return () => {
        document.removeEventListener('mousemove', onMove)
        document.removeEventListener('mouseup', onUp)
      }
    }, [leftPanelResizing])

    // Auto-save course edits (debounced). Off in insights mode UNLESS the caller
    // opts in via insightsProps.autoSave (the in-session Edit-course modal), so
    // edits persist without a manual Save. Gated on a stable boolean — NOT the
    // insightsProps object — so a new-object-every-render doesn't reset the timer.
    const autoSaveEnabled = !insightsProps || !!insightsProps.autoSave
    useEffect(() => {
      if (!canEdit) return
      if (!autoSaveEnabled) return
      if (!onSave) return

      const timeoutId = setTimeout(() => {
        // Flush any pending task/assessment builder edits into the lesson tree
        // before auto-saving, so background saves don't drop recent edits.
        const taskFlushed = buildTaskFlushedNodes(
          nodes,
          loadedTaskId,
          taskBuilder,
          taskDmiItems,
          taskDmiVersions,
          dmiDocumentKind.task,
          testPciSource,
          testPciViewMode
        )
        const flushedNodes = buildAssessmentFlushedNodes(
          taskFlushed.nextNodes,
          loadedAssessmentId,
          assessmentBuilder,
          assessmentDmiItems,
          dmiDocumentKind.assessment
        ).nextNodes

        onSave(
          flushedNodes.flatMap(n => n.lessons || []),
          {
            developmentMode: devMode,
            previewDifficulty,
            courseName: coursePropsModal.name || courseName,
            courseDescription: coursePropsModal.description,
            isAutoSave: true,
          }
        )
      }, 2000)

      return () => clearTimeout(timeoutId)
    }, [
      nodes,
      devMode,
      previewDifficulty,
      coursePropsModal.name,
      coursePropsModal.description,
      courseName,
      onSave,
      autoSaveEnabled,
      loadedTaskId,
      taskBuilder,
      taskDmiItems,
      taskDmiVersions,
      dmiDocumentKind,
      testPciSource,
      testPciViewMode,
      loadedAssessmentId,
      assessmentBuilder,
      assessmentDmiItems,
    ])

    const filteredCourseBuilderNodes = useMemo(() => {
      // Always deduplicate task/assessment IDs so the curriculum panel never renders
      // the same item twice. Duplicates can enter the data from repeated PDF splits,
      // copy/paste, or legacy imports; rendering them breaks SortableContext IDs and
      // makes the "last deployed" logic pick the same task repeatedly.
      const dedupedNodes = nodes.map(node => ({
        ...node,
        lessons: node.lessons.map(lesson => ({
          ...lesson,
          tasks: deduplicateById(lesson.tasks),
          homework: deduplicateById(lesson.homework),
        })),
      }))

      if (!searchQuery.trim()) return dedupedNodes
      const lowerQuery = searchQuery.toLowerCase()

      return dedupedNodes
        .map(node => {
          const nodeMatch = node.title.toLowerCase().includes(lowerQuery)

          const filteredLessons = node.lessons
            .map(lesson => {
              const lessonMatch = lesson.title.toLowerCase().includes(lowerQuery)

              const filteredTasks = (lesson.tasks || []).filter(
                task =>
                  task.title?.toLowerCase().includes(lowerQuery) ||
                  task.description?.toLowerCase().includes(lowerQuery) ||
                  task.extensions?.some(
                    ext =>
                      ext.name?.toLowerCase().includes(lowerQuery) ||
                      ext.content?.toLowerCase().includes(lowerQuery)
                  )
              )

              const filteredHomework = (lesson.homework || []).filter(
                hw =>
                  hw.title?.toLowerCase().includes(lowerQuery) ||
                  hw.description?.toLowerCase().includes(lowerQuery)
              )

              const hasMatchingContent = filteredTasks.length > 0 || filteredHomework.length > 0

              if (lessonMatch || nodeMatch || hasMatchingContent) {
                return {
                  ...lesson,
                  tasks: lessonMatch || nodeMatch ? lesson.tasks : filteredTasks,
                  homework: lessonMatch || nodeMatch ? lesson.homework : filteredHomework,
                }
              }
              return null
            })
            .filter(Boolean) as typeof node.lessons

          if (nodeMatch || filteredLessons.length > 0) {
            return {
              ...node,
              lessons: filteredLessons,
            }
          }
          return null
        })
        .filter(Boolean) as typeof nodes
    }, [nodes, searchQuery])

    const isLiveMode = saveMode !== undefined ? saveMode === 'live' : coursePropsModal.isLive

    return (
      <div className="course-builder-density relative flex h-full w-full flex-col items-stretch">
        {preparingTestPreview && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-white/60 backdrop-blur-sm">
            <div className="border-border flex items-center gap-2 rounded-xl border bg-white px-4 py-3 shadow-lg">
              <Loader2 className="text-primary-500 h-5 w-5 animate-spin" />
              <span className="text-foreground text-sm font-medium">Preparing task preview…</span>
            </div>
          </div>
        )}
        {dmiGenerating && (
          <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center bg-white/70 backdrop-blur-sm">
            <div className="border-border flex max-w-sm flex-col items-center gap-5 rounded-2xl border bg-white p-8 shadow-xl">
              <Loader2 className="text-primary-500 h-8 w-8 animate-spin" />
              <div className="text-center">
                <p className="text-foreground text-base font-semibold">Generating DMI…</p>
                <p className="mt-1 text-sm text-slate-500">
                  This may take a minute. You can cancel to try again.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCancelDmiGeneration}
                className="text-foreground hover:bg-muted rounded-full border-slate-300"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
        <Tabs
          value={mainTab}
          onValueChange={handleMainTabChange}
          className="bg-background/50 flex h-full w-full flex-1 flex-col px-0 pt-0"
        >
          <div
            ref={layoutRowRef}
            className={cn(
              'relative flex h-full w-full pb-6 pl-[17px] pr-4 pt-0 sm:pl-[17px] sm:pr-4'
            )}
            style={{
              gap: '24px',
            }}
          >
            {/* LEFT PANEL - Course Structure (resizable, ~75% of original width) */}
            {/* Floating collapsed/expanded pill */}
            <div
              className={cn(
                'absolute top-1/2 z-50 flex h-16 -translate-y-1/2 cursor-pointer items-center justify-center rounded-r-full border border-l-0 shadow-[2px_0_8px_rgba(0,0,0,0.08)] transition-all duration-500 ease-in-out',
                leftPanelHidden && isLeftPeeking ? 'w-10' : 'w-8 hover:w-10',
                leftPanelHidden
                  ? 'border-primary-400/30 from-role-tutor to-role-tutor-strong bg-gradient-to-br'
                  : 'border-border bg-white'
              )}
              style={{ left: leftPanelHidden ? 0 : leftPanelWidth }}
              onClick={() => setLeftPanelHidden(!leftPanelHidden)}
              title={leftPanelHidden ? 'Show curriculum' : 'Hide curriculum'}
            >
              {leftPanelHidden ? (
                <ChevronRight className="h-5 w-5 text-white" />
              ) : (
                <ChevronLeft className="text-primary-500 h-5 w-5" />
              )}
            </div>

            <div
              className={cn(
                'relative z-40 flex min-h-0 shrink-0 flex-col rounded-[20px]',
                panelsMounted ? 'transition-[width] duration-500 ease-in-out' : '',
                leftPanelHidden
                  ? 'bg-transparent shadow-none'
                  : 'shadow-[0_18px_45px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.06)]'
              )}
              ref={leftPanelRef}
              style={{ width: effLeftPanelWidth, flexShrink: 0 }}
            >
              <div
                className={cn(
                  'flex h-full min-h-0 flex-col overflow-hidden rounded-[20px] rounded-b-[20px]',
                  panelsMounted ? 'transition-all duration-500 ease-in-out' : '',
                  leftPanelHidden ? 'w-0 opacity-0' : 'w-full opacity-100'
                )}
              >
                <Card
                  padding="none"
                  elevation="none"
                  className="bg-card flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-[20px] rounded-b-[20px] border border-[rgba(0,0,0,0.04)]"
                >
                  <div className="from-role-tutor to-role-tutor-strong sticky top-0 z-10 flex h-9 items-center justify-center rounded-t-[20px] bg-gradient-to-br px-4 text-sm font-semibold text-white">
                    Curriculum
                  </div>
                  <CardContent className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-4 pt-5">
                    {mainTab !== 'live' && mainTab !== 'test-pci' && canEdit && (
                      <Button
                        size="sm"
                        onClick={addCourseBuilderNode}
                        className="border-primary-400 text-primary-500 hover:bg-primary-600 mb-4 h-8 w-full gap-1 border bg-white text-xs transition-colors hover:text-white"
                      >
                        <Plus className="h-3 w-3" />
                        Lesson
                      </Button>
                    )}

                    {!hideDirectorySearch && (
                      <div className="relative mb-2">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" />
                        <input
                          placeholder="Search course..."
                          value={searchQuery}
                          onChange={e => setSearchQuery(e.target.value)}
                          className="border-border text-foreground w-full rounded-2xl border bg-white py-2.5 pl-10 pr-4 text-sm outline-none placeholder:text-[#98A2B3] focus-visible:border-[#B8CCFF] focus-visible:ring-2 focus-visible:ring-[#DCEAFF]"
                        />
                      </div>
                    )}

                    <ScrollArea
                      data-curriculum-viewport
                      className="[&>[data-radix-scroll-area-viewport]]:scrollbar-none min-h-0 flex-1 pr-1"
                    >
                      <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                      >
                        <div
                          className={cn(
                            'flex flex-col gap-2',
                            (mainTab === 'live' || mainTab === 'test-pci') &&
                              'border-border overflow-hidden rounded-[20px] border bg-[#FAFBFC] pb-0'
                          )}
                        >
                          {/* Lessons (formerly nodes) - with drag sorting */}
                          <SortableContext
                            items={filteredCourseBuilderNodes.map(node => node.id)}
                            strategy={verticalListSortingStrategy}
                          >
                            {filteredCourseBuilderNodes.map((node, nodeIdx) => {
                              const primaryLesson = node.lessons[0] ?? DEFAULT_LESSON(0)
                              const taskCount = primaryLesson.tasks?.length || 0
                              const assessments = (primaryLesson.homework || []).filter(
                                h => h.category !== 'homework'
                              )
                              const totalItems = taskCount + assessments.length
                              return (
                                <SortableTreeItem
                                  key={node.id}
                                  id={node.id}
                                  dataNodeId={node.id}
                                  depth={0}
                                  isLast={nodeIdx === nodes.length - 1}
                                  dragHandle={false}
                                  className="lesson-card mb-2 ml-0 overflow-hidden rounded-[24px] border border-[rgba(37,99,235,0.35)] bg-white pl-0 shadow-[0_14px_32px_rgba(0,0,0,0.16),0_4px_10px_rgba(37,99,235,0.10)] transition-[box-shadow,border-color] duration-[160ms] ease-[ease]"
                                >
                                  <div className="group">
                                    <div
                                      className={cn(
                                        'hover:bg-background flex w-full cursor-pointer flex-nowrap items-center justify-between gap-3 border-b border-[#F1F5F9] px-4 py-3.5 transition-colors'
                                      )}
                                      onClick={() => toggleCourseBuilderNode(node.id)}
                                    >
                                      <div className="flex min-w-0 items-center gap-3">
                                        <button className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F2F4F7] text-slate-500">
                                          <motion.div
                                            animate={{
                                              rotate: expandedCourseBuilderNodes.has(node.id)
                                                ? 90
                                                : 0,
                                            }}
                                            transition={{ duration: 0.25, ease: 'easeOut' }}
                                          >
                                            <ChevronRight className="h-4 w-4" />
                                          </motion.div>
                                        </button>
                                        <div className="min-w-0">
                                          <div
                                            className="text-foreground truncate text-sm font-semibold"
                                            title={node.title}
                                          >
                                            {node.title}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex shrink-0 items-center gap-2">
                                        <div className="bg-primary-500 flex h-7 min-w-[28px] items-center justify-center rounded-full px-2 text-xs font-semibold text-white">
                                          {totalItems}
                                        </div>
                                        {mainTab !== 'builder' || !canEdit ? (
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            disabled
                                            className={cn(
                                              'h-7 w-7 cursor-not-allowed rounded-full transition-opacity',
                                              directoryMenusAlwaysVisible
                                                ? 'opacity-30'
                                                : 'opacity-0 group-hover:opacity-30'
                                            )}
                                            onClick={e => e.stopPropagation()}
                                          >
                                            <MoreVertical className="h-4 w-4 text-[#98A2B3]" />
                                          </Button>
                                        ) : (
                                          <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                              <Button
                                                variant="ghost"
                                                size="icon"
                                                className={cn(
                                                  'h-7 w-7 rounded-full transition-opacity hover:bg-[#F2F4F7]',
                                                  directoryMenusAlwaysVisible
                                                    ? 'opacity-80 hover:opacity-100'
                                                    : 'opacity-0 group-hover:opacity-100'
                                                )}
                                                onClick={e => e.stopPropagation()}
                                              >
                                                <MoreVertical className="h-4 w-4 text-[#98A2B3]" />
                                              </Button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="z-[100]">
                                              <DropdownMenuItem
                                                onSelect={() => {
                                                  const newName = window.prompt(
                                                    'Rename Lesson (Max 25 chars)',
                                                    node.title
                                                  )
                                                  if (newName && newName.trim()) {
                                                    const sanitizedName = newName
                                                      .replace(/[@;'"]/g, '')
                                                      .substring(0, 25)
                                                      .trim()
                                                    if (!sanitizedName) return
                                                    setCourseBuilderNodes(prev =>
                                                      prev.map(n => {
                                                        if (n.id === node.id) {
                                                          const lessons = [...n.lessons]
                                                          if (lessons.length > 0) {
                                                            lessons[0] = {
                                                              ...lessons[0],
                                                              title: sanitizedName,
                                                            }
                                                          }
                                                          return {
                                                            ...n,
                                                            title: sanitizedName,
                                                            lessons,
                                                          }
                                                        }
                                                        return n
                                                      })
                                                    )
                                                  }
                                                }}
                                              >
                                                Rename
                                              </DropdownMenuItem>
                                              <DropdownMenuItem
                                                onSelect={() => duplicateCourseBuilderNode(node)}
                                              >
                                                Duplicate
                                              </DropdownMenuItem>
                                              <DropdownMenuItem
                                                className="text-red-600 focus:text-red-600"
                                                onSelect={() => deleteCourseBuilderNode(node.id)}
                                              >
                                                Delete
                                              </DropdownMenuItem>
                                            </DropdownMenuContent>
                                          </DropdownMenu>
                                        )}
                                        <div onClick={e => e.stopPropagation()}>
                                          <DragHandle className="shrink-0" />
                                        </div>
                                      </div>
                                    </div>

                                    <AnimatePresence initial={false}>
                                      {expandedCourseBuilderNodes.has(node.id) && (
                                        <motion.div
                                          ref={el => {
                                            nodeRefs.current[node.id] = el
                                          }}
                                          initial={{ height: 0, opacity: 0 }}
                                          animate={{ height: 'auto', opacity: 1 }}
                                          exit={{ height: 0, opacity: 0 }}
                                          transition={{
                                            duration: 0.35,
                                            ease: [0.25, 0.1, 0.25, 1],
                                          }}
                                          className="mt-1 flex flex-col gap-1.5 overflow-hidden bg-white px-2 pb-2"
                                        >
                                          {/* Tasks - droppable so homework can be moved here */}
                                          <TreeItem
                                            depth={0}
                                            isLast={false}
                                            className="ml-0 border-l-0 pl-0"
                                          >
                                            <DroppableTaskZone
                                              nodeId={node.id}
                                              lessonId={primaryLesson.id}
                                              className="flex items-center justify-between gap-3 rounded-2xl border border-[#D5E5FF] bg-[#EEF4FF] px-3 py-1.5"
                                            >
                                              <div className="flex min-w-0 items-center gap-3">
                                                <div className="text-primary-500 flex h-8 w-8 items-center justify-center rounded-xl bg-[#DCEAFF]">
                                                  <ClipboardList className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0">
                                                  <div className="text-primary-500 text-sm font-semibold">
                                                    Tasks
                                                  </div>
                                                  <div className="text-[11px] text-slate-500">
                                                    {taskCount > 0
                                                      ? `${taskCount} item${taskCount > 1 ? 's' : ''}`
                                                      : 'No items yet'}
                                                  </div>
                                                </div>
                                              </div>
                                              <div className="flex items-center gap-2">
                                                <Button
                                                  variant="ghost"
                                                  size="sm"
                                                  disabled={mainTab !== 'builder' || !canEdit}
                                                  className={cn(
                                                    'bg-primary-500/10 text-primary-500 hover:bg-primary-500/20 h-6 w-6 rounded-md p-0',
                                                    (mainTab !== 'builder' || !canEdit) &&
                                                      'cursor-not-allowed opacity-40'
                                                  )}
                                                  onClick={() => {
                                                    if (mainTab !== 'builder' || !canEdit) return
                                                    addTask(node.id, primaryLesson.id)
                                                  }}
                                                >
                                                  <Plus className="h-4 w-4" />
                                                </Button>
                                                <button
                                                  type="button"
                                                  className="text-primary-500 hover:bg-primary-500/10 flex h-6 w-6 items-center justify-center rounded-md"
                                                  onClick={e => {
                                                    e.stopPropagation()
                                                    toggleSection(node.id, 'task')
                                                  }}
                                                >
                                                  {isSectionCollapsed(node.id, 'task') ? (
                                                    <ChevronRight className="h-4 w-4" />
                                                  ) : (
                                                    <ChevronDown className="h-4 w-4" />
                                                  )}
                                                </button>
                                              </div>
                                            </DroppableTaskZone>
                                          </TreeItem>
                                          {!isSectionCollapsed(node.id, 'task') && (
                                            <div
                                              ref={el => {
                                                sectionRefs.current[`${node.id}:task`] = el
                                              }}
                                              className="mt-1.5 space-y-1"
                                            >
                                              <SortableContext
                                                items={primaryLesson.tasks?.map(t => t.id) || []}
                                                strategy={verticalListSortingStrategy}
                                              >
                                                {(primaryLesson.tasks || []).map((task, idx) => (
                                                  <div key={task.id} className="contents">
                                                    <SortableTreeItem
                                                      id={task.id}
                                                      depth={0}
                                                      dragHandle={false}
                                                      isLast={
                                                        idx ===
                                                        (primaryLesson.tasks?.length || 0) - 1
                                                      }
                                                    >
                                                      <div
                                                        data-curriculum-item={`task:${task.id}`}
                                                        className={cn(
                                                          'group/item relative mb-1.5 ml-0 mr-0 flex min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-xl border px-3 py-2 shadow-sm transition-colors',
                                                          (selectedItem?.type === 'task' &&
                                                            selectedItem?.id === task.id) ||
                                                            (loadedTaskId === task.id &&
                                                              deployedTaskIds.has(task.id))
                                                            ? 'border-[#4A90FF] bg-[#F2F7FF] ring-1 ring-[#4A90FF]'
                                                            : deployedTaskIds.has(task.id)
                                                              ? 'border-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/15'
                                                              : 'border-border bg-white hover:bg-[#F8FAFC]',
                                                          mainTab === 'test-pci' &&
                                                            !(
                                                              testPciSource === 'task' &&
                                                              loadedTaskId === task.id
                                                            ) &&
                                                            'pointer-events-none opacity-40 grayscale'
                                                        )}
                                                        onClick={e => {
                                                          if (
                                                            (e.target as HTMLElement).closest(
                                                              'input'
                                                            )
                                                          )
                                                            return
                                                          // Auto-save current assessment if switching from one
                                                          if (loadedAssessmentId) {
                                                            setCourseBuilderNodes(prev =>
                                                              prev.map(node => ({
                                                                ...node,
                                                                lessons: node.lessons.map(
                                                                  lesson => ({
                                                                    ...lesson,
                                                                    homework: lesson.homework.map(
                                                                      hw =>
                                                                        hw.id === loadedAssessmentId
                                                                          ? {
                                                                              ...hw,
                                                                              title:
                                                                                assessmentBuilder.title,
                                                                              description:
                                                                                assessmentBuilder.taskContent,
                                                                              instructions:
                                                                                assessmentBuilder.taskPci,
                                                                              dmiItems:
                                                                                assessmentDmiItems,
                                                                              dmiExamBody:
                                                                                assessmentBuilder.dmiExamBody,
                                                                              dmiSubject:
                                                                                assessmentBuilder.dmiSubject,
                                                                              sourceDocument:
                                                                                assessmentBuilder.sourceDocument,
                                                                            }
                                                                          : hw
                                                                    ),
                                                                  })
                                                                ),
                                                              }))
                                                            )
                                                          }
                                                          // Auto-save current task if switching from another task
                                                          if (
                                                            loadedTaskId &&
                                                            loadedTaskId !== task.id
                                                          ) {
                                                            setCourseBuilderNodes(prev =>
                                                              prev.map(node => ({
                                                                ...node,
                                                                lessons: node.lessons.map(
                                                                  lesson => ({
                                                                    ...lesson,
                                                                    tasks: lesson.tasks.map(t =>
                                                                      t.id === loadedTaskId
                                                                        ? {
                                                                            ...t,
                                                                            title:
                                                                              taskBuilder.title,
                                                                            shortDescription:
                                                                              taskBuilder.details,
                                                                            description:
                                                                              taskBuilder.taskContent,
                                                                            instructions:
                                                                              taskBuilder.taskPci,
                                                                            extensions:
                                                                              taskBuilder.extensions,
                                                                            dmiItems: taskDmiItems,
                                                                            dmiVersions:
                                                                              taskDmiVersions,
                                                                            activeDmiVersionId:
                                                                              testPciSource ===
                                                                                'task' &&
                                                                              testPciViewMode.startsWith(
                                                                                'dmi_'
                                                                              )
                                                                                ? testPciViewMode.replace(
                                                                                    'dmi_',
                                                                                    ''
                                                                                  )
                                                                                : t.activeDmiVersionId,
                                                                            sourceDocument:
                                                                              taskBuilder.sourceDocument,
                                                                          }
                                                                        : t
                                                                    ),
                                                                  })
                                                                ),
                                                              }))
                                                            )
                                                          }
                                                          setSelectedItem({
                                                            type: 'task',
                                                            id: task.id,
                                                          })
                                                          if (mainTab !== 'live') {
                                                            loadTaskIntoBuilder(task)
                                                            setMainBuilderTab('task')
                                                          }
                                                        }}
                                                      >
                                                        <div className="absolute bottom-0 left-0 top-0 w-1.5 bg-[#4A90FF]" />
                                                        <DragHandle className="shrink-0" />
                                                        <ListTodo className="text-primary-500 h-3 w-3 shrink-0" />
                                                        {renamingItemId === task.id ? (
                                                          <Input
                                                            autoFocus
                                                            defaultValue={task.title}
                                                            className="text-foreground h-6 flex-1 text-xs font-semibold"
                                                            onClick={e => e.stopPropagation()}
                                                            onBlur={e => {
                                                              const newTitle = e.target.value.trim()
                                                              if (
                                                                newTitle &&
                                                                newTitle !== task.title
                                                              ) {
                                                                setCourseBuilderNodes(prev =>
                                                                  prev.map(n => ({
                                                                    ...n,
                                                                    lessons: n.lessons.map(l => ({
                                                                      ...l,
                                                                      tasks: l.tasks.map(t =>
                                                                        t.id === task.id
                                                                          ? {
                                                                              ...t,
                                                                              title: newTitle,
                                                                            }
                                                                          : t
                                                                      ),
                                                                    })),
                                                                  }))
                                                                )
                                                                if (loadedTaskId === task.id) {
                                                                  setTaskBuilder(prev => ({
                                                                    ...prev,
                                                                    title: newTitle,
                                                                  }))
                                                                }
                                                              }
                                                              setRenamingItemId(null)
                                                            }}
                                                            onKeyDown={e => {
                                                              if (e.key === 'Enter') {
                                                                ;(
                                                                  e.target as HTMLInputElement
                                                                ).blur()
                                                              }
                                                            }}
                                                          />
                                                        ) : (
                                                          <div className="flex min-w-0 flex-1 flex-col">
                                                            <div className="text-foreground flex items-center gap-2 text-sm font-medium">
                                                              <span className="min-w-0 truncate">
                                                                {idx + 1}. {task.title}
                                                              </span>
                                                              <PciReadinessBadge
                                                                instructions={task.instructions}
                                                              />
                                                            </div>
                                                            {task.description && (
                                                              <div className="mt-0.5 truncate text-[11px] text-slate-500">
                                                                {task.description.slice(0, 30)}...
                                                              </div>
                                                            )}
                                                          </div>
                                                        )}
                                                        {mainTab === 'test-pci' ? (
                                                          <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled
                                                            className={cn(
                                                              'h-7 w-7 cursor-not-allowed opacity-30',
                                                              directoryMenusAlwaysVisible
                                                                ? 'opacity-30'
                                                                : 'opacity-0 group-hover/item:opacity-30'
                                                            )}
                                                            onClick={e => e.stopPropagation()}
                                                          >
                                                            <MoreVertical className="h-5 w-5 text-[#98A2B3]" />
                                                          </Button>
                                                        ) : (
                                                          <>
                                                            {mainTab === 'live' &&
                                                              insightsProps?.onDeployTask &&
                                                              (deployedTaskIds.has(task.id) ? (
                                                                <span className="flex h-7 items-center px-2 text-xs font-semibold text-emerald-700">
                                                                  Deployed
                                                                </span>
                                                              ) : (
                                                                <Button
                                                                  variant="ghost"
                                                                  size="sm"
                                                                  className="h-7 gap-1 px-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 hover:text-emerald-700 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                                                  onClick={e => {
                                                                    e.stopPropagation()
                                                                    setSelectedItem({
                                                                      type: 'task',
                                                                      id: task.id,
                                                                    })
                                                                    setTestPciSource('task')
                                                                    setLoadedTaskId(task.id)
                                                                    const dmiVersion =
                                                                      (task.dmiVersions || []).find(
                                                                        v =>
                                                                          v.id ===
                                                                          task.activeDmiVersionId
                                                                      ) ||
                                                                      (task.dmiVersions || [])[0]
                                                                    deployTaskWithDialog({
                                                                      id: task.id,
                                                                      title: task.title,
                                                                      content:
                                                                        task.description ||
                                                                        task.title,
                                                                      source: 'task',
                                                                      dmiItems:
                                                                        dmiVersion?.items ||
                                                                        task.dmiItems ||
                                                                        [],
                                                                      sourceDocument:
                                                                        task.sourceDocument,
                                                                      deployedAt: Date.now(),
                                                                      polls: [],
                                                                      questions: [],
                                                                    })
                                                                  }}
                                                                >
                                                                  <Send className="h-3.5 w-3.5" />
                                                                  Deploy
                                                                </Button>
                                                              ))}
                                                            <DropdownMenu>
                                                              <DropdownMenuTrigger asChild>
                                                                <Button
                                                                  variant="ghost"
                                                                  size="icon"
                                                                  className={cn(
                                                                    'h-7 w-7 transition-opacity hover:bg-[#F2F4F7] focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0',
                                                                    directoryMenusAlwaysVisible
                                                                      ? 'opacity-80 hover:opacity-100'
                                                                      : 'opacity-0 group-hover/item:opacity-100'
                                                                  )}
                                                                  onClick={e => e.stopPropagation()}
                                                                >
                                                                  <MoreVertical className="h-5 w-5 text-[#98A2B3]" />
                                                                </Button>
                                                              </DropdownMenuTrigger>
                                                              <DropdownMenuContent align="end">
                                                                {mainTab === 'live' &&
                                                                  insightsProps?.onDeployTask &&
                                                                  (deployedTaskIds.has(task.id) ? (
                                                                    <DropdownMenuItem disabled>
                                                                      Deployed
                                                                    </DropdownMenuItem>
                                                                  ) : (
                                                                    <DropdownMenuItem
                                                                      className="font-bold text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.8)] focus:text-emerald-300"
                                                                      onClick={e => {
                                                                        e.stopPropagation()
                                                                        const dmiVersion =
                                                                          (
                                                                            task.dmiVersions || []
                                                                          ).find(
                                                                            v =>
                                                                              v.id ===
                                                                              task.activeDmiVersionId
                                                                          ) ||
                                                                          (task.dmiVersions ||
                                                                            [])[0]
                                                                        deployTaskWithDialog({
                                                                          id: task.id,
                                                                          title: task.title,
                                                                          content:
                                                                            task.description ||
                                                                            task.title,
                                                                          source: 'task',
                                                                          dmiItems:
                                                                            dmiVersion?.items ||
                                                                            task.dmiItems ||
                                                                            [],
                                                                          sourceDocument:
                                                                            task.sourceDocument,
                                                                          deployedAt: Date.now(),
                                                                          polls: [],
                                                                          questions: [],
                                                                        })
                                                                      }}
                                                                    >
                                                                      <Send className="mr-2 h-4 w-4" />
                                                                      Deploy
                                                                    </DropdownMenuItem>
                                                                  ))}

                                                                {canEdit && (
                                                                  <DropdownMenuItem
                                                                    onClick={e => {
                                                                      e.stopPropagation()
                                                                      openMoveDialog(
                                                                        'task',
                                                                        task.id,
                                                                        task.title || 'Task',
                                                                        node.id
                                                                      )
                                                                    }}
                                                                  >
                                                                    Move to lesson…
                                                                  </DropdownMenuItem>
                                                                )}

                                                                {mainTab === 'live' && (
                                                                  <DropdownMenuItem
                                                                    onClick={e => {
                                                                      e.stopPropagation()
                                                                      moveToHomework(
                                                                        node.id,
                                                                        primaryLesson.id,
                                                                        'task',
                                                                        task
                                                                      )
                                                                    }}
                                                                  >
                                                                    Move to homework
                                                                  </DropdownMenuItem>
                                                                )}

                                                                {mainTab === 'builder' &&
                                                                  canEdit && (
                                                                    <>
                                                                      <DropdownMenuItem
                                                                        onClick={e => {
                                                                          e.stopPropagation()
                                                                          setSelectedItem({
                                                                            type: 'task',
                                                                            id: task.id,
                                                                          })
                                                                          loadTaskIntoBuilder(task)
                                                                          setMainBuilderTab('task')
                                                                          setAssetPickerTarget(
                                                                            'task'
                                                                          )
                                                                          setAssetsViewOpen(true)
                                                                          setLoadAsStep(
                                                                            'task-options'
                                                                          )
                                                                        }}
                                                                      >
                                                                        Load
                                                                      </DropdownMenuItem>
                                                                      <DropdownMenuItem
                                                                        onClick={e => {
                                                                          e.stopPropagation()
                                                                          setRenamingItemId(task.id)
                                                                        }}
                                                                      >
                                                                        Rename
                                                                      </DropdownMenuItem>
                                                                      <DropdownMenuItem
                                                                        onClick={e => {
                                                                          e.stopPropagation()
                                                                          // Auto-save current task if switching from another task
                                                                          if (
                                                                            loadedTaskId &&
                                                                            loadedTaskId !== task.id
                                                                          ) {
                                                                            setCourseBuilderNodes(
                                                                              prev =>
                                                                                prev.map(node => ({
                                                                                  ...node,
                                                                                  lessons:
                                                                                    node.lessons.map(
                                                                                      lesson => ({
                                                                                        ...lesson,
                                                                                        tasks:
                                                                                          lesson.tasks.map(
                                                                                            t =>
                                                                                              t.id ===
                                                                                              loadedTaskId
                                                                                                ? {
                                                                                                    ...t,
                                                                                                    title:
                                                                                                      taskBuilder.title,
                                                                                                    shortDescription:
                                                                                                      taskBuilder.details,
                                                                                                    description:
                                                                                                      taskBuilder.taskContent,
                                                                                                    instructions:
                                                                                                      taskBuilder.taskPci,
                                                                                                    extensions:
                                                                                                      taskBuilder.extensions,
                                                                                                    dmiItems:
                                                                                                      taskDmiItems,
                                                                                                    dmiVersions:
                                                                                                      taskDmiVersions,
                                                                                                    activeDmiVersionId:
                                                                                                      testPciSource ===
                                                                                                        'task' &&
                                                                                                      testPciViewMode.startsWith(
                                                                                                        'dmi_'
                                                                                                      )
                                                                                                        ? testPciViewMode.replace(
                                                                                                            'dmi_',
                                                                                                            ''
                                                                                                          )
                                                                                                        : t.activeDmiVersionId,
                                                                                                    sourceDocument:
                                                                                                      taskBuilder.sourceDocument,
                                                                                                  }
                                                                                                : t
                                                                                          ),
                                                                                      })
                                                                                    ),
                                                                                }))
                                                                            )
                                                                          }
                                                                          // Auto-save current assessment if any is loaded
                                                                          if (loadedAssessmentId) {
                                                                            setCourseBuilderNodes(
                                                                              prev =>
                                                                                prev.map(mod => ({
                                                                                  ...mod,
                                                                                  lessons:
                                                                                    mod.lessons.map(
                                                                                      lesson => ({
                                                                                        ...lesson,
                                                                                        homework:
                                                                                          lesson.homework.map(
                                                                                            h =>
                                                                                              h.id ===
                                                                                              loadedAssessmentId
                                                                                                ? {
                                                                                                    ...h,
                                                                                                    title:
                                                                                                      assessmentBuilder.title,
                                                                                                    description:
                                                                                                      assessmentBuilder.taskContent,
                                                                                                    instructions:
                                                                                                      assessmentBuilder.taskPci,
                                                                                                    dmiItems:
                                                                                                      assessmentDmiItems,
                                                                                                    dmiExamBody:
                                                                                                      assessmentBuilder.dmiExamBody,
                                                                                                    dmiSubject:
                                                                                                      assessmentBuilder.dmiSubject,
                                                                                                    sourceDocument:
                                                                                                      assessmentBuilder.sourceDocument,
                                                                                                  }
                                                                                                : h
                                                                                          ),
                                                                                      })
                                                                                    ),
                                                                                }))
                                                                            )
                                                                          }
                                                                          // Load the target task if not already loaded
                                                                          if (
                                                                            loadedTaskId !== task.id
                                                                          ) {
                                                                            setSelectedItem({
                                                                              type: 'task',
                                                                              id: task.id,
                                                                            })
                                                                            loadTaskIntoBuilder(
                                                                              task
                                                                            )
                                                                          }
                                                                          setMainBuilderTab('task')
                                                                          const currentExtensions =
                                                                            loadedTaskId === task.id
                                                                              ? taskBuilder.extensions
                                                                              : task.extensions ||
                                                                                []
                                                                          const extNumber =
                                                                            currentExtensions.length +
                                                                            1
                                                                          const newExtension = {
                                                                            id: `ext-${Date.now()}`,
                                                                            name: `Extension ${extNumber}`,
                                                                            description: '',
                                                                            content: '',
                                                                            pci: '',
                                                                          }
                                                                          // PCI threads for a
                                                                          // new extension default
                                                                          // to empty in the reducer.
                                                                          setTaskBuilder(prev => ({
                                                                            ...prev,
                                                                            extensions: [
                                                                              ...prev.extensions,
                                                                              newExtension,
                                                                            ],
                                                                            activeExtensionId:
                                                                              newExtension.id,
                                                                          }))
                                                                          setCourseBuilderNodes(
                                                                            prev =>
                                                                              prev.map(mod => ({
                                                                                ...mod,
                                                                                lessons:
                                                                                  mod.lessons.map(
                                                                                    lesson => ({
                                                                                      ...lesson,
                                                                                      tasks:
                                                                                        lesson.tasks.map(
                                                                                          t =>
                                                                                            t.id ===
                                                                                            task.id
                                                                                              ? {
                                                                                                  ...t,
                                                                                                  extensions:
                                                                                                    [
                                                                                                      ...(t.extensions ||
                                                                                                        []),
                                                                                                      newExtension,
                                                                                                    ],
                                                                                                }
                                                                                              : t
                                                                                        ),
                                                                                    })
                                                                                  ),
                                                                              }))
                                                                          )
                                                                          toast.success(
                                                                            `Extension ${newExtension.name} added`
                                                                          )
                                                                        }}
                                                                      >
                                                                        Add Extension
                                                                      </DropdownMenuItem>
                                                                      <DropdownMenuItem
                                                                        onClick={e => {
                                                                          e.stopPropagation()
                                                                          duplicateTask(
                                                                            node.id,
                                                                            primaryLesson.id,
                                                                            task
                                                                          )
                                                                        }}
                                                                      >
                                                                        Duplicate
                                                                      </DropdownMenuItem>
                                                                      {courseState !==
                                                                        'published' && (
                                                                        <DropdownMenuItem
                                                                          className="text-red-500"
                                                                          onClick={e => {
                                                                            e.stopPropagation()
                                                                            if (
                                                                              !confirm(
                                                                                `Delete "${task.title}"?`
                                                                              )
                                                                            )
                                                                              return
                                                                            deleteTask(
                                                                              node.id,
                                                                              primaryLesson.id,
                                                                              task.id
                                                                            )
                                                                          }}
                                                                        >
                                                                          Delete
                                                                        </DropdownMenuItem>
                                                                      )}
                                                                    </>
                                                                  )}
                                                              </DropdownMenuContent>
                                                            </DropdownMenu>
                                                          </>
                                                        )}
                                                      </div>
                                                      {task.sourceDocument?.fileName && (
                                                        <div className="border-border text-muted-foreground mb-1.5 ml-6 flex min-w-0 items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1 text-[11px]">
                                                          <FileText className="h-3 w-3 shrink-0 text-red-600" />
                                                          <span className="truncate">
                                                            {task.sourceDocument.fileName}
                                                          </span>
                                                        </div>
                                                      )}
                                                    </SortableTreeItem>
                                                    {loadedTaskId === task.id &&
                                                      taskBuilder.extensions.length > 0 && (
                                                        <div className="mb-px ml-0 mt-px space-y-px">
                                                          <div
                                                            className="bg-muted/50 hover:bg-muted flex cursor-pointer items-center justify-between rounded-none border-0 px-3 py-2 text-xs font-medium text-gray-500 shadow-inner transition-colors"
                                                            onClick={() =>
                                                              toggleExtensions(task.id)
                                                            }
                                                          >
                                                            <div className="flex items-center gap-2">
                                                              {isExtensionsCollapsed(task.id) ? (
                                                                <ChevronRight className="h-3 w-3" />
                                                              ) : (
                                                                <ChevronDown className="h-3 w-3" />
                                                              )}
                                                              <span>
                                                                Extensions (
                                                                {taskBuilder.extensions.length})
                                                              </span>
                                                            </div>
                                                          </div>
                                                          {!isExtensionsCollapsed(task.id) && (
                                                            <div
                                                              ref={el => {
                                                                extensionRefs.current[task.id] = el
                                                              }}
                                                              className="ml-0 space-y-px"
                                                            >
                                                              {taskBuilder.extensions.map(
                                                                (ext, extIdx) => (
                                                                  <div
                                                                    key={ext.id}
                                                                    className={cn(
                                                                      'group/extension mb-1 ml-0 flex cursor-pointer items-center gap-2 rounded-none border px-3 py-2 text-sm shadow-sm transition-colors',
                                                                      taskBuilder.activeExtensionId ===
                                                                        ext.id
                                                                        ? 'border-orange-200 bg-orange-50 ring-1 ring-orange-300'
                                                                        : 'border-orange-200/50 bg-orange-50/30 hover:bg-orange-50'
                                                                    )}
                                                                    onClick={() => {
                                                                      setSelectedItem({
                                                                        type: 'task',
                                                                        id: task.id,
                                                                      })
                                                                      loadTaskIntoBuilder(
                                                                        task,
                                                                        ext.id
                                                                      )
                                                                      setMainBuilderTab('task')
                                                                    }}
                                                                  >
                                                                    <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                                                                    <span className="font-semibold text-orange-700">
                                                                      {idx + 1}.{extIdx + 1}
                                                                    </span>
                                                                    <span className="text-muted-foreground flex-1 truncate">
                                                                      {ext.name}
                                                                    </span>
                                                                    {canEdit && (
                                                                      <DropdownMenu>
                                                                        <DropdownMenuTrigger
                                                                          asChild
                                                                        >
                                                                          <Button
                                                                            variant="ghost"
                                                                            size="icon"
                                                                            className={cn(
                                                                              'h-7 w-7',
                                                                              directoryMenusAlwaysVisible
                                                                                ? 'opacity-80 hover:opacity-100'
                                                                                : 'opacity-0 group-hover/extension:opacity-100'
                                                                            )}
                                                                            onClick={(e: any) =>
                                                                              e.stopPropagation()
                                                                            }
                                                                          >
                                                                            <MoreVertical className="text-foreground h-5 w-5" />
                                                                          </Button>
                                                                        </DropdownMenuTrigger>
                                                                        <DropdownMenuContent align="end">
                                                                          <DropdownMenuItem
                                                                            className="text-red-500"
                                                                            onClick={(e: any) => {
                                                                              e.stopPropagation()
                                                                              if (
                                                                                !confirm(
                                                                                  `Delete "${ext.name}"?`
                                                                                )
                                                                              )
                                                                                return
                                                                              // The extension is
                                                                              // removed from the
                                                                              // directory; its PCI
                                                                              // was shared with the
                                                                              // base task, so no
                                                                              // separate cleanup is
                                                                              // needed.
                                                                              setTaskBuilder(
                                                                                prev => ({
                                                                                  ...prev,
                                                                                  extensions:
                                                                                    prev.extensions.filter(
                                                                                      e =>
                                                                                        e.id !==
                                                                                        ext.id
                                                                                    ),
                                                                                  activeExtensionId:
                                                                                    prev.activeExtensionId ===
                                                                                    ext.id
                                                                                      ? null
                                                                                      : prev.activeExtensionId,
                                                                                })
                                                                              )
                                                                              if (loadedTaskId) {
                                                                                setCourseBuilderNodes(
                                                                                  prev =>
                                                                                    prev.map(
                                                                                      mod => ({
                                                                                        ...mod,
                                                                                        lessons:
                                                                                          mod.lessons.map(
                                                                                            lesson => ({
                                                                                              ...lesson,
                                                                                              tasks:
                                                                                                lesson.tasks.map(
                                                                                                  t =>
                                                                                                    t.id ===
                                                                                                    loadedTaskId
                                                                                                      ? {
                                                                                                          ...t,
                                                                                                          extensions:
                                                                                                            (
                                                                                                              t.extensions ||
                                                                                                              []
                                                                                                            ).filter(
                                                                                                              e =>
                                                                                                                e.id !==
                                                                                                                ext.id
                                                                                                            ),
                                                                                                        }
                                                                                                      : t
                                                                                                ),
                                                                                            })
                                                                                          ),
                                                                                      })
                                                                                    )
                                                                                )
                                                                              }
                                                                            }}
                                                                          >
                                                                            <Trash2 className="mr-2 h-4 w-4" />
                                                                            Delete
                                                                          </DropdownMenuItem>
                                                                        </DropdownMenuContent>
                                                                      </DropdownMenu>
                                                                    )}
                                                                  </div>
                                                                )
                                                              )}
                                                            </div>
                                                          )}
                                                        </div>
                                                      )}
                                                  </div>
                                                ))}
                                              </SortableContext>
                                            </div>
                                          )}

                                          {/* Assessments - droppable so homework can be moved here */}
                                          <TreeItem
                                            depth={0}
                                            isLast={false}
                                            className="ml-0 border-l-0 pl-0"
                                          >
                                            <DroppableAssessmentZone
                                              nodeId={node.id}
                                              lessonId={primaryLesson.id}
                                              className="flex items-center justify-between gap-3 rounded-2xl border border-[#FBCFE8] bg-[#FDF2F8] px-3 py-1.5"
                                            >
                                              <div className="flex min-w-0 items-center gap-3">
                                                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FCE7F3] text-[#EC4899]">
                                                  <FileText className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0">
                                                  <div className="text-sm font-semibold text-[#EC4899]">
                                                    Assessments
                                                  </div>
                                                  <div className="text-[11px] text-slate-500">
                                                    {assessments.length > 0
                                                      ? `${assessments.length} item${assessments.length > 1 ? 's' : ''}`
                                                      : 'No items yet'}
                                                  </div>
                                                </div>
                                              </div>
                                              <div className="flex items-center gap-2">
                                                <Button
                                                  variant="ghost"
                                                  size="sm"
                                                  disabled={mainTab !== 'builder' || !canEdit}
                                                  className={cn(
                                                    'h-6 w-6 rounded-md bg-[#EC4899]/10 p-0 text-[#EC4899] hover:bg-[#EC4899]/20',
                                                    (mainTab !== 'builder' || !canEdit) &&
                                                      'cursor-not-allowed opacity-40'
                                                  )}
                                                  onClick={() => {
                                                    if (mainTab !== 'builder' || !canEdit) return
                                                    addAssessment(node.id, primaryLesson.id)
                                                  }}
                                                >
                                                  <Plus className="h-4 w-4" />
                                                </Button>
                                                <button
                                                  type="button"
                                                  className="flex h-6 w-6 items-center justify-center rounded-md text-[#EC4899] hover:bg-[#EC4899]/10"
                                                  onClick={e => {
                                                    e.stopPropagation()
                                                    toggleSection(node.id, 'assessment')
                                                  }}
                                                >
                                                  {isSectionCollapsed(node.id, 'assessment') ? (
                                                    <ChevronRight className="h-4 w-4" />
                                                  ) : (
                                                    <ChevronDown className="h-4 w-4" />
                                                  )}
                                                </button>
                                              </div>
                                            </DroppableAssessmentZone>
                                          </TreeItem>
                                          {!isSectionCollapsed(node.id, 'assessment') && (
                                            <div
                                              ref={el => {
                                                sectionRefs.current[`${node.id}:assessment`] = el
                                              }}
                                              className="mt-1.5 space-y-1"
                                            >
                                              <SortableContext
                                                items={assessments.map(h => h.id)}
                                                strategy={verticalListSortingStrategy}
                                              >
                                                {assessments.map((hw, idx) => (
                                                  <SortableTreeItem
                                                    key={hw.id}
                                                    id={hw.id}
                                                    depth={0}
                                                    dragHandle={false}
                                                    isLast={idx === assessments.length - 1}
                                                  >
                                                    <div
                                                      data-curriculum-item={`homework:${hw.id}`}
                                                      className={cn(
                                                        'group/item relative mb-1.5 ml-0 mr-0 flex min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-xl border px-3 py-2 shadow-sm transition-colors',
                                                        (selectedItem?.type === 'homework' &&
                                                          selectedItem?.id === hw.id) ||
                                                          (loadedAssessmentId === hw.id &&
                                                            deployedTaskIds.has(hw.id))
                                                          ? 'border-[#F472B6] bg-[#FDF2F8] ring-1 ring-[#F472B6]'
                                                          : deployedTaskIds.has(hw.id)
                                                            ? 'border-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/15'
                                                            : 'border-border bg-white hover:bg-[#F8FAFC]',
                                                        mainTab === 'test-pci' &&
                                                          !(
                                                            testPciSource === 'assessment' &&
                                                            selectedItem?.id === hw.id
                                                          ) &&
                                                          'pointer-events-none opacity-40 grayscale'
                                                      )}
                                                      onClick={e => {
                                                        if (
                                                          (e.target as HTMLElement).closest('input')
                                                        )
                                                          return
                                                        // Auto-save current task if switching from one
                                                        if (loadedTaskId) {
                                                          setCourseBuilderNodes(prev =>
                                                            prev.map(mod => ({
                                                              ...mod,
                                                              lessons: mod.lessons.map(lesson => ({
                                                                ...lesson,
                                                                tasks: lesson.tasks.map(t =>
                                                                  t.id === loadedTaskId
                                                                    ? {
                                                                        ...t,
                                                                        title: taskBuilder.title,
                                                                        shortDescription:
                                                                          taskBuilder.details,
                                                                        description:
                                                                          taskBuilder.taskContent,
                                                                        instructions:
                                                                          taskBuilder.taskPci,
                                                                        extensions:
                                                                          taskBuilder.extensions,
                                                                        dmiItems: taskDmiItems,
                                                                        dmiVersions:
                                                                          taskDmiVersions,
                                                                        activeDmiVersionId:
                                                                          testPciSource ===
                                                                            'task' &&
                                                                          testPciViewMode.startsWith(
                                                                            'dmi_'
                                                                          )
                                                                            ? testPciViewMode.replace(
                                                                                'dmi_',
                                                                                ''
                                                                              )
                                                                            : t.activeDmiVersionId,
                                                                        sourceDocument:
                                                                          taskBuilder.sourceDocument,
                                                                      }
                                                                    : t
                                                                ),
                                                              })),
                                                            }))
                                                          )
                                                        }
                                                        // Auto-save current assessment if switching from another assessment
                                                        if (
                                                          loadedAssessmentId &&
                                                          loadedAssessmentId !== hw.id
                                                        ) {
                                                          setCourseBuilderNodes(prev =>
                                                            prev.map(mod => ({
                                                              ...mod,
                                                              lessons: mod.lessons.map(lesson => ({
                                                                ...lesson,
                                                                homework: lesson.homework.map(h =>
                                                                  h.id === loadedAssessmentId
                                                                    ? {
                                                                        ...h,
                                                                        title:
                                                                          assessmentBuilder.title,
                                                                        description:
                                                                          assessmentBuilder.taskContent,
                                                                        instructions:
                                                                          assessmentBuilder.taskPci,
                                                                        dmiItems:
                                                                          assessmentDmiItems,
                                                                        dmiExamBody:
                                                                          assessmentBuilder.dmiExamBody,
                                                                        dmiSubject:
                                                                          assessmentBuilder.dmiSubject,
                                                                        sourceDocument:
                                                                          assessmentBuilder.sourceDocument,
                                                                      }
                                                                    : h
                                                                ),
                                                              })),
                                                            }))
                                                          )
                                                        }
                                                        setSelectedItem({
                                                          type: 'homework',
                                                          id: hw.id,
                                                        })
                                                        if (mainTab !== 'live') {
                                                          loadAssessmentIntoBuilder(hw)
                                                          setMainBuilderTab('assessment')
                                                        }
                                                      }}
                                                    >
                                                      <div className="absolute bottom-0 left-0 top-0 w-1.5 bg-[#F472B6]" />
                                                      <DragHandle className="shrink-0" />
                                                      <FileQuestion className="h-3 w-3 shrink-0 text-[#EC4899]" />
                                                      {renamingItemId === hw.id ? (
                                                        <Input
                                                          autoFocus
                                                          defaultValue={hw.title}
                                                          className="h-6 flex-1 text-xs font-semibold text-indigo-700"
                                                          onClick={e => e.stopPropagation()}
                                                          onBlur={e => {
                                                            const newTitle = e.target.value.trim()
                                                            if (newTitle && newTitle !== hw.title) {
                                                              setCourseBuilderNodes(prev =>
                                                                prev.map(n => ({
                                                                  ...n,
                                                                  lessons: n.lessons.map(l => ({
                                                                    ...l,
                                                                    homework: l.homework.map(h =>
                                                                      h.id === hw.id
                                                                        ? { ...h, title: newTitle }
                                                                        : h
                                                                    ),
                                                                  })),
                                                                }))
                                                              )
                                                              if (loadedAssessmentId === hw.id) {
                                                                setAssessmentBuilder(prev => ({
                                                                  ...prev,
                                                                  title: newTitle,
                                                                }))
                                                              }
                                                            }
                                                            setRenamingItemId(null)
                                                          }}
                                                          onKeyDown={e => {
                                                            if (e.key === 'Enter') {
                                                              ;(e.target as HTMLInputElement).blur()
                                                            }
                                                          }}
                                                        />
                                                      ) : (
                                                        <div className="flex min-w-0 flex-1 flex-col">
                                                          <div className="text-foreground flex items-center gap-2 text-sm font-medium">
                                                            <span className="min-w-0 truncate">
                                                              {idx + 1}. {hw.title}
                                                            </span>
                                                            <PciReadinessBadge
                                                              instructions={hw.instructions}
                                                            />
                                                          </div>
                                                          {hw.description && (
                                                            <div className="mt-0.5 truncate text-[11px] text-slate-500">
                                                              {hw.description.slice(0, 30)}...
                                                            </div>
                                                          )}
                                                        </div>
                                                      )}

                                                      {mainTab === 'test-pci' ? (
                                                        <Button
                                                          variant="ghost"
                                                          size="icon"
                                                          disabled
                                                          className={cn(
                                                            'h-7 w-7 cursor-not-allowed opacity-30',
                                                            directoryMenusAlwaysVisible
                                                              ? 'opacity-30'
                                                              : 'opacity-0 group-hover/item:opacity-30'
                                                          )}
                                                          onClick={e => e.stopPropagation()}
                                                        >
                                                          <MoreVertical className="h-5 w-5 text-[#98A2B3]" />
                                                        </Button>
                                                      ) : (
                                                        <>
                                                          {mainTab === 'live' &&
                                                            insightsProps?.onDeployTask &&
                                                            (deployedTaskIds.has(hw.id) ? (
                                                              <span className="flex h-7 items-center px-2 text-xs font-semibold text-emerald-700">
                                                                Deployed
                                                              </span>
                                                            ) : (
                                                              <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="h-7 gap-1 px-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 hover:text-emerald-700 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                                                onClick={e => {
                                                                  e.stopPropagation()
                                                                  setSelectedItem({
                                                                    type: 'homework',
                                                                    id: hw.id,
                                                                  })
                                                                  setTestPciSource('assessment')
                                                                  setLoadedAssessmentId(hw.id)
                                                                  deployTaskWithDialog({
                                                                    id: hw.id,
                                                                    title: hw.title,
                                                                    content:
                                                                      hw.description || hw.title,
                                                                    source: 'homework',
                                                                    dmiItems:
                                                                      hw.dmiItems ||
                                                                      (hw.dmiVersions || [])[0]
                                                                        ?.items ||
                                                                      [],
                                                                    sourceDocument:
                                                                      hw.sourceDocument,
                                                                    deployedAt: Date.now(),
                                                                    polls: [],
                                                                    questions: [],
                                                                  })
                                                                }}
                                                              >
                                                                <Send className="h-3.5 w-3.5" />
                                                                Deploy
                                                              </Button>
                                                            ))}
                                                          <DropdownMenu>
                                                            <DropdownMenuTrigger asChild>
                                                              <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className={cn(
                                                                  'h-7 w-7 transition-opacity hover:bg-[#F2F4F7]',
                                                                  directoryMenusAlwaysVisible
                                                                    ? 'opacity-80 hover:opacity-100'
                                                                    : 'opacity-0 group-hover/item:opacity-100'
                                                                )}
                                                                onClick={e => e.stopPropagation()}
                                                              >
                                                                <MoreVertical className="h-5 w-5 text-[#98A2B3]" />
                                                              </Button>
                                                            </DropdownMenuTrigger>
                                                            <DropdownMenuContent align="end">
                                                              {mainTab === 'live' &&
                                                                insightsProps?.onDeployTask &&
                                                                (deployedTaskIds.has(hw.id) ? (
                                                                  <DropdownMenuItem disabled>
                                                                    Deployed
                                                                  </DropdownMenuItem>
                                                                ) : (
                                                                  <DropdownMenuItem
                                                                    className="font-bold text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.8)] focus:text-emerald-300"
                                                                    onClick={e => {
                                                                      e.stopPropagation()
                                                                      deployTaskWithDialog({
                                                                        id: hw.id,
                                                                        title: hw.title,
                                                                        content:
                                                                          hw.description ||
                                                                          hw.title,
                                                                        source: 'homework',
                                                                        dmiItems:
                                                                          hw.dmiItems ||
                                                                          (hw.dmiVersions || [])[0]
                                                                            ?.items ||
                                                                          [],
                                                                        sourceDocument:
                                                                          hw.sourceDocument,
                                                                        deployedAt: Date.now(),
                                                                        polls: [],
                                                                        questions: [],
                                                                      })
                                                                    }}
                                                                  >
                                                                    <Send className="mr-2 h-4 w-4" />
                                                                    Deploy
                                                                  </DropdownMenuItem>
                                                                ))}

                                                              {canEdit && (
                                                                <DropdownMenuItem
                                                                  onClick={e => {
                                                                    e.stopPropagation()
                                                                    openMoveDialog(
                                                                      'assessment',
                                                                      hw.id,
                                                                      hw.title || 'Assessment',
                                                                      node.id
                                                                    )
                                                                  }}
                                                                >
                                                                  Move to lesson…
                                                                </DropdownMenuItem>
                                                              )}

                                                              {mainTab === 'live' && (
                                                                <DropdownMenuItem
                                                                  onClick={e => {
                                                                    e.stopPropagation()
                                                                    moveToHomework(
                                                                      node.id,
                                                                      primaryLesson.id,
                                                                      'assessment',
                                                                      hw
                                                                    )
                                                                  }}
                                                                >
                                                                  Move to homework
                                                                </DropdownMenuItem>
                                                              )}

                                                              {mainTab === 'builder' && canEdit && (
                                                                <>
                                                                  <DropdownMenuItem
                                                                    onClick={e => {
                                                                      e.stopPropagation()
                                                                      setSelectedItem({
                                                                        type: 'assessment',
                                                                        id: hw.id,
                                                                      })
                                                                      loadAssessmentIntoBuilder(hw)
                                                                      setMainBuilderTab(
                                                                        'assessment'
                                                                      )
                                                                      setAssetPickerTarget(
                                                                        'assessment'
                                                                      )
                                                                      setAssetsViewOpen(true)
                                                                      setLoadAsStep(
                                                                        'assessment-options'
                                                                      )
                                                                    }}
                                                                  >
                                                                    Load
                                                                  </DropdownMenuItem>
                                                                  <DropdownMenuItem
                                                                    onClick={e => {
                                                                      e.stopPropagation()
                                                                      setRenamingItemId(hw.id)
                                                                    }}
                                                                  >
                                                                    Rename
                                                                  </DropdownMenuItem>
                                                                  <DropdownMenuItem
                                                                    onClick={e => {
                                                                      e.stopPropagation()
                                                                      duplicateAssessment(
                                                                        node.id,
                                                                        primaryLesson.id,
                                                                        hw
                                                                      )
                                                                    }}
                                                                  >
                                                                    Duplicate
                                                                  </DropdownMenuItem>
                                                                  {courseState !== 'published' && (
                                                                    <DropdownMenuItem
                                                                      className="text-red-500"
                                                                      onClick={e => {
                                                                        e.stopPropagation()
                                                                        if (
                                                                          !confirm(
                                                                            `Delete "${hw.title}"?`
                                                                          )
                                                                        )
                                                                          return
                                                                        deleteAssessment(
                                                                          node.id,
                                                                          primaryLesson.id,
                                                                          hw.id
                                                                        )
                                                                      }}
                                                                    >
                                                                      Delete
                                                                    </DropdownMenuItem>
                                                                  )}
                                                                </>
                                                              )}
                                                            </DropdownMenuContent>
                                                          </DropdownMenu>
                                                        </>
                                                      )}
                                                    </div>
                                                    {hw.sourceDocument?.fileName && (
                                                      <div className="border-border text-muted-foreground mb-1.5 ml-6 flex min-w-0 items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1 text-[11px]">
                                                        <FileText className="h-3 w-3 shrink-0 text-red-600" />
                                                        <span className="truncate">
                                                          {hw.sourceDocument.fileName}
                                                        </span>
                                                      </div>
                                                    )}
                                                  </SortableTreeItem>
                                                ))}
                                              </SortableContext>
                                            </div>
                                          )}

                                          {/* Homework (per-lesson) - drop zone; header + description in one box; sortable items with drag handle */}
                                          {(() => {
                                            const hwItems = (primaryLesson.homework || []).filter(
                                              h => h.category === 'homework'
                                            )
                                            return (
                                              <>
                                                <TreeItem
                                                  depth={0}
                                                  isLast={false}
                                                  className="ml-0 border-l-0 pl-0"
                                                >
                                                  <DroppableHomeworkZone
                                                    nodeId={node.id}
                                                    lessonId={primaryLesson.id}
                                                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#D2F3E3] bg-[#ECFBF4] px-3 py-1.5"
                                                  >
                                                    <div className="flex min-w-0 items-center gap-3">
                                                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#D7F6E8] text-[#1E9E72]">
                                                        <FolderOpen className="h-4 w-4" />
                                                      </div>
                                                      <div className="min-w-0">
                                                        <div className="text-sm font-semibold text-[#1E9E72]">
                                                          Homework
                                                        </div>
                                                        <div className="text-[11px] text-slate-500">
                                                          {hwItems.length > 0
                                                            ? `${hwItems.length} item${hwItems.length > 1 ? 's' : ''}`
                                                            : 'No items yet'}
                                                        </div>
                                                      </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                      <button
                                                        type="button"
                                                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#1E9E72] hover:bg-[#1E9E72]/10"
                                                        onClick={e => {
                                                          e.stopPropagation()
                                                          toggleSection(node.id, 'homework')
                                                        }}
                                                      >
                                                        {isSectionCollapsed(node.id, 'homework') ? (
                                                          <ChevronRight className="h-4 w-4" />
                                                        ) : (
                                                          <ChevronDown className="h-4 w-4" />
                                                        )}
                                                      </button>
                                                    </div>
                                                  </DroppableHomeworkZone>
                                                </TreeItem>
                                                {!isSectionCollapsed(node.id, 'homework') && (
                                                  <div
                                                    ref={el => {
                                                      sectionRefs.current[`${node.id}:homework`] =
                                                        el
                                                    }}
                                                    className="mt-1.5 space-y-1"
                                                  >
                                                    <SortableContext
                                                      items={hwItems.map(h => h.id)}
                                                      strategy={verticalListSortingStrategy}
                                                    >
                                                      {hwItems.map((hw, hwIdx) => (
                                                        <SortableTreeItem
                                                          key={hw.id}
                                                          id={hw.id}
                                                          depth={0}
                                                          dragHandle={false}
                                                          isLast={hwIdx === hwItems.length - 1}
                                                        >
                                                          <div
                                                            className={cn(
                                                              'group/item relative mb-1.5 ml-0 mr-0 flex min-w-0 cursor-pointer items-center gap-1.5 overflow-hidden rounded-xl border px-3 py-2 shadow-sm transition-colors',
                                                              (selectedItem?.type === 'homework' &&
                                                                selectedItem?.id === hw.id) ||
                                                                (loadedAssessmentId === hw.id &&
                                                                  deployedTaskIds.has(hw.id))
                                                                ? 'border-[#2FC98F] bg-[#ECFBF4] ring-1 ring-[#2FC98F]'
                                                                : deployedTaskIds.has(hw.id)
                                                                  ? 'border-emerald-200 bg-emerald-500/10 hover:bg-emerald-500/15'
                                                                  : 'border-border bg-white hover:bg-[#F8FAFC]',
                                                              mainTab === 'test-pci' &&
                                                                !(
                                                                  testPciSource === 'assessment' &&
                                                                  selectedItem?.id === hw.id
                                                                ) &&
                                                                'pointer-events-none opacity-40 grayscale'
                                                            )}
                                                            onClick={() => {
                                                              setSelectedItem({
                                                                type: 'homework',
                                                                id: hw.id,
                                                              })
                                                              if (mainTab !== 'live') {
                                                                loadAssessmentIntoBuilder(hw)
                                                                setMainBuilderTab('assessment')
                                                              }
                                                            }}
                                                          >
                                                            <div className="absolute bottom-0 left-0 top-0 w-1.5 bg-[#2FC98F]" />
                                                            <DragHandle className="shrink-0" />
                                                            <FolderOpen className="h-3 w-3 shrink-0 text-[#1E9E72]" />
                                                            {renamingItemId === hw.id ? (
                                                              <Input
                                                                autoFocus
                                                                defaultValue={hw.title}
                                                                className="h-6 flex-1 text-xs font-semibold text-emerald-700"
                                                                onClick={e => e.stopPropagation()}
                                                                onBlur={e => {
                                                                  const newTitle =
                                                                    e.target.value.trim()
                                                                  if (
                                                                    newTitle &&
                                                                    newTitle !== hw.title
                                                                  ) {
                                                                    setCourseBuilderNodes(prev =>
                                                                      prev.map(n => ({
                                                                        ...n,
                                                                        lessons: n.lessons.map(
                                                                          l => ({
                                                                            ...l,
                                                                            homework:
                                                                              l.homework.map(h =>
                                                                                h.id === hw.id
                                                                                  ? {
                                                                                      ...h,
                                                                                      title:
                                                                                        newTitle,
                                                                                    }
                                                                                  : h
                                                                              ),
                                                                          })
                                                                        ),
                                                                      }))
                                                                    )
                                                                    if (
                                                                      loadedAssessmentId === hw.id
                                                                    ) {
                                                                      setAssessmentBuilder(
                                                                        prev => ({
                                                                          ...prev,
                                                                          title: newTitle,
                                                                        })
                                                                      )
                                                                    }
                                                                  }
                                                                  setRenamingItemId(null)
                                                                }}
                                                                onKeyDown={e => {
                                                                  if (e.key === 'Enter') {
                                                                    ;(
                                                                      e.target as HTMLInputElement
                                                                    ).blur()
                                                                  }
                                                                }}
                                                              />
                                                            ) : (
                                                              <div className="flex min-w-0 flex-1 flex-col">
                                                                <div className="text-foreground flex items-center gap-2 truncate text-sm font-medium">
                                                                  {hwIdx + 1}. {hw.title}
                                                                </div>
                                                                {hw.description && (
                                                                  <div className="mt-0.5 truncate text-[11px] text-slate-500">
                                                                    {hw.description.slice(0, 30)}...
                                                                  </div>
                                                                )}
                                                              </div>
                                                            )}
                                                            {mainTab === 'test-pci' ? (
                                                              <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                disabled
                                                                className={cn(
                                                                  'h-7 w-7 cursor-not-allowed opacity-30',
                                                                  directoryMenusAlwaysVisible
                                                                    ? 'opacity-30'
                                                                    : 'opacity-0 group-hover/item:opacity-30'
                                                                )}
                                                                onClick={e => e.stopPropagation()}
                                                              >
                                                                <MoreVertical className="h-5 w-5 text-[#98A2B3]" />
                                                              </Button>
                                                            ) : (
                                                              <>
                                                                {mainTab === 'live' &&
                                                                  insightsProps?.onDeployTask &&
                                                                  (deployedTaskIds.has(hw.id) ? (
                                                                    <span className="flex h-7 items-center px-2 text-xs font-semibold text-emerald-700">
                                                                      Deployed
                                                                    </span>
                                                                  ) : (
                                                                    <Button
                                                                      variant="ghost"
                                                                      size="sm"
                                                                      className="h-7 gap-1 px-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 hover:text-emerald-700 focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                                                      onClick={e => {
                                                                        e.stopPropagation()
                                                                        setSelectedItem({
                                                                          type: 'homework',
                                                                          id: hw.id,
                                                                        })
                                                                        setTestPciSource(
                                                                          'assessment'
                                                                        )
                                                                        setLoadedAssessmentId(hw.id)
                                                                        deployTaskWithDialog({
                                                                          id: hw.id,
                                                                          title: hw.title,
                                                                          content:
                                                                            hw.description ||
                                                                            hw.title,
                                                                          source: 'homework',
                                                                          dmiItems:
                                                                            hw.dmiItems ||
                                                                            (hw.dmiVersions ||
                                                                              [])[0]?.items ||
                                                                            [],
                                                                          sourceDocument:
                                                                            hw.sourceDocument,
                                                                          deployedAt: Date.now(),
                                                                          polls: [],
                                                                          questions: [],
                                                                        })
                                                                      }}
                                                                    >
                                                                      <Send className="h-3.5 w-3.5" />
                                                                      Deploy
                                                                    </Button>
                                                                  ))}
                                                                <DropdownMenu>
                                                                  <DropdownMenuTrigger asChild>
                                                                    <Button
                                                                      variant="ghost"
                                                                      size="icon"
                                                                      className={cn(
                                                                        'h-7 w-7 transition-opacity hover:bg-[#F2F4F7]',
                                                                        directoryMenusAlwaysVisible
                                                                          ? 'opacity-80 hover:opacity-100'
                                                                          : 'opacity-0 group-hover/item:opacity-100'
                                                                      )}
                                                                      onClick={e =>
                                                                        e.stopPropagation()
                                                                      }
                                                                    >
                                                                      <MoreVertical className="h-5 w-5 text-[#98A2B3]" />
                                                                    </Button>
                                                                  </DropdownMenuTrigger>
                                                                  <DropdownMenuContent align="end">
                                                                    {mainTab === 'live' &&
                                                                      insightsProps?.onDeployTask &&
                                                                      (deployedTaskIds.has(
                                                                        hw.id
                                                                      ) ? (
                                                                        <DropdownMenuItem disabled>
                                                                          Deployed
                                                                        </DropdownMenuItem>
                                                                      ) : (
                                                                        <DropdownMenuItem
                                                                          className="font-bold text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.8)] focus:text-emerald-300"
                                                                          onClick={e => {
                                                                            e.stopPropagation()
                                                                            deployTaskWithDialog({
                                                                              id: hw.id,
                                                                              title: hw.title,
                                                                              content:
                                                                                hw.description ||
                                                                                hw.title,
                                                                              source: 'homework',
                                                                              dmiItems:
                                                                                hw.dmiItems ||
                                                                                (hw.dmiVersions ||
                                                                                  [])[0]?.items ||
                                                                                [],
                                                                              sourceDocument:
                                                                                hw.sourceDocument,
                                                                              deployedAt:
                                                                                Date.now(),
                                                                              polls: [],
                                                                              questions: [],
                                                                            })
                                                                          }}
                                                                        >
                                                                          <Send className="mr-2 h-4 w-4" />
                                                                          Deploy
                                                                        </DropdownMenuItem>
                                                                      ))}

                                                                    {mainTab === 'builder' &&
                                                                      canEdit && (
                                                                        <>
                                                                          <DropdownMenuItem
                                                                            onClick={e => {
                                                                              e.stopPropagation()
                                                                              setSelectedItem({
                                                                                type: 'homework',
                                                                                id: hw.id,
                                                                              })
                                                                              loadAssessmentIntoBuilder(
                                                                                hw
                                                                              )
                                                                              setMainBuilderTab(
                                                                                'assessment'
                                                                              )
                                                                              setAssetPickerTarget(
                                                                                'assessment'
                                                                              )
                                                                              setAssetsViewOpen(
                                                                                true
                                                                              )
                                                                              setLoadAsStep(
                                                                                'assessment-options'
                                                                              )
                                                                            }}
                                                                          >
                                                                            Load
                                                                          </DropdownMenuItem>
                                                                          <DropdownMenuItem
                                                                            onClick={e => {
                                                                              e.stopPropagation()
                                                                              setRenamingItemId(
                                                                                hw.id
                                                                              )
                                                                            }}
                                                                          >
                                                                            Rename
                                                                          </DropdownMenuItem>
                                                                          <DropdownMenuItem
                                                                            onClick={e => {
                                                                              e.stopPropagation()
                                                                              duplicateAssessment(
                                                                                node.id,
                                                                                primaryLesson.id,
                                                                                hw
                                                                              )
                                                                            }}
                                                                          >
                                                                            Duplicate
                                                                          </DropdownMenuItem>
                                                                          <DropdownMenuItem
                                                                            className="text-red-500"
                                                                            onClick={e => {
                                                                              e.stopPropagation()
                                                                              if (
                                                                                !confirm(
                                                                                  `Delete "${hw.title}"?`
                                                                                )
                                                                              )
                                                                                return
                                                                              setCourseBuilderNodes(
                                                                                prev =>
                                                                                  prev.map(mod =>
                                                                                    mod.id !==
                                                                                    node.id
                                                                                      ? mod
                                                                                      : {
                                                                                          ...mod,
                                                                                          lessons:
                                                                                            mod.lessons.map(
                                                                                              les =>
                                                                                                les.id !==
                                                                                                primaryLesson.id
                                                                                                  ? les
                                                                                                  : {
                                                                                                      ...les,
                                                                                                      homework:
                                                                                                        (
                                                                                                          les.homework ||
                                                                                                          []
                                                                                                        ).filter(
                                                                                                          x =>
                                                                                                            x.id !==
                                                                                                            hw.id
                                                                                                        ),
                                                                                                    }
                                                                                            ),
                                                                                        }
                                                                                  )
                                                                              )
                                                                            }}
                                                                          >
                                                                            Delete
                                                                          </DropdownMenuItem>
                                                                        </>
                                                                      )}
                                                                  </DropdownMenuContent>
                                                                </DropdownMenu>
                                                              </>
                                                            )}
                                                          </div>
                                                        </SortableTreeItem>
                                                      ))}
                                                    </SortableContext>
                                                  </div>
                                                )}
                                              </>
                                            )
                                          })()}

                                          {/* End of CourseBuilderNode Quizzes */}
                                          {(node.quizzes || []).map((quiz, quizIdx) => (
                                            <TreeItem
                                              key={quiz.id}
                                              depth={0}
                                              isLast={quizIdx === (node.quizzes?.length || 0) - 1}
                                              className="ml-0 mt-1 border-l-0 pl-0"
                                            >
                                              <div
                                                className="group flex cursor-pointer items-center gap-1.5 rounded-none border bg-red-500 px-3 py-2 shadow-sm transition-colors hover:bg-red-600"
                                                onClick={() =>
                                                  setSelectedItem({ type: 'nodeQuiz', id: quiz.id })
                                                }
                                              >
                                                <FileQuestion className="h-4 w-4 text-white" />
                                                <span className="flex-1 truncate text-sm font-semibold text-white">
                                                  {quiz.title}
                                                </span>
                                                <Badge
                                                  variant="default"
                                                  className="h-5 bg-white/20 px-2 text-[10px] text-white hover:bg-white/30"
                                                >
                                                  Summative
                                                </Badge>
                                                {canEdit && (
                                                  <>
                                                    <Button
                                                      variant="ghost"
                                                      size="sm"
                                                      className="h-6 px-2 text-[10px] text-white opacity-0 hover:bg-white/20 group-hover:opacity-100"
                                                      onClick={(e: any) => {
                                                        e.stopPropagation()
                                                        setEditingData(quiz)
                                                        setActiveModal({
                                                          type: 'nodeQuiz',
                                                          isOpen: true,
                                                          nodeId: node.id,
                                                          itemId: quiz.id,
                                                        })
                                                      }}
                                                    >
                                                      Edit
                                                    </Button>
                                                    <Button
                                                      variant="ghost"
                                                      size="sm"
                                                      className="h-6 px-2 text-[10px] text-white opacity-0 hover:bg-white/20 group-hover:opacity-100"
                                                      onClick={(e: any) => {
                                                        e.stopPropagation()
                                                        duplicateCourseBuilderNodeQuiz(
                                                          node.id,
                                                          quiz
                                                        )
                                                      }}
                                                    >
                                                      Duplicate
                                                    </Button>
                                                    <Button
                                                      variant="ghost"
                                                      size="icon"
                                                      className="h-6 w-6 text-white opacity-0 hover:bg-white/20 group-hover:opacity-100"
                                                      onClick={(e: any) => {
                                                        e.stopPropagation()
                                                        deleteCourseBuilderNodeQuiz(
                                                          node.id,
                                                          quiz.id
                                                        )
                                                      }}
                                                    >
                                                      <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                  </>
                                                )}
                                              </div>
                                            </TreeItem>
                                          ))}
                                        </motion.div>
                                      )}
                                    </AnimatePresence>
                                  </div>
                                </SortableTreeItem>
                              )
                            })}
                          </SortableContext>

                          {nodes.length === 0 && (
                            <div className="text-muted-foreground py-2 text-center">
                              <Layers className="mx-auto mb-2 h-8 w-8 opacity-30" />
                              <p className="text-sm">No lessons yet. Click "Lesson" to add one.</p>
                            </div>
                          )}
                        </div>
                      </DndContext>
                    </ScrollArea>
                    {/* Assets Folder added to the bottom of the left panel.
                        Hidden in Test and Classroom modes because assets are not
                        managed from those preview views. */}
                    {mainTab === 'builder' && <div>{renderAssetsFolder()}</div>}
                  </CardContent>
                </Card>
              </div>
            </div>

            {/* CENTER PANEL - width tracks the visible side panels (expands when
                one is hidden), animated to match the panel collapse. */}
            <div
              className={cn(
                'flex min-h-0 flex-col items-center',
                panelsMounted ? 'transition-[width] duration-500 ease-in-out' : ''
              )}
              style={{ width: centerColWidth, flexShrink: 0 }}
            >
              <div className="flex h-full min-h-0 w-full flex-col items-stretch">
                {mainTab !== 'builder' && (
                  <Card
                    padding="none"
                    className={cn(
                      'bg-card flex h-full w-full min-w-0 flex-1 flex-col overflow-hidden rounded-[20px] border-0 shadow-[0_18px_45px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.06)]'
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-9 shrink-0 items-center justify-center rounded-t-[20px] px-4 text-sm font-semibold text-white',
                        mainTab === 'live'
                          ? 'from-role-student to-role-student-strong bg-gradient-to-br'
                          : 'bg-[#8B5CF6]'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        {mainTab === 'live' ? (
                          <MonitorPlay className="h-4 w-4" />
                        ) : (
                          <TestTube2 className="h-4 w-4" />
                        )}
                        {mainTab === 'live' ? 'Classroom' : 'Test'}
                      </div>
                    </div>
                    <CardContent className="flex h-full min-h-0 w-full flex-col overflow-hidden px-4 pb-4">
                      <div className="flex min-h-0 w-full flex-1 flex-col items-stretch gap-0 overflow-hidden">
                        {/* Main content with tabs */}
                        <div className="flex min-h-0 w-full flex-1 flex-col pb-0">
                          <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
                            <Tabs
                              value={testPciActiveTab}
                              onValueChange={value => {
                                if (mainTab === 'live' && value === 'student1') {
                                  setTestPciActiveTab(value)
                                  return
                                }
                                setTestPciActiveTab(value)
                              }}
                              className="flex min-h-0 w-full min-w-0 flex-1 flex-col items-stretch overflow-hidden"
                            >
                              <TabsList
                                className={cn(
                                  'mb-4 grid w-full gap-2 bg-transparent p-0 shadow-none',
                                  visibleTestPciTabs.length === 3 ? 'grid-cols-3' : 'grid-cols-4'
                                )}
                              >
                                {visibleTestPciTabs.map(tab => (
                                  <div key={tab.id} className="relative w-full">
                                    {editingTabId === tab.id ? (
                                      <Input
                                        value={tab.label}
                                        onChange={(e: any) => {
                                          setTestPciTabs(prev =>
                                            prev.map(t =>
                                              t.id === tab.id ? { ...t, label: e.target.value } : t
                                            )
                                          )
                                        }}
                                        onBlur={() => setEditingTabId(null)}
                                        onKeyDown={(e: any) => {
                                          if (e.key === 'Enter') setEditingTabId(null)
                                        }}
                                        className="text-primary-500 w-full rounded-xl border border-[#CFE0FF] bg-[#EEF4FF] px-3 py-2.5 text-center text-sm font-medium focus:outline-none focus-visible:ring-0"
                                        autoFocus
                                      />
                                    ) : (
                                      <TabsTrigger
                                        value={tab.id}
                                        className={cn(
                                          'border-border data-[state=inactive]:hover:bg-background relative flex w-full items-center justify-center truncate rounded-xl border bg-white px-2 py-2.5 text-[11px] font-medium text-slate-500 transition-all sm:text-xs',
                                          mainTab === 'live'
                                            ? 'data-[state=active]:border-role-student data-[state=active]:bg-role-student-soft data-[state=active]:text-role-student'
                                            : 'data-[state=active]:border-[#8B5CF6] data-[state=active]:bg-[#F5F3FF] data-[state=active]:text-[#8B5CF6]'
                                        )}
                                        onDoubleClick={() => setEditingTabId(tab.id)}
                                      >
                                        {tab.label}
                                      </TabsTrigger>
                                    )}
                                  </div>
                                ))}
                              </TabsList>
                              {visibleTestPciTabs.map(tab => (
                                <TabsContent
                                  key={tab.id}
                                  value={tab.id}
                                  padding="none"
                                  className="mt-2 flex w-full min-w-0 flex-1 flex-col self-stretch overflow-hidden bg-transparent data-[state=active]:flex data-[state=inactive]:hidden"
                                >
                                  {tab.id === 'insights' ? (
                                    insightsProps ? (
                                      <div className="border-primary-200/70 to-primary-50 ring-primary-200/60 flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-gradient-to-br from-white via-slate-50 p-1 shadow-[0_10px_40px_-20px_rgba(29,78,216,0.45)] ring-1">
                                        {/* Recording status removed from Insights tab */}

                                        <Tabs
                                          value={insightsTab}
                                          onValueChange={value =>
                                            setInsightsTab(
                                              value as 'analytics' | 'poll' | 'question'
                                            )
                                          }
                                          className="flex h-full min-h-0 flex-col"
                                        >
                                          <SlidingPillTabsList
                                            value={insightsTab}
                                            variant="white"
                                            tabs={[
                                              {
                                                value: 'analytics',
                                                label: 'AI Assistant',
                                                icon: <Bot className="h-3.5 w-3.5" />,
                                              },
                                              { value: 'poll', label: 'Poll' },
                                              { value: 'question', label: 'Question' },
                                            ]}
                                            listClassName="mb-2 grid grid-cols-3 gap-2 shadow-none"
                                            triggerClassName="h-7 rounded-md px-2 text-[11px]"
                                          />

                                          <TabsContent
                                            value="analytics"
                                            className="flex h-full flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                                          >
                                            <div className="border-primary-100 flex h-full flex-col overflow-hidden rounded-2xl border bg-white p-3 shadow-sm">
                                              <AiAssistantPanel
                                                mode={assistantMode}
                                                sessionId={insightsProps.sessionId}
                                                sessionType={
                                                  insightsProps.sessions
                                                    ?.filter(
                                                      (s: any) =>
                                                        s.courseId === courseId ||
                                                        s.id === insightsProps.sessionId
                                                    )
                                                    ?.find(
                                                      (s: any) => s.id === insightsProps.sessionId
                                                    )?.sessionType
                                                }
                                                courseId={courseId}
                                                courseName={courseName}
                                                sessions={insightsProps.sessions
                                                  ?.filter(
                                                    (s: any) =>
                                                      s.courseId === courseId ||
                                                      s.id === insightsProps.sessionId
                                                  )
                                                  ?.map((s: any) => ({
                                                    id: s.id,
                                                    title: s.title,
                                                    scheduledAt: s.scheduledAt,
                                                    status: s.status,
                                                  }))}
                                                studentsCount={
                                                  (insightsProps.students || []).length
                                                }
                                                liveSubmissions={
                                                  insightsProps.liveSubmissions || []
                                                }
                                                context={{ ...assistantContext, ...dmiPciInfo }}
                                                isDemoSession={isDemoSession}
                                              />
                                            </div>
                                          </TabsContent>

                                          <TabsContent
                                            value="poll"
                                            className="flex flex-1 flex-col justify-end overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                                          >
                                            {pollComposeMode ? (
                                              <div className="border-primary-100 mb-2 flex flex-1 flex-col overflow-hidden rounded-2xl border bg-white shadow-sm">
                                                {/* Header with toggle */}
                                                <div className="border-primary-100 flex items-center justify-between border-b px-4 py-2">
                                                  <span className="text-primary-500 flex-1 text-center text-xs font-semibold">
                                                    New Poll
                                                  </span>
                                                  {pollResults.length > 0 && (
                                                    <button
                                                      type="button"
                                                      onClick={() => setPollComposeMode(false)}
                                                      className="text-primary-500 hover:text-primary-700 text-xs"
                                                    >
                                                      View Results
                                                    </button>
                                                  )}
                                                </div>
                                                {/* Editable question area */}
                                                <div className="flex-1 overflow-y-auto p-4">
                                                  <textarea
                                                    value={pollPrompt}
                                                    onChange={e => setPollPrompt(e.target.value)}
                                                    placeholder={getPollPlaceholder(pollOptionMode)}
                                                    className="text-foreground w-full resize-none border-0 bg-transparent text-sm placeholder:text-gray-500 focus:outline-none"
                                                    rows={3}
                                                  />
                                                  {/* Poll options preview */}
                                                  <div className="mt-4">
                                                    {pollOptionMode === '1-10' && (
                                                      <div className="grid grid-cols-5 gap-2">
                                                        {Array.from(
                                                          { length: 10 },
                                                          (_, i) => i + 1
                                                        ).map(num => (
                                                          <button
                                                            key={num}
                                                            type="button"
                                                            className="border-primary-200 bg-primary-50 text-primary-500 flex h-8 items-center justify-center rounded-md border text-xs font-medium"
                                                          >
                                                            {num}
                                                          </button>
                                                        ))}
                                                      </div>
                                                    )}
                                                    {pollOptionMode === 'likert' && (
                                                      <div className="flex flex-col gap-2">
                                                        {likertLabels.map((label, i) => (
                                                          <EditableLikertItem
                                                            key={i}
                                                            index={i}
                                                            label={label}
                                                            onChange={setLikertLabel}
                                                            onDelete={deleteLikertLabel}
                                                            canDelete={likertLabels.length > 2}
                                                          />
                                                        ))}
                                                        <button
                                                          type="button"
                                                          onClick={addLikertLabel}
                                                          className="border-primary-300 bg-primary-50/50 text-primary-500 hover:bg-primary-100 flex h-8 items-center justify-center gap-1 rounded-md border border-dashed text-xs font-medium"
                                                        >
                                                          <Plus className="h-3.5 w-3.5" />
                                                          Add option
                                                        </button>
                                                      </div>
                                                    )}
                                                    {pollOptionMode === 'ae' && (
                                                      <div className="flex flex-wrap gap-2">
                                                        {['A', 'B', 'C', 'D', 'E'].map(letter => (
                                                          <button
                                                            key={letter}
                                                            type="button"
                                                            className="border-primary-200 bg-primary-50 text-primary-500 flex h-8 w-8 items-center justify-center rounded-md border text-xs font-medium"
                                                          >
                                                            {letter}
                                                          </button>
                                                        ))}
                                                      </div>
                                                    )}
                                                    {pollOptionMode === 'tf' && (
                                                      <div className="flex flex-wrap gap-2">
                                                        {['True', 'False'].map(option => (
                                                          <button
                                                            key={option}
                                                            type="button"
                                                            className="border-primary-200 bg-primary-50 text-primary-500 flex h-8 items-center justify-center rounded-md border px-4 text-xs font-medium"
                                                          >
                                                            {option}
                                                          </button>
                                                        ))}
                                                      </div>
                                                    )}
                                                    {pollOptionMode === 'yn' && (
                                                      <div className="flex flex-wrap gap-2">
                                                        {['Yes', 'No'].map(option => (
                                                          <button
                                                            key={option}
                                                            type="button"
                                                            className="border-primary-200 bg-primary-50 text-primary-500 flex h-8 items-center justify-center rounded-md border px-4 text-xs font-medium"
                                                          >
                                                            {option}
                                                          </button>
                                                        ))}
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                                {/* Bottom button row */}
                                                <div className="border-primary-100 relative flex items-center gap-1.5 border-t px-4 py-3">
                                                  {/* Speed Dial */}
                                                  <div className="relative">
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setSpeedDialOpen(!speedDialOpen)
                                                      }
                                                      className={cn(
                                                        'flex h-8 w-[100px] items-center justify-center rounded-md px-2 text-xs font-medium transition-colors',
                                                        'bg-primary-500 hover:text-primary-500 hover:ring-primary-400 text-white hover:bg-white hover:ring-1'
                                                      )}
                                                    >
                                                      {POLL_OPTION_PRESETS.find(
                                                        p => p.id === pollOptionMode
                                                      )?.label || 'Type'}
                                                    </button>
                                                    {speedDialOpen && (
                                                      <div className="absolute bottom-full left-1/2 z-20 mb-2 flex -translate-x-1/2 flex-col items-center">
                                                        {POLL_OPTION_PRESETS.map(
                                                          (preset, index) => (
                                                            <Fragment key={preset.id}>
                                                              {index > 0 && (
                                                                <div className="bg-primary-200 h-2 w-px" />
                                                              )}
                                                              <button
                                                                type="button"
                                                                onClick={() => {
                                                                  setPollOptionMode(preset.id)
                                                                  setSpeedDialOpen(false)
                                                                }}
                                                                className={cn(
                                                                  'flex h-8 w-[100px] items-center justify-center rounded-md px-2 text-xs font-medium transition-colors',
                                                                  pollOptionMode === preset.id
                                                                    ? 'bg-primary-500 text-white'
                                                                    : 'border-primary-200 text-primary-500 hover:bg-primary-50 border bg-white'
                                                                )}
                                                              >
                                                                {preset.label}
                                                              </button>
                                                            </Fragment>
                                                          )
                                                        )}
                                                      </div>
                                                    )}
                                                  </div>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setPollPrompt('')
                                                      setPollCustomOptions('')
                                                      setPollOptionMode('1-10')
                                                    }}
                                                    className={cn(
                                                      'flex h-8 flex-1 items-center justify-center rounded-md px-3 text-xs font-medium transition-colors',
                                                      'bg-primary-500 hover:text-primary-500 hover:ring-primary-400 text-white hover:bg-white hover:ring-1'
                                                    )}
                                                  >
                                                    New
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      setPollPrompt('')
                                                      setPollCustomOptions('')
                                                    }}
                                                    className={cn(
                                                      'flex h-8 flex-1 items-center justify-center rounded-md px-3 text-xs font-medium transition-colors',
                                                      'bg-primary-500 hover:text-primary-500 hover:ring-primary-400 text-white hover:bg-white hover:ring-1'
                                                    )}
                                                  >
                                                    Clear
                                                  </button>
                                                  <Button
                                                    size="sm"
                                                    className="bg-primary-500 hover:text-primary-500 hover:ring-primary-400 h-8 flex-1 rounded-md px-3 text-xs text-white hover:bg-white hover:ring-1 disabled:opacity-30"
                                                    disabled={
                                                      !activeInsightsTaskId ||
                                                      !insightsProps.sessionId ||
                                                      !pollPrompt.trim()
                                                    }
                                                    onClick={() => {
                                                      if (
                                                        !activeInsightsTaskId ||
                                                        !insightsProps.sessionId
                                                      )
                                                        return
                                                      const opts = resolvePollOptions()
                                                      insightsProps.onSendPoll({
                                                        taskId: activeInsightsTaskId,
                                                        question: pollPrompt,
                                                        options: opts,
                                                      })
                                                      setPollComposeMode(false)
                                                    }}
                                                  >
                                                    <Send className="mr-1 h-3 w-3" />
                                                    Poll
                                                  </Button>
                                                </div>
                                              </div>
                                            ) : (
                                              <>
                                                <InsightsReportView
                                                  type="poll"
                                                  pollResults={pollResults}
                                                  onClose={handleCloseInsight}
                                                  onMentionStudent={name =>
                                                    setPollPrompt(
                                                      pollPrompt
                                                        ? `${pollPrompt} @[${name}](student:${name}) `
                                                        : `@[${name}](student:${name}) `
                                                    )
                                                  }
                                                />
                                                <div className="flex items-center justify-center py-2">
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      // Pre-fill with the last poll's question if available
                                                      const lastPoll = pollResults[0]
                                                      if (lastPoll) {
                                                        setPollPrompt(lastPoll.question)
                                                      }
                                                      setPollComposeMode(true)
                                                    }}
                                                    className="bg-primary-500 hover:bg-primary-600 flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium text-white"
                                                  >
                                                    <Send className="h-3 w-3" />
                                                    New Poll
                                                  </button>
                                                </div>
                                              </>
                                            )}
                                          </TabsContent>

                                          <TabsContent
                                            value="question"
                                            className="flex flex-1 flex-col justify-end overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                                          >
                                            {showAIQuestion ? (
                                              <div className="border-primary-100 mb-2 flex-1 overflow-hidden rounded-2xl border bg-white/60 shadow-sm backdrop-blur-md">
                                                <AITeachingAssistant
                                                  mode="question"
                                                  currentTopic={
                                                    activeInsightsTask?.title ||
                                                    'General Course Content'
                                                  }
                                                  nodes={nodes}
                                                  onSelectPrompt={text => {
                                                    setQuestionPrompt(text)
                                                    setShowAIQuestion(false)
                                                  }}
                                                  onClose={() => setShowAIQuestion(false)}
                                                />
                                              </div>
                                            ) : (
                                              <InsightsReportView
                                                type="question"
                                                questionResults={questionResults}
                                                onClose={handleCloseInsight}
                                                onMentionStudent={name =>
                                                  setQuestionPrompt(
                                                    questionPrompt
                                                      ? `${questionPrompt} @[${name}](student:${name}) `
                                                      : `@[${name}](student:${name}) `
                                                  )
                                                }
                                              />
                                            )}
                                            <div className="border-primary-100 mt-2 rounded-2xl border bg-white p-2 shadow-sm">
                                              <div className="relative">
                                                <MentionTextarea
                                                  mentionItems={mentionItems}
                                                  className="min-h-[72px] w-full resize-none border-0 bg-transparent py-2 pl-3 pr-24 text-sm shadow-none focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                                  disableAutoResize
                                                  value={questionPrompt}
                                                  onChange={event =>
                                                    setQuestionPrompt(event.target.value)
                                                  }
                                                />
                                                <div className="absolute bottom-2 right-2 flex items-center gap-1">
                                                  <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className={cn(
                                                      'hover:bg-primary-100 hover:text-primary-500 h-8 w-8 rounded-xl disabled:opacity-30',
                                                      showAIQuestion
                                                        ? 'bg-primary-100 text-primary-500'
                                                        : 'text-primary-500'
                                                    )}
                                                    title="Generate with Socratic AI"
                                                    onClick={() =>
                                                      setShowAIQuestion(!showAIQuestion)
                                                    }
                                                    disabled={!activeInsightsTaskId}
                                                  >
                                                    <Sparkles className="h-4 w-4" />
                                                  </Button>
                                                  <Button
                                                    size="icon"
                                                    className="bg-primary-500 hover:bg-primary-600 h-8 w-8 rounded-xl disabled:opacity-30"
                                                    disabled={
                                                      !activeInsightsTaskId ||
                                                      !insightsProps.sessionId ||
                                                      !questionPrompt.trim()
                                                    }
                                                    onClick={() => {
                                                      if (
                                                        !activeInsightsTaskId ||
                                                        !insightsProps.sessionId
                                                      )
                                                        return
                                                      insightsProps.onSendQuestion({
                                                        taskId: activeInsightsTaskId,
                                                        prompt: questionPrompt,
                                                      })
                                                      setQuestionPrompt('')
                                                    }}
                                                  >
                                                    <Send className="h-4 w-4" />
                                                  </Button>
                                                </div>
                                              </div>
                                            </div>
                                          </TabsContent>
                                        </Tabs>
                                      </div>
                                    ) : null
                                  ) : (
                                    <div
                                      className={cn(
                                        'flex h-full min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-white p-0',
                                        mainTab === 'live'
                                          ? 'border-role-student'
                                          : 'border-[#8B5CF6]'
                                      )}
                                    >
                                      <PanelErrorBoundary
                                        label="this view"
                                        resetKeys={[
                                          tab.id,
                                          mainTab,
                                          testPciViewMode,
                                          testPciSource,
                                        ]}
                                      >
                                        {(() => {
                                          if (mainTab === 'live' && tab.id === 'student1') {
                                            if (monitorSelectedStudents.length > 0) {
                                              const count = monitorSelectedStudents.length
                                              const gridCols =
                                                count === 1
                                                  ? 'grid-cols-1'
                                                  : count === 2
                                                    ? 'grid-cols-1 lg:grid-cols-2'
                                                    : 'grid-cols-1 md:grid-cols-2'
                                              return (
                                                <Dialog
                                                  open
                                                  onOpenChange={open => {
                                                    if (!open) {
                                                      setMonitorSelectedStudents([])
                                                      setTestPciActiveTab('student-monitor')
                                                    }
                                                  }}
                                                >
                                                  <DialogContent className="h-[92vh] w-[94vw] max-w-none overflow-hidden p-4">
                                                    <div className="flex h-full w-full flex-col overflow-hidden">
                                                      <div className="mb-2 flex items-center justify-between">
                                                        <div className="text-foreground text-sm font-semibold">
                                                          Viewing {count} student whiteboard
                                                          {count === 1 ? '' : 's'}
                                                        </div>
                                                        <Button
                                                          variant="ghost"
                                                          size="sm"
                                                          className="text-muted-foreground hover:bg-background hover:text-foreground h-8 text-xs"
                                                          onClick={() =>
                                                            setMonitorSelectedStudents([])
                                                          }
                                                        >
                                                          Close all
                                                        </Button>
                                                      </div>
                                                      <div
                                                        className={cn(
                                                          'grid min-h-0 flex-1 gap-3 overflow-auto',
                                                          gridCols
                                                        )}
                                                      >
                                                        {monitorSelectedStudents.map(s => {
                                                          const board =
                                                            insightsProps?.studentBoards?.[s.id]
                                                          const pages =
                                                            (board?.pages as WhiteboardPages) ||
                                                            createDefaultWhiteboardPages()
                                                          const pageCount = Math.max(
                                                            pages.length,
                                                            1
                                                          )
                                                          const pageIndex =
                                                            typeof board?.pageIndex === 'number'
                                                              ? Math.min(
                                                                  Math.max(board.pageIndex, 0),
                                                                  pageCount - 1
                                                                )
                                                              : 0
                                                          return (
                                                            <div
                                                              key={s.id}
                                                              className="border-border flex min-h-[300px] flex-col overflow-hidden rounded-[12px] border bg-white shadow-sm"
                                                            >
                                                              <div className="border-border bg-background flex items-center justify-between border-b px-3 py-1.5 text-xs">
                                                                <span className="text-foreground min-w-0 truncate font-semibold">
                                                                  {s.name}
                                                                </span>
                                                                <div className="flex items-center gap-2">
                                                                  <span className="text-muted-foreground">
                                                                    Page {pageIndex + 1}/{pageCount}
                                                                  </span>
                                                                  <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="hover:text-foreground h-6 w-6 text-slate-500 hover:bg-white"
                                                                    onClick={() =>
                                                                      removeMonitorStudent(s.id)
                                                                    }
                                                                    title={`Stop viewing ${s.name}`}
                                                                  >
                                                                    <X className="h-4 w-4" />
                                                                  </Button>
                                                                </div>
                                                              </div>
                                                              <div className="min-h-0 flex-1">
                                                                <EnhancedWhiteboard
                                                                  videoOverlay={false}
                                                                  pages={pages}
                                                                  currentPageIndex={pageIndex}
                                                                  readOnly
                                                                />
                                                              </div>
                                                            </div>
                                                          )
                                                        })}
                                                      </div>
                                                    </div>
                                                  </DialogContent>
                                                </Dialog>
                                              )
                                            }

                                            return (
                                              <div className="flex h-full w-full flex-col">
                                                <EnhancedWhiteboard
                                                  videoOverlay={false}
                                                  pages={tutorBoardPages}
                                                  currentPageIndex={tutorBoardPageIndex}
                                                  onPagesChange={setTutorBoardPages}
                                                  onPageIndexChange={setTutorBoardPageIndex}
                                                  socket={insightsProps?.socket}
                                                  roomId={insightsProps?.sessionId ?? undefined}
                                                  userId={insightsProps?.tutorId ?? undefined}
                                                  // Tutor board shows only the tutor's own strokes (broadcast to
                                                  // students); students' boards are scoped separately.
                                                  filterByUserId={
                                                    insightsProps?.tutorId ?? undefined
                                                  }
                                                  userName={insightsProps?.tutorName || 'Tutor'}
                                                  userColor={stringToColor(
                                                    insightsProps?.tutorId || ''
                                                  )}
                                                />
                                              </div>
                                            )
                                          }

                                          if (mainTab === 'live' && tab.id === 'student-monitor') {
                                            if (
                                              !insightsProps?.socket ||
                                              !insightsProps?.sessionId
                                            ) {
                                              return (
                                                <div className="flex h-full w-full items-center justify-center rounded-2xl bg-white p-6 text-sm text-slate-500">
                                                  Monitor is unavailable without an active session.
                                                </div>
                                              )
                                            }
                                            return (
                                              <div className="relative h-full w-full">
                                                <div className="h-full w-full">
                                                  <MonitoringPanel
                                                    socket={insightsProps.socket}
                                                    sessionId={insightsProps.sessionId}
                                                    tutorId={insightsProps.tutorId}
                                                    students={insightsProps?.students || []}
                                                    liveTasks={insightsProps?.liveTasks || []}
                                                    selectedStudentIds={monitorSelectedStudents.map(
                                                      s => s.id
                                                    )}
                                                    onToggleWhiteboardSelection={(
                                                      studentId,
                                                      studentName
                                                    ) => {
                                                      toggleMonitorStudent(studentId, studentName)
                                                    }}
                                                    onOpenWhiteboards={(studentId, studentName) => {
                                                      addMonitorStudent(studentId, studentName)
                                                      setTestPciActiveTab('student1')
                                                    }}
                                                  />
                                                </div>
                                              </div>
                                            )
                                          }

                                          // In live mode only show items that have actually been
                                          // deployed to the current session.
                                          const deployedTaskIds = new Set(
                                            (insightsProps?.liveTasks ?? []).map(t => t.id)
                                          )
                                          const liveTask =
                                            mainTab === 'live' &&
                                            testPciSource === 'task' &&
                                            loadedTaskId &&
                                            deployedTaskIds.has(loadedTaskId)
                                              ? findTaskById(loadedTaskId)
                                              : null
                                          const liveAssessment =
                                            mainTab === 'live' &&
                                            testPciSource === 'assessment' &&
                                            loadedAssessmentId &&
                                            deployedTaskIds.has(loadedAssessmentId)
                                              ? findAssessmentById(loadedAssessmentId)
                                              : null

                                          // In the Classroom, honor the selected extension just
                                          // like the Build tab: an extension shows its OWN
                                          // document, not the parent task's. Falls back to the
                                          // task document when no extension is active.
                                          const liveTaskExtension =
                                            liveTask && taskBuilder.activeExtensionId
                                              ? liveTask.extensions?.find(
                                                  e => e.id === taskBuilder.activeExtensionId
                                                ) || null
                                              : null

                                          const doc =
                                            mainTab === 'live'
                                              ? testPciSource === 'task'
                                                ? liveTaskExtension
                                                  ? liveTaskExtension.sourceDocument
                                                  : liveTask?.sourceDocument
                                                : liveAssessment?.sourceDocument
                                              : testPciSource === 'task'
                                                ? currentTaskDocument
                                                : currentAssessmentDocument
                                          const versionId = testPciViewMode.startsWith('dmi_')
                                            ? testPciViewMode.replace('dmi_', '')
                                            : null
                                          const versions =
                                            mainTab === 'live'
                                              ? []
                                              : testPciSource === 'task'
                                                ? taskDmiVersions
                                                : [
                                                    {
                                                      id: 'dmi',
                                                      versionNumber: 1,
                                                      items: assessmentDmiItems,
                                                      createdAt: 0,
                                                      examBody: assessmentBuilder.dmiExamBody,
                                                      subject: assessmentBuilder.dmiSubject,
                                                    },
                                                  ]
                                          const version = versionId
                                            ? versions.find(v => v.id === versionId)
                                            : versions[0]
                                          const hasDoc = !!(
                                            doc?.fileUrl ||
                                            doc?.fileKey ||
                                            doc?.extractedText
                                          )
                                          const hasDmi = !!version

                                          // Test-tab task preview: render the exact student chat flow
                                          // (the document collapses into the chat on the first sample
                                          // answer) filling this panel — instead of a separate PDF +
                                          // chat, so the tutor previews what students actually see.
                                          // This branch runs first so text-only tasks with no document
                                          // still get a functional chat preview.
                                          if (mainTab === 'test-pci' && testPciSource === 'task') {
                                            const previewExt = taskBuilder.activeExtensionId
                                              ? taskBuilder.extensions.find(
                                                  e => e.id === taskBuilder.activeExtensionId
                                                )
                                              : null
                                            const previewKey = `${previewExt ? previewExt.id : 'base'}:${tab.id}`
                                            const extKey = previewExt ? previewExt.id : 'base'
                                            const isClassroomTab = tab.id === 'classroom'
                                            const studentTabName =
                                              tab.id === 'student1'
                                                ? 'Test Student 1'
                                                : tab.id === 'student2'
                                                  ? 'Test Student 2'
                                                  : 'Student'

                                            const isTextOnlyTaskWithoutDoc =
                                              !previewExt?.sourceDocument &&
                                              !currentTaskDocument &&
                                              (previewExt
                                                ? previewExt.content
                                                : taskBuilder.taskContent
                                              ).trim().length > 0
                                            const isPreparingTaskDoc =
                                              isTextOnlyTaskWithoutDoc &&
                                              (preparingTestPreview || isGeneratingTaskTextDoc)

                                            if (isPreparingTaskDoc) {
                                              return (
                                                <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-500">
                                                  <Loader2 className="h-5 w-5 animate-spin" />
                                                  <span className="text-sm">
                                                    Preparing task document…
                                                  </span>
                                                </div>
                                              )
                                            }

                                            return (
                                              <div className="h-full min-h-0 w-full">
                                                <TestTaskChat
                                                  taskId={loadedTaskId || undefined}
                                                  pci={taskBuilder.taskPci || ''}
                                                  pciSpec={taskBuilder.pciSpec}
                                                  questionText={
                                                    loadedTaskId
                                                      ? `${taskBuilder.title}\n\n${previewExt ? previewExt.content : taskBuilder.taskContent}`
                                                      : undefined
                                                  }
                                                  sourceDocument={
                                                    loadedTaskId
                                                      ? previewExt
                                                        ? previewExt.sourceDocument
                                                        : currentTaskDocument
                                                      : undefined
                                                  }
                                                  htmlContent={
                                                    previewExt
                                                      ? previewExt.content
                                                      : taskBuilder.taskContent
                                                  }
                                                  linkPreviews={taskBuilder.linkPreviews}
                                                  generatedFromText={
                                                    previewExt
                                                      ? previewExt.sourceDocument?.generatedFromText
                                                      : currentTaskDocument?.generatedFromText
                                                  }
                                                  audioTrack={
                                                    previewExt
                                                      ? previewExt.audioTrack
                                                      : taskBuilder.audioTrack
                                                  }
                                                  initialState={
                                                    isClassroomTab
                                                      ? undefined
                                                      : testTaskChatStore.current[previewKey]
                                                  }
                                                  incomingMessages={
                                                    isClassroomTab
                                                      ? classroomMessages[extKey]
                                                      : undefined
                                                  }
                                                  onPersist={s => {
                                                    if (!isClassroomTab) {
                                                      testTaskChatStore.current[previewKey] = s
                                                      try {
                                                        localStorage.setItem(
                                                          'tutor-test-chat-store-v1',
                                                          JSON.stringify(testTaskChatStore.current)
                                                        )
                                                      } catch {
                                                        // ignore
                                                      }
                                                    }
                                                  }}
                                                  onBroadcast={msg => {
                                                    if (isClassroomTab) {
                                                      // Tutor message from classroom → broadcast to all student tabs
                                                      const tutorMsg = { ...msg, name: 'Tutor' }
                                                      ;['student1', 'student2'].forEach(st => {
                                                        const sk = `${extKey}:${st}`
                                                        const existing =
                                                          testTaskChatStore.current[sk]
                                                        testTaskChatStore.current[sk] = {
                                                          messages: [
                                                            ...(existing?.messages ?? []),
                                                            tutorMsg,
                                                          ],
                                                          draft: existing?.draft ?? '',
                                                          completed: existing?.completed ?? false,
                                                        }
                                                      })
                                                      // Also append to classroom state so it appears in the classroom view
                                                      setClassroomMessages(prev => ({
                                                        ...prev,
                                                        [extKey]: [
                                                          ...(prev[extKey] ?? []),
                                                          tutorMsg,
                                                        ],
                                                      }))
                                                    } else {
                                                      // Only relay actual student messages to the classroom view.
                                                      // AI/tutor feedback generated for an individual student is
                                                      // not shown to the tutor, otherwise large classes would
                                                      // flood the classroom stream with per-student responses.
                                                      if (msg.role === 'student') {
                                                        const studentMsg = {
                                                          ...msg,
                                                          name: studentTabName,
                                                        }
                                                        setClassroomMessages(prev => ({
                                                          ...prev,
                                                          [extKey]: [
                                                            ...(prev[extKey] ?? []),
                                                            studentMsg,
                                                          ],
                                                        }))
                                                      }
                                                    }
                                                  }}
                                                  onReset={() => {
                                                    // Clear all test data for this extension
                                                    // 1. Clear classroom messages
                                                    setClassroomMessages(prev => {
                                                      const next = { ...prev }
                                                      delete next[extKey]
                                                      try {
                                                        localStorage.setItem(
                                                          'tutor-classroom-messages-v1',
                                                          JSON.stringify(next)
                                                        )
                                                      } catch {
                                                        // ignore
                                                      }
                                                      return next
                                                    })
                                                    // 2. Clear all student tab stores for this extension
                                                    ;['student1', 'student2'].forEach(st => {
                                                      const sk = `${extKey}:${st}`
                                                      delete testTaskChatStore.current[sk]
                                                    })
                                                    // 3. Clear classroom tab store
                                                    delete testTaskChatStore.current[
                                                      `${extKey}:classroom`
                                                    ]
                                                    // 4. Clear accumulated student answers used for SAI summaries
                                                    delete classroomStudentAnswers.current[extKey]
                                                    try {
                                                      localStorage.setItem(
                                                        'tutor-test-chat-store-v1',
                                                        JSON.stringify(testTaskChatStore.current)
                                                      )
                                                    } catch {
                                                      // ignore
                                                    }
                                                  }}
                                                  mode={
                                                    isClassroomTab ? 'classroom' : 'test-student'
                                                  }
                                                  accent={isClassroomTab ? 'orange' : 'violet'}
                                                  tutorAvatarUrl={tutorAvatarUrl}
                                                  studentAvatarUrl={
                                                    isClassroomTab
                                                      ? undefined
                                                      : (studentAvatarPool.current ?? [])[
                                                          tab.id === 'student1' ? 0 : 1
                                                        ]
                                                  }
                                                  onTutorNote={
                                                    isClassroomTab
                                                      ? note =>
                                                          appendClassroomAiMessage(note, 'SAI')
                                                      : undefined
                                                  }
                                                  onAddAnswer={
                                                    isClassroomTab
                                                      ? undefined
                                                      : answer =>
                                                          emitClassroomAiEvent('student-answer', {
                                                            answer,
                                                            extensionId: extKey,
                                                            studentName: studentTabName,
                                                          })
                                                  }
                                                  onAsk={
                                                    isClassroomTab
                                                      ? undefined
                                                      : question =>
                                                          emitClassroomAiEvent('student-ask', {
                                                            question,
                                                            extensionId: extKey,
                                                            studentName: studentTabName,
                                                          })
                                                  }
                                                  onComplete={
                                                    isClassroomTab
                                                      ? undefined
                                                      : answers =>
                                                          emitClassroomAiEvent('task-complete', {
                                                            answers,
                                                            extensionId: extKey,
                                                            studentName: studentTabName,
                                                          })
                                                  }
                                                />
                                              </div>
                                            )
                                          }

                                          // Assessment test-mode preview:
                                          // Test Student = live student classroom chat (document card + Q&A)
                                          // Assessment = full-width DMI answer form with Assessment Complete button
                                          // Editor (student2) = split document + DMI view below.
                                          if (
                                            mainTab === 'test-pci' &&
                                            testPciSource === 'assessment'
                                          ) {
                                            const assessmentChatKey =
                                              loadedAssessmentId || 'preview'
                                            const assessmentChatPreviewKey = `${assessmentChatKey}:classroom`
                                            if (tab.id === 'classroom') {
                                              return (
                                                <div className="h-full min-h-0 w-full">
                                                  <TestTaskChat
                                                    key={`${assessmentChatPreviewKey}-${assessmentChatVersion}`}
                                                    taskId={
                                                      loadedAssessmentId || 'assessment-preview'
                                                    }
                                                    mode="classroom"
                                                    accent="violet"
                                                    pci={assessmentBuilder.taskPci || ''}
                                                    pciSpec={assessmentBuilder.pciSpec}
                                                    questionText={
                                                      assessmentBuilder.title
                                                        ? `${assessmentBuilder.title}\n\n${assessmentBuilder.taskContent}`
                                                        : assessmentBuilder.taskContent
                                                    }
                                                    sourceDocument={currentAssessmentDocument}
                                                    htmlContent={assessmentBuilder.pages
                                                      .map(p => p.trim())
                                                      .filter(Boolean)
                                                      .join(
                                                        '<div class="my-6 border-t border-dashed border-border" aria-hidden="true"></div>'
                                                      )}
                                                    linkPreviews={assessmentBuilder.linkPreviews}
                                                    generatedFromText={
                                                      currentAssessmentDocument?.generatedFromText
                                                    }
                                                    incomingMessages={
                                                      classroomMessages[assessmentChatKey]
                                                    }
                                                    tutorAvatarUrl={tutorAvatarUrl}
                                                    onBroadcast={msg => {
                                                      const tutorMsg = { ...msg, name: 'Tutor' }
                                                      setClassroomMessages(prev => ({
                                                        ...prev,
                                                        [assessmentChatKey]: [
                                                          ...(prev[assessmentChatKey] ?? []),
                                                          tutorMsg,
                                                        ],
                                                      }))
                                                    }}
                                                    onTutorNote={note => {
                                                      setClassroomMessages(prev => ({
                                                        ...prev,
                                                        [assessmentChatKey]: [
                                                          ...(prev[assessmentChatKey] ?? []),
                                                          {
                                                            role: 'ai' as const,
                                                            name: 'SAI',
                                                            content: note,
                                                            timestamp: Date.now(),
                                                          },
                                                        ],
                                                      }))
                                                    }}
                                                    onReset={() =>
                                                      setClassroomMessages(prev => {
                                                        const next = { ...prev }
                                                        delete next[assessmentChatKey]
                                                        return next
                                                      })
                                                    }
                                                  />
                                                </div>
                                              )
                                            }

                                            if (tab.id === 'student1') {
                                              return (
                                                <div className="border-border flex h-full min-h-0 w-full flex-col overflow-hidden rounded-2xl border bg-white shadow-sm">
                                                  {renderAssessmentDmiForm({
                                                    showCompleteButton: true,
                                                    showResultBanner: false,
                                                    onComplete: handleAssessmentComplete,
                                                    result: null,
                                                  })}
                                                </div>
                                              )
                                            }

                                            // student2 (Editor) falls through to the split
                                            // document + DMI view below.
                                          }

                                          // Live classroom chat task: only show tasks that have
                                          // actually been deployed to this session. Never fall back
                                          // to a locally selected curriculum item.
                                          const activeLiveChatTask =
                                            insightsProps?.liveTasks?.find(
                                              t => t.id === loadedTaskId
                                            ) ?? null
                                          const liveChatTask = activeLiveChatTask
                                          if (
                                            mainTab === 'live' &&
                                            testPciSource === 'task' &&
                                            tab.id === 'classroom' &&
                                            liveChatTask &&
                                            liveChatTask.source === 'task' &&
                                            !(
                                              Array.isArray(liveChatTask.dmiItems) &&
                                              liveChatTask.dmiItems.length > 0
                                            )
                                          ) {
                                            const taskId = liveChatTask.id
                                            return (
                                              <div className="h-full min-h-0 w-full">
                                                <TestTaskChat
                                                  taskId={taskId}
                                                  mode="classroom"
                                                  accent="orange"
                                                  pci={liveChatTask.pci}
                                                  pciSpec={liveChatTask.pciSpec}
                                                  questionText={`${liveChatTask.title}\n\n${liveChatTask.content}`}
                                                  sourceDocument={liveChatTask.sourceDocument}
                                                  documentTitle={liveChatTask.title}
                                                  htmlContent={liveChatTask.htmlContent}
                                                  linkPreviews={liveChatTask.linkPreviews}
                                                  generatedFromText={liveChatTask.generatedFromText}
                                                  audioTrack={liveChatTask.audioTrack}
                                                  incomingMessages={liveClassroomMessages[taskId]}
                                                  tutorAvatarUrl={tutorAvatarUrl}
                                                  onBroadcast={msg => {
                                                    if (
                                                      !insightsProps?.socket ||
                                                      !insightsProps?.sessionId
                                                    )
                                                      return
                                                    insightsProps.socket.emit('task:chat_message', {
                                                      roomId: insightsProps.sessionId,
                                                      taskId,
                                                      role: 'tutor',
                                                      content: msg.content,
                                                      name: 'Tutor',
                                                      timestamp: Date.now(),
                                                    })
                                                  }}
                                                  onTutorNote={note =>
                                                    appendLiveClassroomAiMessage(
                                                      taskId,
                                                      note,
                                                      'SAI'
                                                    )
                                                  }
                                                  onReset={() =>
                                                    setLiveClassroomMessages(prev => ({
                                                      ...prev,
                                                      [taskId]: [],
                                                    }))
                                                  }
                                                />
                                              </div>
                                            )
                                          }

                                          // Nothing to render as a document or DMI — fall back to
                                          // plain text (e.g. assessments/live with no source doc).
                                          if (!hasDoc && !hasDmi) {
                                            return (
                                              <div className="flex h-full min-h-0 w-full flex-col">
                                                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                                                  <p className="text-muted-foreground whitespace-pre-wrap text-sm">
                                                    {testPciContent[tab.id] || ''}
                                                  </p>
                                                </div>
                                                {mainTab === 'live' &&
                                                  tab.id === 'classroom' &&
                                                  !!insightsProps?.socket &&
                                                  !!insightsProps?.sessionId &&
                                                  renderLiveClassroomChatInput()}
                                              </div>
                                            )
                                          }

                                          // Document-only: render directly without ResizablePanelGroup
                                          // so the PDF fills the entire tab area. For live assessments,
                                          // show the document as a chat-style card instead so the
                                          // tutor classroom mirrors the student chat layout.
                                          if (hasDoc && !hasDmi) {
                                            const isLiveAssessmentClassroom =
                                              mainTab === 'live' &&
                                              testPciSource === 'assessment' &&
                                              tab.id === 'classroom'
                                            return (
                                              <div className="relative min-h-0 w-full flex-1">
                                                {isLiveAssessmentClassroom ? (
                                                  (() => {
                                                    const assessmentId =
                                                      loadedAssessmentId ||
                                                      'live-assessment-preview'
                                                    return (
                                                      <div className="h-full min-h-0 w-full">
                                                        <TestTaskChat
                                                          taskId={assessmentId}
                                                          mode="classroom"
                                                          accent="orange"
                                                          pci={
                                                            typeof liveAssessment?.instructions ===
                                                            'string'
                                                              ? liveAssessment.instructions
                                                              : liveAssessment?.description || ''
                                                          }
                                                          pciSpec={liveAssessment?.pciSpec}
                                                          questionText={
                                                            liveAssessment?.title
                                                              ? `${liveAssessment.title}\n\n${liveAssessment.description || ''}`
                                                              : liveAssessment?.description || ''
                                                          }
                                                          sourceDocument={doc}
                                                          documentTitle={liveAssessment?.title}
                                                          htmlContent={
                                                            liveAssessment?.pages
                                                              ? liveAssessment.pages
                                                                  .map(p => p.trim())
                                                                  .filter(Boolean)
                                                                  .join(
                                                                    '<div class="my-6 border-t border-dashed border-border" aria-hidden="true"></div>'
                                                                  )
                                                              : undefined
                                                          }
                                                          linkPreviews={
                                                            liveAssessment?.linkPreviews
                                                          }
                                                          generatedFromText={doc?.generatedFromText}
                                                          incomingMessages={
                                                            liveClassroomMessages[assessmentId]
                                                          }
                                                          tutorAvatarUrl={tutorAvatarUrl}
                                                          onBroadcast={msg => {
                                                            if (
                                                              !insightsProps?.socket ||
                                                              !insightsProps?.sessionId
                                                            )
                                                              return
                                                            const tutorMsg = {
                                                              ...msg,
                                                              name: 'Tutor',
                                                            }
                                                            insightsProps.socket.emit(
                                                              'task:chat_message',
                                                              {
                                                                roomId: insightsProps.sessionId,
                                                                taskId: loadedAssessmentId,
                                                                role: 'tutor',
                                                                content: msg.content,
                                                                name: 'Tutor',
                                                                timestamp: Date.now(),
                                                              }
                                                            )
                                                            setLiveClassroomMessages(prev => ({
                                                              ...prev,
                                                              [assessmentId]: [
                                                                ...(prev[assessmentId] ?? []),
                                                                tutorMsg,
                                                              ],
                                                            }))
                                                          }}
                                                          onTutorNote={note =>
                                                            appendLiveClassroomAiMessage(
                                                              assessmentId,
                                                              note,
                                                              'SAI'
                                                            )
                                                          }
                                                          onReset={() =>
                                                            setLiveClassroomMessages(prev => {
                                                              const next = { ...prev }
                                                              delete next[assessmentId]
                                                              return next
                                                            })
                                                          }
                                                        />
                                                      </div>
                                                    )
                                                  })()
                                                ) : doc?.fileUrl || doc?.fileKey ? (
                                                  <PDFViewer
                                                    key={`${doc.fileUrl || doc.fileKey || 'doc'}-${pdfRestoreKey}`}
                                                    fileUrl={doc.fileUrl || ''}
                                                    fileKey={doc.fileKey}
                                                    className="absolute inset-0 h-full w-full"
                                                    fitToWidth
                                                    onRestore={handleRestoreDocument}
                                                  />
                                                ) : (
                                                  <p className="text-muted-foreground absolute inset-0 h-full w-full overflow-y-auto whitespace-pre-wrap p-2 text-sm">
                                                    {mainTab === 'live'
                                                      ? testPciSource === 'task'
                                                        ? liveTask?.description
                                                        : liveAssessment?.description
                                                      : doc?.extractedText}
                                                  </p>
                                                )}
                                              </div>
                                            )
                                          }

                                          // Document + DMI: use resizable panels side-by-side
                                          return (
                                            <div className="flex h-full min-h-0 w-full flex-col">
                                              <ResizablePanelGroup
                                                orientation="horizontal"
                                                className="min-h-0 flex-1"
                                              >
                                                <ResizablePanel
                                                  defaultSize={50}
                                                  minSize={20}
                                                  className="h-full"
                                                >
                                                  <div className="relative h-full w-full pr-1">
                                                    {doc?.fileUrl || doc?.fileKey ? (
                                                      <PDFViewer
                                                        key={`${doc.fileUrl || doc.fileKey || 'doc'}-${pdfRestoreKey}`}
                                                        fileUrl={doc.fileUrl || ''}
                                                        fileKey={doc.fileKey}
                                                        className="absolute inset-0 h-full w-full"
                                                        fitToWidth
                                                        onRestore={handleRestoreDocument}
                                                      />
                                                    ) : (
                                                      <p className="text-muted-foreground absolute inset-0 h-full w-full overflow-y-auto whitespace-pre-wrap p-2 text-sm">
                                                        {mainTab === 'live'
                                                          ? testPciSource === 'task'
                                                            ? liveTask?.description
                                                            : liveAssessment?.description
                                                          : doc?.extractedText}
                                                      </p>
                                                    )}
                                                  </div>
                                                </ResizablePanel>
                                                <ResizableHandle withHandle />
                                                <ResizablePanel
                                                  defaultSize={50}
                                                  minSize={20}
                                                  className="h-full"
                                                >
                                                  <div className="ml-1 h-full w-full overflow-y-auto bg-white p-4">
                                                    <div className="space-y-4">
                                                      {mainTab === 'test-pci' &&
                                                        testPciSource === 'assessment' &&
                                                        canEdit &&
                                                        (version?.items ?? []).length > 0 && (
                                                          <div className="flex items-center gap-2 text-xs">
                                                            <span className="text-slate-500">
                                                              Test with:
                                                            </span>
                                                            <select
                                                              value={testPciBasis}
                                                              aria-label="Marking basis to test against (debug — does not affect student grading)"
                                                              onChange={e =>
                                                                setTestPciBasis(
                                                                  e.target.value as
                                                                    | 'all'
                                                                    | 'pci'
                                                                    | 'rubric'
                                                                    | 'model'
                                                                )
                                                              }
                                                              title="Debug: isolate one marking basis to see its effect (test only — never affects student grading)"
                                                              className="text-foreground rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                                                            >
                                                              <option value="all">All bases</option>
                                                              <option value="pci">PCI only</option>
                                                              <option value="rubric">
                                                                Rubric only
                                                              </option>
                                                              <option value="model">
                                                                Model answer only
                                                              </option>
                                                            </select>
                                                          </div>
                                                        )}
                                                      {dmiDocumentKind[testPciSource] &&
                                                        canEdit && (
                                                          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                                                            <span>
                                                              Detected as{' '}
                                                              <span className="font-semibold">
                                                                {dmiDocumentKind[testPciSource] ===
                                                                'question_paper'
                                                                  ? 'a question paper'
                                                                  : 'study material'}
                                                              </span>
                                                              {dmiDocumentKind[testPciSource] ===
                                                              'question_paper'
                                                                ? ' — extracted the question numbers.'
                                                                : ' — authored questions from the content.'}
                                                            </span>
                                                            <button
                                                              type="button"
                                                              disabled={dmiGenerating}
                                                              onClick={() =>
                                                                handleGenerateDMI(
                                                                  testPciSource,
                                                                  undefined,
                                                                  dmiDocumentKind[testPciSource] ===
                                                                    'question_paper'
                                                                    ? 'study_material'
                                                                    : 'question_paper'
                                                                )
                                                              }
                                                              className="ml-auto rounded-md border border-amber-300 bg-white px-2 py-1 font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                                                            >
                                                              Not right? Regenerate as{' '}
                                                              {dmiDocumentKind[testPciSource] ===
                                                              'question_paper'
                                                                ? 'study material'
                                                                : 'a question paper'}
                                                            </button>
                                                          </div>
                                                        )}
                                                      {(version?.items ?? []).length === 0 && (
                                                        <p className="text-muted-foreground text-sm">
                                                          No questions in this DMI yet. Open{' '}
                                                          <span className="font-medium">
                                                            Edit marks &amp; answers
                                                          </span>{' '}
                                                          and generate the DMI — for study material
                                                          the AI will author questions from the
                                                          content.
                                                        </p>
                                                      )}
                                                      {(version?.items ?? []).map(item => (
                                                        <div
                                                          key={item.id}
                                                          className="bg-background rounded-lg border p-3"
                                                        >
                                                          <div className="flex items-start justify-between gap-2">
                                                            <p className="text-foreground text-sm font-medium">
                                                              <span className="mr-1 text-indigo-600">
                                                                Q
                                                                {item.questionLabel ??
                                                                  item.questionNumber}
                                                                :
                                                              </span>
                                                              {item.questionText}
                                                            </p>
                                                            <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                                                              {typeof item.marks === 'number' &&
                                                              item.marks > 0
                                                                ? item.marks
                                                                : 1}{' '}
                                                              {(typeof item.marks === 'number' &&
                                                              item.marks > 0
                                                                ? item.marks
                                                                : 1) === 1
                                                                ? 'mark'
                                                                : 'marks'}
                                                            </span>
                                                          </div>
                                                          <p className="text-muted-foreground mt-2 whitespace-pre-wrap text-sm">
                                                            <span className="font-medium">
                                                              Answer:
                                                            </span>{' '}
                                                            {item.answer}
                                                          </p>
                                                          {item.rubric && (
                                                            <p className="mt-1 whitespace-pre-wrap rounded bg-sky-50 px-2 py-1 text-xs text-sky-800">
                                                              <span className="font-semibold">
                                                                Marking:
                                                              </span>{' '}
                                                              {item.rubric}
                                                            </p>
                                                          )}
                                                          {mainTab === 'test-pci' &&
                                                            canEdit &&
                                                            (() => {
                                                              const ak = `${testPciActiveTab}:${item.id}`
                                                              const answer = (
                                                                testDmiAnswers[ak] || ''
                                                              ).trim()
                                                              const autoResult =
                                                                testDmiAutoResults[ak]
                                                              const llmResult = testDmiResults[ak]
                                                              return (
                                                                <div className="border-border mt-2 border-t pt-2">
                                                                  <textarea
                                                                    value={testDmiAnswers[ak] || ''}
                                                                    onChange={e =>
                                                                      setTestDmiAnswers(prev => ({
                                                                        ...prev,
                                                                        [ak]: e.target.value,
                                                                      }))
                                                                    }
                                                                    rows={2}
                                                                    placeholder="Type a test answer to grade against this question…"
                                                                    aria-label={`Test answer for question ${item.questionLabel ?? item.questionNumber}`}
                                                                    className="text-foreground w-full resize-none rounded-md border border-[#8B5CF6] px-2 py-1.5 text-sm placeholder:text-gray-500 focus:outline-none focus:ring-1 focus:ring-[#8B5CF6]"
                                                                  />
                                                                  <div className="mt-1 flex flex-wrap items-center gap-2">
                                                                    <button
                                                                      type="button"
                                                                      disabled={
                                                                        autoResult?.loading ||
                                                                        !answer
                                                                      }
                                                                      onClick={() =>
                                                                        autoGradeTestDmiItem(item)
                                                                      }
                                                                      aria-label={`Auto-grade test answer for question ${item.questionLabel ?? item.questionNumber}`}
                                                                      className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                                                                    >
                                                                      {autoResult?.loading
                                                                        ? 'Auto-grading…'
                                                                        : 'Auto-grade'}
                                                                    </button>
                                                                    {testPciSource ===
                                                                      'assessment' && (
                                                                      <button
                                                                        type="button"
                                                                        disabled={
                                                                          llmResult?.loading ||
                                                                          !answer
                                                                        }
                                                                        onClick={() =>
                                                                          gradeTestDmiItem(item)
                                                                        }
                                                                        aria-label={`Debug LLM grade test answer for question ${item.questionLabel ?? item.questionNumber}`}
                                                                        className="rounded-md bg-slate-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                                                                      >
                                                                        {llmResult?.loading
                                                                          ? 'Grading…'
                                                                          : 'Debug LLM grade'}
                                                                      </button>
                                                                    )}
                                                                    {autoResult &&
                                                                      !autoResult.loading &&
                                                                      autoResult.score !== null && (
                                                                        <span className="text-xs font-semibold text-emerald-700">
                                                                          Score: {autoResult.score}%
                                                                        </span>
                                                                      )}
                                                                  </div>
                                                                  {autoResult &&
                                                                    !autoResult.loading &&
                                                                    Array.isArray(
                                                                      autoResult.questionResults
                                                                    ) &&
                                                                    autoResult.questionResults
                                                                      .length > 0 && (
                                                                      <div className="mt-1 space-y-1">
                                                                        {autoResult.questionResults.map(
                                                                          r => (
                                                                            <div
                                                                              key={r.questionId}
                                                                              className="flex items-center gap-2 text-xs"
                                                                            >
                                                                              {r.correct ? (
                                                                                <span className="font-medium text-emerald-700">
                                                                                  Correct
                                                                                </span>
                                                                              ) : r.needsReview ? (
                                                                                <span className="font-medium text-amber-700">
                                                                                  Needs review
                                                                                </span>
                                                                              ) : (
                                                                                <span className="font-medium text-red-700">
                                                                                  Incorrect
                                                                                </span>
                                                                              )}
                                                                              {typeof r.pointsEarned ===
                                                                                'number' &&
                                                                                typeof r.pointsMax ===
                                                                                  'number' &&
                                                                                r.pointsMax > 0 && (
                                                                                  <span className="text-muted-foreground">
                                                                                    {r.pointsEarned}
                                                                                    /{r.pointsMax}
                                                                                  </span>
                                                                                )}
                                                                            </div>
                                                                          )
                                                                        )}
                                                                      </div>
                                                                    )}
                                                                  {llmResult &&
                                                                    !llmResult.loading &&
                                                                    typeof llmResult.score ===
                                                                      'number' && (
                                                                      <span className="mt-1 block text-xs font-semibold text-[#8B5CF6]">
                                                                        Debug LLM score:{' '}
                                                                        {llmResult.score}%
                                                                      </span>
                                                                    )}
                                                                  {llmResult &&
                                                                    !llmResult.loading &&
                                                                    llmResult.feedback && (
                                                                      <p className="mt-1 whitespace-pre-wrap rounded bg-[#F5F3FF] px-2 py-1 text-xs text-[#5B21B6]">
                                                                        {llmResult.feedback}
                                                                      </p>
                                                                    )}
                                                                </div>
                                                              )
                                                            })()}
                                                        </div>
                                                      ))}
                                                    </div>
                                                  </div>
                                                </ResizablePanel>
                                              </ResizablePanelGroup>
                                              {mainTab === 'live' &&
                                                tab.id === 'classroom' &&
                                                !!insightsProps?.socket &&
                                                !!insightsProps?.sessionId &&
                                                renderLiveClassroomChatInput()}
                                            </div>
                                          )
                                        })()}
                                      </PanelErrorBoundary>
                                      {/* Show AI scores if any */}
                                      {testPciScores[tab.id]?.length > 0 && (
                                        <div className="mt-3 border-t border-gray-400 pt-3">
                                          <p className="text-muted-foreground mb-2 text-xs font-medium">
                                            AI Feedback:
                                          </p>
                                          {testPciScores[tab.id].map((score, idx) => (
                                            <div
                                              key={idx}
                                              className="mb-1 rounded border border-gray-400 bg-white p-1"
                                            >
                                              <div className="flex items-center gap-2">
                                                <Badge
                                                  variant={
                                                    score.score >= 80
                                                      ? 'default'
                                                      : score.score >= 50
                                                        ? 'secondary'
                                                        : 'destructive'
                                                  }
                                                  className="text-[10px]"
                                                >
                                                  {score.score}%
                                                </Badge>
                                              </div>
                                              <p className="text-muted-foreground mt-1 text-xs">
                                                {score.feedback}
                                              </p>
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </TabsContent>
                              ))}
                            </Tabs>
                            {testPciActiveTab !== 'insights' &&
                              testPciActiveTab !== 'student-monitor' &&
                              testPciActiveTab !== 'classroom' &&
                              !(mainTab === 'live' && testPciActiveTab === 'student1') &&
                              // For a TASK in the Test tab's Classroom view, keep the tutor
                              // composer available. For Test Student views, the chat flow in the
                              // panel above handles input; the composer is hidden so it doesn't
                              // duplicate the student input. Assessments keep the helper message.
                              (mainTab === 'test-pci' &&
                              testPciSource === 'task' &&
                              testPciActiveTab !== 'classroom' ? (
                                <></>
                              ) : mainTab === 'test-pci' && testPciSource === 'assessment' ? (
                                // Assessment Classroom = document only, Assessment tab = student
                                // answer form with no composer, Editor = split DMI view where
                                // grading can be tested.
                                testPciActiveTab === 'student1' ? (
                                  <></>
                                ) : (
                                  <div className="text-muted-foreground mt-1 rounded-2xl border border-[#8B5CF6]/30 bg-[#F5F3FF]/40 px-4 py-3 text-xs">
                                    To test grading, type a sample answer under any question above
                                    and click{' '}
                                    <span className="font-medium text-[#8B5CF6]">Grade</span> — each
                                    answer is marked against that question&rsquo;s rubric, model
                                    answer, and the assessment PCI.
                                  </div>
                                )
                              ) : (
                                <div
                                  className={cn(
                                    'mt-1 w-full rounded-2xl border bg-white transition-all duration-300',
                                    mainTab === 'live' ? 'border-role-student' : 'border-[#8B5CF6]'
                                  )}
                                >
                                  <div className="relative flex w-full flex-col p-px">
                                    {/* Test controls: per-question selector (grade against
                                        ONE question's basis like production, or the whole
                                        scheme) + a badge of which marking basis is present,
                                        so the tutor knows what the grade will rest on. */}
                                    {(() => {
                                      const isTask = testPciSource === 'task'
                                      const activeExt =
                                        isTask && taskBuilder.activeExtensionId
                                          ? taskBuilder.extensions.find(
                                              e => e.id === taskBuilder.activeExtensionId
                                            )
                                          : null
                                      // The task PCI is shared with every extension.
                                      const pci = (
                                        isTask ? taskBuilder.taskPci : assessmentBuilder.taskPci
                                      ) as string | undefined
                                      const spec = isTask
                                        ? taskBuilder.pciSpec
                                        : assessmentBuilder.pciSpec
                                      const testDmi = isTask ? taskDmiItems : assessmentDmiItems
                                      const idOf = (d: DMIQuestion) =>
                                        String(d.id ?? d.questionNumber ?? '')
                                      const known = testDmi.some(d => idOf(d) === testPciQuestionId)
                                      const selected = known
                                        ? testDmi.find(d => idOf(d) === testPciQuestionId)
                                        : undefined

                                      const specKeys = [
                                        'evaluationLogic',
                                        'correctResponseBehavior',
                                        'incorrectResponseBehavior',
                                        'partialUnderstandingBehavior',
                                      ] as const
                                      const hasSpec =
                                        !!spec &&
                                        specKeys.some(
                                          k => typeof spec[k] === 'string' && spec[k]!.trim()
                                        )
                                      const hasPci = (pci?.trim().length ?? 0) > 0 || hasSpec
                                      const hasRubric = selected
                                        ? !!selected.rubric?.trim()
                                        : testDmi.some(d => d.rubric?.trim())
                                      const hasModel = selected
                                        ? !!selected.answer?.trim()
                                        : testDmi.some(d => d.answer?.trim())
                                      const anyBasis = hasPci || hasRubric || hasModel

                                      const Chip = ({
                                        ok,
                                        children,
                                      }: {
                                        ok: boolean
                                        children: React.ReactNode
                                      }) => (
                                        <span
                                          className={cn(
                                            'inline-flex items-center gap-0.5',
                                            ok ? 'text-emerald-700' : 'text-slate-300'
                                          )}
                                        >
                                          {ok ? '✓' : '✗'} {children}
                                        </span>
                                      )

                                      return (
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pt-2 text-xs">
                                          {testDmi.length > 0 && (
                                            <div className="flex items-center gap-1.5 text-slate-500">
                                              <span className="shrink-0">Grade as answer to:</span>
                                              <select
                                                value={known ? testPciQuestionId : ''}
                                                onChange={e => setTestPciQuestionId(e.target.value)}
                                                className="border-border text-foreground min-w-0 rounded-md border bg-white px-2 py-1 text-xs"
                                              >
                                                <option value="">
                                                  Whole scheme (all questions)
                                                </option>
                                                {testDmi.map((d, i) => {
                                                  const id = idOf(d)
                                                  if (!id) return null
                                                  return (
                                                    <option key={id} value={id}>
                                                      {d.questionLabel || `Question ${i + 1}`}
                                                    </option>
                                                  )
                                                })}
                                              </select>
                                            </div>
                                          )}
                                          <div className="flex items-center gap-2">
                                            <span className="text-slate-500">Basis:</span>
                                            <Chip ok={hasPci}>PCI</Chip>
                                            <Chip ok={hasRubric}>Rubric</Chip>
                                            <Chip ok={hasModel}>Model answer</Chip>
                                          </div>
                                          {anyBasis && (
                                            <div className="flex items-center gap-1">
                                              <span className="text-slate-500">Test with:</span>
                                              <select
                                                value={testPciBasis}
                                                aria-label="Marking basis to test against (debug — does not affect student grading)"
                                                onChange={e =>
                                                  setTestPciBasis(
                                                    e.target.value as
                                                      | 'all'
                                                      | 'pci'
                                                      | 'rubric'
                                                      | 'model'
                                                  )
                                                }
                                                title="Debug: isolate one marking basis to see its effect (test only — never affects student grading)"
                                                className="text-foreground rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs"
                                              >
                                                <option value="all">All bases</option>
                                                <option value="pci" disabled={!hasPci}>
                                                  PCI only
                                                </option>
                                                <option value="rubric" disabled={!hasRubric}>
                                                  Rubric only
                                                </option>
                                                <option value="model" disabled={!hasModel}>
                                                  Model answer only
                                                </option>
                                              </select>
                                            </div>
                                          )}
                                          {!anyBasis && (
                                            <span className="text-amber-700">
                                              Add a PCI, rubric, or model answer to grade.
                                            </span>
                                          )}
                                        </div>
                                      )
                                    })()}
                                    <div className="relative flex w-full items-end">
                                      <MentionTextarea
                                        mentionItems={mentionItems}
                                        className="min-h-[64px] w-full flex-1 resize-none border-0 bg-transparent px-4 py-2 pr-24 text-sm shadow-none focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                        maxRows={3}
                                        value={testPciInputs[testPciActiveTab] || ''}
                                        onChange={(e: any) =>
                                          setTestPciInputs(prev => ({
                                            ...prev,
                                            [testPciActiveTab]: e.target.value,
                                          }))
                                        }
                                        onKeyDown={(e: any) => {
                                          if (e.key === 'Enter' && !e.shiftKey) {
                                            const currentInput =
                                              testPciInputs[testPciActiveTab] || ''
                                            if (currentInput.trim() && !testPciLoading) {
                                              e.preventDefault()
                                              handleTestPciSubmit()
                                            }
                                          }
                                        }}
                                      />
                                      <div className="absolute bottom-1.5 right-2 flex items-center gap-1">
                                        {testPciActiveTab === 'classroom' &&
                                          liveDmiItems.length > 0 && (
                                            <Button
                                              variant="outline"
                                              size="sm"
                                              className="border-role-student text-role-student hover:bg-role-student-soft h-8 gap-1 rounded-lg px-2 text-xs shadow-sm"
                                              title="View the loaded DMI"
                                              onClick={() => setShowLiveDmiModal(true)}
                                            >
                                              <FileText className="h-3.5 w-3.5" />
                                              DMI ({liveDmiItems.length})
                                            </Button>
                                          )}
                                        <Button
                                          size="icon"
                                          className="h-8 w-8 rounded-lg bg-slate-400 shadow-sm hover:bg-slate-500 disabled:opacity-30"
                                          disabled={
                                            !(testPciInputs[testPciActiveTab] || '').trim() ||
                                            testPciLoading
                                          }
                                          onClick={handleTestPciSubmit}
                                          title="Send"
                                        >
                                          <Send className="h-4 w-4" />
                                        </Button>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ))}
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {mainTab === 'builder' && (
                  <div className="h-full w-full flex-1">
                    {/* COMBINED BUILDER: Task & Assessment Tabs */}
                    <Card
                      padding="none"
                      className={cn(
                        'bg-card flex h-full w-full flex-shrink-0 flex-col overflow-hidden rounded-[20px] border-0 shadow-[0_18px_45px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.06)]'
                      )}
                    >
                      <div
                        className={cn(
                          'sticky top-0 z-10 flex h-9 shrink-0 items-center justify-center rounded-t-[20px] px-4 text-sm font-semibold text-white transition-colors duration-300',
                          mainBuilderTab === 'assessment'
                            ? 'bg-gradient-to-br from-[#EC4899] to-[#DB2777]'
                            : 'from-role-tutor to-role-tutor-strong bg-gradient-to-br'
                        )}
                      >
                        <div className="flex items-center gap-2">
                          <Wrench className="h-4 w-4" />
                          Edit
                        </div>
                      </div>
                      <CardContent className="flex h-full flex-col overflow-hidden px-4 pb-4 pt-4">
                        <div className="flex h-full w-full flex-col">
                          {/* Centered task/assessment name sub-header */}
                          <div className="border-border mb-4 flex w-full flex-col items-center justify-center border-b pb-3">
                            <div className="text-foreground flex max-w-full items-center justify-center gap-2 text-sm font-semibold">
                              <span className="shrink-0 text-slate-500">
                                {mainBuilderTab === 'task' ? 'Task Name:' : 'Assessment Name:'}
                              </span>
                              <input
                                className="focus-visible:border-primary-300 min-w-0 max-w-[260px] truncate bg-transparent text-center outline-none placeholder:text-gray-500 focus-visible:border-b"
                                placeholder={
                                  mainBuilderTab === 'task'
                                    ? 'Select or name a Task'
                                    : 'Select or name an Assessment'
                                }
                                readOnly={!canEdit}
                                value={
                                  mainBuilderTab === 'task'
                                    ? taskBuilder.activeExtensionId
                                      ? taskBuilder.extensions.find(
                                          x => x.id === taskBuilder.activeExtensionId
                                        )?.name || ''
                                      : taskBuilder.title || ''
                                    : assessmentBuilder.title || ''
                                }
                                onChange={e => {
                                  const sanitized = e.target.value
                                    .replace(/[@;'"]/g, '')
                                    .substring(0, 25)
                                  if (mainBuilderTab === 'task') {
                                    setTaskBuilder(prev => {
                                      if (prev.activeExtensionId) {
                                        return {
                                          ...prev,
                                          extensions: prev.extensions.map(x =>
                                            x.id === prev.activeExtensionId
                                              ? { ...x, name: sanitized }
                                              : x
                                          ),
                                        }
                                      }
                                      return { ...prev, title: sanitized }
                                    })
                                  } else {
                                    setAssessmentBuilder(prev => ({
                                      ...prev,
                                      title: sanitized,
                                    }))
                                  }
                                }}
                              />
                            </div>
                          </div>

                          {/* Content area */}
                          <div className="relative min-h-0 flex-1 rounded-none border-0 bg-transparent p-0 shadow-none">
                            {mainBuilderTab === 'task' && (
                              <div className="flex h-full flex-col space-y-px overflow-hidden">
                                <div className="flex min-h-0 flex-1 gap-px overflow-hidden">
                                  {/* Main content with tabs */}
                                  <div className="flex flex-1 flex-col overflow-hidden">
                                    <Tabs
                                      value={taskBuilderActiveTab}
                                      onValueChange={v => {
                                        setTaskBuilderActiveTab(v as 'content' | 'pci')
                                      }}
                                      className="flex h-full w-full flex-col"
                                    >
                                      <TabsList className="mb-px grid h-[46px] w-full grid-cols-2 gap-2 rounded-xl bg-transparent p-0 shadow-none">
                                        <TabsTrigger
                                          value="content"
                                          className="border-border data-[state=active]:text-primary-500 data-[state=inactive]:hover:bg-background w-full rounded-xl border text-sm font-medium text-slate-500 transition-all data-[state=active]:border-[#CFE0FF] data-[state=active]:bg-[#EEF4FF] data-[state=inactive]:bg-white data-[state=active]:font-medium"
                                        >
                                          <LayoutPanelTop className="mr-2 h-4 w-4 shrink-0" />
                                          Slide
                                        </TabsTrigger>
                                        <TabsTrigger
                                          value="pci"
                                          className="border-border data-[state=active]:text-primary-500 data-[state=inactive]:hover:bg-background w-full rounded-xl border text-sm font-medium text-slate-500 transition-all data-[state=active]:border-[#CFE0FF] data-[state=active]:bg-[#EEF4FF] data-[state=inactive]:bg-white data-[state=active]:font-medium"
                                        >
                                          <Brain className="mr-2 h-4 w-4 shrink-0" />
                                          PCI
                                        </TabsTrigger>
                                      </TabsList>
                                      <TabsContent
                                        value="content"
                                        forceMount
                                        className="mt-3 flex h-full min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:pointer-events-none data-[state=inactive]:absolute data-[state=active]:relative data-[state=inactive]:inset-0 data-[state=active]:z-10 data-[state=inactive]:z-0 data-[state=active]:opacity-100 data-[state=inactive]:opacity-0"
                                      >
                                        <div className="mb-2 flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-2">
                                            <TaskSlideTextToolbar
                                              editorRef={taskSlideEditorRef}
                                              fontFamily={slideFontFamily}
                                              fontSize={slideFontSize}
                                              color={slideTextColor}
                                              onFontFamilyChange={setSlideFontFamily}
                                              onFontSizeChange={setSlideFontSize}
                                              onColorChange={setSlideTextColor}
                                            />
                                            {(() => {
                                              const activeAudioTrack = taskBuilder.activeExtensionId
                                                ? taskBuilder.extensions.find(
                                                    e => e.id === taskBuilder.activeExtensionId
                                                  )?.audioTrack
                                                : taskBuilder.audioTrack
                                              const documentLoaded = hasUploadedTaskDocument
                                              return (
                                                <>
                                                  <input
                                                    ref={taskAudioInputRef}
                                                    type="file"
                                                    accept="audio/*"
                                                    className="hidden"
                                                    onChange={e => {
                                                      handleTaskAudioUpload(e.target.files)
                                                      if (taskAudioInputRef.current) {
                                                        taskAudioInputRef.current.value = ''
                                                      }
                                                    }}
                                                  />
                                                  {activeAudioTrack ? (
                                                    <div className="border-border/60 inline-flex h-11 items-center gap-2 rounded-xl border bg-white/90 px-3 shadow-lg backdrop-blur-md">
                                                      <Headphones className="h-4 w-4 shrink-0 text-slate-500" />
                                                      <span className="text-foreground max-w-[140px] truncate text-xs font-medium">
                                                        {activeAudioTrack.fileName}
                                                      </span>
                                                      {canEdit && (
                                                        <button
                                                          type="button"
                                                          disabled={!canEdit}
                                                          onClick={handleRemoveTaskAudio}
                                                          className="hover:bg-muted ml-1 flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:text-red-600 disabled:opacity-50"
                                                          aria-label="Remove audio track"
                                                        >
                                                          <X className="h-3 w-3" />
                                                        </button>
                                                      )}
                                                    </div>
                                                  ) : (
                                                    <button
                                                      type="button"
                                                      disabled={!canEdit || documentLoaded}
                                                      title={
                                                        documentLoaded
                                                          ? 'Audio cannot be added to slides with a loaded document'
                                                          : 'Upload an audio track for this slide'
                                                      }
                                                      onClick={() =>
                                                        taskAudioInputRef.current?.click()
                                                      }
                                                      className="border-border/60 text-foreground inline-flex h-11 items-center gap-1.5 rounded-xl border bg-white/90 px-3 text-xs font-medium shadow-lg backdrop-blur-md hover:bg-white disabled:opacity-50"
                                                    >
                                                      <Headphones className="h-4 w-4" />
                                                      Upload audio
                                                    </button>
                                                  )}
                                                </>
                                              )
                                            })()}
                                          </div>
                                          <div className="flex items-center gap-2">
                                            <TimerInput
                                              value={taskBuilder.timeLimit}
                                              onChange={value =>
                                                setTaskBuilder(prev => ({
                                                  ...prev,
                                                  timeLimit: value,
                                                }))
                                              }
                                              disabled={!canEdit}
                                            />
                                            {taskBuilder.pciSpec?.timeLimit && (
                                              <button
                                                type="button"
                                                disabled={!canEdit}
                                                onClick={() =>
                                                  setTaskBuilder(prev => ({
                                                    ...prev,
                                                    timeLimit: prev.pciSpec?.timeLimit || '',
                                                  }))
                                                }
                                                className="text-primary-500 hover:text-primary-600 text-[11px] font-medium disabled:opacity-50"
                                              >
                                                Use PCI value
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        <div
                                          className="border-primary-200 relative flex min-h-0 flex-1 overflow-hidden rounded-2xl border bg-white shadow-sm"
                                          onDragOver={e => e.preventDefault()}
                                          onDrop={(e: any) => {
                                            if (!canEdit) return
                                            handleDragFiles(
                                              e,
                                              text => {
                                                const activeExt = taskBuilder.activeExtensionId
                                                const currentContent = activeExt
                                                  ? taskBuilder.extensions.find(
                                                      ext => ext.id === activeExt
                                                    )?.content || ''
                                                  : taskBuilder.taskContent
                                                const combined =
                                                  currentContent +
                                                  (currentContent ? '\n\n' : '') +
                                                  text
                                                if (isTaskSlideOverflowing(combined)) {
                                                  toast.error(
                                                    'Dropped text would exceed the slide area'
                                                  )
                                                  return
                                                }
                                                setTaskBuilder(prev => {
                                                  if (prev.activeExtensionId) {
                                                    return {
                                                      ...prev,
                                                      extensions: prev.extensions.map(ext =>
                                                        ext.id === prev.activeExtensionId
                                                          ? { ...ext, content: combined }
                                                          : ext
                                                      ),
                                                    }
                                                  }
                                                  return { ...prev, taskContent: combined }
                                                })
                                              },
                                              'task'
                                            )
                                          }}
                                        >
                                          {!hasUploadedTaskDocument ? (
                                            // Text-only task: locked 1100 x 620 slide canvas.
                                            // No PDF preview here; the snapshot is generated only when entering Test/Live.
                                            (() => {
                                              const activeAudioTrack = taskBuilder.activeExtensionId
                                                ? taskBuilder.extensions.find(
                                                    e => e.id === taskBuilder.activeExtensionId
                                                  )?.audioTrack
                                                : taskBuilder.audioTrack
                                              return (
                                                <ScaledSlideCanvas canvasClassName="flex flex-col">
                                                  <div
                                                    className={cn(
                                                      'relative overflow-auto',
                                                      activeAudioTrack ? 'h-1/2' : 'h-full'
                                                    )}
                                                  >
                                                    <TaskSlideTextEditor
                                                      ref={taskSlideEditorRef}
                                                      html={
                                                        taskBuilder.activeExtensionId
                                                          ? taskBuilder.extensions.find(
                                                              e =>
                                                                e.id ===
                                                                taskBuilder.activeExtensionId
                                                            )?.content || ''
                                                          : taskBuilder.taskContent
                                                      }
                                                      onHtmlChange={(newContent: string) => {
                                                        if (
                                                          !loadedTaskId &&
                                                          !taskBuilder.activeExtensionId
                                                        ) {
                                                          autoCreateTask()
                                                        }
                                                        if (taskBuilder.activeExtensionId) {
                                                          setTaskBuilder(prev => ({
                                                            ...prev,
                                                            extensions: prev.extensions.map(ext =>
                                                              ext.id === prev.activeExtensionId
                                                                ? {
                                                                    ...ext,
                                                                    content: newContent,
                                                                  }
                                                                : ext
                                                            ),
                                                          }))
                                                        } else {
                                                          setTaskBuilder(prev => ({
                                                            ...prev,
                                                            taskContent: newContent,
                                                          }))
                                                        }
                                                      }}
                                                      readOnly={!canEdit}
                                                      placeholder="Type the task content here — or load a document above to work from it."
                                                      className="h-full w-full"
                                                    />
                                                    {taskBuilder.linkPreviews.map(preview => (
                                                      <LinkPreviewCard
                                                        key={preview.id}
                                                        item={preview}
                                                        containerWidth={1100}
                                                        containerHeight={620}
                                                        onChange={updates =>
                                                          setTaskBuilder(prev => ({
                                                            ...prev,
                                                            linkPreviews: prev.linkPreviews.map(
                                                              p =>
                                                                p.id === preview.id
                                                                  ? { ...p, ...updates }
                                                                  : p
                                                            ),
                                                          }))
                                                        }
                                                        onRemove={() => {
                                                          setTaskBuilder(prev => {
                                                            const activeHtml =
                                                              prev.activeExtensionId
                                                                ? prev.extensions.find(
                                                                    e =>
                                                                      e.id ===
                                                                      prev.activeExtensionId
                                                                  )?.content || ''
                                                                : prev.taskContent
                                                            const cleanedHtml =
                                                              removeStandaloneUrlsFromHtml(
                                                                activeHtml,
                                                                [preview.url]
                                                              )
                                                            const next = {
                                                              ...prev,
                                                              linkPreviews:
                                                                prev.linkPreviews.filter(
                                                                  p => p.id !== preview.id
                                                                ),
                                                            }
                                                            if (prev.activeExtensionId) {
                                                              next.extensions = prev.extensions.map(
                                                                e =>
                                                                  e.id === prev.activeExtensionId
                                                                    ? {
                                                                        ...e,
                                                                        content: cleanedHtml,
                                                                      }
                                                                    : e
                                                              )
                                                            } else {
                                                              next.taskContent = cleanedHtml
                                                            }
                                                            return next
                                                          })
                                                        }}
                                                      />
                                                    ))}
                                                  </div>
                                                  {activeAudioTrack && (
                                                    <div className="border-border bg-background flex h-1/2 flex-col justify-center border-t p-4">
                                                      <AudioPlayer
                                                        track={activeAudioTrack}
                                                        className="w-full"
                                                      />
                                                    </div>
                                                  )}
                                                </ScaledSlideCanvas>
                                              )
                                            })()
                                          ) : (
                                            <div className="flex h-full w-full flex-row">
                                              {taskTextVisible && (
                                                <div
                                                  className={cn(
                                                    'relative flex h-full flex-col bg-[#FBFCFD]',
                                                    taskPdfVisible ? 'w-1/2 border-r' : 'w-full'
                                                  )}
                                                >
                                                  <AutoTextarea
                                                    className="text-foreground h-full min-h-0 w-full flex-1 resize-none overflow-y-auto border-0 bg-transparent p-4 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                                    style={{
                                                      fontSize: `${extractedTextFontSize}px`,
                                                    }}
                                                    disableAutoResize
                                                    readOnly={!canEdit}
                                                    placeholder="Type the task content here — or load a document above to work from it."
                                                    onDrop={(e: any) =>
                                                      handleDragFiles(
                                                        e,
                                                        text => {
                                                          setTaskBuilder(prev => {
                                                            if (prev.activeExtensionId) {
                                                              const ext = prev.extensions.find(
                                                                x => x.id === prev.activeExtensionId
                                                              )
                                                              const combined = ext
                                                                ? ext.content +
                                                                  (ext.content ? '\n\n' : '') +
                                                                  text
                                                                : text
                                                              return {
                                                                ...prev,
                                                                extensions: prev.extensions.map(
                                                                  x =>
                                                                    x.id === prev.activeExtensionId
                                                                      ? { ...x, content: combined }
                                                                      : x
                                                                ),
                                                              }
                                                            } else {
                                                              return {
                                                                ...prev,
                                                                taskContent:
                                                                  prev.taskContent +
                                                                  (prev.taskContent ? '\n\n' : '') +
                                                                  text,
                                                              }
                                                            }
                                                          })
                                                        },
                                                        'task'
                                                      )
                                                    }
                                                    value={
                                                      taskBuilder.activeExtensionId
                                                        ? taskBuilder.extensions.find(
                                                            e =>
                                                              e.id === taskBuilder.activeExtensionId
                                                          )?.content || ''
                                                        : taskBuilder.taskContent
                                                    }
                                                    onChange={(e: any) => {
                                                      const newContent = e.target.value
                                                      if (
                                                        !loadedTaskId &&
                                                        !taskBuilder.activeExtensionId
                                                      ) {
                                                        autoCreateTask()
                                                      }
                                                      if (taskBuilder.activeExtensionId) {
                                                        setTaskBuilder(prev => {
                                                          return {
                                                            ...prev,
                                                            extensions: prev.extensions.map(ext =>
                                                              ext.id === prev.activeExtensionId
                                                                ? { ...ext, content: newContent }
                                                                : ext
                                                            ),
                                                          }
                                                        })
                                                      } else {
                                                        setTaskBuilder(prev => ({
                                                          ...prev,
                                                          taskContent: newContent,
                                                        }))
                                                      }
                                                    }}
                                                  />
                                                  {/* Floating font size control */}
                                                  <div
                                                    className="absolute bottom-6 right-6 z-20 flex origin-bottom-right scale-150 items-center gap-1 rounded-md px-2 py-1 text-white"
                                                    style={{
                                                      background: 'rgba(40,40,40,0.78)',
                                                      backdropFilter: 'blur(8px)',
                                                    }}
                                                  >
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setExtractedTextFontSize(
                                                          Math.max(10, extractedTextFontSize - 2)
                                                        )
                                                      }
                                                      className="cursor-pointer px-1 py-0.5 text-xs opacity-80 hover:opacity-100"
                                                    >
                                                      -
                                                    </button>
                                                    <span className="min-w-[1.5rem] text-center text-[11px] font-medium">
                                                      {extractedTextFontSize}px
                                                    </span>
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setExtractedTextFontSize(
                                                          Math.min(32, extractedTextFontSize + 2)
                                                        )
                                                      }
                                                      className="cursor-pointer px-1 py-0.5 text-xs opacity-80 hover:opacity-100"
                                                    >
                                                      +
                                                    </button>
                                                  </div>
                                                </div>
                                              )}

                                              {/* Right Panel (Preview) */}
                                              {taskPdfVisible && (
                                                <div
                                                  className={cn(
                                                    'relative flex h-full flex-col bg-[#FBFCFD]',
                                                    taskTextVisible ? 'w-1/2' : 'w-full'
                                                  )}
                                                >
                                                  <div className="relative min-h-0 flex-1 overflow-hidden">
                                                    {currentTaskDocument?.mimeType ===
                                                      'application/pdf' ||
                                                    (currentTaskDocument?.fileKey &&
                                                      (!currentTaskDocument?.mimeType ||
                                                        currentTaskDocument?.mimeType ===
                                                          'application/pdf')) ? (
                                                      <PDFViewer
                                                        key={`${
                                                          currentTaskDocument.fileUrl ||
                                                          currentTaskDocument.fileKey ||
                                                          'task-doc'
                                                        }-${pdfRestoreKey}`}
                                                        fileUrl={currentTaskDocument.fileUrl || ''}
                                                        fileKey={currentTaskDocument.fileKey}
                                                        className="absolute inset-0 h-full w-full"
                                                        fitToScreen
                                                        onHidePreview={() => {
                                                          if (!taskTextVisible)
                                                            setTaskTextVisible(true)
                                                          setTaskPdfVisible(false)
                                                        }}
                                                        onRestore={handleRestoreDocument}
                                                      />
                                                    ) : currentTaskDocument &&
                                                      currentTaskDocument.mimeType !==
                                                        'application/pdf' &&
                                                      currentTaskDocument.mimeType?.startsWith(
                                                        'image/'
                                                      ) ? (
                                                      <div className="absolute inset-0 flex items-center justify-center bg-white p-4">
                                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                                        <img
                                                          src={
                                                            currentTaskDocument.fileKey
                                                              ? `/api/proxy-file?key=${encodeURIComponent(currentTaskDocument.fileKey)}`
                                                              : currentTaskDocument.fileUrl
                                                          }
                                                          alt={currentTaskDocument.fileName}
                                                          className="max-h-full max-w-full object-contain"
                                                        />
                                                      </div>
                                                    ) : currentTaskDocument &&
                                                      currentTaskDocument.mimeType !==
                                                        'application/pdf' &&
                                                      !currentTaskDocument.mimeType?.startsWith(
                                                        'image/'
                                                      ) ? (
                                                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-white p-6">
                                                        <FileText className="text-primary-500 mb-4 h-16 w-16" />
                                                        <a
                                                          href={
                                                            currentTaskDocument.fileKey
                                                              ? `/api/proxy-file?key=${encodeURIComponent(currentTaskDocument.fileKey)}`
                                                              : currentTaskDocument.fileUrl
                                                          }
                                                          target="_blank"
                                                          rel="noreferrer"
                                                          className="text-primary-500 text-center text-sm font-medium hover:underline"
                                                        >
                                                          Open {currentTaskDocument.fileName} in new
                                                          tab
                                                        </a>
                                                      </div>
                                                    ) : (
                                                      <div className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center">
                                                        <FileText className="mb-4 h-16 w-16 text-gray-300" />
                                                        <p className="text-lg font-medium text-gray-500">
                                                          No document selected
                                                        </p>
                                                      </div>
                                                    )}
                                                  </div>
                                                </div>
                                              )}
                                            </div>
                                          )}
                                        </div>
                                        {/* Uploaded Files List - only show for task (not extensions) */}
                                        {/* Upload button - only for task (not extensions) */}
                                        {/* Assets Folder added to Slide Tab removed from here */}
                                      </TabsContent>
                                      <TabsContent
                                        value="pci"
                                        forceMount
                                        className="mt-0.5 flex h-full min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                                      >
                                        <div
                                          data-pci-container="task"
                                          className="border-primary-200 relative flex h-full min-h-0 flex-col rounded-2xl border bg-white p-4 shadow-sm"
                                        >
                                          <div
                                            ref={taskPciScrollRef}
                                            className="min-h-0 flex-1 space-y-4 overflow-y-auto p-1"
                                          >
                                            <div className="flex items-center gap-2">
                                              <span className="text-foreground text-xs font-semibold">
                                                PCI assistant
                                              </span>
                                              <PciStatusBadge
                                                value={activeTaskPci}
                                                history={taskBuilder.pciHistory}
                                                thread={activeTaskThread}
                                              />
                                            </div>
                                            {activeTaskPciMessages.length === 0 && (
                                              <p className="text-muted-foreground text-xs">
                                                Start a PCI chat to build instructions with the
                                                assistant.
                                              </p>
                                            )}
                                            {activeTaskPciMessages.map((msg, idx) => (
                                              <div
                                                key={idx}
                                                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                                              >
                                                <div
                                                  className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                                                    msg.role === 'user'
                                                      ? 'bg-primary-50 text-foreground'
                                                      : 'bg-muted text-foreground'
                                                  }`}
                                                >
                                                  <div className="whitespace-pre-wrap">
                                                    {msg.content}
                                                  </div>
                                                </div>
                                              </div>
                                            ))}
                                            {taskPciLoading && (
                                              <div className="flex justify-start">
                                                <div className="bg-muted flex items-center gap-px rounded-lg px-px py-px text-sm">
                                                  <Loader2 className="h-4 w-4 animate-spin" />
                                                  <span className="text-muted-foreground text-xs">
                                                    Thinking...
                                                  </span>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                          <div className="mt-auto p-0">
                                            {taskPciDraft && (
                                              <div className="mb-2 flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                                                <span>
                                                  Policy ready — click Apply to save it as your
                                                  marking policy.
                                                </span>
                                                <Button
                                                  size="sm"
                                                  className="h-7 bg-emerald-700 text-white hover:bg-emerald-800"
                                                  onClick={applyTaskPciDraft}
                                                >
                                                  Apply to PCI
                                                </Button>
                                              </div>
                                            )}
                                            {taskPciErrorHint && (
                                              <div className="mb-px rounded-md border border-rose-200 bg-rose-50 px-px py-px text-xs text-rose-700">
                                                PCI assistant error: {taskPciErrorHint}
                                              </div>
                                            )}
                                            <GuardrailWarningsBanner
                                              warnings={taskPciGuardrailWarnings}
                                            />
                                            <div
                                              data-pci-anchor="chat-input"
                                              className="border-primary-300 mt-2 w-full rounded-2xl border bg-white/90 backdrop-blur-md transition-all duration-300"
                                            >
                                              <div className="relative flex w-full flex-col p-px">
                                                <div className="flex w-full flex-col">
                                                  <MentionTextarea
                                                    mentionItems={mentionItems}
                                                    className="min-h-[100px] w-full flex-1 border-0 bg-transparent px-4 py-4 text-sm shadow-none focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                                    value={activeTaskPciInput}
                                                    readOnly={!canEdit}
                                                    onChange={(e: any) => {
                                                      setPciInput(
                                                        taskBuilder.activeExtensionId
                                                          ? {
                                                              kind: 'taskExtension',
                                                              id: taskBuilder.activeExtensionId,
                                                            }
                                                          : { kind: 'task' },
                                                        e.target.value
                                                      )
                                                    }}
                                                    onKeyDown={(e: any) => {
                                                      if (e.key === 'Enter' && !e.shiftKey) {
                                                        e.preventDefault()
                                                        handlePciSend('task')
                                                      }
                                                    }}
                                                  />
                                                  <div className="flex w-full items-center justify-end gap-2 px-2 pb-2">
                                                    <Button
                                                      type="button"
                                                      variant="default"
                                                      size="icon"
                                                      className="h-8 w-8 shrink-0 rounded-full"
                                                      disabled={
                                                        taskPciLoading || !activeTaskPciInput.trim()
                                                      }
                                                      data-pci-anchor="send"
                                                      onClick={() => handlePciSend('task')}
                                                      aria-label="Send"
                                                    >
                                                      {taskPciLoading ? (
                                                        <Loader2 className="h-4 w-4 animate-spin" />
                                                      ) : (
                                                        <Send className="h-4 w-4" />
                                                      )}
                                                    </Button>
                                                  </div>
                                                </div>
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                      </TabsContent>
                                    </Tabs>
                                  </div>
                                </div>
                              </div>
                            )}

                            {mainBuilderTab === 'assessment' && (
                              <div className="flex h-full flex-col space-y-px overflow-hidden">
                                <div className="flex min-h-0 flex-1 gap-px overflow-hidden">
                                  {/* Main content with tabs */}
                                  <div className="flex flex-1 flex-col overflow-hidden">
                                    <Tabs
                                      value={assessmentBuilderActiveTab}
                                      onValueChange={v => {
                                        setAssessmentBuilderActiveTab(v as 'content' | 'pci')
                                      }}
                                      className="flex h-full w-full flex-col"
                                    >
                                      <TabsList className="mb-px grid h-[46px] w-full grid-cols-2 gap-2 rounded-xl bg-transparent p-0 shadow-none">
                                        <TabsTrigger
                                          value="content"
                                          className="border-border data-[state=inactive]:hover:bg-background w-full rounded-xl border text-sm font-medium text-slate-500 transition-all data-[state=active]:border-[#FBCFE8] data-[state=active]:bg-[#FDF2F8] data-[state=inactive]:bg-white data-[state=active]:font-medium data-[state=active]:text-[#EC4899]"
                                        >
                                          <LayoutPanelTop className="mr-2 h-4 w-4 shrink-0" />
                                          Assessment
                                        </TabsTrigger>
                                        <TabsTrigger
                                          value="pci"
                                          className="border-border data-[state=inactive]:hover:bg-background w-full rounded-xl border text-sm font-medium text-slate-500 transition-all data-[state=active]:border-[#FBCFE8] data-[state=active]:bg-[#FDF2F8] data-[state=inactive]:bg-white data-[state=active]:font-medium data-[state=active]:text-[#EC4899]"
                                        >
                                          <Brain className="mr-2 h-4 w-4 shrink-0" />
                                          PCI
                                        </TabsTrigger>
                                      </TabsList>
                                      <TabsContent
                                        value="content"
                                        forceMount
                                        className="mt-3 flex h-full min-h-0 flex-1 flex-col overflow-hidden data-[state=inactive]:pointer-events-none data-[state=inactive]:absolute data-[state=active]:relative data-[state=inactive]:inset-0 data-[state=active]:z-10 data-[state=inactive]:z-0 data-[state=active]:opacity-100 data-[state=inactive]:opacity-0"
                                      >
                                        <div className="mb-2 flex items-center justify-end gap-2">
                                          <TaskSlideTextToolbar
                                            editorRef={assessmentSlideEditorRef}
                                            fontFamily={slideFontFamily}
                                            fontSize={slideFontSize}
                                            color={slideTextColor}
                                            onFontFamilyChange={setSlideFontFamily}
                                            onFontSizeChange={setSlideFontSize}
                                            onColorChange={setSlideTextColor}
                                          />
                                          <TimerInput
                                            value={assessmentBuilder.timeLimit}
                                            onChange={value =>
                                              setAssessmentBuilder(prev => ({
                                                ...prev,
                                                timeLimit: value,
                                              }))
                                            }
                                            disabled={!canEdit}
                                          />
                                          {assessmentBuilder.pciSpec?.timeLimit && (
                                            <button
                                              type="button"
                                              disabled={!canEdit}
                                              onClick={() =>
                                                setAssessmentBuilder(prev => ({
                                                  ...prev,
                                                  timeLimit: prev.pciSpec?.timeLimit || '',
                                                }))
                                              }
                                              className="text-primary-500 hover:text-primary-600 text-[11px] font-medium disabled:opacity-50"
                                            >
                                              Use PCI value
                                            </button>
                                          )}
                                        </div>
                                        <div
                                          className="relative flex min-h-0 flex-1 flex-row overflow-hidden rounded-2xl border border-pink-200 bg-white shadow-sm"
                                          onDragOver={e => e.preventDefault()}
                                          onDrop={(e: any) => {
                                            if (!canEdit) return
                                            handleDragFiles(
                                              e,
                                              text => {
                                                setAssessmentBuilder(prev => {
                                                  const index = prev.activePageIndex
                                                  const current = prev.pages[index] ?? ''
                                                  const nextPages = [...prev.pages]
                                                  nextPages[index] =
                                                    current + (current ? '\n\n' : '') + text
                                                  return { ...prev, pages: nextPages }
                                                })
                                              },
                                              'assessment'
                                            )
                                          }}
                                        >
                                          {/* Left Panel (Slide) */}

                                          {assessmentTextVisible && (
                                            <div
                                              className={cn(
                                                'relative flex h-full flex-col bg-[#FBFCFD]',
                                                assessmentPdfVisible ? 'w-1/2' : 'w-full'
                                              )}
                                            >
                                              <ScaledSlideCanvas>
                                                <TaskSlideTextEditor
                                                  ref={assessmentSlideEditorRef}
                                                  html={
                                                    assessmentBuilder.pages[
                                                      assessmentBuilder.activePageIndex
                                                    ] ?? ''
                                                  }
                                                  onHtmlChange={(newContent: string) => {
                                                    if (!loadedAssessmentId) {
                                                      autoCreateAssessment()
                                                    }
                                                    updateAssessmentPageContent(
                                                      assessmentBuilder.activePageIndex,
                                                      newContent
                                                    )
                                                  }}
                                                  readOnly={!canEdit}
                                                  placeholder="Type your assessment questions here — or load a document above to work from it."
                                                  className="h-full w-full"
                                                />
                                                {assessmentBuilder.linkPreviews.map(preview => (
                                                  <LinkPreviewCard
                                                    key={preview.id}
                                                    item={preview}
                                                    containerWidth={1100}
                                                    containerHeight={620}
                                                    onChange={updates =>
                                                      setAssessmentBuilder(prev => ({
                                                        ...prev,
                                                        linkPreviews: prev.linkPreviews.map(p =>
                                                          p.id === preview.id
                                                            ? { ...p, ...updates }
                                                            : p
                                                        ),
                                                      }))
                                                    }
                                                    onRemove={() => {
                                                      setAssessmentBuilder(prev => {
                                                        const activeHtml =
                                                          prev.pages[prev.activePageIndex] ?? ''
                                                        const cleanedHtml =
                                                          removeStandaloneUrlsFromHtml(activeHtml, [
                                                            preview.url,
                                                          ])
                                                        const next = {
                                                          ...prev,
                                                          linkPreviews: prev.linkPreviews.filter(
                                                            p => p.id !== preview.id
                                                          ),
                                                          pages: [...prev.pages],
                                                        }
                                                        next.pages[prev.activePageIndex] =
                                                          cleanedHtml
                                                        return next
                                                      })
                                                    }}
                                                  />
                                                ))}
                                              </ScaledSlideCanvas>
                                            </div>
                                          )}

                                          {/* Right Panel (Preview) */}
                                          {assessmentPdfVisible && (
                                            <div
                                              className={cn(
                                                'relative flex h-full flex-col bg-[#FBFCFD]',
                                                assessmentTextVisible ? 'w-1/2' : 'w-full'
                                              )}
                                            >
                                              <div className="relative min-h-0 flex-1 overflow-hidden">
                                                {currentAssessmentDocument?.mimeType ===
                                                  'application/pdf' ||
                                                (currentAssessmentDocument?.fileKey &&
                                                  (!currentAssessmentDocument?.mimeType ||
                                                    currentAssessmentDocument?.mimeType ===
                                                      'application/pdf')) ? (
                                                  <PDFViewer
                                                    key={`${
                                                      currentAssessmentDocument.fileUrl ||
                                                      currentAssessmentDocument.fileKey ||
                                                      'assessment-doc'
                                                    }-${pdfRestoreKey}`}
                                                    fileUrl={
                                                      currentAssessmentDocument.fileUrl || ''
                                                    }
                                                    fileKey={currentAssessmentDocument.fileKey}
                                                    className="absolute inset-0 h-full w-full"
                                                    defaultScale={0.75}
                                                    onHidePreview={() => {
                                                      if (!assessmentTextVisible)
                                                        setAssessmentTextVisible(true)
                                                      setAssessmentPdfVisible(false)
                                                    }}
                                                    onRestore={handleRestoreDocument}
                                                  />
                                                ) : currentAssessmentDocument &&
                                                  currentAssessmentDocument.mimeType !==
                                                    'application/pdf' &&
                                                  currentAssessmentDocument.mimeType?.startsWith(
                                                    'image/'
                                                  ) ? (
                                                  <div className="absolute inset-0 flex items-center justify-center bg-white p-4">
                                                    <div className="relative h-full w-full">
                                                      <NextImage
                                                        src={
                                                          currentAssessmentDocument.fileKey
                                                            ? `/api/proxy-file?key=${encodeURIComponent(currentAssessmentDocument.fileKey)}`
                                                            : currentAssessmentDocument.fileUrl
                                                        }
                                                        alt={currentAssessmentDocument.fileName}
                                                        fill
                                                        className="object-contain"
                                                        unoptimized
                                                      />
                                                    </div>
                                                  </div>
                                                ) : currentAssessmentDocument &&
                                                  currentAssessmentDocument.fileUrl ? (
                                                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-white p-6">
                                                    <FileText className="text-primary-500 mb-4 h-16 w-16" />
                                                    <a
                                                      href={
                                                        currentAssessmentDocument.fileKey
                                                          ? `/api/proxy-file?key=${encodeURIComponent(currentAssessmentDocument.fileKey)}`
                                                          : currentAssessmentDocument.fileUrl
                                                      }
                                                      target="_blank"
                                                      rel="noreferrer"
                                                      className="text-primary-500 text-center text-sm font-medium hover:underline"
                                                    >
                                                      Open {currentAssessmentDocument.fileName} in
                                                      new tab
                                                    </a>
                                                  </div>
                                                ) : (
                                                  <div className="text-muted-foreground flex h-full flex-col items-center justify-center">
                                                    <FileText className="mb-4 h-16 w-16 text-gray-300" />
                                                    <p className="text-muted-foreground text-lg font-medium">
                                                      No document selected
                                                    </p>
                                                    <p className="mt-2 text-sm">
                                                      Drag & drop an asset here, or use the Load
                                                      button
                                                    </p>
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                          )}
                                          {/* Page navigation menu — hidden when a source document is loaded because the PDF provides the pages. */}
                                          {!currentAssessmentDocument && (
                                            <div className="absolute bottom-6 left-1/2 z-20 -translate-x-1/2">
                                              <SlidePageMenu
                                                pages={assessmentBuilder.pages.map((_, index) => ({
                                                  id: `assessment-page-${index}`,
                                                  name: `Page ${index + 1}`,
                                                }))}
                                                currentPageIndex={assessmentBuilder.activePageIndex}
                                                onPageChange={setAssessmentActivePageIndex}
                                                onAddPage={addAssessmentPage}
                                                onDeletePage={deleteAssessmentPage}
                                                readOnly={!canEdit}
                                              />
                                            </div>
                                          )}
                                        </div>
                                        {/* Uploaded Files List - only show for assessment (not extensions) */}
                                        {/* Upload button - only for assessment (not extensions) */}
                                        {/* Assets Folder added to Slide Tab removed from here */}
                                      </TabsContent>
                                      <TabsContent
                                        value="pci"
                                        forceMount
                                        className="mt-2 flex h-full min-h-0 flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                                      >
                                        <div
                                          data-pci-container="assessment"
                                          className="relative flex h-full min-h-0 flex-col rounded-2xl border border-pink-200 bg-white p-4 shadow-sm"
                                        >
                                          <div
                                            ref={assessmentPciMessagesRef}
                                            className="min-h-0 flex-1 space-y-4 overflow-y-auto p-1"
                                          >
                                            {(
                                              assessmentPciMessagesMap[loadedAssessmentId || ''] ||
                                              []
                                            ).map((msg, idx) => {
                                              const isUser = msg.role === 'user'
                                              const tutorInitials = session?.user?.name
                                                ? session.user.name
                                                    .split(' ')
                                                    .map(n => n[0])
                                                    .slice(0, 2)
                                                    .join('')
                                                    .toUpperCase()
                                                : 'T'
                                              return (
                                                <motion.div
                                                  key={idx}
                                                  initial={{ opacity: 0, y: 12 }}
                                                  animate={{ opacity: 1, y: 0 }}
                                                  transition={{ duration: 0.25, ease: 'easeOut' }}
                                                  className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                                                >
                                                  {!isUser && (
                                                    <div className="from-role-tutor to-role-tutor-strong flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white">
                                                      <Bot className="h-4 w-4" />
                                                    </div>
                                                  )}
                                                  <div
                                                    className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                                                      isUser
                                                        ? 'bg-primary-500 text-white'
                                                        : 'bg-muted text-foreground'
                                                    }`}
                                                  >
                                                    <div className="whitespace-pre-wrap">
                                                      {msg.content}
                                                    </div>
                                                  </div>
                                                  {isUser && (
                                                    <div className="text-muted-foreground flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-200 text-[10px] font-semibold">
                                                      {tutorAvatarUrl ? (
                                                        <NextImage
                                                          src={tutorAvatarUrl}
                                                          alt={session?.user?.name || 'Tutor'}
                                                          width={28}
                                                          height={28}
                                                          className="h-full w-full object-cover"
                                                          unoptimized
                                                        />
                                                      ) : (
                                                        tutorInitials
                                                      )}
                                                    </div>
                                                  )}
                                                </motion.div>
                                              )
                                            })}
                                            {(assessmentPciLoadingMap[loadedAssessmentId || ''] ||
                                              false) && (
                                              <div className="flex items-end gap-2">
                                                <div className="from-role-tutor to-role-tutor-strong flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-white">
                                                  <Bot className="h-4 w-4" />
                                                </div>
                                                <div className="bg-muted flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm">
                                                  <Loader2 className="text-muted-foreground h-4 w-4 animate-spin" />
                                                  <span className="text-muted-foreground text-xs">
                                                    Thinking...
                                                  </span>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                          <div className="mt-auto p-0">
                                            {assessmentPciDraftMap[loadedAssessmentId || ''] && (
                                              <div className="mb-2 flex items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                                                <span>
                                                  Rubric ready — click Apply to save it as your
                                                  marking policy.
                                                </span>
                                                <Button
                                                  size="sm"
                                                  className="h-7 bg-emerald-700 text-white hover:bg-emerald-800"
                                                  onClick={() =>
                                                    applyAssessmentPciDraft(
                                                      loadedAssessmentId || ''
                                                    )
                                                  }
                                                >
                                                  Apply to PCI
                                                </Button>
                                              </div>
                                            )}
                                            {(assessmentPciErrorHintMap[loadedAssessmentId || ''] ||
                                              '') && (
                                              <div className="mb-px rounded-md border border-rose-200 bg-rose-50 px-px py-px text-xs text-rose-700">
                                                PCI assistant error:{' '}
                                                {assessmentPciErrorHintMap[
                                                  loadedAssessmentId || ''
                                                ] || ''}
                                              </div>
                                            )}
                                            <GuardrailWarningsBanner
                                              warnings={
                                                assessmentPciGuardrailWarningsMap[
                                                  loadedAssessmentId || ''
                                                ] || []
                                              }
                                            />
                                            <div
                                              data-pci-anchor="chat-input"
                                              className="mt-2 w-full rounded-2xl border border-pink-200 bg-white/90 backdrop-blur-md transition-all duration-300"
                                            >
                                              <div className="relative flex w-full flex-col p-px">
                                                <div className="flex w-full flex-col">
                                                  <MentionTextarea
                                                    mentionItems={mentionItems}
                                                    className="min-h-[100px] w-full flex-1 border-0 bg-transparent px-4 py-4 text-sm shadow-none focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                                    value={
                                                      assessmentPciInputMap[
                                                        loadedAssessmentId || ''
                                                      ] || ''
                                                    }
                                                    readOnly={!canEdit || !assessmentDmiReady}
                                                    placeholder={
                                                      assessmentDmiReady
                                                        ? undefined
                                                        : 'Complete the DMI (questions, marks, answer key) to unlock the marking-policy chat'
                                                    }
                                                    onChange={(e: any) =>
                                                      setPciInput(
                                                        {
                                                          kind: 'assessment',
                                                          id: loadedAssessmentId || '',
                                                        },
                                                        e.target.value
                                                      )
                                                    }
                                                    onKeyDown={(e: any) => {
                                                      if (
                                                        e.key === 'Enter' &&
                                                        !e.shiftKey &&
                                                        assessmentDmiReady
                                                      ) {
                                                        e.preventDefault()
                                                        handlePciSend('assessment')
                                                      }
                                                    }}
                                                  />
                                                  <div className="flex w-full items-center justify-between gap-2 px-2 pb-2">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                      {assessmentDmiItems.length > 0 ? (
                                                        <Button
                                                          type="button"
                                                          variant="ghost"
                                                          size="sm"
                                                          data-pci-anchor="generate-dmi"
                                                          className="border-border text-muted-foreground hover:bg-background hover:text-foreground h-7 rounded-full border bg-white px-2.5 text-xs font-medium"
                                                          disabled={!canEdit || dmiGenerating}
                                                          onClick={() => {
                                                            if (!canEdit) return
                                                            handleGenerateDMI('assessment')
                                                          }}
                                                        >
                                                          Regenerate DMI
                                                        </Button>
                                                      ) : (
                                                        <Button
                                                          type="button"
                                                          variant="ghost"
                                                          size="sm"
                                                          data-pci-anchor="generate-dmi"
                                                          className="border-border text-muted-foreground hover:bg-background hover:text-foreground h-7 rounded-full border bg-white px-2.5 text-xs font-medium"
                                                          disabled={
                                                            !canEdit ||
                                                            dmiGenerating ||
                                                            (!assessmentBuilder.taskContent.trim() &&
                                                              !currentAssessmentDocument)
                                                          }
                                                          onClick={() => {
                                                            if (!canEdit) return
                                                            handleGenerateDMI('assessment')
                                                          }}
                                                        >
                                                          Generate DMI
                                                        </Button>
                                                      )}

                                                      {assessmentDmiItems.length > 0 && (
                                                        <Button
                                                          type="button"
                                                          variant="ghost"
                                                          size="sm"
                                                          data-pci-anchor="edit-marks"
                                                          className="text-role-student hover:bg-role-student-soft hover:text-role-student-strong border-border h-7 rounded-full border bg-white px-2.5 text-xs font-medium"
                                                          disabled={!canEdit}
                                                          title="Set marks per question and review the AI answers"
                                                          onClick={() =>
                                                            setDmiEditor({ source: 'assessment' })
                                                          }
                                                        >
                                                          Edit marks & answers
                                                        </Button>
                                                      )}

                                                      {assessmentDmiItems.length > 0 && (
                                                        <span className="border-border inline-flex h-7 items-center rounded-full border bg-white px-2.5 text-xs font-medium text-gray-500">
                                                          DMI ({assessmentDmiItems.length})
                                                        </span>
                                                      )}
                                                    </div>
                                                    <Button
                                                      type="button"
                                                      variant="default"
                                                      size="icon"
                                                      className="h-8 w-8 shrink-0 rounded-full"
                                                      disabled={
                                                        !assessmentDmiReady ||
                                                        assessmentPciLoadingMap[
                                                          loadedAssessmentId || ''
                                                        ] ||
                                                        false ||
                                                        !(
                                                          assessmentPciInputMap[
                                                            loadedAssessmentId || ''
                                                          ] || ''
                                                        ).trim()
                                                      }
                                                      data-pci-anchor="send"
                                                      onClick={() => handlePciSend('assessment')}
                                                      aria-label="Send"
                                                    >
                                                      {assessmentPciLoadingMap[
                                                        loadedAssessmentId || ''
                                                      ] || false ? (
                                                        <Loader2 className="h-4 w-4 animate-spin" />
                                                      ) : (
                                                        <Send className="h-4 w-4" />
                                                      )}
                                                    </Button>
                                                  </div>
                                                </div>
                                              </div>
                                            </div>
                                          </div>
                                        </div>
                                      </TabsContent>
                                    </Tabs>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}
              </div>
            </div>
            {!isStudentView && (
              <>
                {/* Right panel toggle button - always rendered outside grid flow */}
                <div
                  className={cn(
                    'absolute top-1/2 z-50 flex h-16 -translate-y-1/2 cursor-pointer items-center justify-center rounded-l-full border border-r-0 shadow-[-2px_0_8px_rgba(0,0,0,0.08)] transition-all duration-500 ease-in-out',
                    rightPanelHidden && isRightPeeking ? 'w-10' : 'w-8 hover:w-10',
                    rightPanelHidden
                      ? 'border-primary-400/30 from-role-tutor to-role-tutor-strong bg-gradient-to-br'
                      : 'border-border bg-white'
                  )}
                  style={{ right: rightPanelHidden ? 0 : rightPanelWidth }}
                  onClick={() => setRightPanelHidden(!rightPanelHidden)}
                  title={rightPanelHidden ? 'Show desk' : 'Hide desk'}
                >
                  {rightPanelHidden ? (
                    <ChevronLeft className="h-5 w-5 text-white" />
                  ) : (
                    <ChevronRight className="text-primary-500 h-5 w-5" />
                  )}
                </div>

                {/* Right panel content - grid child with consistent wrapper */}
                <div
                  className={cn(
                    'relative z-40 flex min-h-0 shrink-0 flex-col items-end rounded-[20px]',
                    panelsMounted ? 'transition-[width] duration-500 ease-in-out' : '',
                    rightPanelHidden
                      ? 'bg-transparent shadow-none'
                      : 'shadow-[0_18px_45px_rgba(0,0,0,0.12),0_4px_12px_rgba(0,0,0,0.06)]'
                  )}
                  style={{ width: effRightPanelWidth, flexShrink: 0 }}
                >
                  <div
                    className={cn(
                      'flex h-full min-h-0 flex-col overflow-hidden rounded-[20px] rounded-b-[20px]',
                      panelsMounted ? 'transition-all duration-500 ease-in-out' : '',
                      rightPanelHidden ? 'w-0 opacity-0' : 'w-full opacity-100'
                    )}
                  >
                    <div className="flex h-full min-h-0 flex-col">
                      <Card
                        padding="none"
                        elevation="none"
                        className="bg-card flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-[20px] rounded-b-[20px] border border-[rgba(0,0,0,0.04)]"
                      >
                        <div className="from-role-tutor to-role-tutor-strong sticky top-0 z-10 flex h-9 items-center justify-center rounded-t-[20px] bg-gradient-to-br px-4 text-sm font-semibold text-white">
                          Desk
                        </div>
                        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                          <div className="shrink-0 px-4 pt-4">
                            <Tabs
                              value={liveRightPanelTab}
                              onValueChange={value => {
                                if (value === 'insights' && mainTab !== 'live') return
                                setLiveRightPanelTab(value as 'analytics' | 'insights')
                              }}
                            >
                              <SlidingPillTabsList
                                value={liveRightPanelTab}
                                variant="gray"
                                tabs={[
                                  {
                                    value: 'analytics',
                                    label: 'AI Assistant',
                                    icon: <Bot className="h-3.5 w-3.5" />,
                                  },
                                  {
                                    value: 'insights',
                                    label: 'Insights',
                                    disabled: mainTab !== 'live',
                                  },
                                ]}
                                triggerClassName="h-8 rounded-md px-3"
                                pillClassName="bg-gradient-to-br from-role-tutor to-role-tutor-strong"
                              />
                            </Tabs>
                          </div>
                          <div className="min-h-0 flex-1 overflow-hidden p-4 pt-2">
                            {liveRightPanelTab === 'analytics' ? (
                              <div className="border-primary-100 flex h-full flex-col overflow-hidden rounded-2xl border bg-white p-3 shadow-sm">
                                <AiAssistantPanel
                                  mode={assistantMode}
                                  sessionId={insightsProps?.sessionId}
                                  sessionType={
                                    insightsProps?.sessions
                                      ?.filter(
                                        (s: any) =>
                                          s.courseId === courseId ||
                                          s.id === insightsProps?.sessionId
                                      )
                                      ?.find((s: any) => s.id === insightsProps?.sessionId)
                                      ?.sessionType
                                  }
                                  courseId={courseId}
                                  courseName={courseName}
                                  sessions={insightsProps?.sessions
                                    ?.filter(
                                      (s: any) =>
                                        s.courseId === courseId || s.id === insightsProps?.sessionId
                                    )
                                    ?.map((s: any) => ({
                                      id: s.id,
                                      title: s.title,
                                      scheduledAt: s.scheduledAt,
                                      status: s.status,
                                    }))}
                                  studentsCount={(insightsProps?.students || []).length}
                                  liveSubmissions={insightsProps?.liveSubmissions || []}
                                  context={{ ...assistantContext, ...dmiPciInfo }}
                                  isActive={liveRightPanelTab === 'analytics'}
                                  isDemoSession={isDemoSession}
                                />
                              </div>
                            ) : insightsProps ? (
                              <div className="bg-primary-50 flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-2xl p-4 pb-4">
                                <Tabs
                                  value={deskInsightsTab}
                                  onValueChange={value =>
                                    setDeskInsightsTab(value as 'lessons' | 'poll' | 'question')
                                  }
                                  className="flex h-full min-h-0 flex-col"
                                >
                                  <SlidingPillTabsList
                                    value={deskInsightsTab}
                                    variant="white"
                                    tabs={[
                                      { value: 'lessons', label: 'Lessons' },
                                      { value: 'poll', label: 'Poll' },
                                      { value: 'question', label: 'Question' },
                                    ]}
                                    listClassName="mb-2 grid shrink-0 grid-cols-3 gap-2 shadow-none"
                                    triggerClassName="h-7 rounded-md px-2 text-[11px]"
                                  />
                                  <TabsContent
                                    value="lessons"
                                    className="flex h-full flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                                  >
                                    <LessonsPanel
                                      courseId={courseId || ''}
                                      sessionId={insightsProps?.sessionId ?? null}
                                      sessions={insightsProps?.sessions || []}
                                      schedules={insightsProps?.schedules}
                                      liveTasks={insightsProps?.liveTasks || []}
                                      activeTaskId={loadedTaskId || loadedAssessmentId || null}
                                      onSelectTask={(taskId, source) => {
                                        if (source === 'assessment') {
                                          setLoadedAssessmentId(taskId)
                                          setLoadedTaskId(null)
                                        } else {
                                          setLoadedTaskId(taskId)
                                          setLoadedAssessmentId(null)
                                        }
                                      }}
                                      onSessionChange={insightsProps?.onSessionChange}
                                      isSessionLocked={insightsProps?.isSessionLocked}
                                      socket={insightsProps?.socket}
                                    />
                                  </TabsContent>
                                  <TabsContent
                                    value="poll"
                                    className="flex flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                                  >
                                    {pollComposeMode ? (
                                      <div className="border-primary-100 mb-2 flex flex-1 flex-col overflow-hidden rounded-2xl border bg-white shadow-sm">
                                        {/* Header with toggle */}
                                        <div className="border-primary-100 flex items-center justify-between border-b px-4 py-2">
                                          <span className="text-primary-500 text-xs font-semibold">
                                            New Poll
                                          </span>
                                          {pollResults.length > 0 && (
                                            <button
                                              type="button"
                                              onClick={() => setPollComposeMode(false)}
                                              className="text-primary-500 hover:text-primary-700 text-xs"
                                            >
                                              View Results
                                            </button>
                                          )}
                                        </div>
                                        {/* Editable question area */}
                                        <div className="flex-1 overflow-y-auto p-4">
                                          <textarea
                                            value={pollPrompt}
                                            onChange={e => setPollPrompt(e.target.value)}
                                            placeholder={getPollPlaceholder(pollOptionMode)}
                                            className="text-foreground w-full resize-none border-0 bg-transparent text-sm placeholder:text-gray-500 focus:outline-none"
                                            rows={3}
                                          />
                                          {/* Poll options preview */}
                                          <div className="mt-4">
                                            {pollOptionMode === '1-10' && (
                                              <div className="grid grid-cols-5 gap-2">
                                                {Array.from({ length: 10 }, (_, i) => i + 1).map(
                                                  num => (
                                                    <button
                                                      key={num}
                                                      type="button"
                                                      className="border-primary-200 bg-primary-50 text-primary-500 flex h-8 items-center justify-center rounded-md border text-xs font-medium"
                                                    >
                                                      {num}
                                                    </button>
                                                  )
                                                )}
                                              </div>
                                            )}
                                            {pollOptionMode === 'likert' && (
                                              <div className="flex flex-col gap-2">
                                                {likertLabels.map((label, i) => (
                                                  <EditableLikertItem
                                                    key={i}
                                                    index={i}
                                                    label={label}
                                                    onChange={setLikertLabel}
                                                    onDelete={deleteLikertLabel}
                                                    canDelete={likertLabels.length > 2}
                                                  />
                                                ))}
                                                <button
                                                  type="button"
                                                  onClick={addLikertLabel}
                                                  className="border-primary-300 bg-primary-50/50 text-primary-500 hover:bg-primary-100 flex h-8 items-center justify-center gap-1 rounded-md border border-dashed text-xs font-medium"
                                                >
                                                  <Plus className="h-3.5 w-3.5" />
                                                  Add option
                                                </button>
                                              </div>
                                            )}
                                            {pollOptionMode === 'ae' && (
                                              <div className="flex flex-wrap gap-2">
                                                {['A', 'B', 'C', 'D', 'E'].map(letter => (
                                                  <button
                                                    key={letter}
                                                    type="button"
                                                    className="border-primary-200 bg-primary-50 text-primary-500 flex h-8 w-8 items-center justify-center rounded-md border text-xs font-medium"
                                                  >
                                                    {letter}
                                                  </button>
                                                ))}
                                              </div>
                                            )}
                                            {pollOptionMode === 'tf' && (
                                              <div className="flex flex-wrap gap-2">
                                                {['True', 'False'].map(option => (
                                                  <button
                                                    key={option}
                                                    type="button"
                                                    className="border-primary-200 bg-primary-50 text-primary-500 flex h-8 items-center justify-center rounded-md border px-4 text-xs font-medium"
                                                  >
                                                    {option}
                                                  </button>
                                                ))}
                                              </div>
                                            )}
                                            {pollOptionMode === 'yn' && (
                                              <div className="flex flex-wrap gap-2">
                                                {['Yes', 'No'].map(option => (
                                                  <button
                                                    key={option}
                                                    type="button"
                                                    className="border-primary-200 bg-primary-50 text-primary-500 flex h-8 items-center justify-center rounded-md border px-4 text-xs font-medium"
                                                  >
                                                    {option}
                                                  </button>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                        </div>
                                        {/* Bottom button row */}
                                        <div className="border-primary-100 relative flex items-center gap-1.5 border-t px-4 py-3">
                                          {/* Speed Dial */}
                                          <div className="relative">
                                            <button
                                              type="button"
                                              onClick={() => setSpeedDialOpen(!speedDialOpen)}
                                              className={cn(
                                                'flex h-8 w-[100px] items-center justify-center rounded-md px-2 text-xs font-medium transition-colors',
                                                'bg-primary-500 hover:text-primary-500 hover:ring-primary-400 text-white hover:bg-white hover:ring-1'
                                              )}
                                            >
                                              {POLL_OPTION_PRESETS.find(
                                                p => p.id === pollOptionMode
                                              )?.label || 'Type'}
                                            </button>
                                            {speedDialOpen && (
                                              <div className="absolute bottom-full left-1/2 z-20 mb-2 flex -translate-x-1/2 flex-col items-center">
                                                {POLL_OPTION_PRESETS.map((preset, index) => (
                                                  <Fragment key={preset.id}>
                                                    {index > 0 && (
                                                      <div className="bg-primary-200 h-2 w-px" />
                                                    )}
                                                    <button
                                                      type="button"
                                                      onClick={() => {
                                                        setPollOptionMode(preset.id)
                                                        setSpeedDialOpen(false)
                                                      }}
                                                      className={cn(
                                                        'flex h-8 w-[100px] items-center justify-center rounded-md px-2 text-xs font-medium transition-colors',
                                                        pollOptionMode === preset.id
                                                          ? 'bg-primary-500 text-white'
                                                          : 'border-primary-200 text-primary-500 hover:bg-primary-50 border bg-white'
                                                      )}
                                                    >
                                                      {preset.label}
                                                    </button>
                                                  </Fragment>
                                                ))}
                                              </div>
                                            )}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setPollPrompt('')
                                              setPollCustomOptions('')
                                              setPollOptionMode('1-10')
                                            }}
                                            className={cn(
                                              'flex h-8 flex-1 items-center justify-center rounded-md px-3 text-xs font-medium transition-colors',
                                              'bg-primary-500 hover:text-primary-500 hover:ring-primary-400 text-white hover:bg-white hover:ring-1'
                                            )}
                                          >
                                            New
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setPollPrompt('')
                                              setPollCustomOptions('')
                                            }}
                                            className={cn(
                                              'flex h-8 flex-1 items-center justify-center rounded-md px-3 text-xs font-medium transition-colors',
                                              'bg-primary-500 hover:text-primary-500 hover:ring-primary-400 text-white hover:bg-white hover:ring-1'
                                            )}
                                          >
                                            Clear
                                          </button>
                                          <Button
                                            size="sm"
                                            className="bg-primary-500 hover:text-primary-500 hover:ring-primary-400 h-8 flex-1 rounded-md px-3 text-xs text-white hover:bg-white hover:ring-1 disabled:opacity-30"
                                            disabled={
                                              !activeInsightsTaskId ||
                                              !insightsProps.sessionId ||
                                              !pollPrompt.trim()
                                            }
                                            onClick={() => {
                                              if (!activeInsightsTaskId || !insightsProps.sessionId)
                                                return
                                              const opts = resolvePollOptions()
                                              insightsProps.onSendPoll({
                                                taskId: activeInsightsTaskId,
                                                question: pollPrompt,
                                                options: opts,
                                              })
                                              setPollComposeMode(false)
                                            }}
                                          >
                                            <Send className="mr-1 h-3 w-3" />
                                            Poll
                                          </Button>
                                        </div>
                                      </div>
                                    ) : (
                                      <>
                                        <div className="border-primary-100 flex-1 overflow-auto rounded-2xl border bg-white p-3 shadow-sm">
                                          <InsightsReportView
                                            type="poll"
                                            pollResults={pollResults}
                                            onClose={handleCloseInsight}
                                            onMentionStudent={name =>
                                              setPollPrompt(
                                                pollPrompt
                                                  ? `${pollPrompt} @[${name}](student:${name}) `
                                                  : `@[${name}](student:${name}) `
                                              )
                                            }
                                          />
                                        </div>
                                        <div className="flex items-center justify-center py-2">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const lastPoll = pollResults[0]
                                              if (lastPoll) {
                                                setPollPrompt(lastPoll.question)
                                              }
                                              setPollComposeMode(true)
                                            }}
                                            className="bg-primary-500 hover:bg-primary-600 flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium text-white"
                                          >
                                            <Send className="h-3 w-3" />
                                            New Poll
                                          </button>
                                        </div>
                                      </>
                                    )}
                                  </TabsContent>
                                  <TabsContent
                                    value="question"
                                    className="flex flex-1 flex-col overflow-hidden data-[state=active]:flex data-[state=inactive]:hidden"
                                  >
                                    <div className="border-primary-100 flex-1 overflow-auto rounded-2xl border bg-white p-3 shadow-sm">
                                      <InsightsReportView
                                        type="question"
                                        questionResults={questionResults}
                                        onClose={handleCloseInsight}
                                        onMentionStudent={name =>
                                          setQuestionPrompt(
                                            questionPrompt
                                              ? `${questionPrompt} @[${name}](student:${name}) `
                                              : `@[${name}](student:${name}) `
                                          )
                                        }
                                      />
                                    </div>
                                    <div className="border-primary-100 mt-2 shrink-0 rounded-2xl border bg-white p-2 shadow-sm">
                                      <div className="relative">
                                        <MentionTextarea
                                          mentionItems={mentionItems}
                                          className="min-h-[100px] w-full resize-none border-0 bg-transparent py-2 pl-3 pr-24 text-sm shadow-none focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                                          disableAutoResize
                                          value={questionPrompt}
                                          onChange={event => setQuestionPrompt(event.target.value)}
                                        />
                                        <div className="absolute bottom-2 right-2 flex items-center gap-1">
                                          <Button
                                            size="icon"
                                            variant="ghost"
                                            className={cn(
                                              'hover:bg-primary-100 hover:text-primary-500 h-8 w-8 rounded-xl disabled:opacity-30',
                                              showAIQuestion
                                                ? 'bg-primary-100 text-primary-500'
                                                : 'text-primary-500'
                                            )}
                                            title="Generate with Socratic AI"
                                            onClick={() => setShowAIQuestion(!showAIQuestion)}
                                            disabled={!activeInsightsTaskId}
                                          >
                                            <Sparkles className="h-4 w-4" />
                                          </Button>
                                          <Button
                                            size="icon"
                                            className="bg-primary-500 hover:bg-primary-600 h-8 w-8 rounded-xl disabled:opacity-30"
                                            disabled={
                                              !activeInsightsTaskId ||
                                              !insightsProps.sessionId ||
                                              !questionPrompt.trim()
                                            }
                                            onClick={() => {
                                              if (!activeInsightsTaskId || !insightsProps.sessionId)
                                                return
                                              insightsProps.onSendQuestion({
                                                taskId: activeInsightsTaskId,
                                                prompt: questionPrompt,
                                              })
                                              setQuestionPrompt('')
                                            }}
                                          >
                                            <Send className="h-4 w-4" />
                                          </Button>
                                        </div>
                                      </div>
                                    </div>
                                  </TabsContent>
                                </Tabs>
                              </div>
                            ) : (
                              <div className="flex h-full items-center justify-center rounded-lg border bg-white p-4 text-sm text-slate-500">
                                Insights unavailable without an active session.
                              </div>
                            )}
                          </div>
                        </div>
                      </Card>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </Tabs>

        {/* Modals */}
        <NodeBuilderModal
          isOpen={activeModal.type === 'node' && activeModal.isOpen}
          onClose={() => setActiveModal({ type: 'node', isOpen: false })}
          onSave={handleSaveCourseBuilderNode}
          initialData={editingData}
        />

        <HomeworkBuilderModal
          isOpen={activeModal.type === 'homework' && activeModal.isOpen}
          onClose={() => setActiveModal({ type: 'homework', isOpen: false })}
          onSave={handleSaveAssessment}
          initialData={editingData}
          nodes={nodes}
        />

        <QuizBuilderModal
          isOpen={activeModal.type === 'nodeQuiz' && activeModal.isOpen}
          onClose={() => setActiveModal({ type: 'nodeQuiz', isOpen: false })}
          onSave={handleSaveCourseBuilderNodeQuiz}
          initialData={editingData}
          isCourseBuilderNodeQuiz={true}
        />

        <ContentBuilderModal
          isOpen={activeModal.type === 'content' && activeModal.isOpen}
          onClose={() => setActiveModal({ type: 'content', isOpen: false })}
          onSave={handleSaveContent}
          initialData={editingData}
        />

        {/* Lesson Selection Dialog for Preview Pane Save */}
        <LessonSelectorDialog
          isOpen={lessonSelectDialog.isOpen}
          onClose={() => setLessonSelectDialog({ isOpen: false, type: null, title: '' })}
          onConfirm={(nodeId, lessonId) => {
            const title = lessonSelectDialog.title
            if (lessonSelectDialog.type === 'task') {
              const newTask = DEFAULT_TASK(0)
              newTask.title = title
              handleSaveTask(newTask, nodeId, lessonId)
            } else if (lessonSelectDialog.type === 'assessment') {
              const newAssessment = DEFAULT_HOMEWORK(0, 'assessment')
              newAssessment.title = title
              handleSaveAssessment(newAssessment, nodeId, lessonId)
            }
            setLessonSelectDialog({ isOpen: false, type: null, title: '' })
          }}
          nodes={nodes}
          itemType={lessonSelectDialog.type || 'item'}
        />

        {/* Document kebab "Load": pick which lesson to load into (existing or new)
            before the "Load as…" step, instead of always defaulting to Lesson 1. */}
        <LessonSelectorDialog
          isOpen={assetLessonPickerOpen}
          onClose={() => setAssetLessonPickerOpen(false)}
          onConfirm={(nodeId, lessonId) => {
            const target =
              nodeId === NEW_LESSON_VALUE ? createNewLessonTarget() : { nodeId, lessonId }
            setAssetLoadTarget(target)
            setAssetLessonPickerOpen(false)
            setLoadAsStep('main')
            setLoadAsModalOpen(true)
          }}
          nodes={nodes}
          itemType="document"
          allowNewLesson
        />

        {/* AI Assist Agent Modal */}
        <AIAssistAgent
          isOpen={aiAssistOpen}
          onClose={() => setAiAssistOpen(false)}
          context={aiAssistContext}
          content={
            aiAssistContext === 'task'
              ? taskBuilder.activeExtensionId
                ? taskBuilder.extensions.find(e => e.id === taskBuilder.activeExtensionId)
                    ?.content || ''
                : taskBuilder.taskContent
              : assessmentBuilder.taskContent
          }
          pci={aiAssistContext === 'task' ? taskBuilder.taskPci : assessmentBuilder.taskPci}
          title={aiAssistContext === 'task' ? taskBuilder.title : assessmentBuilder.title}
          messages={aiAssistContext === 'task' ? taskAiMessages : assessmentAiMessages}
          setMessages={aiAssistContext === 'task' ? setTaskAiMessages : setAssessmentAiMessages}
          onApplyContent={content => {
            if (aiAssistContext === 'task') {
              if (taskBuilder.activeExtensionId) {
                // Apply to active extension
                setTaskBuilder(prev => ({
                  ...prev,
                  extensions: prev.extensions.map(ext =>
                    ext.id === prev.activeExtensionId ? { ...ext, content } : ext
                  ),
                }))
              } else {
                // Apply to task
                setTaskBuilder(prev => ({ ...prev, taskContent: content }))
              }
            } else {
              setAssessmentBuilder(prev => ({ ...prev, taskContent: content }))
            }
          }}
          onApplyPci={pci => {
            if (aiAssistContext === 'task') {
              // Apply the marking policy to the base task so every extension shares it.
              setTaskBuilder(prev => ({ ...prev, taskPci: pci }))
            } else {
              setAssessmentBuilder(prev => ({ ...prev, taskPci: pci }))
            }
          }}
        />

        {/* Import Type Selector Modal */}
        <Dialog
          open={!!importTypeModalData}
          onOpenChange={open => !open && setImportTypeModalData(null)}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Import as...</DialogTitle>
            </DialogHeader>
            <div className="pt-4">
              <div className="text-foreground flex flex-col gap-3 rounded-[14px] border border-[rgba(226,232,240,0.9)] bg-white p-5 shadow-[0_10px_24px_rgba(15,23,42,0.16)]">
                <Button
                  variant="outline"
                  className="justify-start gap-2"
                  onClick={() => {
                    if (!importTypeModalData) return
                    const { target, items } = importTypeModalData
                    const joinedQuestions = items.map(i => i.questionText).join('\n\n')
                    const joinedPci = items.map(i => i.pciText).join('\n\n')

                    setCourseBuilderNodes(prev =>
                      prev.map(mod => {
                        if (mod.id !== target.nodeId) return mod
                        return {
                          ...mod,
                          lessons: mod.lessons.map(lesson => {
                            if (lesson.id !== target.lessonId) return lesson
                            const newTask = DEFAULT_LESSON(0).tasks[0]
                            return {
                              ...lesson,
                              tasks: [
                                ...lesson.tasks,
                                {
                                  ...newTask,
                                  id: `task-${Date.now()}`,
                                  title: 'Imported Task',
                                  description: joinedQuestions,
                                  instructions: joinedPci,
                                },
                              ],
                            }
                          }),
                        }
                      })
                    )
                    toast.success('Items imported as Task')
                    setImportTypeModalData(null)
                  }}
                >
                  <ListTodo className="h-4 w-4 text-orange-500" />
                  Task
                </Button>
                <Button
                  variant="outline"
                  className="justify-start gap-2"
                  onClick={() => {
                    if (!importTypeModalData) return
                    const { target, items } = importTypeModalData
                    const joinedQuestions = items.map(i => i.questionText).join('\n\n')
                    const joinedPci = items.map(i => i.pciText).join('\n\n')

                    setCourseBuilderNodes(prev =>
                      prev.map(mod => {
                        if (mod.id !== target.nodeId) return mod
                        return {
                          ...mod,
                          lessons: mod.lessons.map(lesson => {
                            if (lesson.id !== target.lessonId) return lesson
                            const newAssessment = DEFAULT_HOMEWORK(0, 'assessment')
                            return {
                              ...lesson,
                              homework: [
                                ...lesson.homework,
                                {
                                  ...newAssessment,
                                  id: `hw-${Date.now()}`,
                                  title: 'Imported Assessment',
                                  description: joinedQuestions,
                                  instructions: joinedPci,
                                },
                              ],
                            }
                          }),
                        }
                      })
                    )
                    toast.success('Items imported as Assessment')
                    setImportTypeModalData(null)
                  }}
                >
                  <FileQuestion className="h-4 w-4 text-purple-500" />
                  Assessment
                </Button>
                <Button
                  variant="outline"
                  className="justify-start gap-2"
                  onClick={() => {
                    if (!importTypeModalData) return
                    const { target, items } = importTypeModalData
                    const joinedQuestions = items.map(i => i.questionText).join('\n\n')
                    const joinedPci = items.map(i => i.pciText).join('\n\n')

                    setCourseBuilderNodes(prev =>
                      prev.map(mod => {
                        if (mod.id !== target.nodeId) return mod
                        return {
                          ...mod,
                          lessons: mod.lessons.map(lesson => {
                            if (lesson.id !== target.lessonId) return lesson
                            const newHomework = DEFAULT_HOMEWORK(0, 'homework')
                            return {
                              ...lesson,
                              homework: [
                                ...lesson.homework,
                                {
                                  ...newHomework,
                                  id: `hw-${Date.now()}`,
                                  title: 'Imported Homework',
                                  description: joinedQuestions,
                                  instructions: joinedPci,
                                },
                              ],
                            }
                          }),
                        }
                      })
                    )
                    toast.success('Items imported as Homework')
                    setImportTypeModalData(null)
                  }}
                >
                  <Home className="h-4 w-4 text-emerald-500" />
                  Homework
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        {/* Move task/assessment to another lesson */}
        <Dialog open={!!moveDialog} onOpenChange={open => !open && setMoveDialog(null)}>
          <DialogContent
            theme="metallic"
            className="border-white/10 bg-[rgba(31,41,51,0.60)] text-white shadow-2xl backdrop-blur-xl sm:max-w-md"
          >
            <DialogHeader>
              <DialogTitle className="text-white">
                Move {moveDialog?.itemType === 'task' ? 'task' : 'assessment'} to lesson
              </DialogTitle>
              <DialogDescription className="text-white/90">
                Choose a lesson to move “{moveDialog?.itemTitle}” to, or create a new one. If the
                lesson already has an item with the same name, this one gets a “new” suffix.
              </DialogDescription>
            </DialogHeader>
            <div className="py-2">
              <Select value={moveTarget} onValueChange={setMoveTarget}>
                <SelectTrigger className="border-border text-foreground w-full rounded-[10px] bg-white text-sm font-medium">
                  <SelectValue placeholder="Select a lesson…" />
                </SelectTrigger>
                <SelectContent>
                  {nodes
                    .filter(n => n.id !== moveDialog?.sourceNodeId)
                    .map(n => (
                      <SelectItem key={n.id} value={n.id}>
                        {n.title}
                      </SelectItem>
                    ))}
                  <SelectItem value="__new__">＋ Create a new lesson</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button variant="modal-secondary-dark" onClick={() => setMoveDialog(null)}>
                Cancel
              </Button>
              <Button
                variant="modal-primary-dark"
                disabled={!moveTarget}
                onClick={confirmMoveDialog}
              >
                Move
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Course Properties Modal */}
        <Dialog
          open={coursePropsModal.isOpen}
          onOpenChange={open => setCoursePropsModal(prev => ({ ...prev, isOpen: open }))}
        >
          <DialogContent className="sm:max-w-[425px]">
            <DialogHeader>
              <DialogTitle>Course Properties</DialogTitle>
              <DialogDescription>
                Set the name and description for your new course before saving.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="name" className="text-right">
                  Name
                </Label>
                <Input
                  id="name"
                  value={coursePropsModal.name}
                  onChange={e => setCoursePropsModal(prev => ({ ...prev, name: e.target.value }))}
                  className="col-span-3"
                  placeholder="e.g. SAT Math Prep"
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="description" className="text-right">
                  Description
                </Label>
                <AutoTextarea
                  id="description"
                  value={coursePropsModal.description}
                  onChange={e =>
                    setCoursePropsModal(prev => ({ ...prev, description: e.target.value }))
                  }
                  className="col-span-3"
                  placeholder="Briefly describe what this course is about..."
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="isLive" className="text-right">
                  Status
                </Label>
                <div className="col-span-3 flex items-center space-x-2">
                  <Switch
                    id="isLive"
                    checked={coursePropsModal.isLive}
                    onCheckedChange={checked =>
                      setCoursePropsModal(prev => ({ ...prev, isLive: checked }))
                    }
                  />
                  <Label htmlFor="isLive">{coursePropsModal.isLive ? 'Live' : 'Draft'}</Label>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="submit"
                disabled={!coursePropsModal.name.trim()}
                onClick={() => {
                  setCoursePropsModal(prev => ({ ...prev, isOpen: false }))
                  if (onSave) {
                    // Flush any pending task/assessment builder edits into the
                    // lesson tree before the modal Save serializes it.
                    const taskFlushed = buildTaskFlushedNodes(
                      nodes,
                      loadedTaskId,
                      taskBuilder,
                      taskDmiItems,
                      taskDmiVersions,
                      dmiDocumentKind.task,
                      testPciSource,
                      testPciViewMode
                    )
                    const flushedNodes = buildAssessmentFlushedNodes(
                      taskFlushed.nextNodes,
                      loadedAssessmentId,
                      assessmentBuilder,
                      assessmentDmiItems,
                      dmiDocumentKind.assessment
                    ).nextNodes

                    onSave(
                      flushedNodes.flatMap(n => n.lessons || []),
                      {
                        developmentMode: devMode,
                        previewDifficulty,
                        courseName: coursePropsModal.name,
                        courseDescription: coursePropsModal.description,
                        isLive: coursePropsModal.isLive,
                      }
                    )
                  }
                }}
              >
                Save Course
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* DMI Version History Modal (task DMI versions only) */}
        <Dialog
          open={showDmiVersionList && mainBuilderTab === 'task'}
          onOpenChange={open => setShowDmiVersionList(open)}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>DMI Version History</DialogTitle>
              <DialogDescription>
                View and restore previous DMI versions for Task.
              </DialogDescription>
            </DialogHeader>
            <div className="pt-4">
              <div className="text-foreground max-h-[400px] overflow-y-auto rounded-[14px] border border-[rgba(226,232,240,0.9)] bg-white p-4 shadow-[0_10px_24px_rgba(15,23,42,0.16)]">
                {taskDmiVersions.length === 0 ? (
                  <div className="text-muted-foreground py-6 text-center text-sm">
                    No DMI versions yet. Generate a DMI to create your first version.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {taskDmiVersions
                      .slice()
                      .reverse()
                      .map(version => (
                        <div
                          key={version.id}
                          className="hover:bg-background flex items-center justify-between rounded-lg border bg-white p-3"
                        >
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">Version {version.versionNumber}</span>
                              <span className="text-muted-foreground text-xs">
                                {new Date(version.createdAt).toLocaleDateString()}
                              </span>
                            </div>
                            <div className="text-muted-foreground text-xs">
                              {version.items?.length ?? 0} question
                              {(version.items?.length ?? 0) !== 1 ? 's' : ''}
                            </div>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setPreviewDmiVersion(version)}
                            >
                              <Eye className="mr-1 h-3.5 w-3.5" />
                              View
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={!canEdit}
                              onClick={() => {
                                if (!canEdit) return
                                handleLoadDmiVersion(version)
                              }}
                            >
                              Load
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-destructive h-8 w-8"
                              disabled={!canEdit}
                              onClick={() => {
                                if (!canEdit) return
                                handleDeleteDmiVersion(version.id)
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="modal-secondary-dark" onClick={() => setShowDmiVersionList(false)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit marks & answers — the tutor sets per-question marks and vets the
            AI-drafted answers (study material) before deploying. Edits apply live
            to the loaded DMI and the saved version. */}
        <Dialog
          open={!!dmiEditor}
          onOpenChange={open => {
            if (!open) setDmiEditor(null)
          }}
        >
          <DialogContent className="border-border border shadow-2xl sm:max-w-4xl">
            {dmiEditor &&
              (() => {
                const editItems = dmiEditor.source === 'task' ? taskDmiItems : assessmentDmiItems
                console.log('[DMI editor] editItems.length:', editItems.length)
                const totalMarks = editItems.reduce(
                  (sum, it) => sum + (typeof it.marks === 'number' && it.marks > 0 ? it.marks : 1),
                  0
                )
                const dmiTimeLimit =
                  dmiEditor.source === 'task' ? taskBuilder.timeLimit : assessmentBuilder.timeLimit

                return (
                  <>
                    <DialogHeader className="text-center sm:text-center">
                      <DialogTitle className="text-center">
                        {dmiEditor.source === 'task'
                          ? taskBuilder.title || 'Edit marks & answers'
                          : assessmentBuilder.title || 'Edit marks & answers'}
                      </DialogTitle>
                      <DialogDescription>
                        Set the marks for each question and review the AI-suggested answers. Total:{' '}
                        {totalMarks} mark{totalMarks === 1 ? '' : 's'}.
                        {dmiTimeLimit && (
                          <span className="ml-3 inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-700">
                            <Clock className="h-3 w-3" />
                            Time limit: {dmiTimeLimit}
                          </span>
                        )}
                      </DialogDescription>
                    </DialogHeader>
                    <div
                      ref={dmiRowsRef}
                      className="max-h-[60vh] space-y-3 overflow-y-auto pr-1 [&::-webkit-scrollbar]:hidden"
                      style={{ scrollbarWidth: 'none' }}
                    >
                      {editItems.map(item => {
                        const marksVal =
                          typeof item.marks === 'number' && item.marks > 0 ? item.marks : 1
                        const isOpenEnded =
                          !item.questionType ||
                          item.questionType === 'short' ||
                          item.questionType === 'long' ||
                          item.questionType === 'fill_blank'
                        const hasOptions = Array.isArray(item.options) && item.options.length > 0
                        const isMultiSelect = item.questionType === 'multiple_response'
                        const selectedOptionLetters = hasOptions
                          ? dmiSelectedOptionLetters(item.answer, item.options as string[])
                          : new Set<string>()
                        return (
                          <div
                            key={item.id}
                            className={cn(
                              'rounded-lg border p-3 transition-colors',
                              recentlyAddedRowIds.has(item.id)
                                ? 'border-emerald-300 bg-emerald-50 ring-2 ring-emerald-300'
                                : 'border-border bg-white'
                            )}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="mb-1 flex items-center gap-1.5 text-sm font-medium">
                                  <span className="text-indigo-600">
                                    Q{item.questionLabel ?? item.questionNumber}.
                                  </span>
                                  {item.section && (
                                    <span className="inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600">
                                      {item.section}
                                    </span>
                                  )}
                                </div>
                                <textarea
                                  value={item.questionText || ''}
                                  disabled={!canEdit}
                                  placeholder="Question text…"
                                  onChange={e =>
                                    applyDmiEdit(dmiEditor.source, item.id, {
                                      questionText: e.target.value,
                                    })
                                  }
                                  className="text-foreground disabled:bg-background min-h-[40px] w-full resize-y rounded-md border border-gray-300 p-2 text-sm"
                                />
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <label className="text-muted-foreground flex items-center gap-1 text-xs">
                                  Marks
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={marksVal}
                                    disabled={!canEdit}
                                    onChange={e => {
                                      const n = Math.max(1, Math.round(Number(e.target.value) || 1))
                                      applyDmiEdit(dmiEditor.source, item.id, { marks: n })
                                    }}
                                    className="text-foreground w-16 rounded-md border border-gray-300 px-2 py-1 text-sm"
                                  />
                                </label>
                                <label className="text-muted-foreground flex items-center gap-1 text-xs">
                                  Word limit
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={item.wordLimit ?? ''}
                                    disabled={!canEdit}
                                    placeholder="∞"
                                    onChange={e => {
                                      const raw = e.target.value
                                      const wordLimit =
                                        raw === ''
                                          ? null
                                          : Math.max(1, Math.round(Number(raw) || 1))
                                      applyDmiEdit(dmiEditor.source, item.id, { wordLimit })
                                    }}
                                    className="text-foreground w-16 rounded-md border border-gray-300 px-2 py-1 text-sm placeholder:text-gray-400"
                                  />
                                </label>
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => removeDmiItem(dmiEditor.source, item.id)}
                                  title="Remove this question"
                                  className="text-muted-foreground rounded-md p-1 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                            {Array.isArray(item.options) && item.options.length > 0 && (
                              <div className="mt-2 space-y-1">
                                <label className="text-muted-foreground block text-xs font-medium">
                                  Options
                                </label>
                                {item.options.map((o, i) => {
                                  const letter = dmiOptionLetter(i)
                                  const isCorrect = selectedOptionLetters.has(letter)
                                  return (
                                    <div key={i} className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={!canEdit}
                                        aria-pressed={isCorrect}
                                        title={
                                          isCorrect
                                            ? 'Correct answer — click to unset'
                                            : 'Mark as the correct answer'
                                        }
                                        onClick={() => {
                                          if (isMultiSelect) {
                                            const next = new Set(selectedOptionLetters)
                                            if (next.has(letter)) next.delete(letter)
                                            else next.add(letter)
                                            applyDmiEdit(dmiEditor.source, item.id, {
                                              answer: [...next].sort().join(', '),
                                            })
                                          } else {
                                            applyDmiEdit(dmiEditor.source, item.id, {
                                              answer: isCorrect ? '' : letter,
                                            })
                                          }
                                        }}
                                        className={cn(
                                          'flex h-6 w-6 shrink-0 items-center justify-center border text-xs font-semibold transition-colors',
                                          isMultiSelect ? 'rounded-md' : 'rounded-full',
                                          isCorrect
                                            ? 'border-emerald-500 bg-emerald-700 text-white'
                                            : 'text-muted-foreground border-gray-300 bg-white hover:border-emerald-400 hover:text-emerald-600',
                                          !canEdit && 'cursor-not-allowed opacity-60'
                                        )}
                                      >
                                        {isCorrect ? <Check className="h-3.5 w-3.5" /> : letter}
                                      </button>
                                      <input
                                        value={o}
                                        disabled={!canEdit}
                                        placeholder={`Option ${letter}`}
                                        onChange={e => {
                                          const next = [...(item.options || [])]
                                          next[i] = e.target.value
                                          applyDmiEdit(dmiEditor.source, item.id, { options: next })
                                        }}
                                        className={cn(
                                          'text-foreground disabled:bg-background flex-1 rounded-md border px-2 py-1 text-sm',
                                          isCorrect
                                            ? 'border-emerald-400 bg-emerald-50/40'
                                            : 'border-gray-300'
                                        )}
                                      />
                                      <button
                                        type="button"
                                        disabled={!canEdit}
                                        onClick={() => {
                                          const next = (item.options || []).filter(
                                            (_, j) => j !== i
                                          )
                                          applyDmiEdit(dmiEditor.source, item.id, { options: next })
                                        }}
                                        title="Remove this option"
                                        className="text-muted-foreground rounded p-1 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-50"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  )
                                })}
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      applyDmiEdit(dmiEditor.source, item.id, {
                                        options: [...(item.options || []), ''],
                                      })
                                    }
                                    className="text-[11px] font-medium text-indigo-600 transition-colors hover:text-indigo-700"
                                  >
                                    + Add option
                                  </button>
                                )}
                              </div>
                            )}
                            {item.questionType === 'table' && item.rows && item.columns ? (
                              <div className="mt-2">
                                <label className="text-muted-foreground mb-1 block text-xs font-medium">
                                  Answer key
                                </label>
                                <div className="overflow-x-auto rounded-md border border-gray-300">
                                  <table className="w-full border-collapse text-sm">
                                    <thead>
                                      <tr>
                                        <th className="border-border bg-background border p-2"></th>
                                        {item.columns.map((col, ci) => (
                                          <th
                                            key={ci}
                                            className="border-border bg-background text-foreground min-w-[80px] border p-2 text-center font-medium"
                                          >
                                            {col}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {(() => {
                                        const rowCount = item.rows!.length
                                        const colCount = item.columns!.length
                                        let matrix: string[][] = Array.from(
                                          { length: rowCount },
                                          () => Array(colCount).fill('')
                                        )
                                        try {
                                          const parsed = item.answer
                                            ? JSON.parse(item.answer)
                                            : null
                                          if (
                                            Array.isArray(parsed) &&
                                            parsed.length === rowCount &&
                                            parsed.every(
                                              (r: unknown) =>
                                                Array.isArray(r) &&
                                                r.length === colCount &&
                                                r.every((c: unknown) => typeof c === 'string')
                                            )
                                          ) {
                                            matrix = parsed as string[][]
                                          }
                                        } catch {
                                          // fall back to blank matrix
                                        }
                                        const updateCell = (
                                          ri: number,
                                          ci: number,
                                          text: string
                                        ) => {
                                          const next = matrix.map((row, r) =>
                                            r === ri
                                              ? row.map((cell, c) => (c === ci ? text : cell))
                                              : row
                                          )
                                          applyDmiEdit(dmiEditor.source, item.id, {
                                            answer: JSON.stringify(next),
                                            answers: next,
                                          })
                                        }
                                        return item.rows!.map((row, ri) => (
                                          <tr key={ri}>
                                            <th className="border-border bg-background text-foreground border p-2 text-left font-medium">
                                              {row}
                                            </th>
                                            {item.columns!.map((_, ci) => (
                                              <td key={ci} className="border-border border p-1">
                                                <input
                                                  type="text"
                                                  value={matrix[ri][ci]}
                                                  disabled={!canEdit}
                                                  onChange={e => updateCell(ri, ci, e.target.value)}
                                                  className="focus:ring-role-student text-foreground disabled:bg-background w-full min-w-[80px] rounded border-0 bg-white p-2 text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-inset"
                                                  placeholder=""
                                                />
                                              </td>
                                            ))}
                                          </tr>
                                        ))
                                      })()}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            ) : (
                              <div className="mt-2">
                                <label className="text-muted-foreground mb-1 block text-xs font-medium">
                                  Answer key
                                  {hasOptions
                                    ? isMultiSelect
                                      ? ' — click the correct options above'
                                      : ' — click the correct option above'
                                    : ''}
                                </label>
                                <textarea
                                  value={item.answer || ''}
                                  disabled={!canEdit}
                                  placeholder="Correct answer (vet the AI suggestion)…"
                                  onChange={e =>
                                    applyDmiEdit(dmiEditor.source, item.id, {
                                      answer: e.target.value,
                                    })
                                  }
                                  className="text-foreground min-h-[44px] w-full resize-y rounded-md border border-gray-300 p-2 text-sm"
                                />
                              </div>
                            )}
                            <div className="mt-2">
                              <label className="text-muted-foreground mb-1 block text-xs font-medium">
                                Accepted variants (one per line)
                              </label>
                              <textarea
                                value={(item.acceptableVariants || []).join('\n')}
                                disabled={!canEdit}
                                placeholder="Other answers that earn full marks (alt phrasings, units, equivalent values)…"
                                onChange={e =>
                                  applyDmiEdit(dmiEditor.source, item.id, {
                                    acceptableVariants: e.target.value
                                      .split('\n')
                                      .map(s => s.trim())
                                      .filter(Boolean),
                                  })
                                }
                                className="text-foreground min-h-[36px] w-full resize-y rounded-md border border-gray-300 p-2 text-sm"
                              />
                            </div>
                            {isOpenEnded &&
                              (() => {
                                // short/long are gated at deploy (ASMT-8); other
                                // "open-ish" types keep the rubric optional.
                                const rubricRequired =
                                  item.questionType === 'short' || item.questionType === 'long'
                                return (
                                  <div className="mt-2">
                                    <div className="mb-1 flex items-center justify-between gap-2">
                                      <label className="text-muted-foreground block text-xs font-medium">
                                        Marking guidance{' '}
                                        {rubricRequired ? (
                                          <span className="font-semibold text-red-600">
                                            (required)
                                          </span>
                                        ) : (
                                          '(optional)'
                                        )}
                                      </label>
                                      {rubricRequired && canEdit && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            applyDmiEdit(dmiEditor.source, item.id, {
                                              rubric: 'Manual marking — tutor grades by hand.',
                                            })
                                          }
                                          className="text-primary-500 shrink-0 text-xs font-medium hover:underline"
                                        >
                                          Manual marking only
                                        </button>
                                      )}
                                    </div>
                                    <textarea
                                      value={item.rubric || ''}
                                      disabled={!canEdit}
                                      placeholder="How to award the marks…"
                                      onChange={e =>
                                        applyDmiEdit(dmiEditor.source, item.id, {
                                          rubric: e.target.value,
                                        })
                                      }
                                      className="text-foreground min-h-[36px] w-full resize-y rounded-md border border-gray-300 p-2 text-sm"
                                    />
                                  </div>
                                )
                              })()}
                          </div>
                        )
                      })}
                    </div>
                    <DialogFooter align="end">
                      <input
                        ref={markingSchemeInputRef}
                        type="file"
                        accept="application/pdf,.pdf,text/plain,.txt"
                        className="hidden"
                        onChange={e => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          if (file && dmiEditor)
                            void handleMarkingSchemeFile(file, dmiEditor.source)
                        }}
                      />
                      <Button
                        type="button"
                        variant="modal-destructive-dark"
                        disabled={!canEdit || markingSchemeLoading}
                        onClick={() => markingSchemeInputRef.current?.click()}
                        className="bg-pink-600 text-white hover:border-pink-600 hover:bg-white hover:text-pink-600"
                      >
                        {markingSchemeLoading ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        ) : null}
                        Marking Scheme
                      </Button>
                      <Button variant="modal-primary-dark" onClick={() => setDmiEditor(null)}>
                        Save
                      </Button>
                    </DialogFooter>
                  </>
                )
              })()}
          </DialogContent>
        </Dialog>

        {/* Document-kind confirmation — shown when generate-dmi can't be confident
            whether the upload is a question paper or study material, so we ask
            rather than silently treating it as a paper. */}
        <Dialog
          open={!!dmiKindDialog}
          onOpenChange={open => {
            if (!open) setDmiKindDialog(null)
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                {dmiKindDialog?.isWorksheet ? 'Is this a worksheet?' : 'Is this a question paper?'}
              </DialogTitle>
              <DialogDescription>
                {dmiKindDialog?.isWorksheet
                  ? "This looks like a photographed or scanned worksheet. The pages will be read as images. Please confirm whether it's a set of questions for students to answer, or study material to learn from."
                  : "We couldn't tell whether this document is a question paper (a set of questions for students to answer) or study material to learn from."}
                {dmiKindDialog?.signal === 'none'
                  ? ' It reads mostly like explanatory material.'
                  : dmiKindDialog?.signal === 'strong'
                    ? ' It shows strong signs of a question paper.'
                    : ''}{' '}
                Which is it?
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2 py-2">
              <Button
                onClick={() => {
                  const t = dmiKindDialog?.type
                  setDmiKindDialog(null)
                  if (t) void handleGenerateDMI(t, undefined, 'question_paper')
                }}
              >
                It&rsquo;s a question paper
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  const t = dmiKindDialog?.type
                  setDmiKindDialog(null)
                  if (t) void handleGenerateDMI(t, undefined, 'study_material')
                }}
              >
                It&rsquo;s study material
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Study-material question spec dialog — shown when generate-dmi detects
            the source has no explicit questions. The tutor chooses which question
            types and how many of each to generate. */}
        <Dialog
          open={!!dmiSpecDialog}
          onOpenChange={open => {
            if (!open) setDmiSpecDialog(null)
          }}
        >
          <DialogContent className="border-border max-w-md border shadow-2xl">
            <DialogHeader className="text-center">
              <DialogTitle className="mx-auto text-center text-white">
                Edit DMI Manually
              </DialogTitle>
              <DialogDescription className="text-white/80">
                This document looks like study material rather than a question paper. Pick the
                question types and how many of each to generate.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 px-6 py-4">
              {dmiSpecRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Select
                    value={row.type}
                    onValueChange={value =>
                      setDmiSpecRows(prev =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, type: value as DmiQuestionType } : r
                        )
                      )
                    }
                  >
                    <SelectTrigger className="border-border text-foreground h-10 w-full rounded-[10px] border bg-white text-sm font-medium">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DMI_QUESTION_TYPES.map(t => (
                        <SelectItem key={t} value={t}>
                          {DMI_QUESTION_TYPE_LABELS[t]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={row.count}
                    onChange={e =>
                      setDmiSpecRows(prev =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                                ...r,
                                count: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                              }
                            : r
                        )
                      )
                    }
                    className="border-border text-foreground h-10 w-20 rounded-[10px] border bg-white text-center text-sm font-medium"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="text-muted-foreground h-9 w-9 shrink-0 hover:text-red-500"
                    disabled={dmiSpecRows.length <= 1}
                    onClick={() => setDmiSpecRows(prev => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 rounded-[10px] border border-white bg-[#22C55E] px-6 text-sm font-medium text-white hover:border-[#22C55E] hover:bg-white hover:text-[#22C55E]"
                onClick={() => setDmiSpecRows(prev => [...prev, { type: 'short', count: 3 }])}
              >
                <Plus className="mr-1 h-4 w-4" /> Add type
              </Button>
            </div>

            <DialogFooter className="gap-3">
              <Button variant="modal-secondary-dark" onClick={() => setDmiSpecDialog(null)}>
                Cancel
              </Button>
              <Button
                variant="modal-primary-dark"
                onClick={handleConfirmDmiSpec}
                disabled={dmiGenerating}
              >
                {dmiGenerating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Generate
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Content-source chooser — shown when a PDF is attached but the text box
            was edited to differ from the doc's extraction. */}
        <Dialog
          open={!!dmiSourceDialog}
          onOpenChange={open => {
            if (!open) setDmiSourceDialog(null)
          }}
        >
          <DialogContent className="border-border max-w-md border shadow-2xl">
            <DialogHeader className="text-center">
              <DialogTitle className="mx-auto text-center text-white">
                Which content should the DMI use?
              </DialogTitle>
              <DialogDescription className="text-white/80">
                This has both an attached document and edited text, and they differ. Pick the one to
                generate from.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-3 px-6 py-4">
              <button
                type="button"
                onClick={handleChooseDmiDocument}
                className="border-border flex flex-col items-start gap-1 rounded-xl border bg-white p-4 text-left shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <span className="text-foreground flex items-center gap-2 font-semibold">
                  <FileText className="h-4 w-4 text-indigo-600" /> The attached document
                </span>
                <span className="text-xs text-slate-500">
                  Read the original file directly — most accurate for a real paper. Ignores edits in
                  the text box.
                </span>
              </button>
              <button
                type="button"
                onClick={handleChooseDmiTypedText}
                className="border-border flex flex-col items-start gap-1 rounded-xl border bg-white p-4 text-left shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                <span className="text-foreground flex items-center gap-2 font-semibold">
                  <Type className="h-4 w-4 text-indigo-600" /> The typed text
                </span>
                <span className="text-xs text-slate-500">
                  Generate from exactly what's in the text box — uses your edits/additions and
                  ignores the file.
                </span>
              </button>
            </div>
          </DialogContent>
        </Dialog>

        {/* DMI Version Preview Modal */}
        <Dialog
          open={!!previewDmiVersion}
          onOpenChange={open => {
            if (!open) setPreviewDmiVersion(null)
          }}
        >
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>DMI Preview — Version {previewDmiVersion?.versionNumber}</DialogTitle>
              <DialogDescription>
                {previewDmiVersion?.items?.length ?? 0} question
                {(previewDmiVersion?.items?.length ?? 0) !== 1 ? 's' : ''} ·{' '}
                {previewDmiVersion
                  ? new Date(previewDmiVersion.createdAt).toLocaleDateString()
                  : ''}
              </DialogDescription>
            </DialogHeader>
            <div className="pt-4">
              <div className="text-foreground max-h-[500px] overflow-y-auto rounded-[14px] border border-[rgba(226,232,240,0.9)] bg-white p-4 shadow-[0_10px_24px_rgba(15,23,42,0.16)]">
                {!previewDmiVersion || (previewDmiVersion.items?.length ?? 0) === 0 ? (
                  <div className="text-muted-foreground py-6 text-center text-sm">
                    No questions in this version.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {(previewDmiVersion.items ?? []).map((item, idx) => (
                      <div key={item.id} className="bg-background rounded-lg border p-4">
                        <div className="text-foreground mb-2 text-sm font-semibold">
                          Question {item.questionLabel ?? item.questionNumber}
                        </div>
                        <div className="text-foreground text-sm">{item.questionText}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="modal-primary-dark"
                onClick={() => {
                  if (previewDmiVersion) {
                    handleLoadDmiVersion(previewDmiVersion)
                  }
                  setPreviewDmiVersion(null)
                }}
              >
                Load This Version
              </Button>
              <Button variant="modal-secondary-dark" onClick={() => setPreviewDmiVersion(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* "View DMI" modal — opened from the Classroom toolbar button (next to
            the answer input). Uses the hoisted liveDmiItems. */}
        {mainTab === 'live' &&
          liveDmiItems.length > 0 &&
          (() => {
            const totalMarks = liveDmiItems.reduce(
              (sum, it) => sum + (typeof it.marks === 'number' && it.marks > 0 ? it.marks : 1),
              0
            )
            // Only offer the reveal toggle when there is actually a key to hide.
            const hasAnswerKey = liveDmiItems.some(it => it.answer || it.rubric)
            return (
              <>
                <Dialog open={showLiveDmiModal} onOpenChange={setShowLiveDmiModal}>
                  <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                      <DialogTitle>Loaded DMI</DialogTitle>
                      <DialogDescription>
                        {liveDmiItems.length} question{liveDmiItems.length === 1 ? '' : 's'} ·{' '}
                        {totalMarks} mark{totalMarks === 1 ? '' : 's'} total
                      </DialogDescription>
                    </DialogHeader>
                    {hasAnswerKey && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                        <span className="text-xs text-amber-800">
                          {showLiveDmiAnswers
                            ? 'Answer key visible — students share your screen.'
                            : 'Answer key hidden.'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowLiveDmiAnswers(v => !v)}
                          className="shrink-0 rounded-full border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
                        >
                          {showLiveDmiAnswers ? 'Hide answers' : 'Show answers'}
                        </button>
                      </div>
                    )}
                    <div className="text-foreground max-h-[500px] space-y-3 overflow-y-auto rounded-[14px] border border-[rgba(226,232,240,0.9)] bg-white p-4">
                      {liveDmiItems.map((item, idx) => {
                        // For mcq the answer key is a letter (A–E); map it to the
                        // option index so we can highlight the correct choice.
                        const correctIdx =
                          showLiveDmiAnswers && item.questionType === 'mcq' && item.answer
                            ? item.answer.trim().toUpperCase().charCodeAt(0) - 65
                            : -1
                        return (
                          <div key={item.id || idx} className="bg-background rounded-lg border p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-foreground text-sm font-medium">
                                {(item.questionLabel ?? item.questionNumber)
                                  ? `${item.questionLabel ?? item.questionNumber}. `
                                  : ''}
                                {item.questionText}
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                                  {typeof item.marks === 'number' && item.marks > 0
                                    ? item.marks
                                    : 1}{' '}
                                  {(typeof item.marks === 'number' && item.marks > 0
                                    ? item.marks
                                    : 1) === 1
                                    ? 'mark'
                                    : 'marks'}
                                </span>
                                {item.questionType && item.questionType !== 'long' && (
                                  <span className="text-muted-foreground rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-medium">
                                    {item.questionType}
                                  </span>
                                )}
                              </div>
                            </div>
                            {Array.isArray(item.options) && item.options.length > 0 && (
                              <ul className="text-muted-foreground mt-1.5 space-y-0.5 pl-1 text-xs">
                                {item.options.map((o, i) => (
                                  <li
                                    key={i}
                                    className={
                                      i === correctIdx
                                        ? 'rounded bg-emerald-100 px-1 font-semibold text-emerald-800'
                                        : ''
                                    }
                                  >
                                    <span className="mr-1 font-semibold text-slate-500">
                                      {String.fromCharCode(97 + i)})
                                    </span>
                                    {o}
                                    {i === correctIdx && ' ✓'}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {showLiveDmiAnswers && item.answer && (
                              <p className="mt-2 rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-800">
                                <span className="font-semibold">Answer:</span> {item.answer}
                              </p>
                            )}
                            {showLiveDmiAnswers && item.rubric && (
                              <p className="mt-1 rounded bg-sky-50 px-2 py-1 text-xs text-sky-800">
                                <span className="font-semibold">Marking:</span> {item.rubric}
                              </p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                    <DialogFooter>
                      {/* Edit marks & answers for the loaded DMI — works for both
                          task and assessment DMIs, the entry point tasks lacked.
                          Only when there's editable builder state to write back. */}
                      {canEdit && (assessmentDmiItems.length > 0 || taskDmiItems.length > 0) && (
                        <Button
                          variant="modal-secondary-dark"
                          onClick={() => {
                            setShowLiveDmiModal(false)
                            setDmiEditor({
                              source: assessmentDmiItems.length > 0 ? 'assessment' : 'task',
                            })
                          }}
                        >
                          Edit marks &amp; answers
                        </Button>
                      )}
                      <Button
                        variant="modal-secondary-dark"
                        onClick={() => setShowLiveDmiModal(false)}
                      >
                        Close
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </>
            )
          })()}

        {/* Live assessment document popup — opened from the chat-style document
            card in the live classroom view. */}
        <Dialog
          open={!!liveDocPopup}
          onOpenChange={open => {
            if (!open) setLiveDocPopup(null)
          }}
        >
          <DialogContent className="flex h-[85vh] w-[90vw] max-w-4xl flex-col p-0 sm:max-w-4xl">
            <DialogHeader className="px-4 pt-4">
              <DialogTitle>{liveDocPopup?.fileName || 'Document'}</DialogTitle>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-hidden px-4 pb-4">
              {liveDocPopup?.fileUrl || liveDocPopup?.fileKey ? (
                <PDFViewer
                  key={`${liveDocPopup?.fileUrl || liveDocPopup?.fileKey || 'live-doc'}-${pdfRestoreKey}`}
                  fileUrl={liveDocPopup?.fileUrl || ''}
                  fileKey={liveDocPopup?.fileKey ?? undefined}
                  className="h-full w-full"
                  fitToScreen
                  onRestore={handleRestoreDocument}
                />
              ) : (
                <p className="text-muted-foreground h-full overflow-y-auto whitespace-pre-wrap p-4 text-sm">
                  {liveDocPopup?.fileName
                    ? 'This document is unavailable. Re-upload it.'
                    : 'No document to display.'}
                </p>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {/* PPT Upload Options Dialog */}
        <Dialog
          open={pptUploadDialog.isOpen}
          onOpenChange={open => {
            if (!open) setPptUploadDialog({ isOpen: false, file: null, target: null })
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-orange-500" />
                PowerPoint Upload Options
              </DialogTitle>
              <DialogDescription>
                How would you like to use &quot;{pptUploadDialog.file?.name}&quot;?
              </DialogDescription>
            </DialogHeader>
            <div className="pt-4">
              <div className="text-foreground space-y-4 rounded-[14px] border border-[rgba(226,232,240,0.9)] bg-white p-5 shadow-[0_10px_24px_rgba(15,23,42,0.16)]">
                <Button
                  variant="outline"
                  className="h-auto w-full justify-start gap-3 px-4 py-4"
                  onClick={() => handlePptOption('extract')}
                >
                  <div className="bg-primary-100 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg">
                    <span className="text-lg">📄</span>
                  </div>
                  <div className="text-left">
                    <p className="font-medium">Extract Text Content</p>
                    <p className="text-muted-foreground text-sm">
                      Parse the slides and extract all text content for editing
                    </p>
                  </div>
                </Button>
                <Button
                  variant="outline"
                  className="h-auto w-full justify-start gap-3 px-4 py-4"
                  onClick={() => handlePptOption('embed')}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-orange-100">
                    <span className="text-lg">🖼️</span>
                  </div>
                  <div className="text-left">
                    <p className="font-medium">Display as Presentation</p>
                    <p className="text-muted-foreground text-sm">
                      Keep the file as a presentation to display slides during class
                    </p>
                  </div>
                </Button>
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="modal-secondary-dark"
                onClick={() => setPptUploadDialog({ isOpen: false, file: null, target: null })}
              >
                Cancel
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {/* Global Info/Alert Dialog */}
        <Dialog
          open={alertDialog.open}
          onOpenChange={open => setAlertDialog(prev => ({ ...prev, open }))}
        >
          <DialogContent className="rounded-2xl border-orange-200 sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-orange-700">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-orange-100 text-orange-700">
                  !
                </span>
                {alertDialog.title}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground text-base">
                {alertDialog.message}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="modal-secondary"
                onClick={() => setAlertDialog(prev => ({ ...prev, open: false }))}
              >
                Understood
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    )
  }
)
