import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rows: [] as unknown[], select: vi.fn() }))

vi.mock('@/lib/db/drizzle', () => ({ drizzleDb: { select: mocks.select } }))

import { verifyStudentExists } from './parent-child-queries'

const student = {
  userId: 'student-1',
  email: 'child@example.com',
  name: 'Child',
  studentUniqueId: 'STU-12345678',
}

describe('verifyStudentExists', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.rows = [student]
    mocks.select.mockImplementation(() => ({
      from: () => ({
        innerJoin: () => ({ where: () => ({ limit: () => Promise.resolve(mocks.rows) }) }),
      }),
    }))
  })

  it('never looks a child up by email alone', async () => {
    const input = { childEmail: 'child@example.com' } as Parameters<typeof verifyStudentExists>[0]
    expect(await verifyStudentExists(input)).toBeNull()
    expect(mocks.select).not.toHaveBeenCalled()
  })

  it('returns the student for a matching unique ID', async () => {
    expect(await verifyStudentExists({ childUniqueId: 'STU-12345678' })).toEqual(student)
  })

  it('accepts a matching email regardless of case', async () => {
    const input = { childUniqueId: 'STU-12345678', childEmail: 'Child@Example.com' }
    expect(await verifyStudentExists(input)).toEqual(student)
  })

  it('rejects an email that belongs to someone else', async () => {
    const input = { childUniqueId: 'STU-12345678', childEmail: 'other@example.com' }
    expect(await verifyStudentExists(input)).toBeNull()
  })

  it('returns null for an unknown ID', async () => {
    mocks.rows = []
    expect(await verifyStudentExists({ childUniqueId: 'STU-unknown1' })).toBeNull()
  })
})
