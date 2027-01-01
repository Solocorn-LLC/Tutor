/**
 * READ-ONLY count of tutors saved with made-up registration details.
 *
 * Until PR #1697 the tutor form never asked for phone, education or experience
 * and sent fixed values instead: phone +1 0000000000, "Bachelor", "0-2" years,
 * no certificate. "Bachelor" was also copied to Profile.credentials, which the
 * public tutor profile displays.
 *
 * The all-zero phone number identifies these accounts: no real number looks like
 * it, and registration now rejects it. "Bachelor" alone proves nothing, because a
 * tutor can genuinely have that degree.
 *
 * Runs in a read-only transaction, so Postgres itself refuses any write. Prints
 * totals only: no names, emails or ids.
 *
 * Usage:  DATABASE_URL=... npm run audit:placeholder-tutors
 */
import { sql } from 'drizzle-orm'
import { drizzleDb } from '../src/lib/db/drizzle'

interface Counts extends Record<string, unknown> {
  tutors: number
  placeholder: number
  untouched: number
  untouchedPublic: number
  edited: number
  empty: number
}

async function main(): Promise<void> {
  const counts = await drizzleDb.transaction(
    async tx => {
      const result = await tx.execute<Counts>(sql`
        WITH tutor AS (
          SELECT
            COALESCE(a."phoneNumber" = '0000000000', false) AS placeholder,
            btrim(COALESCE(p."credentials", '')) AS credentials,
            p."username" IS NOT NULL AS "hasPublicPage"
          FROM "User" u
          LEFT JOIN "TutorApplication" a ON a."userId" = u."id"
          LEFT JOIN "Profile" p ON p."userId" = u."id"
          WHERE u."role" = 'TUTOR' AND u."email" NOT LIKE 'deleted-%@deleted.local'
        )
        SELECT
          count(*)::int AS "tutors",
          count(*) FILTER (WHERE placeholder)::int AS "placeholder",
          count(*) FILTER (WHERE placeholder AND credentials = 'Bachelor')::int AS "untouched",
          count(*) FILTER (
            WHERE placeholder AND credentials = 'Bachelor' AND "hasPublicPage"
          )::int AS "untouchedPublic",
          count(*) FILTER (
            WHERE placeholder AND credentials NOT IN ('', 'Bachelor')
          )::int AS "edited",
          count(*) FILTER (WHERE placeholder AND credentials = '')::int AS "empty"
        FROM tutor
      `)
      return result.rows[0]
    },
    { accessMode: 'read only' }
  )

  console.log('=== Placeholder tutor details (READ-ONLY) ===\n')
  console.log(`Tutor accounts (not deleted):              ${counts.tutors}`)
  console.log(`Saved with the made-up phone number:       ${counts.placeholder}`)
  console.log('\nCredentials on those accounts:')
  console.log(`  Still exactly "Bachelor":                ${counts.untouched}`)
  console.log(`    of which have a public profile page:   ${counts.untouchedPublic}`)
  console.log(`  Since changed by the tutor:              ${counts.edited}`)
  console.log(`  Empty:                                   ${counts.empty}`)
  console.log('\nNothing was changed.')
}

main()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('[audit] failed:', err)
    process.exit(1)
  })
