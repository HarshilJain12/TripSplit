import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { parseJoinCode } from '@/features/trips/invite'
import { Button } from '@/ui/Button'
import { Dialog } from '@/ui/Dialog'
import { TextField } from '@/ui/TextField'

function JoinCodeForm({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | undefined>()

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const code = parseJoinCode(value)
    if (!code) {
      setError('That doesn’t look like a join code. It has 8 letters and numbers, like K7MQ-4XZ2.')
      return
    }
    onDone()
    // The join page shows what you're joining and asks you to confirm.
    navigate(`/join/${code}`)
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="text-ink-muted">Paste the invitation link, or type the join code a friend shared with you.</p>
      <TextField
        label="Join code or invitation link"
        name="code"
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          setError(undefined)
        }}
        error={error}
        data-autofocus
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="ABCD-2345"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Continue</Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

export function JoinCodeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Join a trip">
      <JoinCodeForm onDone={onClose} />
    </Dialog>
  )
}
