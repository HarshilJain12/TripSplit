import { ReceiptText } from 'lucide-react'
import { useTripWorkspace } from '@/features/workspace/workspaceContext'
import { ViewFrame } from '@/features/workspace/views/ViewFrame'
import { EmptyState } from '@/ui/EmptyState'

export default function ExpensesView() {
  const { trip } = useTripWorkspace()
  return (
    <ViewFrame chapter="The shared purse" title="Expenses" intro={`One ledger for everyone, in ${trip.currency_code}.`}>
      <EmptyState icon={<ReceiptText className="size-10" />} title="Expense tracking isn’t available yet">
        <p>
          Nothing has been recorded and nothing is calculated here. Adding expenses and splitting them between travellers
          is a later update.
        </p>
      </EmptyState>
    </ViewFrame>
  )
}
