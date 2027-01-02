'use client'

import { useEffect, useMemo, useRef, useState, useCallback, type SVGProps } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { sanitizeHtmlWithMax } from '@/lib/security/sanitize'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AvatarUploader } from '@/components/avatar-uploader'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { toast } from 'sonner'
import { useAutoScrollOnExpand } from '@/hooks/use-auto-scroll-on-expand'
import {
  ArrowLeft,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Copy,
  Share2,
  Globe,
  MapPin,
  BookOpen,
  Award,
  Instagram,
  Youtube,
  Facebook,
  GraduationCap,
  School,
  Flag,
  Search,
  X,
  MoreVertical,
  Trash2,
  Edit3,
  User,
  Link2,
  Tags,
  ExternalLink,
  Settings,
  Play,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { DEFAULT_LOCALE } from '@/lib/i18n/config'
import {
  REGIONS,
  GLOBAL_EXAMS_CATEGORIES,
  AP_CATEGORIES,
  A_LEVEL_CATEGORIES,
  IB_CATEGORIES,
  IGCSE_CATEGORIES,
  type CountryData,
  type ExamCategory,
} from '@/lib/data/tutor-categories'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { BackButton } from '@/components/navigation'
import { CountryFlag } from '@/components/country-flag'

const SUBJECTS = [
  { value: 'math', label: 'Mathematics' },
  { value: 'english', label: 'English' },
  { value: 'physics', label: 'Physics' },
  { value: 'chemistry', label: 'Chemistry' },
  { value: 'biology', label: 'Biology' },
  { value: 'history', label: 'History' },
  { value: 'cs', label: 'Computer Science' },
]

const TikTokIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 256 256" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M208 88.9a71 71 0 0 1-52-22.2v95.5a63.9 63.9 0 1 1-54-63v33.4a30.6 30.6 0 1 0 21 29.1V24h33.1a71 71 0 0 0 52.1 55.3Z" />
  </svg>
)

// X (formerly Twitter) brand glyph.
const XBrandIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
)

const KakaoTalkIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 512 512" aria-hidden="true" {...props}>
    <rect width="512" height="512" rx="115" fill="currentColor" />
    <g transform="translate(256, 256) scale(1.3) translate(-256, -256)">
      <path
        d="M256 120c-79.5 0-144 53.5-144 119.5 0 42 27.5 78.5 69 100.5-3 11-11.5 35-13 41-1.5 5.5 2 8 6.5 5.5 16.5-9 55-33 72.5-46 3 0.5 6 0.5 9 0.5 79.5 0 144-53.5 144-119.5S335.5 120 256 120z"
        fill="white"
      />
      <text
        x="256"
        y="275"
        textAnchor="middle"
        fill="currentColor"
        fontSize="100"
        fontWeight="bold"
        fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      >
        TALK
      </text>
    </g>
  </svg>
)

const KakaoTalkBrandIcon = (props: SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 512 512" aria-hidden="true" {...props}>
    <rect width="512" height="512" rx="115" fill="#FEE500" />
    <g transform="translate(256, 256) scale(1.3) translate(-256, -256)">
      <path
        d="M256 120c-79.5 0-144 53.5-144 119.5 0 42 27.5 78.5 69 100.5-3 11-11.5 35-13 41-1.5 5.5 2 8 6.5 5.5 16.5-9 55-33 72.5-46 3 0.5 6 0.5 9 0.5 79.5 0 144-53.5 144-119.5S335.5 120 256 120z"
        fill="#3C1E1E"
      />
      <text
        x="256"
        y="275"
        textAnchor="middle"
        fill="#FEE500"
        fontSize="100"
        fontWeight="bold"
        fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      >
        TALK
      </text>
    </g>
  </svg>
)

// Facebook and KakaoTalk fields already show "https://", so drop a pasted one.
const LINK_PREFIX_RE = /^(@+|https?:\/\/)/i

const charcoalHeaderClass =
  'flex h-14 items-center gap-3 bg-[linear-gradient(135deg,#1F2933_0%,#374151_35%,#111827_100%)] px-6 rounded-t-[17px] text-white'

// My Courses Section Component
interface Course {
  id: string
  name: string
  description?: string | null
  categories?: string[] | null
  isPublished: boolean
  isLiveOnline?: boolean
  studentCount?: number
  createdAt: string
  updatedAt: string
  hasSessions?: boolean
  hasStudents?: boolean
  lastSessionDate?: string | null
  upcomingSessionsCount?: number
  liveSessionsTotal?: number
  liveSessionsCompleted?: number
  nationality?: string | null
  variantCategory?: string | null
}

interface DemoClass {
  id: string
  courseId?: string | null
  title: string
  description?: string | null
  status: string
  subject?: string | null
  sessionType?: string | null
  scheduledAt?: string | null
  createdAt?: string | null
  startedAt?: string | null
  endedAt?: string | null
  duration?: number | null
  maxStudents?: number | null
  enrolledStudents?: number
}

function MyCoursesSection() {
  const [courses, setCourses] = useState<Course[]>([])
  const [demoClasses, setDemoClasses] = useState<DemoClass[]>([])
  const [demoLoading, setDemoLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'active' | 'enrolling' | 'catalogued' | 'demoClasses'>(
    'active'
  )
  const [isExpanded, setIsExpanded] = useState(true)
  const coursesPanelRef = useRef<HTMLDivElement>(null)
  const coursesScrollRef = useAutoScrollOnExpand(isExpanded, { delay: 350, block: 'nearest' })
  const [measuredMaxHeight, setMeasuredMaxHeight] = useState(400)
  const measureRefs = {
    active: useRef<HTMLDivElement>(null),
    enrolling: useRef<HTMLDivElement>(null),
    catalogued: useRef<HTMLDivElement>(null),
    demoClasses: useRef<HTMLDivElement>(null),
  }
  const router = useRouter()
  const params = useParams<{ locale?: string }>()
  const locale = typeof params?.locale === 'string' ? params.locale : 'en'

  const TAB_LABELS: Record<typeof activeTab, string> = {
    active: 'Active',
    enrolling: 'Enrolling',
    catalogued: 'Catalogued',
    demoClasses: 'Demo Classes',
  }

  const loadCourses = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(
        '/api/tutor/courses?includeSessions=true&hideTemplatesWithPublishedVariants=true',
        { credentials: 'include' }
      )
      if (res.ok) {
        const data = await res.json()
        setCourses(data.courses || [])
      } else {
        toast.error('Failed to load courses')
      }
    } catch {
      toast.error('Failed to load courses')
    } finally {
      setLoading(false)
    }
  }, [])

  const loadDemoClasses = useCallback(async () => {
    setDemoLoading(true)
    try {
      const res = await fetch('/api/tutor/classes?includeDemoClasses=1&includeEnded=1', {
        credentials: 'include',
      })
      if (res.ok) {
        const data = await res.json()
        setDemoClasses(
          (data.classes || []).filter((c: DemoClass) => c.sessionType === 'GO_LIVE_DEMO')
        )
      } else {
        toast.error('Failed to load demo classes')
      }
    } catch {
      toast.error('Failed to load demo classes')
    } finally {
      setDemoLoading(false)
    }
  }, [])

  useEffect(() => {
    loadCourses()
    loadDemoClasses()
  }, [loadCourses, loadDemoClasses])

  // Measure the tallest category list so the panel height stays stable across tabs.
  useEffect(() => {
    if (loading) return
    const heights = [
      measureRefs.active.current?.scrollHeight ?? 0,
      measureRefs.enrolling.current?.scrollHeight ?? 0,
      measureRefs.catalogued.current?.scrollHeight ?? 0,
    ]
    const maxHeight = Math.max(...heights)
    setMeasuredMaxHeight(Math.max(400, Math.min(720, maxHeight)))
  }, [loading, courses, measureRefs.active, measureRefs.enrolling, measureRefs.catalogued])

  const handleDeleteCourse = async (course: Course) => {
    if (!confirm('Are you sure you want to delete this course?')) return
    try {
      const csrfRes = await fetch('/api/csrf', { credentials: 'include' })
      const csrfData = await csrfRes.json().catch(() => ({}))
      const csrfToken = csrfData?.token ?? null

      const res = await fetch(`/api/tutor/courses/${course.id}`, {
        method: 'DELETE',
        headers: {
          ...(csrfToken && { 'X-CSRF-Token': csrfToken }),
        },
        credentials: 'include',
      })

      if (res.ok) {
        setCourses(prev => prev.filter(c => c.id !== course.id))
        toast.success('Course deleted')
      } else {
        const data = await res.json().catch(() => ({}))
        if (res.status === 409 && typeof data?.enrolledCount === 'number') {
          toast.error(
            `Cannot delete: this course has ${data.enrolledCount} enrolled student${data.enrolledCount === 1 ? '' : 's'}.`
          )
          return
        }
        toast.error(data?.error || 'Failed to delete course')
      }
    } catch {
      toast.error('Failed to delete course')
    }
  }

  // Categorize published courses based on live-session progress.
  // Enrolling = no live sessions completed yet (even if some are scheduled);
  // Active = at least one live session completed and at least one remains;
  // Catalogued = all live sessions are completed/no remaining sessions.
  // Draft courses are managed in the builder and are not shown here.
  const categorizeCourses = useMemo(() => {
    const active: Course[] = []
    const enrolling: Course[] = []
    const catalogued: Course[] = []

    for (const course of courses.filter(c => c.isPublished)) {
      const total = course.liveSessionsTotal ?? 0
      const completed = course.liveSessionsCompleted ?? 0

      if (total > 0 && completed >= total) {
        catalogued.push(course)
      } else if (completed > 0) {
        active.push(course)
      } else {
        enrolling.push(course)
      }
    }

    return { active, enrolling, catalogued }
  }, [courses])

  // Filter courses based on tab
  const filteredCourses = useMemo(() => {
    switch (activeTab) {
      case 'active':
        return categorizeCourses.active
      case 'enrolling':
        return categorizeCourses.enrolling
      case 'catalogued':
        return categorizeCourses.catalogued
      case 'demoClasses':
        return []
      default:
        return []
    }
  }, [categorizeCourses, activeTab])

  const courseCounts = useMemo(
    () => ({
      active: categorizeCourses.active.length,
      enrolling: categorizeCourses.enrolling.length,
      catalogued: categorizeCourses.catalogued.length,
      demoClasses: demoClasses.length,
    }),
    [categorizeCourses, demoClasses]
  )

  const renderDemoClassRow = (demo: DemoClass) => {
    const subject = demo.subject || 'General'
    return (
      <div
        key={demo.id}
        className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-lg border border-white/20 bg-[#65A30D] p-4 shadow-[0_8px_30px_rgba(0,0,0,0.35)] transition-all duration-200 hover:shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
      >
        <div className="flex min-w-0 flex-col justify-center gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-semibold text-white">
              {demo.title
                ?.replace(/\s*[—-]\s*Live Session$/i, '')
                .replace(/^Live Session\s*[—-]\s*/i, '')
                .trim() || 'Demo Class'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/90">
            <span>{subject}</span>
            {(demo.createdAt || demo.scheduledAt) && (
              <>
                <span className="text-white/50">•</span>
                <span className="text-white/70">
                  Created{' '}
                  {new Date((demo.createdAt || demo.scheduledAt)!).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
              </>
            )}
          </div>
        </div>

        <div className="h-10 w-[480px] self-center rounded-md bg-white px-3 py-2">
          <p className="text-foreground line-clamp-1 text-xs">
            {demo.description || 'No description'}
          </p>
        </div>

        <div className="flex flex-row items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => router.push(`/${locale}/call/${encodeURIComponent(demo.id)}`)}
            className="border-transparent bg-white text-[#65A30D] transition-all duration-200 hover:border-transparent hover:bg-white/90 hover:text-[#65A30D]"
          >
            <Play className="mr-1 h-3 w-3" />
            View
          </Button>
        </div>
      </div>
    )
  }

  const renderCourseRow = (course: Course, tab: typeof activeTab) => {
    const showNationality = course.nationality && course.nationality !== 'Global'
    const category = course.variantCategory || (course.categories || [])[0] || 'General'
    const statusBadge =
      tab === 'catalogued' ? (
        <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/90">
          Catalogued
        </span>
      ) : course.isPublished ? (
        <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/90">
          Published
        </span>
      ) : (
        <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white/90">
          Draft
        </span>
      )

    return (
      <div
        key={course.id}
        className="flex flex-col gap-3 rounded-lg border border-slate-600 bg-slate-700 p-4 text-white shadow-sm transition-all duration-200 hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
      >
        {/* Left: course info */}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className="border-white/20 bg-white/10 text-[10px] uppercase tracking-wide text-white"
            >
              Course
            </Badge>
            <span className="truncate text-sm font-semibold text-white">{course.name}</span>
            {statusBadge}
            <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] text-white/90">
              {category}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/80">
            {showNationality && (
              <span className="flex items-center gap-1">
                <CountryFlag countryName={course.nationality} size="xs" showLabel />
              </span>
            )}
            <span>{course.studentCount || 0} students</span>
            <span>•</span>
            <span>Updated {new Date(course.updatedAt).toLocaleDateString()}</span>
            {tab === 'catalogued' && course.lastSessionDate && (
              <>
                <span>•</span>
                <span>Last session: {new Date(course.lastSessionDate).toLocaleDateString()}</span>
              </>
            )}
          </div>
        </div>

        {/* Middle: description */}
        <div className="border-border mx-4 hidden h-[44px] min-w-0 flex-1 flex-col justify-center rounded-md border bg-white px-3 sm:flex">
          <p className="text-muted-foreground line-clamp-2 text-xs">
            {course.description?.trim() || 'No description'}
          </p>
        </div>

        {/* Right: action buttons */}
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const prefix = window.location.pathname.replace(/\/tutor\/my-page\/?$/, '')
              router.push(`${prefix}/tutor/insights?tab=builder&courseId=${course.id}`)
            }}
            className="text-foreground border-slate-300 bg-white transition-all duration-200 hover:border-white hover:bg-slate-800 hover:text-white"
          >
            <Edit3 className="mr-1 h-3 w-3" />
            Edit
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={course.studentCount ? course.studentCount > 0 : false}
            title={
              course.studentCount && course.studentCount > 0
                ? 'Cannot delete a course with enrolled students'
                : undefined
            }
            onClick={() => handleDeleteCourse(course)}
            className="border border-red-400 bg-transparent text-red-400 transition-all duration-200 hover:bg-red-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="mr-1 h-3 w-3" />
            Delete
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div ref={coursesScrollRef}>
      <Card
        padding="none"
        className="border-border relative rounded-[18px] border bg-white shadow-[0_14px_45px_rgba(0,0,0,0.12)]"
      >
        <button
          type="button"
          onClick={() => setIsExpanded(prev => !prev)}
          aria-expanded={isExpanded}
          className={cn(
            charcoalHeaderClass,
            'panel-header-hover w-full cursor-pointer justify-between text-left'
          )}
        >
          <div className="flex items-center gap-3">
            <BookOpen className="h-5 w-5" />
            <span className="text-base font-semibold">My Courses</span>
          </div>
          {isExpanded ? (
            <ChevronUp className="h-5 w-5 text-white/70" />
          ) : (
            <ChevronDown className="h-5 w-5 text-white/70" />
          )}
        </button>
        <CardContent spacing="none" className="space-y-4 px-6 pb-5">
          {/* Tabs */}
          <div className="border-border flex gap-2 border-b bg-white">
            {(['active', 'enrolling', 'catalogued', 'demoClasses'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`relative px-4 py-2 text-sm font-medium transition ${
                  activeTab === tab ? 'text-primary-500' : 'hover:text-foreground text-slate-500'
                }`}
              >
                <span>{TAB_LABELS[tab]}</span>
                <span className="ml-1.5 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-xs text-slate-500">
                  {courseCounts[tab]}
                </span>
                {activeTab === tab && (
                  <span className="bg-primary-500 absolute bottom-0 left-0 right-0 h-0.5" />
                )}
              </button>
            ))}
          </div>

          {/* Course List - Scrollable Container */}
          <div
            ref={coursesPanelRef}
            className={cn(
              'mt-4 pr-2 transition-all duration-300 ease-in-out',
              isExpanded ? 'overflow-y-auto' : 'h-0 overflow-hidden'
            )}
            style={isExpanded ? { height: measuredMaxHeight } : undefined}
          >
            {activeTab === 'demoClasses' ? (
              demoLoading ? (
                <div className="flex h-full items-center justify-center">
                  <div className="border-primary-400 h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
                </div>
              ) : demoClasses.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <Play className="h-12 w-12 text-[#CBD5E1]" />
                  <p className="mt-2 text-sm text-slate-500">No demo classes</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {demoClasses.slice(0, 10).map(demo => renderDemoClassRow(demo))}
                </div>
              )
            ) : loading ? (
              <div className="flex h-full items-center justify-center">
                <div className="border-primary-400 h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
              </div>
            ) : filteredCourses.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <BookOpen className="h-12 w-12 text-[#CBD5E1]" />
                <p className="mt-2 text-sm text-slate-500">
                  {activeTab === 'active'
                    ? 'No active courses yet'
                    : activeTab === 'enrolling'
                      ? 'No enrolling courses'
                      : 'No catalogued courses'}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredCourses.slice(0, 10).map(course => renderCourseRow(course, activeTab))}
              </div>
            )}
          </div>

          {/* Hidden measurement lists to keep panel height stable across tabs.
              visibility:hidden (not opacity-0) keeps the layout measurable while
              removing the duplicated buttons from keyboard tab order. */}
          <div
            className="pointer-events-none invisible absolute left-0 top-0 -z-10"
            aria-hidden="true"
          >
            <div className="px-5 pb-5">
              {(['active', 'enrolling', 'catalogued'] as const).map(tab => (
                <div key={tab} ref={measureRefs[tab]} className="space-y-3 pr-2">
                  {categorizeCourses[tab].slice(0, 10).map(course => renderCourseRow(course, tab))}
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

// Generate ALL_COUNTRIES from REGIONS
const ALL_COUNTRIES = REGIONS.flatMap(region =>
  region.countries.map(country => ({
    code: country.code,
    name: country.name,
  }))
).sort((a, b) => a.name.localeCompare(b.name))

export default function TutorMyPage() {
  const params = useParams<{ locale?: string }>()
  const router = useRouter()
  const locale = typeof params?.locale === 'string' ? params.locale : 'en'
  const { update: updateSession } = useSession()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [username, setUsername] = useState('')
  const [profileUpdatedAt, setProfileUpdatedAt] = useState<string | null>(null)
  const [displayName, setDisplayName] = useState('')
  const [bio, setBio] = useState('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [creatingCourse, setCreatingCourse] = useState(false)
  const [courseName, setCourseName] = useState('')
  const [courseSubject, setCourseSubject] = useState('')
  const [courseDescription, setCourseDescription] = useState('')
  const [courseCategories, setCourseCategories] = useState<string[]>([])
  const [tutorSince, setTutorSince] = useState<string>('')
  const [country, setCountry] = useState<string>('')
  const [activeCourses, setActiveCourses] = useState<number | null>(null)
  const [profileCategories, setProfileCategories] = useState<string[]>([])
  const [editableCategories, setEditableCategories] = useState<string[]>([])
  const [publishedCourseCategories, setPublishedCourseCategories] = useState<string[]>([])
  const [socialAccounts, setSocialAccounts] = useState({
    youtube: '',
    instagram: '',
    tiktok: '',
    facebook: '',
    x: '',
    kakaoTalk: '',
  })
  const [profileSettingsOpen, setProfileSettingsOpen] = useState(true)
  const profileScrollRef = useAutoScrollOnExpand(profileSettingsOpen, {
    delay: 350,
    block: 'nearest',
  })

  // Category selection state (3-level: Region → Country → Category)
  const [selectedRegions, setSelectedRegions] = useState<string[]>([])
  const [selectedCountries, setSelectedCountries] = useState<string[]>([])
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])
  const [categoryTab, setCategoryTab] = useState('global')
  const [categorySearch, setCategorySearch] = useState('')

  // Toggle functions for category selection
  const toggleRegion = (regionId: string) => {
    setSelectedRegions(prev => {
      const newRegions = prev.includes(regionId)
        ? prev.filter(r => r !== regionId)
        : [...prev, regionId]
      // Remove countries from unselected regions
      if (prev.includes(regionId)) {
        const region = REGIONS.find(r => r.id === regionId)
        if (region) {
          const countryCodes = region.countries.map(c => c.code)
          setSelectedCountries(prevCountries =>
            prevCountries.filter(c => !countryCodes.includes(c))
          )
        }
      }
      return newRegions
    })
  }

  const toggleCountry = (countryCode: string) => {
    setSelectedCountries(prev =>
      prev.includes(countryCode) ? prev.filter(c => c !== countryCode) : [...prev, countryCode]
    )
  }

  const toggleCategory = (category: string) => {
    setSelectedCategories(prev =>
      prev.includes(category) ? prev.filter(c => c !== category) : [...prev, category]
    )
  }

  // Available categories for course creation
  const aggregatedCategories = useMemo<string[]>(() => {
    const categories = new Set<string>([
      ...GLOBAL_EXAMS_CATEGORIES.flatMap(c => c.exams),
      ...AP_CATEGORIES.flatMap(c => c.exams),
      ...A_LEVEL_CATEGORIES.flatMap(c => c.exams),
      ...IB_CATEGORIES.flatMap(c => c.exams),
      ...IGCSE_CATEGORIES.flatMap(c => c.exams),
      ...profileCategories,
    ])
    return Array.from(categories).sort()
  }, [profileCategories])

  const availableCountries = useMemo<CountryData[]>(() => {
    if (selectedRegions.length === 0) return []
    const countries: CountryData[] = []
    selectedRegions.forEach(regionId => {
      const region = REGIONS.find(r => r.id === regionId)
      if (region) {
        countries.push(...region.countries)
      }
    })
    return countries
  }, [selectedRegions])

  const nationalExams = useMemo<ExamCategory[]>(() => {
    if (selectedCountries.length === 0) return []
    const exams: ExamCategory[] = []
    selectedCountries.forEach(countryCode => {
      const country = availableCountries.find(c => c.code === countryCode)
      if (country && country.nationalExams.length > 0) {
        exams.push(...country.nationalExams)
      }
    })
    return exams
  }, [selectedCountries, availableCountries])

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      try {
        // Load public profile
        const res = await fetch('/api/tutor/public-profile', { credentials: 'include' })
        if (!res.ok) throw new Error('Failed to load public profile')
        const data = await res.json()
        if (!active) return
        setDisplayName(data?.profile?.name || '')
        setUsername(data?.profile?.username || '')
        setProfileUpdatedAt(data?.profile?.updatedAt || null)
        setBio(data?.profile?.bio || '')
        setAvatarUrl(data?.profile?.avatarUrl || null)
        setTutorSince(
          data?.profile?.createdAt ? new Date(data.profile.createdAt).toLocaleDateString() : ''
        )
        setCountry(data?.profile?.country || '')
        setActiveCourses(
          typeof data?.profile?.activeCourses === 'number' ? data.profile.activeCourses : null
        )
        const categories = Array.isArray(data?.profile?.categories) ? data.profile.categories : []
        setProfileCategories(categories)
        setEditableCategories(categories)
        const links = data?.profile?.socialLinks || {}
        const stripAt = (s: string) => s.replace(/^@+/, '')
        setSocialAccounts({
          youtube: typeof links.youtube === 'string' ? stripAt(links.youtube) : '',
          instagram: typeof links.instagram === 'string' ? stripAt(links.instagram) : '',
          tiktok: typeof links.tiktok === 'string' ? stripAt(links.tiktok) : '',
          facebook: typeof links.facebook === 'string' ? stripAt(links.facebook) : '',
          x: typeof links.x === 'string' ? stripAt(links.x) : '',
          kakaoTalk: typeof links.kakaoTalk === 'string' ? stripAt(links.kakaoTalk) : '',
        })
        // Derive categories from published courses
        const courses = Array.isArray(data?.courses) ? data.courses : []
        const categorySet = new Set<string>()
        for (const c of courses as Array<{ categories?: string[] }>) {
          for (const cat of c.categories || []) {
            categorySet.add(cat)
          }
        }
        setPublishedCourseCategories(Array.from(categorySet).sort())
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to load data')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => {
      active = false
    }
  }, [])

  const normalizedUsername = useMemo(() => username.trim().replace(/^@+/, ''), [username])
  const publicPath = useMemo(() => {
    if (!normalizedUsername) return ''
    const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`
    return `${prefix}/u/${normalizedUsername}`
  }, [locale, normalizedUsername])
  const publicUrl = useMemo(
    () =>
      typeof window !== 'undefined' && publicPath
        ? `${window.location.origin}${publicPath}`
        : publicPath,
    [publicPath]
  )
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)

  const handleCopyProfile = () => {
    if (!publicUrl) return
    navigator.clipboard.writeText(publicUrl)
    toast.success('Public URL copied')
  }

  const canShare =
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { share?: (data: ShareData) => Promise<void> }).share ===
      'function'

  const handleShareProfile = async () => {
    if (!publicUrl || !normalizedUsername || !canShare) return
    try {
      await (navigator as Navigator & { share?: (data: ShareData) => Promise<void> }).share?.({
        title: `Tutor profile @${normalizedUsername}`,
        url: publicUrl,
      })
    } catch {
      // ignore share cancel
    }
  }

  const save = async () => {
    const trimmedBio = bio.trim()
    if (trimmedBio.length > 800) {
      toast.error('Bio must be 800 characters or less')
      return
    }
    setSaving(true)
    try {
      const csrfRes = await fetch('/api/csrf', { credentials: 'include' })
      const csrfData = await csrfRes.json().catch(() => ({}))
      const csrfToken = csrfData?.token ?? null
      const res = await fetch('/api/tutor/public-profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({
          username: normalizedUsername,
          expectedUpdatedAt: profileUpdatedAt,
          bio: sanitizeHtmlWithMax(trimmedBio, 800),
          socialLinks: {
            instagram: socialAccounts.instagram.trim().replace(/^@+/, ''),
            tiktok: socialAccounts.tiktok.trim().replace(/^@+/, ''),
            youtube: socialAccounts.youtube.trim().replace(/^@+/, ''),
            facebook: socialAccounts.facebook.trim().replace(/^@+/, ''),
            x: socialAccounts.x.trim().replace(/^@+/, ''),
            kakaoTalk: socialAccounts.kakaoTalk.trim().replace(/^@+/, ''),
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        toast.error(data?.error || 'Failed to save profile')
        return
      }
      setUsername(data?.profile?.username || username)
      setProfileUpdatedAt(data?.profile?.updatedAt || profileUpdatedAt)
      setBio(data?.profile?.bio || bio)
      if (Array.isArray(data?.profile?.categories)) {
        setProfileCategories(data.profile.categories)
      }
      toast.success('Public page settings updated')
    } catch {
      toast.error('Failed to save profile')
    } finally {
      setSaving(false)
    }
  }

  const resetCourseForm = () => {
    setCourseName('')
    setCourseSubject('')
    setCourseDescription('')
    setCourseCategories([])
  }

  const toggleCourseCategory = (category: string) => {
    setCourseCategories(prev =>
      prev.includes(category) ? prev.filter(item => item !== category) : [...prev, category]
    )
  }

  const handleCreateCourse = async () => {
    if (!courseName.trim()) {
      toast.error('Course name is required')
      return
    }
    if (!courseSubject) {
      toast.error('Please choose a subject')
      return
    }
    if (courseCategories.length === 0) {
      toast.error('Select at least one category')
      return
    }

    setCreatingCourse(true)
    try {
      const csrfRes = await fetch('/api/csrf', { credentials: 'include' })
      const csrfData = await csrfRes.json().catch(() => ({}))
      const csrfToken = csrfData?.token ?? null

      const res = await fetch('/api/tutor/courses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({
          title: courseName.trim(),
          description: courseDescription.trim() || undefined,
          subject: courseSubject,
          categories: courseCategories,
          schedule: [],
          isLiveOnline: false,
        }),
      })

      const data = await res.json().catch(() => ({}))
      const createdCourse = data.courses?.[0]
      if (res.ok && createdCourse?.id) {
        toast.success('Course created! Opening builder...')
        setCreateOpen(false)
        resetCourseForm()
        router.push(`/tutor/insights?tab=builder&courseId=${createdCourse.id}&mode=edit`)
      } else {
        toast.error(data.error || 'Failed to create course')
      }
    } catch {
      toast.error('Failed to create course')
    } finally {
      setCreatingCourse(false)
    }
  }

  const headerCardClass =
    'group relative overflow-hidden rounded-[20px] p-[1px] shadow-[0_14px_45px_rgba(0,0,0,0.12)] transition-all duration-200 ease-in-out hover:shadow-[0_20px_60px_rgba(0,0,0,0.16)]'
  const headerInnerClass =
    'rounded-[20px] bg-gradient-to-br from-role-tutor to-role-tutor-strong px-8 py-5 text-white'
  const panelCardClass =
    'group rounded-[18px] bg-white p-5 shadow-[0_14px_45px_rgba(0,0,0,0.12)] transition-all duration-200 ease-in-out hover:shadow-[0_20px_60px_rgba(0,0,0,0.16)]'

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="border-border h-8 w-8 animate-spin rounded-full border-4 border-t-blue-500" />
      </div>
    )
  }

  return (
    <div className="text-foreground min-h-full bg-white">
      <div className="w-full space-y-6 px-3 pt-2 lg:px-4 lg:pt-0">
        <section className={headerCardClass}>
          <div className={headerInnerClass}>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 items-center gap-5">
                <div className="relative">
                  <AvatarUploader
                    avatarUrl={avatarPreview ?? avatarUrl}
                    uploadUrl="/api/tutor/public-profile/avatar"
                    deleteUrl="/api/tutor/public-profile/avatar"
                    size={112}
                    fallbackText={
                      normalizedUsername ? normalizedUsername.slice(0, 2).toUpperCase() : 'TU'
                    }
                    onUploadSuccess={url => {
                      setAvatarUrl(url)
                      setAvatarPreview(null)
                      updateSession({ image: url }).catch(() => {})
                    }}
                    onDeleteSuccess={() => {
                      setAvatarUrl(null)
                      setAvatarPreview(null)
                      updateSession({ image: null }).catch(() => {})
                    }}
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="truncate text-3xl font-bold leading-tight text-white">
                      {displayName || normalizedUsername || 'Tutor'}
                    </h1>
                  </div>
                  <div className="mt-1 text-sm font-medium text-white/80">
                    @{normalizedUsername}
                  </div>

                  <div className="mt-4 inline-flex flex-wrap items-center gap-4 rounded-full bg-white/10 px-5 py-2.5 text-white ring-1 ring-white/15 backdrop-blur">
                    <div className="flex items-center gap-2">
                      <Award className="h-4 w-4 text-white/70" />
                      <div className="flex items-baseline gap-1 whitespace-nowrap leading-none">
                        <span className="text-xs font-semibold text-white/70">Tutor Since</span>
                        <span className="text-sm font-semibold">{tutorSince || '—'}</span>
                      </div>
                    </div>
                    <div className="hidden h-5 w-px bg-white/20 md:block" />
                    <div className="flex items-center gap-2">
                      <BookOpen className="h-4 w-4 text-white/70" />
                      <div className="flex items-baseline gap-1 whitespace-nowrap leading-none">
                        <span className="text-xs font-semibold text-white/70">Active Courses</span>
                        <span className="text-sm font-semibold">{activeCourses ?? '—'}</span>
                      </div>
                    </div>
                    <div className="hidden h-5 w-px bg-white/20 md:block" />
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-white/70" />
                      <span className="text-xs font-semibold text-white/70">Country</span>
                      {country ? (
                        <CountryFlag
                          countryName={country}
                          size="xs"
                          showLabel
                          className="text-sm font-semibold text-white"
                          labelClassName="font-semibold text-white"
                        />
                      ) : (
                        <span className="text-sm font-semibold text-white">—</span>
                      )}
                    </div>
                    <div className="hidden h-5 w-px bg-white/20 md:block" />
                    <div className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-emerald-400" />
                      <span className="text-xs font-semibold text-emerald-400">Verified</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex w-full max-w-md flex-col gap-3 rounded-2xl bg-white/10 p-4 ring-1 ring-white/10 lg:w-auto">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                  {publicUrl ? (
                    <Link
                      href={publicPath}
                      className="inline-flex w-full sm:w-auto"
                      target="_blank"
                      rel="noreferrer"
                    >
                      <Button
                        size="lg"
                        className="bg-role-student hover:border-role-student hover:text-role-student w-full border border-white text-white shadow-[0_4px_14px_rgba(0,0,0,0.2)] hover:translate-y-0 hover:bg-white sm:w-auto"
                      >
                        Preview Public Page
                      </Button>
                    </Link>
                  ) : (
                    <Button
                      size="lg"
                      disabled
                      className="bg-role-student/50 w-full border border-white/50 text-white/70 hover:translate-y-0 sm:w-auto"
                    >
                      Preview My Public Page
                    </Button>
                  )}

                  <Button
                    size="lg"
                    className="bg-primary-500 hover:bg-foreground w-full border border-white text-white shadow-[0_4px_14px_rgba(0,0,0,0.12)] hover:translate-y-0 hover:text-white hover:outline hover:outline-1 hover:outline-white sm:w-auto"
                    onClick={() => void save()}
                    disabled={loading || saving}
                  >
                    {saving ? 'Saving...' : 'Save Public Page'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-2 lg:grid-rows-[auto_auto]">
          <div className={cn(panelCardClass, 'flex flex-col lg:col-start-1 lg:row-start-1')}>
            <div className="from-role-tutor to-role-tutor-strong -mx-5 -mt-5 mb-4 flex h-14 items-center gap-3 rounded-t-[18px] bg-gradient-to-br px-5 text-white">
              <User className="h-5 w-5" />
              <span className="text-base font-semibold">Bio</span>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              <Textarea
                value={bio}
                readOnly
                className="border-border text-foreground h-full min-h-0 flex-1 resize-none bg-white text-[18px] leading-relaxed"
                style={{ fontFamily: "'EB Garamond', 'Garamond', 'Times New Roman', serif" }}
              />
            </div>
          </div>

          <div className={cn(panelCardClass, 'flex flex-col lg:col-start-2 lg:row-start-1')}>
            <div className="from-role-tutor to-role-tutor-strong -mx-5 -mt-5 mb-4 flex h-14 items-center justify-between rounded-t-[18px] bg-gradient-to-br px-5 text-white">
              <div className="flex items-center gap-3">
                <Link2 className="h-5 w-5" />
                <span className="text-base font-semibold">Connect</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="hover:border-primary-400 hover:text-primary-500 h-8 border border-white bg-transparent text-xs text-white hover:bg-white hover:shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                  onClick={handleCopyProfile}
                  disabled={!publicUrl}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                  Copy Link
                </Button>
                {canShare ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="hover:border-primary-400 hover:text-primary-500 h-8 border border-white bg-transparent text-xs text-white hover:bg-white hover:shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                    onClick={handleShareProfile}
                  >
                    <Share2 className="mr-1.5 h-3.5 w-3.5" />
                    Share
                  </Button>
                ) : null}
              </div>
            </div>

            {publicUrl ? (
              <div className="grid grid-cols-1 gap-4 border-b border-slate-100 py-4 sm:grid-cols-2">
                <div className="flex items-center gap-3">
                  <img
                    src="/solocorn-app-icon.png"
                    alt="Solocorn"
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                  />
                  <div className="text-foreground text-lg font-semibold">
                    @{normalizedUsername || 'username'}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <img
                    src="/solocorn-app-icon.png"
                    alt="Solocorn"
                    className="h-12 w-12 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0">
                    <div className="text-foreground truncate text-base font-semibold">
                      Public Page
                      <span className="text-muted-foreground ml-2 font-normal">{publicUrl}</span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="border-border mt-4 rounded-2xl border border-dashed p-4 text-sm text-slate-500">
                Add a username in profile settings to generate your public link.
              </div>
            )}

            <div className="grid gap-4 pt-4 sm:grid-cols-2">
              {[
                {
                  key: 'tiktok',
                  label: 'TikTok',
                  value: socialAccounts.tiktok ? `@${socialAccounts.tiktok}` : '—',
                  icon: TikTokIcon,
                  bgClass: 'bg-black',
                  muted: !socialAccounts.tiktok,
                },
                {
                  key: 'youtube',
                  label: 'YouTube',
                  value: socialAccounts.youtube ? `@${socialAccounts.youtube}` : '—',
                  icon: Youtube,
                  bgClass: 'bg-red-600',
                  muted: !socialAccounts.youtube,
                },
                {
                  key: 'instagram',
                  label: 'Instagram',
                  value: socialAccounts.instagram ? `@${socialAccounts.instagram}` : '—',
                  icon: Instagram,
                  bgClass: 'bg-gradient-to-br from-purple-500 via-pink-500 to-orange-400',
                  muted: !socialAccounts.instagram,
                },
                {
                  key: 'kakaoTalk',
                  label: 'KakaoTalk',
                  value: socialAccounts.kakaoTalk
                    ? socialAccounts.kakaoTalk.match(/^https?:\/\//)
                      ? socialAccounts.kakaoTalk
                      : `https://${socialAccounts.kakaoTalk}`
                    : '—',
                  icon: KakaoTalkBrandIcon,
                  bgClass: 'bg-[#FEE500]',
                  muted: !socialAccounts.kakaoTalk,
                },
                {
                  key: 'facebook',
                  label: 'Facebook',
                  value: socialAccounts.facebook
                    ? socialAccounts.facebook.match(/^https?:\/\//)
                      ? socialAccounts.facebook
                      : `https://${socialAccounts.facebook}`
                    : '—',
                  icon: Facebook,
                  bgClass: 'bg-primary-500',
                  muted: !socialAccounts.facebook,
                },
                {
                  key: 'x',
                  label: 'X',
                  value: socialAccounts.x ? `@${socialAccounts.x}` : '—',
                  icon: XBrandIcon,
                  bgClass: 'bg-black',
                  muted: !socialAccounts.x,
                },
              ].map(item => {
                const Icon = item.icon
                return (
                  <div key={item.key} className="flex items-center gap-4">
                    <div
                      className={cn(
                        'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl',
                        item.bgClass,
                        item.muted && 'opacity-40'
                      )}
                    >
                      <Icon
                        className={cn(
                          'text-white',
                          item.key === 'kakaoTalk' ? 'h-10 w-10' : 'h-6 w-6'
                        )}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-foreground truncate text-base font-semibold">
                        {item.label}
                        <span
                          className={cn(
                            'ml-2 font-normal',
                            item.muted ? 'text-muted-foreground' : 'text-muted-foreground'
                          )}
                        >
                          {item.value}
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div
            className={cn(
              panelCardClass,
              'flex flex-col lg:col-span-2 lg:col-start-1 lg:row-start-2'
            )}
          >
            <div className="from-role-tutor to-role-tutor-strong -mx-5 -mt-5 mb-4 flex h-14 items-center gap-3 rounded-t-[18px] bg-gradient-to-br px-5 text-white">
              <Tags className="h-5 w-5" />
              <span className="text-base font-semibold">Categories</span>
              <span className="text-sm text-white/70">({publishedCourseCategories.length})</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {publishedCourseCategories.length > 0 ? (
                publishedCourseCategories.map((cat, i) => (
                  <span
                    key={`${cat}-${i}`}
                    className="bg-background text-foreground rounded-full border border-slate-100 px-4 py-1.5 text-sm font-medium"
                  >
                    {cat}
                  </span>
                ))
              ) : (
                <span className="text-sm text-slate-500">
                  Categories appear here after you publish a course
                </span>
              )}
            </div>
          </div>
        </div>

        <div ref={profileScrollRef}>
          <Card
            padding="none"
            className="border-border rounded-[18px] border bg-white shadow-[0_14px_45px_rgba(0,0,0,0.12)]"
          >
            <button
              type="button"
              onClick={() => setProfileSettingsOpen(prev => !prev)}
              aria-expanded={profileSettingsOpen}
              className={cn(
                charcoalHeaderClass,
                'panel-header-hover w-full cursor-pointer select-none justify-between text-left',
                !profileSettingsOpen && 'rounded-b-[17px]'
              )}
            >
              <div className="flex items-center gap-3">
                <Settings className="h-5 w-5" />
                <span className="text-base font-semibold">Profile Settings</span>
              </div>
              {profileSettingsOpen ? (
                <ChevronUp className="h-4 w-4 text-white/70" />
              ) : (
                <ChevronDown className="h-4 w-4 text-white/70" />
              )}
            </button>
            <AnimatePresence initial={false}>
              {profileSettingsOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.35, ease: [0.25, 0.1, 0.25, 1] }}
                  className="overflow-hidden"
                >
                  <CardContent
                    spacing="none"
                    className="space-y-4 rounded-b-[17px] bg-white px-6 py-5"
                  >
                    <div className="flex flex-col gap-2">
                      <Label className="text-foreground text-sm">Public username</Label>
                      <div className="border-border bg-background flex max-w-xs overflow-hidden rounded-lg border">
                        <span className="inline-flex items-center pl-3 text-slate-500">@</span>
                        <Input
                          placeholder="yourname"
                          value={username}
                          onChange={e => setUsername(e.target.value.replace(/^@+/, ''))}
                          disabled={loading || saving}
                          maxLength={30}
                          className="border-0 pl-0 !outline-none !ring-0 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                        />
                      </div>
                      <span className="text-muted-foreground text-xs">
                        Letters, numbers, dots and underscores (3+ characters). Use Save Public Page
                        at the top of this page to save.
                      </span>
                    </div>
                    <div className="grid gap-3 lg:grid-cols-2 lg:items-stretch">
                      <div className="flex min-h-[380px] flex-col gap-2 lg:min-h-0">
                        <Label className="text-foreground text-sm">Bio</Label>
                        <Textarea
                          value={bio}
                          onChange={e => {
                            const val = e.target.value
                            if (val.length <= 800) {
                              setBio(val)
                            }
                          }}
                          disabled={loading || saving}
                          placeholder="Short bio for your public page..."
                          maxLength={800}
                          className="border-border focus-visible:ring-primary-400 min-h-[280px] flex-1 resize-none"
                        />
                        <span
                          className={
                            bio.length > 800
                              ? 'text-xs font-medium text-red-500'
                              : 'text-muted-foreground text-xs'
                          }
                        >
                          {bio.length}/800
                        </span>
                      </div>

                      <div className="flex min-h-[250px] flex-col gap-2 lg:min-h-0">
                        <Label className="text-foreground text-sm">Edit Social Media</Label>
                        <div className="grid gap-2.5 md:grid-cols-2">
                          <div className="flex items-center gap-2">
                            <TikTokIcon className="h-9 w-9 shrink-0 text-slate-500" />
                            <div className="border-border bg-background flex flex-1 overflow-hidden rounded-lg border focus-within:outline-none focus-within:ring-0">
                              <span className="inline-flex items-center pl-3 text-slate-500">
                                @
                              </span>
                              <Input
                                placeholder="username"
                                value={socialAccounts.tiktok.replace(/^@+/, '')}
                                onChange={e =>
                                  setSocialAccounts(prev => ({
                                    ...prev,
                                    tiktok: e.target.value.replace(/^@+/, ''),
                                  }))
                                }
                                disabled={loading || saving}
                                className="border-0 pl-0 !outline-none !ring-0 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <Youtube className="h-9 w-9 shrink-0 text-slate-500" />
                            <div className="border-border bg-background flex flex-1 overflow-hidden rounded-lg border focus-within:outline-none focus-within:ring-0">
                              <span className="inline-flex items-center pl-3 text-slate-500">
                                @
                              </span>
                              <Input
                                placeholder="username"
                                value={socialAccounts.youtube.replace(/^@+/, '')}
                                onChange={e =>
                                  setSocialAccounts(prev => ({
                                    ...prev,
                                    youtube: e.target.value.replace(/^@+/, ''),
                                  }))
                                }
                                disabled={loading || saving}
                                className="border-0 pl-0 !outline-none !ring-0 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <Instagram className="h-9 w-9 shrink-0 text-slate-500" />
                            <div className="border-border bg-background flex flex-1 overflow-hidden rounded-lg border focus-within:outline-none focus-within:ring-0">
                              <span className="inline-flex items-center pl-3 text-slate-500">
                                @
                              </span>
                              <Input
                                placeholder="username"
                                value={socialAccounts.instagram.replace(/^@+/, '')}
                                onChange={e =>
                                  setSocialAccounts(prev => ({
                                    ...prev,
                                    instagram: e.target.value.replace(/^@+/, ''),
                                  }))
                                }
                                disabled={loading || saving}
                                className="border-0 pl-0 !outline-none !ring-0 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <Facebook className="h-9 w-9 shrink-0 text-slate-500" />
                            <div className="border-border bg-background flex flex-1 overflow-hidden rounded-lg border focus-within:outline-none focus-within:ring-0">
                              <span className="inline-flex items-center pl-3 text-xs text-slate-500">
                                https://
                              </span>
                              <Input
                                placeholder="facebook.com/yourpage"
                                value={socialAccounts.facebook.replace(LINK_PREFIX_RE, '')}
                                onChange={e =>
                                  setSocialAccounts(prev => ({
                                    ...prev,
                                    facebook: e.target.value.replace(LINK_PREFIX_RE, ''),
                                  }))
                                }
                                disabled={loading || saving}
                                className="border-0 pl-0 !outline-none !ring-0 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <XBrandIcon className="h-9 w-9 shrink-0 text-slate-500" />
                            <div className="border-border bg-background flex flex-1 overflow-hidden rounded-lg border focus-within:outline-none focus-within:ring-0">
                              <span className="inline-flex items-center pl-3 text-slate-500">
                                @
                              </span>
                              <Input
                                placeholder="username"
                                value={socialAccounts.x.replace(/^@+/, '')}
                                onChange={e =>
                                  setSocialAccounts(prev => ({
                                    ...prev,
                                    x: e.target.value.replace(/^@+/, ''),
                                  }))
                                }
                                disabled={loading || saving}
                                className="border-0 pl-0 !outline-none !ring-0 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <KakaoTalkIcon className="h-9 w-9 shrink-0 text-slate-500" />
                            <div className="border-border bg-background flex flex-1 overflow-hidden rounded-lg border focus-within:outline-none focus-within:ring-0">
                              <span className="inline-flex items-center pl-3 text-xs text-slate-500">
                                https://
                              </span>
                              <Input
                                placeholder="open.kakao.com/o/yourlink"
                                value={socialAccounts.kakaoTalk.replace(LINK_PREFIX_RE, '')}
                                onChange={e =>
                                  setSocialAccounts(prev => ({
                                    ...prev,
                                    kakaoTalk: e.target.value.replace(LINK_PREFIX_RE, ''),
                                  }))
                                }
                                disabled={loading || saving}
                                className="border-0 pl-0 !outline-none !ring-0 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </div>

        {/* My Courses Section */}
        <MyCoursesSection />
      </div>

      <Dialog
        open={createOpen}
        onOpenChange={open => {
          setCreateOpen(open)
          if (!open) resetCourseForm()
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create a new course</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Course name</Label>
              <Input
                value={courseName}
                onChange={e => setCourseName(e.target.value)}
                placeholder="e.g. AP Calculus Mastery"
                disabled={creatingCourse}
              />
            </div>
            <div className="space-y-2">
              <Label>Subject</Label>
              <Select
                value={courseSubject}
                onValueChange={setCourseSubject}
                disabled={creatingCourse}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose a subject" />
                </SelectTrigger>
                <SelectContent>
                  {SUBJECTS.map(subject => (
                    <SelectItem key={subject.value} value={subject.value}>
                      {subject.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea
                value={courseDescription}
                onChange={e => setCourseDescription(e.target.value)}
                placeholder="Short description for your course..."
                disabled={creatingCourse}
              />
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Categories</Label>
                <span className="text-xs text-slate-500">{courseCategories.length} selected</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {aggregatedCategories.map(category => {
                  const active = courseCategories.includes(category)
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => toggleCourseCategory(category)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? 'border-primary-400 bg-primary-500 text-white'
                          : 'border-border text-foreground hover:border-primary-400'
                      }`}
                    >
                      {category}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
          <DialogFooter className="mt-4">
            <Button
              variant="modal-secondary-dark"
              onClick={() => setCreateOpen(false)}
              disabled={creatingCourse}
            >
              Cancel
            </Button>
            <Button
              variant="modal-primary-dark"
              onClick={handleCreateCourse}
              disabled={creatingCourse}
            >
              {creatingCourse ? 'Creating...' : 'Create Course'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
