import { LogoMark } from '@/ui/LogoMark'

/**
 * Shown instead of the app when Supabase credentials are missing. The app has no
 * fake/offline backend, so it says exactly what to configure rather than pretending.
 */
export default function SetupRequiredPage() {
  return (
    <div className="bg-dots flex min-h-screen items-center justify-center px-4 py-10">
      <main className="w-full max-w-xl rounded-lg border border-line bg-surface p-6 shadow-card sm:p-8">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <span className="font-serif text-2xl font-semibold">TripSplit</span>
        </div>
        <h1 className="mt-6 text-2xl">Connect the database to get started</h1>
        <p className="mt-2 text-ink-muted">
          TripSplit needs a Supabase project for sign-in and storage, and none is configured yet.
        </p>
        <ol className="mt-5 list-decimal space-y-2 pl-5 text-ink">
          <li>
            Copy <code className="rounded-sm bg-paper-deep px-1.5 py-0.5 text-sm">.env.example</code> to{' '}
            <code className="rounded-sm bg-paper-deep px-1.5 py-0.5 text-sm">.env.local</code>.
          </li>
          <li>
            In Supabase open <strong>Project Settings → API</strong> and copy the <strong>Project URL</strong> and the public{' '}
            <strong>anon / publishable</strong> key into it.
          </li>
          <li>
            Never use the <strong>service_role / secret</strong> key here.
          </li>
          <li>Restart the dev server.</li>
        </ol>
      </main>
    </div>
  )
}
