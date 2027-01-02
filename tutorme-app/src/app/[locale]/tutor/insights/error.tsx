'use client'

import { useEffect } from 'react'

/**
 * Segment-level error boundary for /tutor/insights.
 *
 * Catches any client render error in this route (including ones thrown above the
 * in-tree PanelErrorBoundary, e.g. in the page component itself) so a crash
 * degrades to a recoverable message instead of the blank global "Application
 * error" screen. Logs the error (message + digest) for diagnosis.
 */
export default function InsightsError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[insights/error] route error:', error, 'digest:', error?.digest)
  }, [error])

  return (
    <div className="bg-background flex min-h-screen w-full flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-foreground text-base font-semibold">
        Something went wrong loading the insights builder.
      </p>
      <p className="text-muted-foreground max-w-md text-sm">
        {error?.message || 'An unexpected error occurred.'}
      </p>
      <div className="flex gap-2">
        <button
          onClick={reset}
          className="bg-primary-500 hover:bg-primary-600 rounded-md px-4 py-2 text-sm font-medium text-white"
        >
          Try again
        </button>
        <button
          onClick={() => {
            window.location.href = '/tutor/dashboard'
          }}
          className="border-input text-foreground hover:bg-background rounded-md border bg-white px-4 py-2 text-sm font-medium"
        >
          Back to dashboard
        </button>
      </div>
    </div>
  )
}
