import {
  Check,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Flame,
  ShieldAlert,
  Terminal,
  TrendingDown,
} from 'lucide-react'
import { useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { exportToCsv, exportToJson, exportToMarkdownPr } from '@/engine/export'
import type { AnalysisReport } from '@/engine/types'
import { RiskBadge } from './RiskBadge'

interface UpgradePlanViewProps {
  report: AnalysisReport | null
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function UpgradePlanView({ report }: UpgradePlanViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  if (!report) {
    return (
      <Card>
        <CardContent className='py-12 text-center text-sm text-muted-foreground'>
          Load a sample or upload a manifest in Triage Desk to generate the Minimal Upgrade Plan.
        </CardContent>
      </Card>
    )
  }

  const { plan, graph } = report

  const handleCopy = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedKey(key)
      toast.success(label + ' copied to clipboard')
      setTimeout(() => setCopiedKey(null), 1800)
    } catch {
      toast.error('Clipboard unavailable in this context')
    }
  }

  const chartData = [
    { step: 'Baseline', remainingRisk: plan.totalRiskBefore, reductionPct: 0 },
    ...plan.actions.map((a) => ({
      step: '#' + a.step + ' ' + a.targetPackageName,
      remainingRisk: Math.max(0, plan.totalRiskBefore - a.cumulativeRiskEliminated),
      reductionPct: a.cumulativeReductionPct,
    })),
  ]

  const baseName = graph.rootName.replace(/[^a-z0-9-_]/gi, '_')

  return (
    <div className='min-w-0 space-y-6'>
      {/* Header + Export Controls */}
      <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
        <div>
          <h2 className='text-lg font-semibold tracking-tight'>Minimal-Set Upgrade Plan</h2>
          <p className='text-xs text-muted-foreground'>
            Greedy weighted set-cover finds the fewest direct dependency upgrades that eliminate maximum exploit-weighted risk.
          </p>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Button
            size='sm'
            variant='default'
            onClick={() =>
              handleCopy('pr-md', exportToMarkdownPr(report), 'Markdown PR checklist')
            }
            data-testid='copy-markdown-pr'
          >
            {copiedKey === 'pr-md' ? (
              <Check className='mr-1.5 size-3.5' />
            ) : (
              <FileText className='mr-1.5 size-3.5' />
            )}
            Copy PR Checklist (MD)
          </Button>
          <Button
            size='sm'
            variant='outline'
            onClick={() => {
              downloadText(
                baseName + '-remediation-pr.md',
                exportToMarkdownPr(report),
                'text/markdown'
              )
              toast.success('Downloaded Markdown PR checklist')
            }}
          >
            <Download className='mr-1.5 size-3.5' />
            .MD
          </Button>
          <Button
            size='sm'
            variant='outline'
            onClick={() => {
              downloadText(baseName + '-findings.csv', exportToCsv(report), 'text/csv')
              toast.success('Downloaded CSV report')
            }}
          >
            <FileSpreadsheet className='mr-1.5 size-3.5' />
            CSV
          </Button>
          <Button
            size='sm'
            variant='outline'
            onClick={() => {
              downloadText(
                baseName + '-patchqueue.json',
                exportToJson(report),
                'application/json'
              )
              toast.success('Downloaded JSON report')
            }}
          >
            <FileCode2 className='mr-1.5 size-3.5' />
            JSON
          </Button>
        </div>
      </div>

      {/* Combined One-Shot Command */}
      {plan.combinedInstallCommand && (
        <Card className='border-emerald-500/30 bg-emerald-500/[0.04]'>
          <CardHeader className='pb-2'>
            <div className='flex items-center justify-between gap-2'>
              <div className='flex items-center gap-2'>
                <Terminal className='size-4 text-emerald-500' />
                <CardTitle className='text-sm'>
                  One-Shot Remediation Command ({plan.actions.length} direct upgrades → −{plan.totalReductionPct}% risk)
                </CardTitle>
              </div>
              <Button
                size='sm'
                variant='secondary'
                onClick={() =>
                  handleCopy('combined', plan.combinedInstallCommand, 'Upgrade command')
                }
                data-testid='copy-combined-cmd'
              >
                {copiedKey === 'combined' ? (
                  <Check className='mr-1.5 size-3.5 text-emerald-500' />
                ) : (
                  <Copy className='mr-1.5 size-3.5' />
                )}
                Copy Command
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <pre className='max-w-full overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-slate-950 p-3 font-mono text-xs text-emerald-300'>
              {plan.combinedInstallCommand}
            </pre>
          </CardContent>
        </Card>
      )}

      {/* Cumulative Risk Reduction Chart */}
      <Card>
        <CardHeader className='pb-2'>
          <div className='flex items-center gap-2'>
            <TrendingDown className='size-4 text-primary' />
            <CardTitle className='text-base'>Cumulative Risk Burn-Down Curve</CardTitle>
          </div>
          <CardDescription>
            Residual risk score after each greedy-optimal direct upgrade ({plan.totalRiskBefore} pts → {plan.totalRiskAfter} pts).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className='h-64 w-full' data-testid='burndown-chart'>
            <ResponsiveContainer width='100%' height='100%'>
              <AreaChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id='riskGrad' x1='0' y1='0' x2='0' y2='1'>
                    <stop offset='5%' stopColor='#38bdf8' stopOpacity={0.35} />
                    <stop offset='95%' stopColor='#38bdf8' stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray='3 3' opacity={0.2} />
                <XAxis dataKey='step' tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  type='monotone'
                  dataKey='remainingRisk'
                  name='Remaining Risk Score'
                  stroke='#0ea5e9'
                  strokeWidth={2.2}
                  fill='url(#riskGrad)'
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Ordered Upgrade Queue */}
      <Card>
        <CardHeader className='pb-3'>
          <CardTitle className='text-base'>Ordered Direct Upgrade Queue</CardTitle>
          <CardDescription>
            Sorted by maximum risk points eliminated per upgrade action.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className='overflow-x-auto rounded-md border'>
            <Table data-testid='upgrade-plan-table'>
              <TableHeader>
                <TableRow>
                  <TableHead className='w-14'>Step</TableHead>
                  <TableHead>Direct Package</TableHead>
                  <TableHead>Upgrade</TableHead>
                  <TableHead className='text-right'>Cleared</TableHead>
                  <TableHead className='text-right'>Risk Removed</TableHead>
                  <TableHead className='text-right'>Cumulative</TableHead>
                  <TableHead className='text-right'>Command</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plan.actions.map((a) => (
                  <TableRow key={a.targetPackageId}>
                    <TableCell className='font-mono font-bold'>#{a.step}</TableCell>
                    <TableCell>
                      <div className='font-mono text-xs font-semibold'>{a.targetPackageName}</div>
                      {a.transitivePackagesCleared.length > 0 && (
                        <div className='mt-0.5 text-[11px] text-muted-foreground'>
                          Clears transitive: {a.transitivePackagesCleared.join(', ')}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className='font-mono text-xs'>
                      <span>{a.currentVersion}</span> →{' '}
                      <span className='font-semibold text-emerald-600 dark:text-emerald-400'>
                        {a.recommendedVersion}
                      </span>
                    </TableCell>
                    <TableCell className='text-right font-mono text-xs'>
                      <span>{a.resolvedCount}</span>
                      {a.kevResolvedCount > 0 && (
                        <Badge
                          variant='outline'
                          className='ml-1.5 border-rose-500/40 bg-rose-500/10 text-[10px] text-rose-600 dark:text-rose-400'
                        >
                          <Flame className='mr-0.5 size-2.5' />
                          {a.kevResolvedCount} KEV
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className='text-right font-mono text-xs font-semibold'>
                      −{a.riskPointsEliminated} pts
                    </TableCell>
                    <TableCell className='text-right font-mono text-xs text-emerald-600 dark:text-emerald-400'>
                      −{a.cumulativeReductionPct}%
                    </TableCell>
                    <TableCell className='text-right'>
                      <Button
                        size='sm'
                        variant='ghost'
                        className='h-7 font-mono text-[11px]'
                        onClick={() =>
                          handleCopy(a.targetPackageId, a.installCommand, a.targetPackageName + ' command')
                        }
                      >
                        {copiedKey === a.targetPackageId ? (
                          <Check className='mr-1 size-3 text-emerald-500' />
                        ) : (
                          <Copy className='mr-1 size-3' />
                        )}
                        Copy
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Unfixable Findings Section */}
      {plan.unfixable.length > 0 && (
        <Card className='border-amber-500/30'>
          <CardHeader className='pb-2'>
            <div className='flex items-center gap-2'>
              <ShieldAlert className='size-4 text-amber-500' />
              <CardTitle className='text-base'>
                Unfixable Findings Requiring Mitigation ({plan.unfixable.length})
              </CardTitle>
            </div>
            <CardDescription>
              No patched upstream version is published yet for these advisories — apply compensating controls.
            </CardDescription>
          </CardHeader>
          <CardContent className='space-y-2'>
            {plan.unfixable.map((u) => (
              <div
                key={u.findingId}
                className='flex flex-col gap-1 rounded-md border p-3 text-xs sm:flex-row sm:items-center sm:justify-between'
              >
                <div className='space-y-0.5'>
                  <div className='flex items-center gap-2'>
                    <RiskBadge tier={u.riskTier} />
                    <span className='font-mono font-semibold'>{u.cveId ?? u.advisoryId}</span>
                    <span className='font-mono text-muted-foreground'>
                      {u.packageName}@{u.packageVersion}
                    </span>
                  </div>
                  <p className='text-muted-foreground'>{u.mitigation}</p>
                </div>
                <span className='font-mono font-bold'>Score {u.priorityScore}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
