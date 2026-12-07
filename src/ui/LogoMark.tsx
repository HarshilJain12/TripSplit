/** TripSplit mark: two stops joined by a dotted route. */
export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="6" fill="#3E6255" />
      <circle cx="8.5" cy="21.5" r="3" fill="#F7F3E9" />
      <circle cx="23.5" cy="10.5" r="3" fill="#D4AD68" />
      <path
        d="M11 20c4-1 4-8 9-8.4"
        fill="none"
        stroke="#F7F3E9"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray="1.2 3"
      />
    </svg>
  )
}
