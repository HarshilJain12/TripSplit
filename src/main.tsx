import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/fraunces'
import '@fontsource/caveat/500.css'
import '@fontsource/caveat/700.css'
import '@fontsource/special-elite/400.css'
import './index.css'
import { isSupabaseConfigured } from '@/lib/env'
import SetupRequiredPage from '@/pages/SetupRequiredPage'

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('Missing #root element')
const root = createRoot(rootEl)

if (isSupabaseConfigured) {
  // Imported lazily so the Supabase client is only constructed with real credentials.
  void import('@/App').then(({ default: App }) => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
} else {
  root.render(
    <StrictMode>
      <SetupRequiredPage />
    </StrictMode>,
  )
}
