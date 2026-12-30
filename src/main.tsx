import { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { Toaster } from '@/components/ui/sonner'
import { ThemeProvider } from '@/context/theme-provider'
import { PatchQueueApp } from '@/features/patchqueue/PatchQueueApp'
import './styles/index.css'

const rootElement = document.getElementById('root')!
if (!rootElement.innerHTML) {
  ReactDOM.createRoot(rootElement).render(
    <StrictMode>
      <ThemeProvider defaultTheme='dark' storageKey='patchqueue-theme'>
        <PatchQueueApp />
        <Toaster richColors position='bottom-right' />
      </ThemeProvider>
    </StrictMode>
  )
}
