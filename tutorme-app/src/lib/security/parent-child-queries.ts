/**
 * Parent-Child Security Database Queries
 * Student existence verification and FamilyMember linking with RBAC
 * (Drizzle ORM)
 */

import { eq, and, inArray } from 'drizzle-orm'
import { drizzleDb } from '@/lib/db/drizzle'
import { user, profile, familyMember } from '@/lib/db/schema'
import type { StudentLinkingInput } from '@/lib/validation/parent-child-security'

export interface VerifiedStudent {
  userId: string
  email: string
  name: string | null
  studentUniqueId: string | null
}

/**
 * Verify a student by their unique ID. The ID is mandatory: an email alone never identifies a
 * child, because it is not a secret. When an email is also supplied it must belong to the same
 * student. Returns null when nothing matches.
 */
export async function verifyStudentExists(
  input: StudentLinkingInput
): Promise<VerifiedStudent | null> {
  const uniqueId = input.childUniqueId?.trim()
  if (!uniqueId || uniqueId.length < 8) return null

  const [row] = await drizzleDb
    .select({
      userId: profile.userId,
      email: user.email,
      name: profile.name,
      studentUniqueId: profile.studentUniqueId,
    })
    .from(profile)
    .innerJoin(user, eq(user.userId, profile.userId))
    .where(and(eq(profile.studentUniqueId, uniqueId), eq(user.role, 'STUDENT')))
    .limit(1)
  if (!row) return null

  const email = input.childEmail?.trim().toLowerCase()
  if (email && email !== row.email.toLowerCase()) return null

  return {
    userId: row.userId,
    email: row.email,
    name: row.name ?? null,
    studentUniqueId: row.studentUniqueId ?? null,
  }
}

/**
 * Verify all children exist before parent registration.
 * Returns map of index -> VerifiedStudent or error message.
 */
export async function verifyAllChildren(children: StudentLinkingInput[]): Promise<{
  verified: Map<number, VerifiedStudent>
  errors: Array<{ index: number; message: string }>
}> {
  const verified = new Map<number, VerifiedStudent>()
  const errors: Array<{ index: number; message: string }> = []

  const results = await Promise.all(children.map((child, index) => verifyStudentExists(child)))

  results.forEach((result, index) => {
    if (result) {
      verified.set(index, result)
    } else {
      errors.push({
        index,
        message:
          'No student matches those details. Check the Student ID (and email, if entered). The child must register first and can copy the ID from Settings.',
      })
    }
  })

  return { verified, errors }
}

/**
 * Check if student is already linked to another family account.
 */
export async function isStudentAlreadyLinked(userId: string): Promise<boolean> {
  const rows = await drizzleDb
    .select({ familyMemberId: familyMember.familyMemberId })
    .from(familyMember)
    .where(
      and(eq(familyMember.userId, userId), inArray(familyMember.relation, ['child', 'children']))
    )
    .limit(1)
  return rows.length > 0
}
