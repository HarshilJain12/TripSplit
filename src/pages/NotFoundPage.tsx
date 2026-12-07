import { Link } from 'react-router'
import { MapPinOff } from 'lucide-react'
import { buttonClass } from '@/ui/buttonStyles'
import { EmptyState } from '@/ui/EmptyState'

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6">
      <EmptyState icon={<MapPinOff className="size-10" />} title="This page isn't on the map">
        <p>The page you were looking for doesn&apos;t exist.</p>
        <Link to="/" className={buttonClass('secondary', 'mt-4')}>
          Back to the start
        </Link>
      </EmptyState>
    </div>
  )
}
