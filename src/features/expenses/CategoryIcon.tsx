import type { ExpenseCategory } from '@/types/database'
import { categoryMeta } from './expenseMeta'

export function CategoryIcon({ category, className = 'size-5' }: { category: ExpenseCategory; className?: string }) {
  const { Icon, label } = categoryMeta(category)
  return <Icon className={className} aria-label={label} role="img" />
}