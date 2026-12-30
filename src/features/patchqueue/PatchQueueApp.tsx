import { useCallback, useEffect, useState } from 'react'
import {
  GitFork,
  ListChecks,
  Lock,
  ShieldCheck,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ThemeSwitch } from '@/components/theme-switch'
import { Badge } from '@/components/ui/badge'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from '@/components/ui/sidebar'
import { SAMPLE_FIXTURES, SAMPLE_INTEL_FALLBACK, type SampleFixture } from '@/data/samples'
import { ManifestParseError, analyzeManifest } from '@/engine'
import type { AnalysisReport } from '@/engine/types'
import { BlastRadiusGraph } from './BlastRadiusGraph'
import { TriageDesk } from './TriageDesk'
import { UpgradePlanView } from './UpgradePlanView'

type TabKey = 'triage' | 'graph' | 'plan'

function readHashTab(): TabKey {
  const h = window.location.hash.replace('#', '').toLowerCase()
  if (h === 'graph' || h === 'plan' || h === 'triage') return h
  return 'triage'
}

export function PatchQueueApp() {
  const [tab, setTab] = useState<TabKey>(() => readHashTab())
  const [report, setReport] = useState<AnalysisReport | null>(null)
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [parseError, setParseError] = useState<{
    code: string
    message: string
    hint: string
    filename?: string
  } | null>(null)

  const navigate = useCallback((next: TabKey) => {
    setTab(next)
    if (window.location.hash !== '#' + next) {
      window.location.hash = next
    }
  }, [])

  useEffect(() => {
    const onHash = () => setTab(readHashTab())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const runAnalysis = useCallback(
    async (rawText: string, filename: string, sampleId: string | null) => {
      setLoading(true)
      setParseError(null)
      setActiveSampleId(sampleId)
      try {
        const res = await analyzeManifest(rawText, {
          filename,
          offlineFallback: sampleId ? SAMPLE_INTEL_FALLBACK : undefined,
        })
        setReport(res)
        if (res.meta.intelSource === 'cached-fallback') {
          toast.info('Loaded verified offline intelligence snapshot (live API unreachable).')
        }
      } catch (err) {
        if (err instanceof ManifestParseError) {
          setParseError({
            code: err.code,
            message: err.message,
            hint: err.hint,
            filename,
          })
          setReport(null)
          toast.error('Validation error: ' + err.code)
        } else {
          const msg = err instanceof Error ? err.message : 'Unexpected analysis error'
          setParseError({
            code: 'ANALYSIS_ERROR',
            message: msg,
            hint: 'Check your network connection or try one of the built-in samples.',
            filename,
          })
          toast.error(msg)
        }
      } finally {
        setLoading(false)
      }
    },
    []
  )

  const handleSelectSample = useCallback(
    async (sample: SampleFixture) => {
      try {
        const res = await fetch(sample.path)
        if (!res.ok) throw new Error('Could not load sample ' + sample.filename)
        const text = await res.text()
        await runAnalysis(text, sample.filename, sample.id)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to load sample')
      }
    },
    [runAnalysis]
  )

  const handleUploadFile = useCallback(
    async (file: File) => {
      const text = await file.text()
      await runAnalysis(text, file.name, null)
    },
    [runAnalysis]
  )

  // Auto-load the flagship Payments API sample on first open
  useEffect(() => {
    const first = SAMPLE_FIXTURES[0]
    if (first) {
      void handleSelectSample(first)
    }
  }, [handleSelectSample])

  return (
    <SidebarProvider>
      <Sidebar collapsible='icon' variant='inset'>
        <SidebarHeader>
          <div className='flex items-center gap-2.5 px-2 py-2'>
            <div className='flex size-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white shadow-sm'>
              <ShieldCheck className='size-4' />
            </div>
            <div className='grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden'>
              <span className='truncate font-bold tracking-tight'>PatchQueue</span>
              <span className='truncate text-[11px] text-muted-foreground'>
                Blast-Radius & Fix Desk
              </span>
            </div>
          </div>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={tab === 'triage'}
                    onClick={() => navigate('triage')}
                    data-testid='nav-triage'
                  >
                    <ListChecks />
                    <span>Triage Desk</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={tab === 'graph'}
                    onClick={() => navigate('graph')}
                    data-testid='nav-graph'
                  >
                    <GitFork />
                    <span>Blast-Radius Graph</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={tab === 'plan'}
                    onClick={() => navigate('plan')}
                    data-testid='nav-plan'
                  >
                    <Wrench />
                    <span>Minimal Upgrade Plan</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <div className='rounded-lg border bg-muted/40 p-2.5 text-[11px] text-muted-foreground group-data-[collapsible=icon]:hidden'>
            <div className='mb-1 flex items-center gap-1.5 font-medium text-foreground'>
              <Lock className='size-3 text-emerald-500' />
              100% Client-Side ($0)
            </div>
            Lockfiles stay in your browser. Queries OSV.dev, FIRST EPSS & bundled CISA KEV.
          </div>
        </SidebarFooter>
      </Sidebar>

      <SidebarInset className='min-w-0 overflow-x-hidden'>
        <Header fixed>
          <div className='flex flex-1 items-center justify-between gap-2'>
            <div className='flex items-center gap-2.5'>
              <h1 className='text-sm font-semibold sm:text-base'>
                {tab === 'triage' && 'Vulnerability Triage Desk'}
                {tab === 'graph' && 'Dependency Blast-Radius Graph'}
                {tab === 'plan' && 'Minimal-Set Upgrade Plan'}
              </h1>
              {report && (
                <Badge variant='secondary' className='hidden font-mono text-[11px] sm:inline-flex'>
                  {report.graph.rootName}@{report.graph.rootVersion}
                </Badge>
              )}
              {report && (
                <Badge
                  variant='outline'
                  className='hidden font-mono text-[10px] md:inline-flex'
                >
                  {report.meta.intelSource === 'live'
                    ? 'Live OSV + EPSS'
                    : 'Offline Snapshot'}
                </Badge>
              )}
            </div>
            <div className='flex items-center gap-2'>
              <ThemeSwitch />
            </div>
          </div>
        </Header>

        <Main>
          {tab === 'triage' && (
            <TriageDesk
              report={report}
              activeSampleId={activeSampleId}
              loading={loading}
              parseError={parseError}
              onSelectSample={handleSelectSample}
              onUploadFile={handleUploadFile}
              onNavigate={navigate}
            />
          )}
          {tab === 'graph' && (
            <BlastRadiusGraph report={report} onNavigate={navigate} />
          )}
          {tab === 'plan' && <UpgradePlanView report={report} />}
        </Main>
      </SidebarInset>
    </SidebarProvider>
  )
}
