'use client'

import { useMemo, useState, useEffect, useRef } from 'react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { LucideIcon } from 'lucide-react'
import { SupportAiAssistant } from './support-ai-assistant'

export interface TopicItem {
  title: string
  description: string
}

export interface Topic {
  value: string
  title: string
  description: string
  icon: LucideIcon
  items: TopicItem[]
}

interface SupportPageProps {
  subtitle: string
  heroGradient: string
  topics: Topic[]
  role: 'student' | 'tutor'
}

export function SupportPage({ subtitle, heroGradient, topics, role }: SupportPageProps) {
  const [activeTopic, setActiveTopic] = useState(topics[0]?.value ?? '')
  const showAssistant = ['faq', 'getting-started', 'policies'].includes(activeTopic)
  const activeTopicData = useMemo(
    () => topics.find(t => t.value === activeTopic) || topics[0],
    [activeTopic, topics]
  )

  const contentRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (contentRef.current) {
      contentRef.current.scrollTop = 0
    }
  }, [activeTopic])

  return (
    <div className="flex h-full min-h-full flex-col px-3 pb-0 pt-2 lg:px-4 lg:pt-0">
      {/* Hero */}
      <section
        className={cn(
          'relative mb-4 flex-shrink-0 overflow-hidden rounded-[20px] border border-white/10 p-5 shadow-[0_12px_40px_-4px_rgba(0,0,0,0.22)] ring-1 ring-white/20',
          heroGradient
        )}
      >
        <div className="text-center">
          <h1 className="text-xl font-bold text-white">Support</h1>
          <p className="mt-1 text-sm text-white/70">{subtitle}</p>
        </div>
      </section>

      {/* Lower panel */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden pb-0.5">
        <Card className="flex h-full flex-col overflow-hidden bg-white shadow-[0_18px_60px_rgba(0,0,0,0.16)] ring-1 ring-black/5">
          {/* Mode selector cards */}
          <div className="grid flex-shrink-0 grid-cols-2 gap-3 p-5 pb-3 sm:grid-cols-4">
            {topics.map(topic => {
              const Icon = topic.icon
              const isActive = activeTopic === topic.value
              return (
                <Card
                  key={topic.value}
                  onClick={() => setActiveTopic(topic.value)}
                  className={cn(
                    'border-border flex cursor-pointer items-center gap-3 rounded-xl border bg-white p-3 shadow-[0_2px_8px_rgba(0,0,0,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-lg',
                    isActive && 'ring-primary-500 ring-2'
                  )}
                >
                  <Icon className="text-primary-500 h-8 w-8 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-foreground text-sm font-semibold">{topic.title}</h3>
                    <p className="text-muted-foreground truncate text-xs">{topic.description}</p>
                  </div>
                </Card>
              )
            })}
          </div>

          {/* Content + Assistant */}
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-hidden p-5 sm:flex-row">
            {/* FAQ / Content panel */}
            <Card className="shadow-elevation-2 border-border flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-white">
              <div className="border-border flex-shrink-0 border-b p-4">
                <h2 className="text-foreground text-lg font-semibold">{activeTopicData.title}</h2>
                <p className="text-muted-foreground text-sm">{activeTopicData.description}</p>
              </div>
              <div
                ref={contentRef}
                className="scrollbar-hide flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5"
              >
                {activeTopicData.items.map((item, idx) => (
                  <div key={idx} className="border-border bg-background/50 rounded-xl border p-5">
                    <h4 className="text-foreground font-medium">{item.title}</h4>
                    <p className="text-muted-foreground mt-1 text-sm">{item.description}</p>
                  </div>
                ))}
              </div>
            </Card>

            {/* AI Assistant panel */}
            {showAssistant && (
              <div className="shadow-elevation-2 border-border flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-white">
                <SupportAiAssistant role={role} />
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  )
}
