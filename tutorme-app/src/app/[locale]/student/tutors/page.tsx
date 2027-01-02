'use client'

import { useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { BookOpen, ChevronLeft, ChevronRight, Search, Users } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { REGIONS } from '@/lib/data/tutor-categories'
import { useNavigationOverlay } from '@/components/navigation/NavigationOverlay'
import { TutorCard } from '../subjects/[subjectCode]/courses/components/TutorCard'
import { CategoryGridIcon } from '@/components/categories/CategoryGridIcon'
import { CategorySearchModal } from '@/components/categories/CategorySearchModal'

interface TutorCoursePreview {
  id: string
  name: string
  categories: string[]
  enrollmentCount: number
  moduleCount: number
  lessonCount: number
  updatedAt: string
  price?: number | null
  currency?: string | null
  rating?: number
  reviewCount?: number
}

interface TutorDirectoryItem {
  id: string
  name: string
  username: string
  bio: string
  avatarUrl: string | null
  specialties: string[]
  hourlyRate: number | null
  courseCount: number
  totalEnrollments: number
  categories: string[]
  tutorNationalities?: string[]
  latestCourseUpdatedAt: string | null
  coursePreview: TutorCoursePreview[]
  averageRating?: number
  totalReviewCount?: number
}

export default function StudentTutorDirectoryPage() {
  const params = useParams<{ locale?: string }>()
  const router = useRouter()
  const { showOverlay } = useNavigationOverlay()
  const locale = typeof params?.locale === 'string' ? params.locale : 'en'

  const [loading, setLoading] = useState(true)
  const [tutors, setTutors] = useState<TutorDirectoryItem[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedRegion, setSelectedRegion] = useState('')
  const [selectedCountryCode, setSelectedCountryCode] = useState('')
  const [geoDetected, setGeoDetected] = useState(false)
  const [sortBy, setSortBy] = useState<'popular' | 'newest' | 'courses' | 'rate' | 'following'>(
    'popular'
  )
  const [currentPage, setCurrentPage] = useState(1)
  const [showCategories, setShowCategories] = useState(false)
  const ITEMS_PER_PAGE = 8

  const availableCountries = useMemo(() => {
    const region = REGIONS.find(r => r.id === selectedRegion)
    return region ? region.countries : []
  }, [selectedRegion])
  const [following, setFollowing] = useState<Set<string>>(new Set())

  // Edit 1: Auto-detect user's country from IP on mount
  useEffect(() => {
    if (geoDetected) return
    fetch('https://ipapi.co/json/')
      .then(r => r.json())
      .then((data: { country?: string }) => {
        if (!data.country) return
        const code = data.country.toUpperCase()
        for (const region of REGIONS) {
          if (region.id === 'global') continue
          const found = region.countries.find(c => c.code === code)
          if (found) {
            setSelectedRegion(region.id)
            setSelectedCountryCode(code)
            setGeoDetected(true)
            break
          }
        }
      })
      .catch(() => {
        // Silently fail — user can manually select
      })
  }, [geoDetected])

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery, selectedRegion, selectedCountryCode, sortBy])

  useEffect(() => {
    const loadFollowing = async () => {
      try {
        const res = await fetch('/api/follows/list')
        if (res.ok) {
          const data = await res.json()
          setFollowing(new Set(data.following.map((t: any) => t.id)))
        }
      } catch (error) {
        console.error('Failed to load following list:', error)
      }
    }
    loadFollowing()
  }, [])

  // Toggle follow
  const toggleFollow = async (tutorId: string) => {
    const isFollowing = following.has(tutorId)
    const method = isFollowing ? 'DELETE' : 'POST'
    try {
      const csrfRes = await fetch('/api/csrf', { credentials: 'include' })
      const csrfData = await csrfRes.json().catch(() => ({}))
      const csrfToken = csrfData?.token ?? null

      const res = await fetch('/api/follows', {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(csrfToken && { 'X-CSRF-Token': csrfToken }),
        },
        credentials: 'include',
        body: JSON.stringify({ tutorId }),
      })
      if (res.ok) {
        setFollowing(prev => {
          const next = new Set(prev)
          if (isFollowing) {
            next.delete(tutorId)
            toast.success('Unfollowed tutor')
          } else {
            next.add(tutorId)
            toast.success('Following tutor')
          }
          return next
        })
      } else {
        const data = await res.json()
        toast.error(data.error || `Failed to ${isFollowing ? 'unfollow' : 'follow'} tutor`)
      }
    } catch (error) {
      toast.error('Network error. Please try again.')
    }
  }

  // Edit 2: Tiered fetching — exact matches first, then popular
  useEffect(() => {
    let active = true

    const fetchTieredTutors = async (
      query: string,
      countryCode: string
    ): Promise<TutorDirectoryItem[]> => {
      const baseParams = new URLSearchParams()
      baseParams.set('page', '1')
      baseParams.set('pageSize', '40') // 5 pages worth
      if (query) baseParams.set('q', query)

      const tierQueries: { url: string }[] = []

      // Tier 1: Query + Country (most relevant)
      if (query && countryCode && countryCode !== 'global') {
        const p = new URLSearchParams(baseParams)
        p.set('country', countryCode)
        tierQueries.push({ url: `/api/public/tutors?${p.toString()}` })
      }

      // Tier 2: Query only
      if (query) {
        const p = new URLSearchParams(baseParams)
        tierQueries.push({ url: `/api/public/tutors?${p.toString()}` })
      }

      // Tier 3: Country only
      if (countryCode && countryCode !== 'global') {
        const p = new URLSearchParams()
        p.set('page', '1')
        p.set('pageSize', '40')
        p.set('country', countryCode)
        tierQueries.push({ url: `/api/public/tutors?${p.toString()}` })
      }

      // Tier 4: All remaining (no filters)
      const p = new URLSearchParams()
      p.set('page', '1')
      p.set('pageSize', '40')
      tierQueries.push({ url: `/api/public/tutors?${p.toString()}` })

      const responses = await Promise.all(
        tierQueries.map(tq => fetch(tq.url, { credentials: 'include' }).catch(() => null))
      )

      const tierResults = await Promise.all(
        responses.map(async res => {
          if (!res) return { items: [] }
          try {
            const json = await res.json()
            return { items: json.tutors || [] }
          } catch {
            return { items: [] }
          }
        })
      )

      const seen = new Set<string>()
      const results: TutorDirectoryItem[] = []
      for (const tier of tierResults) {
        for (const item of tier.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id)
            results.push(item)
          }
        }
      }
      return results
    }

    const load = async () => {
      setLoading(true)
      try {
        const enrichedTutors = await fetchTieredTutors(searchQuery.trim(), selectedCountryCode)
        if (!active) return
        setTutors(enrichedTutors)
      } catch {
        if (!active) return
        setTutors([])
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()
    return () => {
      active = false
    }
  }, [searchQuery, selectedCountryCode])

  const filteredTutors = useMemo(() => {
    if (sortBy === 'following') {
      return tutors.filter(tutor => following.has(tutor.id))
    }
    return tutors
  }, [tutors, sortBy, following])

  const totalPages = Math.max(1, Math.ceil(filteredTutors.length / ITEMS_PER_PAGE))
  const paginatedTutors = filteredTutors.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  )

  const headlineMetrics = useMemo(() => {
    const totalCourses = filteredTutors.reduce((sum, tutor) => sum + tutor.courseCount, 0)
    const totalEnrollments = filteredTutors.reduce((sum, tutor) => sum + tutor.totalEnrollments, 0)
    return {
      tutorCount: filteredTutors.length,
      totalCourses,
      totalEnrollments,
    }
  }, [filteredTutors])

  return (
    <div className="flex h-full min-h-full flex-col bg-white px-3 pb-0 lg:px-4">
      {/* Hero */}
      <section className="from-role-student to-role-student-strong relative mb-4 flex-shrink-0 overflow-hidden rounded-[20px] border border-white/10 bg-gradient-to-br p-5 shadow-[0_12px_40px_-4px_rgba(0,0,0,0.22)] ring-1 ring-white/20">
        <div className="relative flex flex-wrap items-center justify-center gap-3">
          <div className="text-center">
            <h2 className="text-xl font-bold text-white">Solocorn Tutors</h2>
            <p className="mt-1 text-sm text-white/60">Find and book your tutor</p>
          </div>

          <div
            className={cn(
              'flex w-full flex-wrap items-center justify-center gap-2 md:absolute md:right-5 md:top-1/2 md:w-auto md:-translate-y-1/2 md:justify-end',
              loading && 'animate-pulse'
            )}
          >
            <div className="flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 backdrop-blur-sm">
              <Users className="h-4 w-4 text-white/80" />
              <span className="text-xs font-medium text-white/80">Tutors</span>
              <span className="text-sm font-bold text-white">{headlineMetrics.tutorCount}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 backdrop-blur-sm">
              <BookOpen className="h-4 w-4 text-white/80" />
              <span className="text-xs font-medium text-white/80">Published Courses</span>
              <span className="text-sm font-bold text-white">{headlineMetrics.totalCourses}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 backdrop-blur-sm">
              <Users className="h-4 w-4 text-white/80" />
              <span className="text-xs font-medium text-white/80">Total Enrollments</span>
              <span className="text-sm font-bold text-white">
                {headlineMetrics.totalEnrollments}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom panel: filters + results */}
      <div className="flex min-h-0 flex-1 flex-col pt-2">
        <Card
          hoverable={false}
          className="shadow-hover-lift border-border flex h-full flex-col overflow-hidden rounded-2xl border bg-white ring-1 ring-black/5"
        >
          {/* Panel header — gives the panel a visible top edge for the floating effect */}
          <div className="border-border bg-background flex flex-shrink-0 items-center justify-between border-b px-5 py-2.5">
            <h3 className="text-foreground text-sm font-semibold">Find Tutors</h3>
            <span className="text-muted-foreground text-xs">{filteredTutors.length} available</span>
          </div>
          {/* Filters */}
          <div className="grid grid-cols-1 gap-3 px-5 pb-0 pt-5 md:grid-cols-4">
            {/* Edit 3: Search input with category grid icon */}
            <div className="relative flex items-center gap-2">
              <Search className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)}
                placeholder="Search tutor, subject, specialty..."
                className="text-foreground placeholder:text-muted-foreground h-9 border-slate-700/25 bg-white pl-9 pr-10 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowCategories(true)}
                className="border-border hover:bg-background absolute right-2 inline-flex h-7 w-7 items-center justify-center rounded-md border bg-white transition-colors"
                aria-label="Browse categories"
              >
                <CategoryGridIcon className="h-4 w-4" />
              </button>
            </div>
            <Select
              value={selectedRegion}
              onValueChange={value => {
                setSelectedRegion(value)
                setSelectedCountryCode('')
              }}
            >
              <SelectTrigger className="text-foreground disabled:bg-muted/20 disabled:text-muted-foreground h-9 w-full rounded-lg border border-slate-700/25 bg-white/30 text-sm shadow-sm backdrop-blur-sm transition-all duration-200 hover:-translate-y-[1px] hover:border-slate-700/50 hover:bg-white/60 hover:shadow-md focus:outline-none focus-visible:!shadow-none focus-visible:outline-none disabled:border-slate-400/20 disabled:backdrop-blur-none">
                <SelectValue placeholder="Region" />
              </SelectTrigger>
              <SelectContent className="w-[var(--radix-select-trigger-width)] rounded-lg border border-slate-700/25 bg-white/30 bg-none p-1.5 shadow-lg backdrop-blur-xl">
                {REGIONS.map(region => (
                  <SelectItem
                    key={region.id}
                    value={region.id}
                    className="text-foreground hover:bg-muted/50 focus:text-foreground mx-1.5 rounded-md focus:outline-none"
                  >
                    {region.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={selectedCountryCode}
              onValueChange={setSelectedCountryCode}
              disabled={!selectedRegion || selectedRegion === 'global'}
            >
              <SelectTrigger className="text-foreground disabled:bg-muted/20 disabled:text-muted-foreground disabled:hover:bg-muted/20 h-9 w-full rounded-lg border border-slate-700/25 bg-white/30 text-sm shadow-sm backdrop-blur-sm transition-all duration-200 hover:-translate-y-[1px] hover:border-slate-700/50 hover:bg-white/60 hover:shadow-md focus:outline-none focus-visible:!shadow-none focus-visible:outline-none disabled:border-slate-400/20 disabled:backdrop-blur-none disabled:hover:translate-y-0 disabled:hover:border-slate-400/20 disabled:hover:shadow-sm">
                <SelectValue placeholder="Country" />
              </SelectTrigger>
              <SelectContent className="w-[var(--radix-select-trigger-width)] rounded-lg border border-slate-700/25 bg-white/30 bg-none p-1.5 shadow-lg backdrop-blur-xl">
                {availableCountries.map(country => (
                  <SelectItem
                    key={country.code}
                    value={country.code}
                    className="text-foreground hover:bg-muted/50 focus:text-foreground mx-1.5 rounded-md focus:outline-none"
                  >
                    {country.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={sortBy} onValueChange={value => setSortBy(value as typeof sortBy)}>
              <SelectTrigger className="text-foreground h-9 w-full rounded-lg border border-slate-700/25 bg-white/30 text-sm shadow-sm backdrop-blur-sm transition-all duration-200 hover:-translate-y-[1px] hover:border-slate-700/50 hover:bg-white/60 hover:shadow-md focus:outline-none focus-visible:!shadow-none focus-visible:outline-none">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent className="w-[var(--radix-select-trigger-width)] rounded-lg border border-slate-700/25 bg-white/30 bg-none p-1.5 shadow-lg backdrop-blur-xl">
                <SelectItem
                  value="following"
                  className="text-foreground hover:bg-muted/50 focus:text-foreground mx-1.5 rounded-md focus:outline-none"
                >
                  Following
                </SelectItem>
                <SelectItem
                  value="popular"
                  className="text-foreground hover:bg-muted/50 focus:text-foreground mx-1.5 rounded-md focus:outline-none"
                >
                  Most Popular
                </SelectItem>
                <SelectItem
                  value="newest"
                  className="text-foreground hover:bg-muted/50 focus:text-foreground mx-1.5 rounded-md focus:outline-none"
                >
                  Recently Updated
                </SelectItem>
                <SelectItem
                  value="courses"
                  className="text-foreground hover:bg-muted/50 focus:text-foreground mx-1.5 rounded-md focus:outline-none"
                >
                  Most Courses
                </SelectItem>
                <SelectItem
                  value="rate"
                  className="text-foreground hover:bg-muted/50 focus:text-foreground mx-1.5 rounded-md focus:outline-none"
                >
                  Highest Rated
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Tutor grid */}
          <div className="flex flex-1 flex-col px-5 pb-5 pt-3 sm:pt-4">
            <div className="flex flex-1 flex-col justify-start">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {loading ? (
                  Array.from({ length: 8 }).map((_, index) => (
                    <Card
                      key={`loading-${index}`}
                      className="from-role-tutor to-role-tutor-strong animate-pulse overflow-hidden rounded-[20px] border border-white/10 bg-gradient-to-br shadow-[0_12px_30px_rgba(0,0,0,0.25)]"
                    >
                      <CardHeader className="space-y-2 p-4">
                        <div className="h-5 w-2/3 rounded bg-white/10" />
                        <div className="h-3 w-1/2 rounded bg-white/10" />
                      </CardHeader>
                      <CardContent className="space-y-2 p-4 pt-0">
                        <div className="h-3 rounded bg-white/10" />
                        <div className="h-3 rounded bg-white/10" />
                      </CardContent>
                    </Card>
                  ))
                ) : filteredTutors.length === 0 ? (
                  <div className="text-muted-foreground col-span-full py-10 text-center text-sm">
                    Unfortunately, the search did not find any tutors. Please try again.
                  </div>
                ) : (
                  paginatedTutors.map(tutor => (
                    <TutorCard
                      key={tutor.id}
                      compact
                      tutor={{
                        id: tutor.id,
                        username: tutor.username,
                        name: tutor.name,
                        avatar: tutor.avatarUrl,
                        bio: tutor.bio,
                        rating: tutor.averageRating || 0,
                        reviewCount: tutor.totalReviewCount || 0,
                        hourlyRate: tutor.hourlyRate,
                        currency: 'SGD',
                        nextAvailableSlot: null,
                        totalStudents: tutor.totalEnrollments,
                        totalClasses: tutor.courseCount,
                        specialties: tutor.categories,
                        countries: tutor.tutorNationalities,
                      }}
                      onClick={() => {
                        showOverlay()
                        router.push(`/${locale}/u/${tutor.username}`)
                      }}
                      followState={following.has(tutor.id) ? 'following' : 'not-following'}
                      onFollowToggle={() => toggleFollow(tutor.id)}
                      bookHref={`/${locale}/u/${tutor.username}?book=1`}
                      countryLabel={tutor.tutorNationalities?.[0] ?? '--'}
                    />
                  ))
                )}
              </div>
            </div>

            {/* Pagination */}
            {!loading && filteredTutors.length > 0 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-lg text-sm transition-colors',
                    currentPage === 1
                      ? 'cursor-not-allowed text-slate-300'
                      : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-lg text-sm font-medium transition-colors',
                      page === currentPage
                        ? 'bg-primary-500 text-white'
                        : 'text-muted-foreground hover:bg-muted'
                    )}
                  >
                    {page}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-lg text-sm transition-colors',
                    currentPage === totalPages
                      ? 'cursor-not-allowed text-slate-300'
                      : 'text-muted-foreground hover:bg-muted'
                  )}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Edit 3: Category Search Modal */}
      <CategorySearchModal
        isOpen={showCategories}
        onClose={() => setShowCategories(false)}
        onSelectCategory={categories => {
          setShowCategories(false)
          setSearchQuery(categories.join(' '))
        }}
      />
    </div>
  )
}
