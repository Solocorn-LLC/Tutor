/**
 * Parent-Child Security Validation Schemas
 * Global security schema for parent-child linking with verification requirements
 */

import { z } from 'zod'

/**
 * Student linking schema - requires the child's unique ID, which only the student can see
 * (Settings -> Student ID). An email address is not proof of a relationship: anyone who knows
 * it could link themselves to the child. If an email is also given, it must match the ID.
 */
export const studentLinkingSchema = z.object({
  childEmail: z.string().trim().email('Enter a valid child email address').optional(),
  childUniqueId: z
    .string({ message: "The child's Student ID is required to link them" })
    .trim()
    .min(8, 'Student ID must be at least 8 characters'),
  verificationMethod: z.enum(['email', 'id', 'both']).optional(),
  // Optional display name for UI (not used for verification)
  name: z.string().min(1).max(100).optional(),
  grade: z.string().optional(),
  subjects: z.array(z.string()).optional(),
})

export type StudentLinkingInput = z.infer<typeof studentLinkingSchema>

/**
 * Parent registration security schema - enforces child verification before family creation.
 */
export const parentRegistrationSecuritySchema = z.object({
  children: z
    .array(studentLinkingSchema)
    .min(1, 'You must link at least one child for parent registration'),
  parentEmail: z.string().email('Valid parent email is required'),
  tosAccepted: z.literal(true, {
    message: 'You must accept the Terms of Service',
  }),
})

export type ParentRegistrationSecurityInput = z.infer<typeof parentRegistrationSecuritySchema>
