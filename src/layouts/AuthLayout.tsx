import { Link, Outlet } from 'react-router'
import { LogoMark } from '@/ui/LogoMark'

/** Centered card on the dotted "canvas" background for login / signup. */
export function AuthLayout() {
  return (
    <div className="bg-dots flex min-h-screen flex-col items-center px-4 py-8 sm:py-14">
      <Link to="/" className="mb-6 flex items-center gap-2.5 rounded-md">
        <LogoMark />
        <span className="font-serif text-2xl font-semibold tracking-tight">TripSplit</span>
      </Link>
      <main className="w-full max-w-md rounded-lg border border-line bg-surface p-6 shadow-card sm:p-8">
        <Outlet />
      </main>
    </div>
  )
}
