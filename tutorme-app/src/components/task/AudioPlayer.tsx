'use client'

/**
 * AudioPlayer — render an audio track with native playback controls.
 *
 * Used by task slides, extensions, and anywhere else a stored audio track
 * should be playable.
 */

import { Headphones } from 'lucide-react'
import { resolveDocDisplayUrl, type DocSource } from '@/lib/storage/doc-url'

export interface AudioPlayerTrack {
  fileName?: string | null
  fileUrl?: string | null
  fileKey?: string | null
  mimeType?: string | null
}

interface AudioPlayerProps {
  track: AudioPlayerTrack | null | undefined
  className?: string
}

export function AudioPlayer({ track, className }: AudioPlayerProps) {
  if (!track) return null

  const url = resolveDocDisplayUrl(track as DocSource)
  if (!url) return null

  const name = track.fileName || 'Audio track'

  return (
    <div
      className={
        className ??
        'border-border flex items-center gap-3 rounded-xl border bg-white p-3 shadow-sm'
      }
    >
      <Headphones className="text-muted-foreground h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-foreground truncate text-xs font-medium">{name}</p>
        {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
        <audio
          controls
          preload="metadata"
          src={url}
          className="[&::-webkit-media-controls-panel]:bg-background mt-1 h-8 w-full"
        />
      </div>
    </div>
  )
}
