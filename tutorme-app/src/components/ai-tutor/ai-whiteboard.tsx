'use client'

import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Eraser,
  Type,
  Quote,
  Lightbulb,
  PanelRight,
  PanelRightClose,
  PanelLeftClose,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface WhiteboardItem {
  id: string
  type: 'text' | 'quote' | 'example' | 'tip'
  content: string
  timestamp: string
}

interface AIWhiteboardProps {
  items?: WhiteboardItem[]
  onClear?: () => void
  className?: string
  collapsed?: boolean
  onToggleCollapse?: () => void
  collapseDirection?: 'left' | 'right'
}

export function AIWhiteboard({
  items = [],
  onClear,
  className,
  collapsed = false,
  onToggleCollapse,
  collapseDirection = 'left',
}: AIWhiteboardProps) {
  const [activeTab, setActiveTab] = useState<'all' | 'text' | 'examples' | 'tips'>('all')

  const filteredItems = items.filter(item => {
    if (activeTab === 'all') return true
    if (activeTab === 'text') return item.type === 'text' || item.type === 'quote'
    if (activeTab === 'examples') return item.type === 'example'
    if (activeTab === 'tips') return item.type === 'tip'
    return true
  })

  const getItemIcon = (type: string) => {
    switch (type) {
      case 'quote':
        return <Quote className="h-4 w-4 text-purple-500" />
      case 'example':
        return <Lightbulb className="h-4 w-4 text-yellow-500" />
      case 'tip':
        return <Lightbulb className="h-4 w-4 text-green-500" />
      default:
        return <Type className="text-primary-500 h-4 w-4" />
    }
  }

  const getItemStyle = (type: string) => {
    switch (type) {
      case 'quote':
        return 'bg-purple-50 border-purple-200'
      case 'example':
        return 'bg-yellow-50 border-yellow-200'
      case 'tip':
        return 'bg-green-50 border-green-200'
      default:
        return 'bg-primary-50 border-primary-200'
    }
  }

  // Collapsed mode - just icon
  if (collapsed) {
    return (
      <Card className={cn('flex w-16 flex-col items-center py-3', className)}>
        <Button variant="ghost" size="icon" onClick={onToggleCollapse} className="mb-2">
          <PanelRight className="h-4 w-4" />
        </Button>

        <div className="my-2 h-px w-8 bg-gray-200" />

        <div className="flex flex-col items-center gap-2 py-2">
          <div className="bg-primary-100 text-primary-500 flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium">
            {items.length}
          </div>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-purple-100">
            <Quote className="h-4 w-4 text-purple-600" />
          </div>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-yellow-100">
            <Lightbulb className="h-4 w-4 text-yellow-700" />
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-sm font-medium">
            <span className="bg-primary-100 text-primary-500 flex h-6 w-6 items-center justify-center rounded">
              📋
            </span>
            AI Whiteboard
          </CardTitle>
          <div className="flex items-center gap-1">
            {items.length > 0 && (
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClear}>
                <Eraser className="h-4 w-4" />
              </Button>
            )}
            {onToggleCollapse && (
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onToggleCollapse}>
                {collapseDirection === 'right' ? (
                  <PanelRightClose className="h-4 w-4" />
                ) : (
                  <PanelLeftClose className="h-4 w-4" />
                )}
              </Button>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-2 flex gap-1">
          {(['all', 'text', 'examples', 'tips'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`rounded-full px-3 py-1 text-xs capitalize transition-colors ${
                activeTab === tab
                  ? 'bg-primary-500 text-white'
                  : 'bg-muted text-muted-foreground hover:bg-gray-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-64">
          {filteredItems.length === 0 ? (
            <div className="text-muted-foreground py-8 text-center">
              <p className="text-sm">Key points will appear here as you chat</p>
              <p className="mt-1 text-xs">The AI will add examples, tips, and important notes</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map(item => (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 text-sm ${getItemStyle(item.type)}`}
                >
                  <div className="flex items-start gap-2">
                    {getItemIcon(item.type)}
                    <div className="flex-1">
                      <p className="text-foreground whitespace-pre-wrap">{item.content}</p>
                      <p className="text-muted-foreground mt-1 text-xs">
                        {new Date(item.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  )
}

// Function to extract whiteboard items from AI response
export function extractWhiteboardItems(response: string): WhiteboardItem[] {
  const items: WhiteboardItem[] = []

  // Look for examples ("For example:" or "Example:")
  const exampleRegex =
    /(?:for example|example):\s*([^\n]+(?:\n(?!(?:for example|example|tip|note):)[^\n]+)*)/gi
  let match
  while ((match = exampleRegex.exec(response)) !== null) {
    items.push({
      id: `example-${Date.now()}-${items.length}`,
      type: 'example',
      content: match[1].trim(),
      timestamp: new Date().toISOString(),
    })
  }

  // Look for tips ("Tip:" or "💡")
  const tipRegex = /(?:tip|💡):?\s*([^\n]+(?:\n(?!(?:for example|example|tip|note):)[^\n]+)*)/gi
  while ((match = tipRegex.exec(response)) !== null) {
    items.push({
      id: `tip-${Date.now()}-${items.length}`,
      type: 'tip',
      content: match[1].trim(),
      timestamp: new Date().toISOString(),
    })
  }

  // Look for quotes
  const quoteRegex = /["']([^"']+)["']/g
  while ((match = quoteRegex.exec(response)) !== null) {
    if (match[1].length > 20) {
      // Only longer quotes
      items.push({
        id: `quote-${Date.now()}-${items.length}`,
        type: 'quote',
        content: `"${match[1]}"`,
        timestamp: new Date().toISOString(),
      })
    }
  }

  return items
}
