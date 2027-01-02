'use client'

/**
 * TaskDocumentCard — the task document (PDF/image/HTML) shown for a deployed TASK.
 *
 * Two modes:
 *  - Collapsible (default): renders full while the chat is empty, then collapses
 *    into a pinned, re-expandable "document" card once the student has started
 *    chatting, so the whole panel reads as one conversation. Used by the student
 *    Classroom (TaskChatPanel) and the tutor Test-tab preview (TestTaskChat) so
 *    the tutor previews exactly what students see.
 *  - `alwaysOpen`: renders just the viewer (no toggle), filling its container.
 *    Used by the non-chat task view, so both flows share one renderer and one
 *    "document unavailable" message.
 *
 * For documents auto-generated from typed text, the original HTML is rendered
 * directly so links stay clickable and link-preview cards remain interactive.
 */

import { useEffect, useId, useRef, useState } from 'react'
import { FileText, ChevronDown, ChevronRight } from 'lucide-react'
import { PDFViewer } from '@/components/pdf/PDFViewer'
import { LinkPreviewCard } from '@/components/link-preview/LinkPreviewCard'
import { AudioPlayer, type AudioPlayerTrack } from '@/components/task/AudioPlayer'
import {
  resolveDocDisplayUrl,
  isDocDisplayable,
  resolveImageUrlsInHtml,
} from '@/lib/storage/doc-url'
import { sanitizeSlideHtml } from '@/app/[locale]/tutor/dashboard/components/sanitize-slide-html'
import { cn } from '@/lib/utils'
import type { LinkPreviewItem } from '@/lib/link-preview/types'

export interface TaskDocumentSource {
  fileName?: string | null
  fileUrl?: string | null
  fileKey?: string | null
  mimeType?: string | null
}

const ACCENTS = {
  orange: {
    border: 'border-orange-100',
    hover: 'hover:bg-orange-50/50',
    icon: 'text-role-student',
  },
  violet: { border: 'border-violet-100', hover: 'hover:bg-violet-50/50', icon: 'text-violet-600' },
} as const

export function TaskDocumentCard({
  sourceDocument,
  /** Default open state before the viewer is manually toggled (typically
   *  `!hasSentMessage`): full while the chat is empty, collapsed after.
   *  Ignored when `alwaysOpen`. */
  autoOpen = false,
  accent = 'orange',
  /** Render just the viewer (no collapsible header), filling the container. */
  alwaysOpen = false,
  /** Original HTML content for documents auto-generated from typed text. */
  htmlContent,
  /** Visual link-preview cards overlaid on the slide canvas. */
  linkPreviews,
  /** True when the backing document was auto-generated from typed text. */
  generatedFromText = false,
  /** Optional audio track played alongside the document. */
  audioTrack,
}: {
  sourceDocument?: TaskDocumentSource | null
  autoOpen?: boolean
  accent?: keyof typeof ACCENTS
  alwaysOpen?: boolean
  htmlContent?: string
  linkPreviews?: LinkPreviewItem[]
  generatedFromText?: boolean
  audioTrack?: AudioPlayerTrack | null
}) {
  // Manual toggle overrides the auto (message-driven) state. Deriving the shown
  // state instead of syncing it via an effect keeps it flicker-free.
  const [manualOpen, setManualOpen] = useState<boolean | null>(null)
  const regionId = useId()

  const hasDocument = !!sourceDocument
  const hasAudio = !!audioTrack?.fileKey || !!audioTrack?.fileUrl

  if (!hasDocument && !hasAudio) return null

  const rawUrl = sourceDocument?.fileUrl || ''
  // Always resolve to a durable same-origin URL: streams by object key through
  // our proxy (no signed/public URL, so it never expires), recovering the key
  // from the stored URL when no fileKey was persisted. See resolveDocDisplayUrl.
  const url = hasDocument ? resolveDocDisplayUrl(sourceDocument) : ''
  // A blob: URL only resolves in the uploader's browser and an empty URL never
  // reached storage — those are unavailable to the viewer.
  const loadable = hasDocument ? isDocDisplayable(sourceDocument) : false
  const name = sourceDocument?.fileName || 'Task document'
  const isPdf = hasDocument
    ? sourceDocument.mimeType === 'application/pdf' ||
      (!sourceDocument.mimeType && /\.pdf($|\?|#)/i.test(sourceDocument.fileName || rawUrl)) ||
      /\.pdf($|\?|#)/i.test(sourceDocument.fileKey || '')
    : false
  const isImage = !!sourceDocument?.mimeType?.startsWith('image/')
  const styles = ACCENTS[accent]

  const showHtmlView = generatedFromText && !!htmlContent?.trim()

  // The actual document view (or a clear "unavailable" notice instead of a
  // silently blank frame). Shared by both modes so the fallback is consistent.
  const viewer = !hasDocument ? null : !loadable ? (
    <div className="bg-background flex h-full flex-col items-center justify-center gap-2 rounded-lg border p-4 text-center">
      <FileText className="text-muted-foreground h-8 w-8" />
      <p className="text-muted-foreground text-sm">
        This document is unavailable. Ask your tutor to re-deploy it.
      </p>
    </div>
  ) : showHtmlView ? (
    <GeneratedTextViewer htmlContent={htmlContent} linkPreviews={linkPreviews} />
  ) : isPdf ? (
    <PDFViewer
      fileUrl={url}
      fileKey={sourceDocument?.fileKey ?? undefined}
      className="h-full w-full"
    />
  ) : isImage ? (
    <div className="bg-background flex h-full items-center justify-center p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={name} className="max-h-full max-w-full object-contain" />
    </div>
  ) : (
    <div className="flex h-full flex-col items-center justify-center gap-2">
      <FileText className="text-primary-500 h-8 w-8" />
      <a href={url} target="_blank" rel="noreferrer" className="text-primary-500 text-sm underline">
        Open document
      </a>
    </div>
  )

  const audioPlayer = hasAudio ? <AudioPlayer track={audioTrack} className="mb-3" /> : null

  // Non-collapsible: just the viewer, filling whatever height the caller sets.
  if (alwaysOpen) {
    return (
      <div className="h-full w-full" id={regionId}>
        {audioPlayer}
        {hasDocument ? viewer : null}
      </div>
    )
  }

  const open = manualOpen ?? autoOpen

  return (
    <>
      {audioPlayer}
      {hasDocument && (
        <div className={cn('shrink-0 border-b bg-white', styles.border)}>
          <button
            type="button"
            onClick={() => setManualOpen(!open)}
            aria-expanded={open}
            aria-controls={regionId}
            className={cn(
              'flex w-full items-center gap-2 px-4 py-2 text-left transition-colors',
              styles.hover
            )}
          >
            <FileText className={cn('h-4 w-4 shrink-0', styles.icon)} />
            <span className="text-foreground min-w-0 flex-1 truncate text-sm font-medium">
              {name}
            </span>
            <span className="text-muted-foreground text-xs">{open ? 'Hide' : 'Click to view'}</span>
            {open ? (
              <ChevronDown className="text-muted-foreground h-4 w-4 shrink-0" />
            ) : (
              <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0" />
            )}
          </button>
          {open && (
            <div
              id={regionId}
              className={cn('h-[42vh] max-h-[560px] min-h-[220px] w-full border-t', styles.border)}
            >
              {viewer}
            </div>
          )}
        </div>
      )}
    </>
  )
}

function GeneratedTextViewer({
  htmlContent,
  linkPreviews,
}: {
  htmlContent?: string
  linkPreviews?: LinkPreviewItem[]
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const measure = () => {
      const rect = containerRef.current?.getBoundingClientRect()
      if (rect) setSize({ width: rect.width, height: rect.height })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  if (!htmlContent?.trim()) {
    return (
      <div className="bg-background flex h-full flex-col items-center justify-center gap-2 rounded-lg border p-4 text-center">
        <FileText className="text-muted-foreground h-8 w-8" />
        <p className="text-muted-foreground text-sm">This document has no content.</p>
      </div>
    )
  }

  // Use the same sanitizer that builds the printable PDF so the viewer and the
  // snapshot stay visually identical. Then rewrite any pasted-image src values
  // to durable same-origin URLs so they survive signed-URL expiry.
  const sanitized =
    typeof document !== 'undefined'
      ? resolveImageUrlsInHtml(sanitizeSlideHtml(htmlContent))
      : htmlContent

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-white">
      <div className="absolute inset-0 overflow-y-auto p-8">
        <div
          className="prose prose-slate max-w-none text-lg leading-relaxed"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: sanitized }}
        />
      </div>
      {size.width > 0 &&
        (linkPreviews ?? []).map(item => (
          <LinkPreviewCard
            key={item.id}
            item={item}
            containerWidth={size.width}
            containerHeight={size.height}
            onChange={() => {}}
            onRemove={() => {}}
            readOnly
          />
        ))}
    </div>
  )
}
