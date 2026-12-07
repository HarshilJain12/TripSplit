import { BarChart3 } from 'lucide-react'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import { EmptyState } from '@/ui/EmptyState'

export default function AnalysisView() {
  return (
    <ViewFrame chapter="The final tally" title="Analysis" intro="Budget comparison, spending charts and who-pays-whom.">
      <EmptyState icon={<BarChart3 className="size-10" />} title="Analysis isn’t available yet">
        <p>
          It needs recorded expenses to work with, and there are none. Budgets, charts and the settlement report arrive
          after expense tracking.
        </p>
      </EmptyState>
    </ViewFrame>
  )
}
