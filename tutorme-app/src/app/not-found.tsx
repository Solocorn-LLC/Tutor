import Link from 'next/link'

/** Replaces Next's built-in 404, which turns black when the device uses dark mode. */
export default function NotFound() {
  return (
    <main className="bg-background text-foreground flex min-h-screen flex-col items-center justify-center gap-3 p-4 text-center">
      <h1 className="text-3xl font-bold">Page not found</h1>
      <p className="text-muted-foreground">This page doesn&apos;t exist or has moved.</p>
      <Link href="/" className="text-primary font-medium hover:underline">
        Go to the home page
      </Link>
    </main>
  )
}
