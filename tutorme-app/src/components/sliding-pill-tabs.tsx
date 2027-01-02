'use client'

import * as React from 'react'
import { useRef, useState, useCallback } from 'react'
import { cn } from '@/lib/utils'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'

export interface SlidingPillTab {
  value: string
  label: string
  disabled?: boolean
  badge?: number
  icon?: React.ReactNode
}

interface SlidingPillTabsListProps {
  value: string
  tabs: SlidingPillTab[]
  variant?: 'charcoal' | 'gray' | 'white'
  className?: string
  listClassName?: string
  triggerClassName?: string
  pillClassName?: string
}

const VARIANT_STYLES = {
  charcoal: {
    list: 'bg-foreground',
    trigger:
      'text-white/80 hover:text-white data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:!text-foreground',
    pill: 'bg-white shadow-sm',
  },
  gray: {
    list: 'bg-muted',
    trigger:
      'text-foreground hover:bg-white hover:text-foreground data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:!text-white',
    pill: 'bg-gray-800',
  },
  white: {
    list: 'bg-white',
    trigger:
      'text-foreground hover:bg-muted data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:!text-white',
    pill: 'bg-gradient-to-br from-role-tutor to-role-tutor-strong shadow-sm',
  },
}

export function SlidingPillTabsList({
  value,
  tabs,
  variant = 'charcoal',
  className,
  listClassName,
  triggerClassName,
  pillClassName,
}: SlidingPillTabsListProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number } | null>(null)
  const styles = VARIANT_STYLES[variant]

  const updatePillPosition = useCallback(() => {
    const list = listRef.current
    if (!list) return
    const triggers = Array.from(list.querySelectorAll('[role="tab"]'))
    const active = triggers.find(t => t.getAttribute('data-state') === 'active')
    if (!active) return
    const rect = active.getBoundingClientRect()
    const listRect = list.getBoundingClientRect()
    setPillStyle({
      left: rect.left - listRect.left,
      width: rect.width,
    })
  }, [])

  React.useLayoutEffect(() => {
    const id = requestAnimationFrame(() => {
      updatePillPosition()
    })
    return () => cancelAnimationFrame(id)
  }, [value, updatePillPosition])

  React.useEffect(() => {
    const timeoutId = setTimeout(updatePillPosition, 100)
    return () => clearTimeout(timeoutId)
  }, [updatePillPosition])

  React.useEffect(() => {
    const handleResize = () => updatePillPosition()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [updatePillPosition])

  React.useEffect(() => {
    const list = listRef.current
    if (!list) return
    const ro = new ResizeObserver(() => updatePillPosition())
    ro.observe(list)
    return () => ro.disconnect()
  }, [updatePillPosition])

  return (
    <TabsList
      ref={listRef}
      className={cn('relative flex w-full gap-1.5 rounded-xl p-1.5', styles.list, listClassName)}
    >
      {tabs.map(tab => (
        <TabsTrigger
          key={tab.value}
          value={tab.value}
          disabled={tab.disabled}
          className={cn(
            'relative z-10 flex-1 rounded-lg text-xs font-medium transition-colors',
            styles.trigger,
            triggerClassName
          )}
        >
          <span className="flex items-center justify-center gap-1.5">
            {tab.icon}
            {tab.label}
            {!!tab.badge && tab.badge > 0 && (
              <span
                className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white"
                title={`${tab.badge} new submission${tab.badge === 1 ? '' : 's'}`}
              >
                {tab.badge}
              </span>
            )}
          </span>
        </TabsTrigger>
      ))}
      {pillStyle && (
        <div
          className={cn('absolute bottom-1.5 top-1.5 rounded-lg', styles.pill, pillClassName)}
          style={{
            left: pillStyle.left,
            width: pillStyle.width,
            transition: 'left 300ms ease-out, width 300ms ease-out',
          }}
        />
      )}
    </TabsList>
  )
}
