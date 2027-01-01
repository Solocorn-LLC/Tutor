import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ push: vi.fn(), fetch: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/components/auth/SocialLoginButtons', () => ({ SocialLoginButtons: () => null }))
vi.mock('@/components/navigation', () => ({ BackButton: () => null }))

// Radix Select needs real pointer events and layout; render its options as plain buttons.
vi.mock('@/components/ui/select', async () => {
  const { createContext, useContext } = await import('react')
  const Ctx = createContext<(value: string) => void>(() => {})
  return {
    Select: (p: { onValueChange: (v: string) => void; children: ReactNode }) => (
      <Ctx.Provider value={p.onValueChange}>{p.children}</Ctx.Provider>
    ),
    SelectTrigger: () => null,
    SelectValue: () => null,
    SelectContent: (p: { children: ReactNode }) => <div>{p.children}</div>,
    SelectItem: (p: { value: string; children: ReactNode }) => {
      const choose = useContext(Ctx)
      return (
        <button type="button" role="option" aria-selected={false} onClick={() => choose(p.value)}>
          {p.children}
        </button>
      )
    },
  }
})

import TutorRegistrationPage from './page'

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const choose = (name: string) => fireEvent.click(screen.getByRole('option', { name }))

function fillAccount({
  email = 'tu@example.com',
  password = 'Password1',
  confirm = password,
} = {}) {
  type('First Name', 'Tu')
  type('Last Name', 'Tor')
  type('Email', email)
  type('Password', password)
  type('Confirm Password', confirm)
  choose('Europe')
  choose('France')
}

async function goToProfile() {
  fillAccount()
  click('Next')
  await screen.findByLabelText('Solocorn Username')
}

function fillProfile(username = 'mary_jane') {
  type('Solocorn Username', username)
  type('Phone Number', '6 12 34 56 78')
  choose('Masters')
  choose('6-10 years')
}

const json = (ok: boolean, body: unknown) => ({ ok, json: async () => body })

describe('TutorRegistrationPage', () => {
  let register: () => unknown

  beforeEach(() => {
    vi.clearAllMocks()
    register = () => json(true, { success: true })
    mocks.fetch.mockImplementation(async (url: string) =>
      url.startsWith('/api/public/username-availability')
        ? json(true, { available: !url.includes('taken'), suggestion: 'free_name' })
        : register()
    )
    vi.stubGlobal('fetch', mocks.fetch)
    render(<TutorRegistrationPage />)
  })

  it('sends exactly what the tutor entered, with no placeholder values', async () => {
    await goToProfile()
    fillProfile()
    fireEvent.click(screen.getByLabelText('I have a teaching certificate'))
    type('Certificate Name (shown on your public profile)', 'CELTA')
    click('Next')
    await screen.findByText('Profile Overview')
    click('Register')
    fireEvent.click(screen.getByRole('checkbox'))
    click('Complete Registration')

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/login?registered=1'))
    const call = mocks.fetch.mock.calls.find(([url]) => url === '/api/auth/register/tutor')
    const payload = JSON.parse((call![1].body as FormData).get('payload') as string)
    expect(payload.additionalData).toMatchObject({
      username: 'mary_jane',
      countryOfResidence: 'France',
      phoneCountryCode: '+33',
      phoneNumber: '6 12 34 56 78',
      educationLevel: 'Masters',
      tutoringExperienceRange: '6-10',
      hasTeachingCertificate: true,
      certificateName: 'CELTA',
    })
    expect(payload.additionalData).not.toHaveProperty('nationality')
  })

  it('reports account problems on step 1', () => {
    fillAccount({ email: 'nope', password: 'weak', confirm: '' })
    click('Next')
    expect(screen.getByText('Enter a valid email address')).toBeTruthy()
    expect(screen.getByText('Password must be at least 8 characters')).toBeTruthy()
    expect(screen.getByText('Please confirm your password')).toBeTruthy()
  })

  it('requires phone, education and experience', async () => {
    await goToProfile()
    click('Next')
    expect(await screen.findByText('Enter a valid phone number')).toBeTruthy()
    expect(screen.getByText('Please select your education level')).toBeTruthy()
    expect(screen.getByText('Please select your tutoring experience')).toBeTruthy()
  })

  it('stops at a taken username instead of failing at the end', async () => {
    await goToProfile()
    fillProfile('taken_name')
    click('Next')
    expect(await screen.findByText('Use free_name')).toBeTruthy()
    expect(screen.queryByText('Profile Overview')).toBeNull()
  })

  it('returns to step 1 when the email is already registered', async () => {
    register = () => json(false, { error: 'Email already registered' })
    await goToProfile()
    fillProfile()
    click('Next')
    await screen.findByText('Profile Overview')
    click('Register')
    fireEvent.click(screen.getByRole('checkbox'))
    click('Complete Registration')
    expect(await screen.findByText('This email is already registered')).toBeTruthy()
  })
})
