import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Clock,
  BookOpen,
  Plus,
  Users,
  Loader2,
  User as UserIcon,
  ExternalLink,
  Share2,
  Copy,
  Video,
  Sparkles,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { toast } from 'sonner'
import { formatClassTime } from '@/lib/format-class-time'
import { cn } from '@/lib/utils'

export interface UpcomingClass {
  id: string
  courseId?: string
  title: string
  subject: string
  scheduledAt: string
  createdAt?: string | null
  duration: number
  maxStudents: number
  enrolledStudents: number
  status: string
  sessionNo?: number
  totalSessions?: number
  sessionType?: string
  description?: string | null
  tutorLeftAt?: string | null
}

interface UpcomingClassesCardProps {
  classes: UpcomingClass[]
  formatDate: (dateString: string) => string
  loading?: boolean
  onCreateClassClick?: () => void
  onRemoveClass?: (classId: string) => void
}

function copyJoinLink(classId: string) {
  const url =
    typeof window !== 'undefined'
      ? `${window.location.origin}/student/feedback?sessionId=${classId}`
      : ''
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(url).then(() => toast.success('Join link copied to clipboard'))
  }
}

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  classId: string
  classTitle: string
}

function ShareDialog({ open, onOpenChange, classId, classTitle }: ShareDialogProps) {
  const [students, setStudents] = useState<any[]>([])
  const [groups, setGroups] = useState<any[]>([])
  const [loading, setLoading] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [selectedStudents, setSelectedStudents] = useState<string[]>([])
  const [selectedGroups, setSelectedGroups] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState('')

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const [studentsRes, coursesRes] = await Promise.all([
        fetch('/api/tutor/students'),
        fetch('/api/tutor/courses'),
      ])

      if (studentsRes.ok) {
        const data = await studentsRes.json()
        setStudents(data.students || [])
      }

      if (coursesRes.ok) {
        const data = await coursesRes.json()
        const allGroups: any[] = []
        data.courses?.forEach((course: any) => {
          course.variants?.forEach((v: any) => {
            allGroups.push({
              id: v.batchId,
              name: `${course.name} - ${v.name}`,
            })
          })
        })
        setGroups(allGroups)
      }
    } catch (err) {
      console.error('Failed to fetch share data:', err)
      toast.error('Failed to load students and groups')
    } finally {
      setTimeout(() => setLoading(false), 100)
    }
  }, [])

  useEffect(() => {
    if (open) {
      fetchData()
      setSelectedStudents([])
      setSelectedGroups([])
    }
  }, [open, fetchData])

  const handleShare = async () => {
    if (selectedStudents.length === 0 && selectedGroups.length === 0) {
      toast.error('Please select at least one student or group')
      return
    }

    setSharing(true)
    try {
      const res = await fetch('/api/tutor/classes/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classId,
          studentIds: selectedStudents,
          groupIds: selectedGroups,
        }),
      })

      if (res.ok) {
        const data = await res.json()
        toast.success(data.message || 'Shared successfully')
        onOpenChange(false)
      } else {
        const err = await res.json()
        toast.error(err.error || 'Failed to share session')
      }
    } catch (err) {
      toast.error('Failed to share session')
    } finally {
      setSharing(false)
    }
  }

  const filteredStudents = students.filter(
    s =>
      s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.email?.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const filteredGroups = groups.filter(g =>
    g.name.toLowerCase().includes(searchQuery.toLowerCase())
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border flex h-[600px] flex-col overflow-hidden border p-0 sm:max-w-[500px]">
        <DialogHeader className="p-6 pb-0">
          <DialogTitle className="flex items-center gap-2">
            <Share2 className="text-primary-500 h-5 w-5" />
            Share Session
          </DialogTitle>
          <DialogDescription>
            Select students and groups to receive the join link for <strong>{classTitle}</strong>.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 py-4">
          <div className="relative">
            <Users className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search students or groups..."
              className="focus:ring-primary-400 w-full rounded-lg border py-2 pl-9 pr-4 text-sm focus:outline-none focus:ring-2"
              value={searchQuery}
              onChange={(e: any) => setSearchQuery(e.target.value)}
            />
          </div>

          {loading ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3">
              <Loader2 className="text-primary-500 h-8 w-8 animate-spin" />
              <p className="text-muted-foreground text-sm">Loading recipients...</p>
            </div>
          ) : (
            <ScrollArea className="-mx-2 flex-1 px-2">
              <div className="space-y-6 pb-4">
                {filteredGroups.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-muted-foreground px-1 text-xs font-semibold uppercase tracking-wider">
                      Groups
                    </h4>
                    <div className="grid gap-1">
                      {filteredGroups.map(group => (
                        <div
                          key={group.id}
                          className="hover:bg-background flex cursor-pointer items-center gap-3 rounded-lg p-2 transition-colors"
                          onClick={() => {
                            setSelectedGroups(prev =>
                              prev.includes(group.id)
                                ? prev.filter(id => id !== group.id)
                                : [...prev, group.id]
                            )
                          }}
                        >
                          <Checkbox
                            id={`group-${group.id}`}
                            checked={selectedGroups.includes(group.id)}
                            onCheckedChange={() => {}}
                          />
                          <div className="flex-1">
                            <Label className="cursor-pointer text-sm font-medium">
                              {group.name}
                            </Label>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {filteredStudents.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-muted-foreground px-1 text-xs font-semibold uppercase tracking-wider">
                      Students
                    </h4>
                    <div className="grid gap-1">
                      {filteredStudents.map(student => (
                        <div
                          key={student.id}
                          className="hover:bg-background flex cursor-pointer items-center gap-3 rounded-lg p-2 transition-colors"
                          onClick={() => {
                            setSelectedStudents(prev =>
                              prev.includes(student.id)
                                ? prev.filter(id => id !== student.id)
                                : [...prev, student.id]
                            )
                          }}
                        >
                          <Checkbox
                            id={`student-${student.id}`}
                            checked={selectedStudents.includes(student.id)}
                            onCheckedChange={() => {}}
                          />
                          <div className="bg-primary-100 flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
                            <UserIcon className="text-primary-500 h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <Label className="block cursor-pointer truncate text-sm font-medium">
                              {student.name}
                            </Label>
                            <p className="text-muted-foreground truncate text-xs">
                              {student.email}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {!loading && filteredStudents.length === 0 && filteredGroups.length === 0 && (
                  <div className="py-12 text-center">
                    <Users className="mx-auto mb-3 h-12 w-12 text-gray-200" />
                    <p className="text-muted-foreground text-sm">No students or groups found</p>
                  </div>
                )}
              </div>
            </ScrollArea>
          )}
        </div>

        <div className="bg-background/50 flex items-center justify-between border-t p-6">
          <p className="text-muted-foreground text-xs">
            {selectedStudents.length + selectedGroups.length} selected
          </p>
          <div className="flex gap-2">
            <Button variant="modal-secondary" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              variant="modal-primary"
              size="sm"
              onClick={handleShare}
              disabled={sharing || (selectedStudents.length === 0 && selectedGroups.length === 0)}
            >
              {sharing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Share2 className="mr-2 h-4 w-4" />
              )}
              Share Link
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function UpcomingClassesCard({
  classes,
  formatDate,
  loading,
  onCreateClassClick,
  onRemoveClass,
}: UpcomingClassesCardProps) {
  const [selectedClass, setSelectedClass] = useState<UpcomingClass | null>(null)
  const [isShareModalOpen, setIsShareModalOpen] = useState(false)

  const classesWithSessions = classes

  return (
    <Card className="border-border overflow-hidden border bg-white/95 shadow-2xl backdrop-blur-md">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2" title="Scheduled and active classes">
          <Clock className="text-primary-500 h-5 w-5" />
          My Sessions
        </CardTitle>
        <Link href="/tutor/classes">
          <Button variant="ghost" size="sm">
            View All
          </Button>
        </Link>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-4" aria-busy="true">
            {[1, 2].map(i => (
              <div key={i} className="flex items-center justify-between rounded-lg border p-4">
                <div className="flex items-center gap-4">
                  <div className="h-12 w-12 animate-pulse rounded-lg bg-gray-200" />
                  <div className="space-y-2">
                    <div className="h-4 w-48 animate-pulse rounded bg-gray-200" />
                    <div className="h-3 w-36 animate-pulse rounded bg-gray-200" />
                    <div className="h-3 w-24 animate-pulse rounded bg-gray-200" />
                  </div>
                </div>
                <div className="h-9 w-24 animate-pulse rounded bg-gray-200" />
              </div>
            ))}
          </div>
        ) : classes.length === 0 ? (
          <div className="border-input bg-background/50 rounded-lg border border-dashed px-4 py-8 text-center">
            <p className="text-muted-foreground mb-3">No upcoming classes</p>
            {onCreateClassClick && (
              <Button onClick={onCreateClassClick}>
                <Plus className="mr-2 h-4 w-4" /> Schedule a class
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-border border-b">
                  <th className="text-muted-foreground px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">
                    Name
                  </th>
                  <th className="text-muted-foreground px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">
                    Date
                  </th>
                  <th className="text-muted-foreground px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider">
                    Time
                  </th>
                  <th className="text-muted-foreground px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider">
                    Session No.
                  </th>
                  <th className="text-muted-foreground px-4 py-3 text-center text-xs font-semibold uppercase tracking-wider">
                    Total
                  </th>
                  <th className="text-muted-foreground px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {classesWithSessions.map(cls => {
                  const time = formatClassTime(cls.scheduledAt, cls.duration)
                  return (
                    <tr
                      key={cls.id}
                      className="border-border hover:bg-background/80 border-b transition-colors"
                    >
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <div className="bg-primary-100 flex h-8 w-8 shrink-0 items-center justify-center rounded-md">
                            <BookOpen className="text-primary-500 h-4 w-4" />
                          </div>
                          <div>
                            <p className="text-foreground text-sm font-medium">{cls.title}</p>
                            <p className="text-muted-foreground text-xs">{cls.subject}</p>
                          </div>
                        </div>
                      </td>
                      <td className="text-foreground px-4 py-4 text-sm">
                        {formatDate(cls.scheduledAt)}
                      </td>
                      <td className="text-foreground px-4 py-4 text-sm">{time.timeRange}</td>
                      <td className="px-4 py-4 text-center">
                        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-sm font-medium text-indigo-700">
                          {cls.sessionNo}
                        </span>
                      </td>
                      <td className="text-foreground px-4 py-4 text-center text-sm">
                        {cls.totalSessions}
                      </td>
                      <td className="px-4 py-4 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="border-primary-200 text-primary-500 hover:bg-primary-50"
                          onClick={() => setSelectedClass(cls)}
                        >
                          Open
                          <ExternalLink className="ml-1 h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Class Detail Modal */}
        <Dialog open={!!selectedClass} onOpenChange={() => setSelectedClass(null)}>
          <DialogContent className="border-border border sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{selectedClass?.title}</DialogTitle>
              <DialogDescription>{selectedClass?.subject}</DialogDescription>
            </DialogHeader>

            {selectedClass && (
              <div className="space-y-4 py-4">
                <div className="bg-background flex items-center gap-3 rounded-lg p-3">
                  <Clock className="text-muted-foreground h-5 w-5" />
                  <div>
                    <p className="text-foreground font-medium">
                      {formatDate(selectedClass.scheduledAt)}
                    </p>
                    <p className="text-muted-foreground text-sm">
                      {formatClassTime(selectedClass.scheduledAt).formatted} •{' '}
                      {selectedClass.duration} min
                    </p>
                  </div>
                </div>

                <div className="bg-background flex items-center gap-3 rounded-lg p-3">
                  <Users className="text-muted-foreground h-5 w-5" />
                  <div>
                    <p className="text-foreground font-medium">
                      {selectedClass.enrolledStudents}/{selectedClass.maxStudents} students
                    </p>
                    <p className="text-muted-foreground text-sm">
                      {selectedClass.maxStudents - selectedClass.enrolledStudents} spots remaining
                    </p>
                  </div>
                </div>

                <div className="bg-background flex items-center gap-3 rounded-lg p-3">
                  <BookOpen className="text-muted-foreground h-5 w-5" />
                  <div>
                    <p className="text-foreground font-medium">
                      Session {selectedClass.sessionNo || 1} of {selectedClass.totalSessions || 12}
                    </p>
                    <p className="text-muted-foreground text-sm">
                      Total Sessions: {selectedClass.totalSessions || 12}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-2">
                  <Link href={`/tutor/classroom?sessionId=${selectedClass.id}`}>
                    <Button variant="modal-primary" className="w-full">
                      <Video className="mr-2 h-4 w-4" />
                      Enter Live Room
                    </Button>
                  </Link>

                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={() => copyJoinLink(selectedClass.id)}
                    >
                      <Copy className="mr-2 h-4 w-4" />
                      Copy Link
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1"
                      onClick={() => setIsShareModalOpen(true)}
                    >
                      <Share2 className="mr-2 h-4 w-4" />
                      Share
                    </Button>
                  </div>

                  {selectedClass.courseId ? (
                    <Link href={`/tutor/courses/${selectedClass.courseId}`}>
                      <Button variant="outline" className="w-full">
                        <Sparkles className="mr-2 h-4 w-4" />
                        View Course Details
                      </Button>
                    </Link>
                  ) : (
                    <Link href="/tutor/classes">
                      <Button variant="outline" className="w-full">
                        <Sparkles className="mr-2 h-4 w-4" />
                        View Session Details
                      </Button>
                    </Link>
                  )}
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Share Dialog */}
        {selectedClass && (
          <ShareDialog
            open={isShareModalOpen}
            onOpenChange={setIsShareModalOpen}
            classId={selectedClass.id}
            classTitle={selectedClass.title}
          />
        )}
      </CardContent>
    </Card>
  )
}
