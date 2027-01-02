'use client'

import * as React from 'react'
import { useRef, useState, useCallback } from 'react'
import { Globe } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { type CalendarView } from '@/app/[locale]/tutor/dashboard/components/InteractiveCalendar'

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Vancouver',
  'America/Mexico_City',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Moscow',
  'Europe/Istanbul',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Australia/Sydney',
  'Pacific/Auckland',
]

function formatTimezoneLabel(tz: string) {
  const parts = tz.split('/')
  const city = parts[parts.length - 1]?.replace(/_/g, ' ') || tz
  return { city }
}

interface SessionCalendarPanelTab {
  value: string
  label: string
  icon?: React.ComponentType<{ className?: string }>
}

interface SessionCalendarPanelProps {
  value: string
  onValueChange: (value: string) => void
  tabs: SessionCalendarPanelTab[]
  children?: React.ReactNode
  showCalendarControls?: boolean
  calendarView?: CalendarView
  onCalendarViewChange?: (view: CalendarView) => void
  timezone?: string
  onTimezoneChange?: (tz: string) => void
  variant?: 'blue' | 'apricot' | 'charcoal'
  className?: string
}

export function SessionCalendarPanel({
  value,
  onValueChange,
  tabs,
  children,
  showCalendarControls = false,
  calendarView,
  onCalendarViewChange,
  timezone,
  onTimezoneChange,
  variant = 'blue',
  className: _className,
}: SessionCalendarPanelProps) {
  const listRef = useRef<HTMLDivElement>(null)
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0 })
  const _activeIndex = tabs.findIndex(tab => tab.value === value)
  const activeTextColor =
    variant === 'apricot'
      ? 'hsl(var(--role-student))'
      : variant === 'charcoal'
        ? 'hsl(var(--foreground))'
        : 'hsl(var(--role-tutor))'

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
    // Defer to next frame so Radix UI has time to update data-state attributes
    const id = requestAnimationFrame(() => {
      updatePillPosition()
    })
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  React.useEffect(() => {
    const id = setTimeout(updatePillPosition, 100)
    return () => clearTimeout(id)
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
    <Card
      hoverable={false}
      className={cn(
        'shadow-hover-lift flex h-full flex-col rounded-2xl border border-[#E5E7EB] bg-white p-5 ring-1 ring-black/5',
        _className
      )}
    >
      <Tabs value={value} onValueChange={onValueChange} className="flex h-full w-full flex-col">
        <div className="flex-shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList
              ref={listRef}
              className={cn(
                'relative flex gap-1.5 rounded-xl p-1.5',
                variant === 'apricot'
                  ? 'from-role-student to-role-student-strong bg-gradient-to-r'
                  : variant === 'charcoal'
                    ? 'bg-[#1F2933]'
                    : 'from-role-tutor to-role-tutor-strong bg-gradient-to-r'
              )}
            >
              {tabs.map(tab => (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className={cn(
                    'relative z-10 flex-1 rounded-lg text-white/80 transition-colors hover:text-white data-[state=active]:bg-transparent data-[state=active]:shadow-none',
                    variant === 'apricot'
                      ? 'data-[state=active]:!text-role-student !text-white/90 hover:!text-white'
                      : variant === 'charcoal'
                        ? 'data-[state=active]:!text-[#1F2933]'
                        : 'data-[state=active]:!text-[#3B82F6]'
                  )}
                  style={{ color: tab.value === value ? activeTextColor : undefined }}
                >
                  {tab.icon && <tab.icon className="mr-1.5 h-4 w-4" />}
                  {tab.label}
                </TabsTrigger>
              ))}
              <div
                className="absolute bottom-1.5 top-1.5 rounded-lg bg-white shadow-sm transition-all duration-300 ease-out"
                style={{
                  left: pillStyle.left,
                  width: pillStyle.width,
                  transitionProperty: 'left, width',
                }}
              />
            </TabsList>

            {showCalendarControls && (
              <div className="flex items-center gap-2">
                <div className="grid h-9 min-w-[180px] grid-cols-3 rounded-xl bg-[#2D2B4E] p-1">
                  {(['day', 'week', 'month'] as CalendarView[]).map(v => (
                    <button
                      key={v}
                      onClick={() => onCalendarViewChange?.(v)}
                      className={cn(
                        'flex items-center justify-center rounded-lg text-xs font-medium capitalize transition-colors',
                        calendarView === v
                          ? 'bg-white text-black shadow-sm'
                          : 'text-white/70 hover:text-white'
                      )}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <Select value={timezone} onValueChange={onTimezoneChange}>
                  <SelectTrigger className="h-9 w-[150px] rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-700 shadow-sm transition-all duration-200 hover:border-slate-400 hover:bg-slate-100 hover:shadow-md focus-visible:shadow-none">
                    <Globe className="mr-1.5 h-3.5 w-3.5 text-slate-500" />
                    <SelectValue placeholder="Timezone" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[280px] w-[var(--radix-select-trigger-width)] rounded-lg border border-slate-200 !bg-white !bg-none p-1.5 !text-slate-700 shadow-lg">
                    {COMMON_TIMEZONES.map(tz => {
                      const { city } = formatTimezoneLabel(tz)
                      return (
                        <SelectItem
                          key={tz}
                          value={tz}
                          className="!hover:bg-slate-100 rounded-md text-xs !text-slate-700"
                        >
                          {city}
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col pb-3 pt-3">{children}</div>
      </Tabs>
    </Card>
  )
}
