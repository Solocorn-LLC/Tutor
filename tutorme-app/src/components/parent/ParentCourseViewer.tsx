'use client'

/**
 * ParentCourseViewer - Display shared course content for parents
 * Enterprise-grade with multi-language, currency, timezone support
 */

import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { BookOpen, Clock, User, ChevronRight, GraduationCap } from 'lucide-react'
import { BackButton } from '@/components/navigation'

export interface CourseShareData {
  shareId: string
  courseId: string
  name: string
  description: string | null
  subject: string

  difficulty: string
  estimatedHours: number
  price: number | null
  currency: string
  languageOfInstruction: string | null
  tutorName: string
  sharedMessage: string
  sharedAt: string
  modules: Array<{
    id: string
    title: string
    description: string | null
    order: number
    lessons: Array<{
      id: string
      title: string
      description: string | null
      duration: number
      order: number
      learningObjectives: string[]
    }>
  }>
}

function formatCurrency(amount: number, currency: string): string {
  const symbols: Record<string, string> = {
    SGD: 'S$',
    USD: '$',
    EUR: '€',
    CNY: '¥',
    GBP: '£',
  }
  const symbol = symbols[currency] ?? currency + ' '
  return symbol + amount.toFixed(2)
}

function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

interface ParentCourseViewerProps {
  course: CourseShareData
}

export function ParentCourseViewer({ course }: ParentCourseViewerProps) {
  const totalLessons = course.modules.reduce((sum, m) => sum + (m.lessons?.length ?? 0), 0)

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <BackButton href="/parent/dashboard" className="mb-4" />
          <h1 className="text-foreground text-2xl font-bold">{course.name}</h1>
          <p className="text-muted-foreground mt-1">{course.description ?? 'No description'}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="bg-primary-100 rounded-lg p-2">
                <User className="text-primary-500 h-5 w-5" />
              </div>
              <div>
                <p className="text-muted-foreground text-sm">Shared by</p>
                <p className="font-medium">{course.tutorName}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-green-100 p-2">
                <BookOpen className="h-5 w-5 text-green-700" />
              </div>
              <div>
                <p className="text-muted-foreground text-sm">Subject</p>
                <p className="font-medium capitalize">{course.subject}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-amber-100 p-2">
                <Clock className="h-5 w-5 text-amber-700" />
              </div>
              <div>
                <p className="text-muted-foreground text-sm">Duration</p>
                <p className="font-medium">
                  {course.estimatedHours}h - {totalLessons} lessons
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
        {course.price != null && course.price > 0 && (
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center gap-3">
                <div className="rounded-lg bg-purple-100 p-2">
                  <GraduationCap className="h-5 w-5 text-purple-600" />
                </div>
                <div>
                  <p className="text-muted-foreground text-sm">Price</p>
                  <p className="font-medium">{formatCurrency(course.price, course.currency)}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {course.sharedMessage && (
        <Card className="border-primary-100 bg-primary-50/50">
          <CardContent className="pt-6">
            <p className="text-foreground text-sm">
              <span className="font-medium">Message from {course.tutorName}:</span>{' '}
              {course.sharedMessage}
            </p>
            <p className="text-muted-foreground mt-2 text-xs">
              Shared on {formatDate(course.sharedAt)}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Course Outline</CardTitle>
          <CardDescription>
            {course.modules.length} modules, {totalLessons} lessons
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {course.modules.map(module => (
              <div key={module.id} className="rounded-lg border p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Badge variant="secondary">Module {module.order}</Badge>
                  <h3 className="font-semibold">{module.title}</h3>
                </div>
                {module.description && (
                  <p className="text-muted-foreground mb-4 text-sm">{module.description}</p>
                )}
                <ul className="space-y-2">
                  {(module.lessons ?? []).map(lesson => (
                    <li
                      key={lesson.id}
                      className="flex items-start gap-3 border-b py-2 last:border-0"
                    >
                      <ChevronRight className="text-muted-foreground mt-0.5 h-4 w-4 shrink-0" />
                      <div>
                        <p className="text-sm font-medium">{lesson.title}</p>
                        {lesson.learningObjectives?.length > 0 && (
                          <ul className="text-muted-foreground mt-1 list-inside list-disc text-xs">
                            {lesson.learningObjectives.slice(0, 2).map((obj, i) => (
                              <li key={i}>{obj}</li>
                            ))}
                          </ul>
                        )}
                        <p className="text-muted-foreground mt-1 text-xs">{lesson.duration} min</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-3">
        <Link href="/parent/classes">
          <Button>View Classes & Schedule</Button>
        </Link>
        <Link href="/parent/children">
          <Button variant="outline">Enroll a Child</Button>
        </Link>
      </div>
    </div>
  )
}
