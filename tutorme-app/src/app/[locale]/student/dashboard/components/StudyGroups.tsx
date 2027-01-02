'use client'

import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Users, Loader2 } from 'lucide-react'

interface StudyGroup {
  id: string
  name: string
  subject: string
  maxMembers: number
  currentMembers: number
  isMember: boolean
}

interface StudyGroupsProps {
  groups: StudyGroup[]
  joiningGroupId: string | null
  onJoinGroup: (groupId: string) => void
}

export function StudyGroups({ groups, joiningGroupId, onJoinGroup }: StudyGroupsProps) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Users className="text-primary-500 h-5 w-5" />
            Study Groups
          </CardTitle>
          <Link href="/student/study-groups">
            <Button variant="ghost" size="sm">
              View All
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        {groups.length === 0 ? (
          <div className="text-muted-foreground py-8 text-center">
            <Users className="mx-auto mb-3 h-12 w-12 text-gray-300" />
            <p className="text-foreground font-medium">No study groups yet</p>
            <p className="mt-1 text-sm">Join or create a group to study with others.</p>
            <Link href="/student/study-groups">
              <Button className="mt-4">Browse study groups</Button>
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {groups.slice(0, 3).map(group => (
              <div
                key={group.id}
                className="flex items-center justify-between rounded-lg border p-3"
              >
                <div>
                  <h4 className="font-medium">{group.name}</h4>
                  <p className="text-muted-foreground text-sm">{group.subject}</p>
                  <p className="text-muted-foreground text-xs">
                    {group.currentMembers}/{group.maxMembers} members
                  </p>
                </div>
                {group.isMember ? (
                  <Badge className="bg-green-100 text-green-800">Member</Badge>
                ) : (
                  <Button
                    size="sm"
                    disabled={joiningGroupId === group.id}
                    onClick={() => onJoinGroup(group.id)}
                  >
                    {joiningGroupId === group.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      'Join'
                    )}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
