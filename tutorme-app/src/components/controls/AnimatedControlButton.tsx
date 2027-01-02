'use client'

import { useState } from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'

export const actionButtonBase =
  'flex h-8 w-full items-center justify-center gap-2 rounded-lg bg-white/10 px-3 text-xs font-semibold leading-none text-white transition-colors focus-visible:ring-2 focus-visible:ring-white/30 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white disabled:hover:bg-white/10'

/**
 * On standard-resolution screens the browser rounds 12px Fira Sans up to 1px above
 * the middle of its line, so a label looks high next to its icon. Nudge it down there
 * only: on scaled / high-resolution screens the same nudge would leave it too low.
 */
export const controlLabelAlign = 'relative [@media(max-resolution:1.2dppx)]:top-px'

interface AnimatedControlButtonProps {
  icon: React.ReactNode
  label: string
  className?: string
  onClick?: () => void
  disabled?: boolean
  /** Compact mode: fixed auto width, label always visible, no hover expansion. */
  compact?: boolean
}

export function AnimatedControlButton({
  icon,
  label,
  className,
  onClick,
  disabled: buttonDisabled,
  compact,
}: AnimatedControlButtonProps) {
  const [hovered, setHovered] = useState(false)
  if (compact) {
    return (
      <motion.button
        type="button"
        disabled={buttonDisabled}
        onClick={onClick}
        onHoverStart={() => setHovered(true)}
        onHoverEnd={() => setHovered(false)}
        whileTap={{ scale: 0.96 }}
        className={cn(
          actionButtonBase,
          'relative h-8 w-auto shrink-0 gap-1.5 px-2.5 text-[10px]',
          className
        )}
      >
        {icon}
        <span className="whitespace-nowrap">{label}</span>
      </motion.button>
    )
  }
  return (
    <motion.button
      type="button"
      disabled={buttonDisabled}
      onClick={onClick}
      onHoverStart={() => setHovered(true)}
      onHoverEnd={() => setHovered(false)}
      className={cn(actionButtonBase, 'relative overflow-hidden', className)}
    >
      <span className="flex items-center justify-center gap-2">
        {icon}
        <motion.span
          className={cn(controlLabelAlign, 'overflow-hidden whitespace-nowrap')}
          initial={{ opacity: 0, width: 0 }}
          animate={{
            opacity: hovered && !buttonDisabled ? 1 : 0,
            width: hovered && !buttonDisabled ? 'auto' : 0,
          }}
          transition={{ type: 'spring', stiffness: 300, damping: 25 }}
        >
          {label}
        </motion.span>
      </span>
    </motion.button>
  )
}
