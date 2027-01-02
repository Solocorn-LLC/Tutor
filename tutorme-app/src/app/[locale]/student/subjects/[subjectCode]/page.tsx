'use client'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { UserNav } from '@/components/user-nav'
import { StudentBackButton } from '@/components/navigation'
import {
  BookOpen,
  ArrowLeft,
  Loader2,
  Target,
  AlertCircle,
  Languages,
  Calculator,
  Atom,
  Microscope,
  Monitor,
  Music,
  Palette,
  Globe,
  Trophy,
  GraduationCap,
} from 'lucide-react'

interface SubjectDetail {
  id: string
  name: string
  code: string
  category?: string
  description: string
  progress: number
  confidence: number
  xp: number
  level: number
  streakDays: number
  skills: Record<string, number>
  conceptMastery?: {
    concept: string
    score: number
    totalQuestions: number
    correctAnswers: number
  }[]
  recentLessons: {
    id: string
    title: string
    completed: boolean
    score?: number
  }[]
  totalLessons: number
  completedLessons: number
  enrollmentSource?: string | null
}

const subjectIcons: Record<string, React.ReactNode> = {
  english: <Languages className="h-8 w-8" />,
  math: <Calculator className="h-8 w-8" />,
  precalculus: <Calculator className="h-8 w-8" />,
  'ap-calculus-ab': <Calculator className="h-8 w-8" />,
  'ap-calculus-bc': <Calculator className="h-8 w-8" />,
  'ap-statistics': <Calculator className="h-8 w-8" />,
  physics: <Atom className="h-8 w-8" />,
  chemistry: <Microscope className="h-8 w-8" />,
  biology: <Microscope className="h-8 w-8" />,
  ielts: <GraduationCap className="h-8 w-8" />,
  toefl: <GraduationCap className="h-8 w-8" />,
  cs: <Monitor className="h-8 w-8" />,
  music: <Music className="h-8 w-8" />,
  art: <Palette className="h-8 w-8" />,
  geography: <Globe className="h-8 w-8" />,
}

const subjectColors: Record<string, { bg: string; text: string; border: string }> = {
  english: { bg: 'bg-primary-500', text: 'text-primary-500', border: 'border-primary-200' },
  math: { bg: 'bg-purple-500', text: 'text-purple-600', border: 'border-purple-200' },
  precalculus: { bg: 'bg-indigo-500', text: 'text-indigo-600', border: 'border-indigo-200' },
  'ap-calculus-ab': { bg: 'bg-violet-500', text: 'text-violet-600', border: 'border-violet-200' },
  'ap-calculus-bc': {
    bg: 'bg-fuchsia-500',
    text: 'text-fuchsia-600',
    border: 'border-fuchsia-200',
  },
  'ap-statistics': { bg: 'bg-pink-500', text: 'text-pink-600', border: 'border-pink-200' },
  physics: { bg: 'bg-indigo-500', text: 'text-indigo-600', border: 'border-indigo-200' },
  chemistry: { bg: 'bg-green-500', text: 'text-green-700', border: 'border-green-200' },
  biology: { bg: 'bg-emerald-500', text: 'text-emerald-700', border: 'border-emerald-200' },
  ielts: { bg: 'bg-red-600', text: 'text-red-600', border: 'border-red-200' },
  toefl: { bg: 'bg-primary-600', text: 'text-primary-600', border: 'border-primary-200' },
  cs: { bg: 'bg-gray-700', text: 'text-foreground', border: 'border-border' },
}

export default function SubjectDetailPage() {
  const params = useParams()
  const router = useRouter()
  const subjectCode = params.subjectCode as string

  const [subject, setSubject] = useState<SubjectDetail | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchSubjectDetail()
  }, [subjectCode])

  const fetchSubjectDetail = async () => {
    try {
      setLoading(true)
      const res = await fetch(`/api/student/subjects/${subjectCode}`)

      if (!res.ok) {
        setSubject(null)
        setLoading(false)
        return
      }

      const data = await res.json()
      const sub = data.subject
      // If not signed up (browse-only), redirect to signup
      if (sub?.enrollmentSource === 'browse') {
        router.replace(`/student/subjects/${encodeURIComponent(subjectCode)}/signup`)
        return
      }
      setSubject(sub)
    } catch (error) {
      console.error('Failed to fetch subject detail:', error)
      setSubject(null)
    } finally {
      setLoading(false)
    }
  }

  const getSubjectIcon = () => {
    return subjectIcons[subjectCode.toLowerCase()] || <BookOpen className="h-8 w-8" />
  }

  const getSubjectColors = () => {
    return (
      subjectColors[subjectCode.toLowerCase()] || {
        bg: 'bg-primary-500',
        text: 'text-primary-500',
        border: 'border-primary-200',
      }
    )
  }

  if (loading) {
    return (
      <div className="bg-background flex min-h-screen items-center justify-center">
        <Loader2 className="text-primary-500 h-8 w-8 animate-spin" />
      </div>
    )
  }

  if (!subject) {
    return (
      <div className="bg-background flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <CardContent className="pb-8 pt-8 text-center">
            <AlertCircle className="mx-auto mb-4 h-16 w-16 text-red-500" />
            <h2 className="mb-2 text-xl font-bold">Subject Not Found</h2>
            <p className="text-muted-foreground mb-4">
              The subject you&apos;re looking for doesn&apos;t exist.
            </p>
            <Button onClick={() => router.push('/student/dashboard')}>Back to Dashboard</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const colors = getSubjectColors()

  return (
    <div className="bg-background min-h-screen">
      {/* Header */}
      <header className="border-b bg-white">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <StudentBackButton />
              <div className="flex items-center gap-3">
                <div className={`rounded-lg p-2 text-white ${colors.bg}`}>{getSubjectIcon()}</div>
                <div>
                  <h1 className="text-2xl font-bold">{subject.name}</h1>
                  <p className="text-muted-foreground text-sm">{subject.description}</p>
                </div>
              </div>
            </div>
            <UserNav />
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8">
        <Card className="mx-auto max-w-xl">
          <CardHeader>
            <CardTitle>Classroom</CardTitle>
            <CardDescription>
              Join live classes and view your progress for {subject.name}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Link href={`/student/courses?subject=${encodeURIComponent(subjectCode)}`}>
              <Button className="w-full" size="lg">
                <Target className="mr-2 h-5 w-5" />
                View upcoming classes
              </Button>
            </Link>
            <Link href="/student/scores">
              <Button className="w-full" variant="outline" size="lg">
                <Trophy className="mr-2 h-5 w-5" />
                My scores & progress
              </Button>
            </Link>
          </CardContent>
        </Card>
      </main>
    </div>
  )
}
