'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { fetchWithCsrf } from '@/lib/api/fetch-csrf'
import { CountryFlag } from '@/components/country-flag'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  FolderOpen,
  Pencil,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react'

type CourseState = 'published' | 'unpublished' | 'creating' | 'demo-classes'

interface CourseItem {
  id: string
  name: string
  nationality?: string
  variantCategory?: string
  isPublished?: boolean
  isVariant?: boolean
  categories?: string[]
  folder?: string | null
}

interface DemoClassItem {
  id: string
  title: string
  subject: string
  description?: string | null
  createdAt?: string | null
  courseId?: string | null
  categories?: string[]
  nationality?: string | null
}

interface FolderItem {
  id: string
  name: string
}

interface CourseSelectorDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  courses: CourseItem[]
  draftCourses: CourseItem[]
  currentCourseId?: string | null
  onSelectCourse: (courseId: string) => void
  onSelectDemoClass?: (sessionId: string) => void
}

const SELECTOR_MODES: { value: CourseState; label: string }[] = [
  { value: 'published', label: 'Published' },
  { value: 'unpublished', label: 'Template' },
  { value: 'creating', label: 'Creating' },
  { value: 'demo-classes', label: 'Demo Classes' },
]

export function CourseSelectorDialog({
  open,
  onOpenChange,
  courses,
  draftCourses,
  currentCourseId,
  onSelectCourse,
  onSelectDemoClass,
}: CourseSelectorDialogProps) {
  const [tab, setTab] = useState<CourseState>('unpublished')
  const isInitialTabSetRef = useRef(false)
  const [selectedFolder, setSelectedFolder] = useState<string>('All')
  const [customFolders, setCustomFolders] = useState<FolderItem[]>([])
  const [loadingFolders, setLoadingFolders] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [isCreatingFolder, setIsCreatingFolder] = useState(false)
  const [editingFolder, setEditingFolder] = useState<string | null>(null)
  const [editFolderName, setEditFolderName] = useState('')
  const [demoClasses, setDemoClasses] = useState<DemoClassItem[]>([])
  const [loadingDemoClasses, setLoadingDemoClasses] = useState(false)
  const router = useRouter()
  const selectorListRef = useRef<HTMLDivElement>(null)
  const [selectorPill, setSelectorPill] = useState({ left: 0, width: 0 })

  const courseCategories = useMemo(() => {
    const set = new Set<string>()
    for (const c of courses) {
      const cat = c.categories?.[0]
      if (cat) set.add(cat)
    }
    for (const c of draftCourses) {
      const cat = c.categories?.[0]
      if (cat) set.add(cat)
    }
    for (const d of demoClasses) {
      const cat = d.categories?.[0] || d.subject
      if (cat) set.add(cat)
    }
    return Array.from(set).sort()
  }, [courses, draftCourses, demoClasses])

  const folders = useMemo(() => {
    const custom = customFolders.map(f => f.name)
    const all = new Set(['All', ...custom, ...courseCategories])
    return Array.from(all).sort((a, b) => {
      if (a === 'All') return -1
      if (b === 'All') return 1
      return a.localeCompare(b)
    })
  }, [customFolders, courseCategories])

  const isDemoMode = tab === 'demo-classes'

  const coursesInTab = useMemo(() => {
    if (isDemoMode) return []
    if (tab === 'creating') return draftCourses
    return courses.filter(c => (tab === 'published' ? c.isPublished : !c.isPublished))
  }, [tab, isDemoMode, courses, draftCourses])

  const filteredCourses = useMemo(() => {
    if (isDemoMode) return []
    let list = coursesInTab
    if (selectedFolder !== 'All') {
      list = coursesInTab.filter(c => {
        if (c.folder === selectedFolder) return true
        const category = c.categories?.[0]
        return category === selectedFolder
      })
    }
    // Keep the currently edited course first so it is always easy to find.
    return [...list].sort((a, b) => {
      if (a.id === currentCourseId) return -1
      if (b.id === currentCourseId) return 1
      return 0
    })
  }, [isDemoMode, coursesInTab, selectedFolder, currentCourseId])

  const filteredDemoClasses = useMemo(() => {
    if (!isDemoMode) return []
    if (selectedFolder === 'All') return demoClasses
    return demoClasses.filter(d => {
      const category = d.categories?.[0] || d.subject
      return category === selectedFolder
    })
  }, [isDemoMode, demoClasses, selectedFolder])

  const loadFolders = async () => {
    if (!open) return
    setLoadingFolders(true)
    try {
      const res = await fetch('/api/tutor/course-folders', { credentials: 'include' })
      if (!res.ok) throw new Error('Failed to load folders')
      const data = await res.json()
      setCustomFolders(data.folders || [])
    } catch (err) {
      console.error('Failed to load course folders:', err)
      toast.error('Failed to load folders')
    } finally {
      setLoadingFolders(false)
    }
  }

  const loadDemoClasses = useCallback(async () => {
    if (!open || !isDemoMode) return
    setLoadingDemoClasses(true)
    try {
      const res = await fetch('/api/tutor/classes?includeEnded=1', { credentials: 'include' })
      if (!res.ok) throw new Error('Failed to load demo classes')
      const data = await res.json()
      const classes: DemoClassItem[] = ((data.classes ?? []) as any[])
        .filter((c: any) => c.sessionType === 'GO_LIVE_DEMO')
        .map((c: any) => ({
          id: c.id,
          title: c.title || 'Demo Class',
          subject: c.subject || 'General',
          description: c.description || '',
          createdAt: c.createdAt,
          courseId: c.courseId || null,
          categories: c.categories?.length ? c.categories : c.subject ? [c.subject] : [],
          nationality: c.nationality || null,
        }))
      setDemoClasses(classes)
    } catch (err) {
      console.error('Failed to load demo classes:', err)
      toast.error('Failed to load demo classes')
    } finally {
      setLoadingDemoClasses(false)
    }
  }, [open, isDemoMode])

  useEffect(() => {
    loadFolders()
  }, [open])

  // When the dialog opens, select the tab that contains the currently loaded
  // course so it is visible immediately.
  useEffect(() => {
    if (!open) {
      isInitialTabSetRef.current = false
      return
    }
    if (isInitialTabSetRef.current) return
    if (!currentCourseId) {
      isInitialTabSetRef.current = true
      return
    }
    if (draftCourses.some(c => c.id === currentCourseId)) {
      setTab('creating')
    } else {
      const course = courses.find(c => c.id === currentCourseId)
      if (course) {
        setTab(course.isPublished ? 'published' : 'unpublished')
      }
    }
    isInitialTabSetRef.current = true
  }, [open, currentCourseId, courses, draftCourses])

  useEffect(() => {
    loadDemoClasses()
  }, [loadDemoClasses])

  useEffect(() => {
    if (!folders.includes(selectedFolder)) {
      setSelectedFolder('All')
    }
  }, [folders, selectedFolder])

  const updateSelectorPill = useCallback(() => {
    const list = selectorListRef.current
    if (!list) return
    const buttons = Array.from(list.querySelectorAll('button[data-mode]'))
    const active = buttons.find(b => b.getAttribute('data-state') === 'active')
    if (!active) return
    const rect = active.getBoundingClientRect()
    const listRect = list.getBoundingClientRect()
    const left = rect.left - listRect.left
    const width = rect.width
    if (width <= 0) return
    setSelectorPill(prev => {
      if (Math.abs(prev.left - left) < 0.5 && Math.abs(prev.width - width) < 0.5) {
        return prev
      }
      return { left, width }
    })
  }, [])

  useEffect(() => {
    const id = requestAnimationFrame(() => updateSelectorPill())
    return () => cancelAnimationFrame(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  useEffect(() => {
    const id = setTimeout(updateSelectorPill, 100)
    return () => clearTimeout(id)
  }, [updateSelectorPill])

  // The dialog is mounted with a CSS transition; the active button rect may not
  // be ready on the first paint. Retry measuring for a short window after the
  // dialog opens so the white sliding pill (and visible active text) is rendered.
  useEffect(() => {
    if (!open) return
    let attempts = 0
    const maxAttempts = 15
    const timer = setInterval(() => {
      updateSelectorPill()
      attempts++
      if (attempts >= maxAttempts) clearInterval(timer)
    }, 100)
    return () => clearInterval(timer)
  }, [open, updateSelectorPill])

  useEffect(() => {
    const handleResize = () => updateSelectorPill()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [updateSelectorPill])

  useEffect(() => {
    const list = selectorListRef.current
    if (!list) return
    const ro = new ResizeObserver(() => updateSelectorPill())
    ro.observe(list)
    return () => ro.disconnect()
  }, [updateSelectorPill])

  const handleCreateFolder = async () => {
    const trimmed = newFolderName.trim()
    if (!trimmed) return
    try {
      const res = await fetchWithCsrf('/api/tutor/course-folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to create folder')
      }
      const data = await res.json()
      setCustomFolders(prev => [...prev, data.folder])
      setNewFolderName('')
      setIsCreatingFolder(false)
      toast.success(`Folder "${trimmed}" created`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to create folder')
    }
  }

  const handleRenameFolder = async (oldName: string) => {
    const trimmed = editFolderName.trim()
    if (!trimmed || trimmed === oldName) {
      setEditingFolder(null)
      return
    }
    const folder = customFolders.find(f => f.name === oldName)
    if (!folder) return
    try {
      const res = await fetchWithCsrf(`/api/tutor/course-folders/${folder.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to rename folder')
      }
      setCustomFolders(prev => prev.map(f => (f.name === oldName ? { ...f, name: trimmed } : f)))
      if (selectedFolder === oldName) setSelectedFolder(trimmed)
      setEditingFolder(null)
      toast.success(`Folder renamed to "${trimmed}"`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to rename folder')
    }
  }

  const handleDeleteFolder = async (name: string) => {
    const folder = customFolders.find(f => f.name === name)
    if (!folder) return
    const inFolder = courses.filter(c => c.folder === name).length
    const msg =
      inFolder > 0
        ? `Are you sure? ${inFolder} course${inFolder > 1 ? 's' : ''} in this folder will become Uncategorized.`
        : 'Are you sure you want to delete this folder?'
    if (!confirm(msg)) return
    try {
      const res = await fetchWithCsrf(`/api/tutor/course-folders/${folder.id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to delete folder')
      }
      setCustomFolders(prev => prev.filter(f => f.name !== name))
      if (selectedFolder === name) setSelectedFolder('All')
      toast.success(`Folder "${name}" deleted`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete folder')
    }
  }

  const handleSelect = (courseId: string) => {
    onSelectCourse(courseId)
    onOpenChange(false)
  }

  const handleSelectDemoClass = (sessionId: string) => {
    if (onSelectDemoClass) {
      onSelectDemoClass(sessionId)
    } else {
      router.push(`/tutor/insights?sessionId=${sessionId}`)
    }
    onOpenChange(false)
  }

  const folderCount = (folder: string) => {
    if (isDemoMode) {
      if (folder === 'All') return filteredDemoClasses.length
      return demoClasses.filter(d => {
        const category = d.categories?.[0] || d.subject
        return category === folder
      }).length
    }
    if (folder === 'All') return coursesInTab.length
    return coursesInTab.filter(c => {
      if (c.folder === folder) return true
      const category = c.categories?.[0]
      return category === folder
    }).length
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl rounded-2xl border-0 bg-gray-200/90 p-5 shadow-2xl backdrop-blur-sm">
        <div className="flex h-[520px] flex-col gap-4">
          {/* Header */}
          <div className="text-center">
            <h3 className="text-foreground text-lg font-bold">Courses</h3>
            <p className="text-muted-foreground text-xs">Select a course to edit</p>
          </div>

          {/* Toolbar */}
          <div className="flex gap-4">
            <div className="w-64 shrink-0">
              {isCreatingFolder ? (
                <div className="flex gap-2">
                  <Input
                    autoFocus
                    placeholder="Folder name..."
                    className="border-input h-9 flex-1 rounded-full bg-white text-sm shadow-sm"
                    value={newFolderName}
                    onChange={e => setNewFolderName(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') handleCreateFolder()
                      if (e.key === 'Escape') {
                        setNewFolderName('')
                        setIsCreatingFolder(false)
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    className="bg-primary-500 hover:bg-primary-600 h-9 rounded-full px-3 text-white"
                    onClick={handleCreateFolder}
                  >
                    <Check className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:bg-muted hover:text-foreground h-9 w-9 rounded-full p-0"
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
                  className="bg-primary-500 hover:bg-primary-600 w-full gap-1 rounded-full border-0 px-5 py-2 text-sm font-semibold text-white shadow-sm"
                  onClick={() => setIsCreatingFolder(true)}
                >
                  <Plus className="h-4 w-4" /> Folder
                </Button>
              )}
            </div>
            <div className="flex flex-1">
              <div
                ref={selectorListRef}
                className="from-role-tutor to-role-tutor-strong relative flex h-10 w-full flex-1 items-center gap-1.5 rounded-full bg-gradient-to-r p-1.5 shadow-sm"
              >
                {SELECTOR_MODES.map(mode => (
                  <button
                    key={mode.value}
                    data-mode={mode.value}
                    data-state={tab === mode.value ? 'active' : 'inactive'}
                    onClick={() => setTab(mode.value)}
                    className={cn(
                      'relative z-10 flex flex-1 items-center justify-center rounded-full px-2 text-xs font-medium transition-colors',
                      tab === mode.value ? 'text-primary-500' : 'text-white/80 hover:text-white'
                    )}
                  >
                    {mode.label}
                  </button>
                ))}
                <div
                  className="absolute bottom-1.5 top-1.5 rounded-full bg-white shadow-sm transition-all duration-300 ease-out"
                  style={{
                    left: selectorPill.left,
                    width: selectorPill.width,
                    transitionProperty: 'left, width',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="flex flex-1 gap-4 overflow-hidden">
            {/* Folder list */}
            <div className="flex w-64 shrink-0 flex-col rounded-xl bg-white p-3 shadow-sm">
              <ScrollArea className="flex-1">
                <div className="space-y-1">
                  {loadingFolders ? (
                    <div className="text-muted-foreground py-4 text-center text-xs">
                      Loading folders...
                    </div>
                  ) : (
                    folders.map(folder => (
                      <div key={folder}>
                        {editingFolder === folder ? (
                          <div className="flex items-center gap-1 px-2 py-1.5">
                            <Input
                              autoFocus
                              className="border-input h-7 flex-1 rounded-md bg-white text-sm"
                              value={editFolderName}
                              onChange={e => setEditFolderName(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') handleRenameFolder(folder)
                                if (e.key === 'Escape') {
                                  setEditingFolder(null)
                                  setEditFolderName('')
                                }
                              }}
                            />
                            <Button
                              size="icon"
                              className="h-7 w-7 rounded-md bg-emerald-700 text-white hover:bg-emerald-800"
                              onClick={() => handleRenameFolder(folder)}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-muted-foreground hover:bg-muted hover:text-foreground h-7 w-7 rounded-md"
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
                              selectedFolder === folder
                                ? 'bg-primary-50 text-primary-500 font-medium'
                                : 'text-muted-foreground hover:bg-background'
                            )}
                            onClick={() => setSelectedFolder(folder)}
                          >
                            <span className="flex items-center gap-2">
                              {selectedFolder === folder ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5" />
                              )}
                              <span
                                className={
                                  selectedFolder === folder ? 'text-primary-500' : 'text-foreground'
                                }
                              >
                                {folder}
                              </span>
                            </span>
                            <span className="flex items-center gap-1">
                              {customFolders.some(f => f.name === folder) && (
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
                                      handleDeleteFolder(folder)
                                    }}
                                    title="Delete folder"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </>
                              )}
                              <span className="bg-muted text-muted-foreground rounded-md px-1.5 py-0.5 text-[10px] font-medium">
                                {folderCount(folder)}
                              </span>
                            </span>
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </ScrollArea>
            </div>

            {/* Course / demo class list */}
            <div className="flex flex-1 flex-col rounded-xl bg-white p-4 shadow-sm">
              <ScrollArea className="flex-1">
                <div className="space-y-2">
                  {isDemoMode ? (
                    loadingDemoClasses ? (
                      <p className="text-muted-foreground py-8 text-center text-sm">
                        Loading demo classes…
                      </p>
                    ) : filteredDemoClasses.length === 0 ? (
                      <p className="text-muted-foreground py-8 text-center text-sm">
                        No demo classes in this folder.
                      </p>
                    ) : (
                      filteredDemoClasses.map(demo => {
                        const category = demo.categories?.[0] || demo.subject
                        return (
                          <div
                            key={demo.id}
                            className="flex items-center justify-between rounded-xl bg-emerald-500/50 px-4 py-3 transition-colors hover:bg-emerald-500/60"
                          >
                            <div className="mr-3 flex flex-1 items-center gap-3 overflow-hidden">
                              <Play className="h-5 w-5 shrink-0 text-white" />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-white">
                                  {demo.title}
                                </p>
                                <p className="text-[11px] text-white/80">
                                  {category || 'Uncategorized'}
                                  {demo.nationality && demo.nationality !== 'Global' && (
                                    <span className="ml-2 inline-flex items-baseline gap-1">
                                      <CountryFlag
                                        countryName={demo.nationality}
                                        size="xs"
                                        showLabel
                                        className="align-text-bottom"
                                      />
                                    </span>
                                  )}
                                </p>
                                {demo.description && (
                                  <p className="mt-0.5 truncate text-[11px] text-white/70">
                                    {demo.description}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <Button
                                size="sm"
                                className="h-7 gap-1 rounded-md bg-white px-3 text-xs font-semibold text-emerald-700 hover:bg-white/90"
                                onClick={() => handleSelectDemoClass(demo.id)}
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </Button>
                            </div>
                          </div>
                        )
                      })
                    )
                  ) : filteredCourses.length === 0 ? (
                    <p className="text-muted-foreground py-8 text-center text-sm">
                      No courses in this folder.
                    </p>
                  ) : (
                    filteredCourses.map(course => {
                      const category = course.categories?.[0]
                      const isActive = course.id === currentCourseId
                      return (
                        <div
                          key={course.id}
                          className={cn(
                            'flex items-center justify-between rounded-xl px-4 py-3 transition-colors',
                            isActive
                              ? 'bg-primary-400/70 hover:bg-primary-400/80'
                              : 'bg-primary-400/50 hover:bg-primary-400/60'
                          )}
                        >
                          <div className="mr-3 flex flex-1 items-center gap-3 overflow-hidden">
                            <FolderOpen className="h-5 w-5 shrink-0 text-white" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-white">
                                {course.name}
                              </p>
                              <p className="text-[11px] text-white/80">
                                {category || 'Uncategorized'}
                                {course.nationality && course.nationality !== 'Global' && (
                                  <span className="ml-2 inline-flex items-baseline gap-1">
                                    <CountryFlag
                                      countryName={course.nationality}
                                      size="xs"
                                      showLabel
                                      className="align-text-bottom"
                                    />
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>
                          <div
                            className="flex shrink-0 items-center gap-2"
                            onClick={e => e.stopPropagation()}
                          >
                            <span className="h-7 rounded-md border border-white/30 bg-white/20 px-2 text-[11px] font-medium leading-7 text-white">
                              {course.folder || category || 'Uncategorized'}
                            </span>
                            <Button
                              size="sm"
                              className="text-primary-500 h-7 gap-1 rounded-md bg-white px-3 text-xs font-semibold hover:bg-white/90"
                              onClick={() => handleSelect(course.id)}
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit
                            </Button>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </ScrollArea>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
