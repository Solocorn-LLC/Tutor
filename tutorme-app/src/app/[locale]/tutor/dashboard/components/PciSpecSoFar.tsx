'use client'

/**
 * PciSpecSoFar — the live "policy so far" panel for the PCI assistant chat.
 *
 * As the tutor answers the assistant's probing questions, the model reports what
 * it has captured (a partial PciSpec); this shows a CHECKLIST of every policy
 * point — captured (✓, with the value) vs still to define (○) — plus an "X of N"
 * count, so the tutor sees the marking policy taking shape AND what's left. A
 * just-captured field flashes briefly. Each captured field can be corrected
 * inline (the correction is fed back to the assistant as authoritative). It does
 * NOT finalize anything — the saved PCI is still only written when the tutor
 * applies it.
 */

import { useEffect, useRef, useState } from 'react'
import { ListChecks, Check, Pencil, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { PCI_SPEC_FIELDS, type PciSpec } from '@/lib/assessment/pci-spec'

type PciSpecKey = keyof PciSpec

interface PciSpecSoFarProps {
  spec?: PciSpec
  board?: string
  subject?: string
  /** Whether to show the exam Board — Board applies to assessments only, not
   *  tasks. Defaults to true; pass false for tasks. */
  showBoard?: boolean
  /** Allow inline corrections of captured fields. */
  editable?: boolean
  onEditField?: (key: PciSpecKey, value: string) => void
}

export function PciSpecSoFar({
  spec,
  board,
  subject,
  showBoard = true,
  editable,
  onEditField,
}: PciSpecSoFarProps) {
  // Board (AP, IB, SAT…) is an assessment-only concept; tasks show subject only.
  const contextValue = showBoard
    ? [board?.trim(), subject?.trim()].filter(Boolean).join(' · ')
    : subject?.trim() || ''
  const hasContext = !!contextValue
  const total = PCI_SPEC_FIELDS.length
  const filledCount = PCI_SPEC_FIELDS.filter(f => spec?.[f.key]?.trim()).length

  // Flash a field the moment its captured value appears or changes.
  const prevRef = useRef<Record<string, string>>({})
  const [flash, setFlash] = useState<Set<string>>(new Set())
  useEffect(() => {
    const changed = new Set<string>()
    for (const f of PCI_SPEC_FIELDS) {
      const v = (spec?.[f.key] ?? '').trim()
      if (v && v !== (prevRef.current[f.key] ?? '')) changed.add(f.key)
      prevRef.current[f.key] = v
    }
    if (changed.size === 0) return
    setFlash(changed)
    const t = setTimeout(() => setFlash(new Set()), 1400)
    return () => clearTimeout(t)
  }, [spec])

  // Inline edit state.
  const [editingKey, setEditingKey] = useState<PciSpecKey | null>(null)
  const [draft, setDraft] = useState('')
  const startEdit = (key: PciSpecKey, current: string) => {
    setEditingKey(key)
    setDraft(current)
  }
  const saveEdit = (key: PciSpecKey) => {
    onEditField?.(key, draft.trim())
    setEditingKey(null)
  }

  // Nothing captured and no board/subject yet → stay hidden (pre-interview).
  if (filledCount === 0 && !hasContext) return null

  return (
    <div className="border-primary-200 bg-primary-50/50 rounded-lg border px-3 py-2">
      <p className="text-primary-600 mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide">
        <ListChecks className="h-3.5 w-3.5" /> Your policy so far
        <span className="bg-primary-100 text-primary-600 ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-medium normal-case">
          {filledCount} of {total}
        </span>
      </p>
      <ul className="space-y-0.5">
        {hasContext && (
          <li className="px-1 py-0.5 text-xs">
            <span className="text-muted-foreground font-medium">
              {showBoard ? 'Board / Subject:' : 'Subject:'}
            </span>{' '}
            <span className="text-foreground">{contextValue}</span>
          </li>
        )}
        {PCI_SPEC_FIELDS.map(f => {
          const value = spec?.[f.key]?.trim() ?? ''
          const done = !!value
          const isEditing = editingKey === f.key
          return (
            <li
              key={f.key}
              className={cn(
                'group rounded px-1 py-0.5 text-xs transition-colors duration-500',
                flash.has(f.key) && 'bg-emerald-100'
              )}
            >
              <div className="flex items-start gap-1.5">
                {done ? (
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-700" />
                ) : (
                  <span className="border-input mt-1 h-2.5 w-2.5 shrink-0 rounded-full border" />
                )}
                <div className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'font-medium',
                      done ? 'text-muted-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {f.label}
                  </span>
                  {isEditing ? (
                    <div className="mt-1 flex items-center gap-1">
                      <input
                        value={draft}
                        autoFocus
                        onChange={e => setDraft(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') saveEdit(f.key)
                          if (e.key === 'Escape') setEditingKey(null)
                        }}
                        aria-label={`Correct ${f.label}`}
                        className="border-primary-300 text-foreground min-w-0 flex-1 rounded border px-1 py-0.5 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-400"
                      />
                      <button
                        type="button"
                        onClick={() => saveEdit(f.key)}
                        title="Save correction"
                        className="text-emerald-700 hover:text-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingKey(null)}
                        title="Cancel"
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : done ? (
                    <>
                      {': '}
                      <span className="text-foreground">{value}</span>
                      {editable && onEditField && (
                        <button
                          type="button"
                          onClick={() => startEdit(f.key, value)}
                          title="Correct this"
                          aria-label={`Correct ${f.label}`}
                          className="text-primary-500 hover:text-primary-600 ml-1 inline-flex align-middle opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground"> — not yet defined</span>
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
