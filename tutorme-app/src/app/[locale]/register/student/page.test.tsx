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

import StudentRegistrationPage from './page'

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const choose = (name: string) => fireEvent.click(screen.getByRole('option', { name }))

function fillAccount({ email = 'stu@example.com', password = 'Password1' } = {}) {
  type('First Name', 'Stu')
  type('Last Name', 'Dent')
  type('Email Address', email)
  type('Password', password)
  type('Confirm Password', password)
  choose('Europe')
  choose('France')
}

describe('StudentRegistrationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.fetch.mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
    vi.stubGlobal('fetch', mocks.fetch)
    render(<StudentRegistrationPage />)
  })

  it('completes every step and sends what the student entered', async () => {
    fillAccount()
    click('Next')
    fireEvent.click(screen.getByRole('checkbox'))
    click('Next')
    choose('French')
    click('Register')
    fireEvent.click(screen.getByRole('checkbox'))
    click('Complete Registration')

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/login?registered=1'))
    const [url, init] = mocks.fetch.mock.calls[0]
    expect(url).toBe('/api/auth/register/student')
    expect(JSON.parse(init.body)).toMatchObject({
      email: 'stu@example.com',
      name: 'Stu Dent',
      tosAccepted: true,
      profileData: { isSixteen: true, country: 'France', preferredLanguage: 'fr' },
    })
  })

  it('reports a bad email and weak password on step 1', () => {
    fillAccount({ email: 'not-an-email', password: 'weak' })
    click('Next')
    expect(screen.getByText('Please enter a valid email address')).toBeTruthy()
    expect(screen.getByText('Password must be at least 8 characters')).toBeTruthy()
    expect(screen.queryByLabelText('I am 16 years of age or older')).toBeNull()
  })

  it('does not continue without the 16+ confirmation', () => {
    fillAccount()
    click('Next')
    click('Next')
    expect(screen.getByRole('alert').textContent).toContain('16 years of age or older')
    expect(screen.queryByRole('button', { name: 'Register' })).toBeNull()
  })
})
