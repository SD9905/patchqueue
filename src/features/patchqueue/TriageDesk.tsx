import { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  FileWarning,
  Filter,
  Flame,
  Info,
  Loader2,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  Upload,
  Wrench,
} from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { SAMPLE_FIXTURES, type SampleFixture } from '@/data/samples'
import { buildDeterministicBrief, generateLocalAiBrief } from '@/engine/ai-brief'
import type { AnalysisReport, RiskTier, ScoredFinding } from '@/engine/types'
import { KevBadge, RiskBadge } from './RiskBadge'

interface TriageDeskProps {
  report: AnalysisReport | null
  activeSampleId: string | null
  loading: boolean
  parseError: { code: string; message: string; hint: string; filename?: string } | null
  onSelectSample: (sample: SampleFixture) => void
  onUploadFile: (file: File) => void
  onNavigate: (tab: 'triage' | 'graph' | 'plan') => void
}

export function TriageDesk({
  report,
  activeSampleId,
  loading,
  parseError,
  onSelectSample,
  onUploadFile,
  onNavigate,
}: TriageDeskProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [search, setSearch] = useState('')
  const [tierFilter, setTierFilter] = useState<'ALL' | RiskTier>('ALL')
  const [kevOnly, setKevOnly] = useState(false)
  const [fixableOnly, setFixableOnly] = useState(false)
  const [selectedFinding, setSelectedFinding] = useState<ScoredFinding | null>(null)

  // Local AI Brief state
  const [aiBriefText, setAiBriefText] = useState<string | null>(null)
  const [aiBriefNote, setAiBriefNote] = useState<string | null>(null)
  const [aiMode, setAiMode] = useState<'deterministic' | 'local-ai' | 'deterministic-fallback'>('deterministic')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiProgress, setAiProgress] = useState<{ status: string; progress?: number } | null>(null)

  const deterministicBrief = useMemo(
    () => (report ? buildDeterministicBrief(report) : ''),
    [report]
  )

  const filteredFindings = useMemo(() => {
    if (!report) return []
    const q = search.trim().toLowerCase()
    return report.findings.filter((f) => {
      if (tierFilter !== 'ALL' && f.riskTier !== tierFilter) return false
      if (kevOnly && !f.kev) return false
      if (fixableOnly && !f.isFixable) return false
      if (q) {
        const hay = [
          f.packageName,
          f.packageVersion,
          f.advisoryId,
          f.cveId ?? '',
          f.summary,
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [report, search, tierFilter, kevOnly, fixableOnly])

  const handleRunLocalAi = async () => {
    if (!report || aiLoading) return
    setAiLoading(true)
    setAiProgress({ status: 'Initializing in-browser model...', progress: 5 })
    try {
      const res = await generateLocalAiBrief(report, (ev) => setAiProgress(ev))
      setAiBriefText(res.text)
      setAiBriefNote(res.note)
      setAiMode(res.mode)
      toast.success(
        res.mode === 'local-ai'
          ? 'Local in-browser AI brief generated.'
          : 'Displayed verified deterministic brief.'
      )
    } finally {
      setAiLoading(false)
    }
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files?.[0]
    if (file) onUploadFile(file)
  }

  const validSamples = SAMPLE_FIXTURES.filter((s) => !s.isEdgeCase)
  const edgeSamples = SAMPLE_FIXTURES.filter((s) => s.isEdgeCase)

  return (
    <div className='space-y-6'>
      {/* Upload & 1-Click Sample Bar */}
      <Card>
        <CardHeader className='pb-3'>
          <div className='flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
            <div>
              <CardTitle className='text-lg'>Scan Lockfile or CycloneDX SBOM</CardTitle>
              <CardDescription>
                100% browser-only analysis — your manifests never leave your machine. Queries live OSV.dev + FIRST EPSS + bundled CISA KEV.
              </CardDescription>
            </div>
            <div className='flex items-center gap-2'>
              <input
                ref={fileInputRef}
                type='file'
                accept='.json,application/json'
                className='hidden'
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) onUploadFile(file)
                  e.target.value = ''
                }}
              />
              <Button
                variant='default'
                size='sm'
                onClick={() => fileInputRef.current?.click()}
                disabled={loading}
              >
                <Upload className='mr-2 size-4' />
                Upload JSON Manifest
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragOver(true)
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role='button'
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click()
            }}
            className={
              'flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-4 text-center transition-colors ' +
              (dragOver
                ? 'border-primary bg-primary/5'
                : 'border-border/80 bg-muted/25 hover:border-primary/50 hover:bg-muted/40')
            }
          >
            <p className='text-sm font-medium'>
              Drop <span className='font-mono'>package-lock.json</span>,{' '}
              <span className='font-mono'>package.json</span>, or{' '}
              <span className='font-mono'>cyclonedx-sbom.json</span> here — or pick a 1-click fixture below
            </p>
          </div>

          <div className='flex flex-wrap items-center gap-2'>
            <span className='text-xs font-medium text-muted-foreground'>Samples:</span>
            {validSamples.map((s) => (
              <Button
                key={s.id}
                size='sm'
                variant={activeSampleId === s.id ? 'default' : 'outline'}
                onClick={() => {
                  setAiBriefText(null)
                  setAiBriefNote(null)
                  setAiMode('deterministic')
                  onSelectSample(s)
                }}
                disabled={loading}
                data-testid={'sample-' + s.id}
              >
                {s.shortLabel}
              </Button>
            ))}
            <span className='ml-1 text-xs font-medium text-muted-foreground'>Edge Cases:</span>
            {edgeSamples.map((s) => (
              <Button
                key={s.id}
                size='sm'
                variant={activeSampleId === s.id ? 'destructive' : 'secondary'}
                onClick={() => onSelectSample(s)}
                disabled={loading}
                data-testid={'sample-' + s.id}
              >
                <FileWarning className='mr-1.5 size-3.5' />
                {s.shortLabel}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Clean Validation Error Banner */}
      {parseError && (
        <Alert variant='destructive' data-testid='parse-error-alert'>
          <AlertTriangle className='size-4' />
          <AlertTitle className='font-mono text-sm'>
            Validation Error [{parseError.code}]
            {parseError.filename ? ' — ' + parseError.filename : ''}
          </AlertTitle>
          <AlertDescription className='mt-1 space-y-1'>
            <p className='font-medium'>{parseError.message}</p>
            <p className='text-xs opacity-90'>How to fix: {parseError.hint}</p>
          </AlertDescription>
        </Alert>
      )}

      {/* Loading Indicator */}
      {loading && (
        <Card>
          <CardContent className='flex items-center justify-center gap-3 py-12 text-sm text-muted-foreground'>
            <Loader2 className='size-5 animate-spin text-primary' />
            <span>Querying OSV.dev, FIRST EPSS, and matching CISA KEV catalog...</span>
          </CardContent>
        </Card>
      )}

      {/* KPI Row + Findings Table + Executive Brief */}
      {!loading && report && (
        <>
          {report.graph.warnings.length > 0 && (
            <Alert>
              <Info className='size-4' />
              <AlertTitle>Parser Notes</AlertTitle>
              <AlertDescription>
                {report.graph.warnings.join(' ')}
              </AlertDescription>
            </Alert>
          )}

          <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
            <Card>
              <CardHeader className='flex flex-row items-center justify-between space-y-0 pb-2'>
                <CardTitle className='text-sm font-medium'>Total Risk Score</CardTitle>
                <ShieldAlert className='size-4 text-muted-foreground' />
              </CardHeader>
              <CardContent>
                <div className='text-2xl font-bold font-mono' data-testid='kpi-total-risk'>
                  {report.meta.totalRiskScore.toLocaleString()}
                </div>
                <p className='text-xs text-muted-foreground'>
                  {report.meta.totalFindings} findings across {report.meta.vulnerablePackages}/{report.meta.totalPackages} pkgs
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className='flex flex-row items-center justify-between space-y-0 pb-2'>
                <CardTitle className='text-sm font-medium'>CISA KEV / Critical</CardTitle>
                <Flame className='size-4 text-rose-500' />
              </CardHeader>
              <CardContent>
                <div className='flex items-baseline gap-2'>
                  <span className='text-2xl font-bold font-mono text-rose-600 dark:text-rose-400' data-testid='kpi-kev'>
                    {report.meta.kevCount} KEV
                  </span>
                  <span className='text-sm font-mono text-muted-foreground'>
                    · {report.meta.criticalCount} Critical
                  </span>
                </div>
                <p className='text-xs text-muted-foreground'>
                  KEV catalog {report.meta.kevCatalogVersion} ({report.meta.kevFetchedAt})
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className='flex flex-row items-center justify-between space-y-0 pb-2'>
                <CardTitle className='text-sm font-medium'>Fixable Risk Reduction</CardTitle>
                <TrendingDown className='size-4 text-emerald-500' />
              </CardHeader>
              <CardContent>
                <div className='text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400' data-testid='kpi-reduction'>
                  {report.plan.totalReductionPct}%
                </div>
                <p className='text-xs text-muted-foreground'>
                  {report.plan.totalRiskBefore} → {report.plan.totalRiskAfter} residual risk pts
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className='flex flex-row items-center justify-between space-y-0 pb-2'>
                <CardTitle className='text-sm font-medium'>Minimal Upgrades Needed</CardTitle>
                <Wrench className='size-4 text-sky-500' />
              </CardHeader>
              <CardContent>
                <div className='flex items-baseline justify-between'>
                  <span className='text-2xl font-bold font-mono' data-testid='kpi-upgrades'>
                    {report.plan.actions.length}
                  </span>
                  <Button
                    variant='link'
                    size='sm'
                    className='h-auto p-0 text-xs'
                    onClick={() => onNavigate('plan')}
                  >
                    Open Plan <ArrowUpRight className='ml-0.5 size-3' />
                  </Button>
                </div>
                <p className='text-xs text-muted-foreground'>
                  Direct upgrades via greedy set-cover
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Executive Brief + Optional Local AI */}
          <Card className='border-primary/20 bg-primary/[0.02]'>
            <CardHeader className='pb-2'>
              <div className='flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
                <div className='flex items-center gap-2'>
                  <Sparkles className='size-4 text-primary' />
                  <CardTitle className='text-base'>Executive Remediation Brief</CardTitle>
                  <Badge variant='secondary' className='font-mono text-[10px]'>
                    {aiMode === 'local-ai' ? 'Local Transformers.js' : 'Deterministic Engine'}
                  </Badge>
                </div>
                <Button
                  size='sm'
                  variant='outline'
                  onClick={handleRunLocalAi}
                  disabled={aiLoading}
                >
                  {aiLoading ? (
                    <Loader2 className='mr-2 size-3.5 animate-spin' />
                  ) : (
                    <Cpu className='mr-2 size-3.5' />
                  )}
                  Generate Local AI Plain-Language Brief
                </Button>
              </div>
            </CardHeader>
            <CardContent className='space-y-2'>
              {aiLoading && aiProgress && (
                <div className='space-y-1.5 rounded-md border bg-background/70 p-3 text-xs'>
                  <div className='flex items-center justify-between text-muted-foreground'>
                    <span>{aiProgress.status}</span>
                    {typeof aiProgress.progress === 'number' && (
                      <span className='font-mono'>{aiProgress.progress}%</span>
                    )}
                  </div>
                  <div className='h-1.5 w-full overflow-hidden rounded-full bg-muted'>
                    <div
                      className='h-full bg-primary transition-all'
                      style={{ width: (aiProgress.progress ?? 15) + '%' }}
                    />
                  </div>
                </div>
              )}
              <p className='text-sm leading-relaxed text-foreground/90'>
                {aiBriefText ?? deterministicBrief}
              </p>
              {aiBriefNote && (
                <p className='text-xs text-muted-foreground'>{aiBriefNote}</p>
              )}
            </CardContent>
          </Card>

          {/* Prioritized Findings Table */}
          <Card>
            <CardHeader className='pb-3'>
              <div className='flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between'>
                <div>
                  <CardTitle className='text-base'>
                    Prioritized Vulnerability Queue ({filteredFindings.length} of {report.findings.length})
                  </CardTitle>
                  <CardDescription>
                    Ranked 0–100 by CVSS, FIRST EPSS, CISA KEV active exploitation, blast-radius depth, and fix actionability. Click any row for the full score breakdown.
                  </CardDescription>
                </div>
                <div className='flex flex-wrap items-center gap-2'>
                  <div className='relative'>
                    <Search className='pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground' />
                    <Input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder='Filter package or CVE...'
                      className='h-9 w-48 pl-8 text-sm'
                    />
                  </div>
                  <Select
                    value={tierFilter}
                    onValueChange={(v) => setTierFilter(v as 'ALL' | RiskTier)}
                  >
                    <SelectTrigger className='h-9 w-36'>
                      <Filter className='mr-1.5 size-3.5 text-muted-foreground' />
                      <SelectValue placeholder='Risk Tier' />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='ALL'>All Tiers</SelectItem>
                      <SelectItem value='CRITICAL'>Critical</SelectItem>
                      <SelectItem value='HIGH'>High</SelectItem>
                      <SelectItem value='MEDIUM'>Medium</SelectItem>
                      <SelectItem value='LOW'>Low</SelectItem>
                    </SelectContent>
                  </Select>
                  <label className='flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs'>
                    <Switch checked={kevOnly} onCheckedChange={setKevOnly} />
                    <span>KEV only</span>
                  </label>
                  <label className='flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs'>
                    <Switch checked={fixableOnly} onCheckedChange={setFixableOnly} />
                    <span>Fixable only</span>
                  </label>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className='overflow-x-auto rounded-md border'>
                <Table data-testid='findings-table'>
                  <TableHeader>
                    <TableRow>
                      <TableHead className='w-20'>Score</TableHead>
                      <TableHead className='w-28'>Tier</TableHead>
                      <TableHead>Package</TableHead>
                      <TableHead>Advisory / CVE</TableHead>
                      <TableHead className='text-right'>CVSS</TableHead>
                      <TableHead className='text-right'>EPSS</TableHead>
                      <TableHead>Exposure</TableHead>
                      <TableHead>Fix</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredFindings.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className='py-8 text-center text-sm text-muted-foreground'>
                          <CheckCircle2 className='mx-auto mb-1.5 size-5 text-emerald-500' />
                          No findings match the current filter.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredFindings.map((f) => (
                        <TableRow
                          key={f.id}
                          onClick={() => setSelectedFinding(f)}
                          className='cursor-pointer hover:bg-muted/50'
                        >
                          <TableCell className='font-mono text-base font-bold'>
                            {f.priorityScore}
                          </TableCell>
                          <TableCell>
                            <div className='flex flex-wrap items-center gap-1'>
                              <RiskBadge tier={f.riskTier} />
                              {f.kev && <KevBadge ransomware={f.kev.ransomware} />}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className='font-mono text-xs font-semibold'>{f.packageName}</div>
                            <div className='font-mono text-[11px] text-muted-foreground'>
                              v{f.packageVersion} · {f.ecosystem}
                            </div>
                          </TableCell>
                          <TableCell className='max-w-xs'>
                            <div className='font-mono text-xs font-medium'>
                              {f.cveId ?? f.advisoryId}
                            </div>
                            <div className='truncate text-xs text-muted-foreground'>
                              {f.summary}
                            </div>
                          </TableCell>
                          <TableCell className='text-right font-mono text-xs'>
                            {f.cvssScore.toFixed(1)}
                          </TableCell>
                          <TableCell className='text-right font-mono text-xs'>
                            {f.epssScore > 0 ? (f.epssScore * 100).toFixed(1) + '%' : '—'}
                          </TableCell>
                          <TableCell>
                            <Badge variant='outline' className='font-mono text-[11px]'>
                              {f.isDirect ? 'Direct' : 'Depth ' + f.depth}
                            </Badge>
                          </TableCell>
                          <TableCell className='font-mono text-xs'>
                            {f.fixedVersion ? (
                              <span className='text-emerald-600 dark:text-emerald-400'>
                                → {f.fixedVersion}
                              </span>
                            ) : (
                              <span className='text-muted-foreground'>Mitigate</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Score Breakdown Drawer */}
      <Sheet open={Boolean(selectedFinding)} onOpenChange={(o) => !o && setSelectedFinding(null)}>
        <SheetContent className='w-full overflow-y-auto sm:max-w-lg'>
          {selectedFinding && (
            <>
              <SheetHeader>
                <div className='flex flex-wrap items-center gap-2'>
                  <RiskBadge tier={selectedFinding.riskTier} />
                  {selectedFinding.kev && <KevBadge ransomware={selectedFinding.kev.ransomware} />}
                  <Badge variant='secondary' className='font-mono text-xs'>
                    Priority {selectedFinding.priorityScore}/100
                  </Badge>
                </div>
                <SheetTitle className='font-mono text-base'>
                  {selectedFinding.cveId ?? selectedFinding.advisoryId}
                </SheetTitle>
                <SheetDescription>
                  {selectedFinding.packageName}@{selectedFinding.packageVersion} ({selectedFinding.ecosystem})
                </SheetDescription>
              </SheetHeader>

              <div className='mt-6 space-y-5 px-4 pb-6'>
                <div>
                  <h4 className='mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground'>
                    Summary
                  </h4>
                  <p className='text-sm leading-relaxed'>{selectedFinding.summary}</p>
                </div>

                {selectedFinding.kev && (
                  <Alert variant='destructive'>
                    <Flame className='size-4' />
                    <AlertTitle>CISA Known Exploited Vulnerability</AlertTitle>
                    <AlertDescription className='space-y-1 text-xs'>
                      <p>
                        <strong>{selectedFinding.kev.name}</strong> (Added {selectedFinding.kev.dateAdded}, Due {selectedFinding.kev.dueDate})
                      </p>
                      <p>{selectedFinding.kev.requiredAction}</p>
                    </AlertDescription>
                  </Alert>
                )}

                <div>
                  <h4 className='mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground'>
                    Explainable Score Breakdown
                  </h4>
                  <div className='space-y-2.5'>
                    {selectedFinding.breakdown.map((b) => (
                      <div key={b.factor} className='rounded-md border p-2.5'>
                        <div className='flex items-center justify-between text-xs font-medium'>
                          <span>{b.factor}</span>
                          <span className='font-mono font-semibold'>
                            +{b.points} / {b.maxPoints}
                          </span>
                        </div>
                        <div className='my-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted'>
                          <div
                            className='h-full bg-primary'
                            style={{ width: Math.round((b.points / b.maxPoints) * 100) + '%' }}
                          />
                        </div>
                        <p className='text-xs text-muted-foreground'>{b.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className='grid grid-cols-2 gap-3 text-xs'>
                  <div className='rounded-md border p-2.5'>
                    <div className='text-muted-foreground'>Fix Version</div>
                    <div className='mt-0.5 font-mono font-semibold'>
                      {selectedFinding.fixedVersion ?? 'No patch published'}
                    </div>
                  </div>
                  <div className='rounded-md border p-2.5'>
                    <div className='text-muted-foreground'>Direct Ancestors</div>
                    <div className='mt-0.5 font-mono font-semibold'>
                      {selectedFinding.directAncestors
                        .map((id) => report?.graph.nodes[id]?.name ?? id)
                        .join(', ') || 'Direct'}
                    </div>
                  </div>
                </div>

                {selectedFinding.references.length > 0 && (
                  <div>
                    <h4 className='mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground'>
                      References
                    </h4>
                    <ul className='space-y-1 text-xs'>
                      {selectedFinding.references.map((url) => (
                        <li key={url} className='truncate'>
                          <a
                            href={url}
                            target='_blank'
                            rel='noreferrer'
                            className='text-primary underline-offset-2 hover:underline'
                          >
                            {url}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
