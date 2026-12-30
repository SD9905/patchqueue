import { Flame } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { RiskTier } from '@/engine/types'

const tierStyles: Record<RiskTier, string> = {
  CRITICAL: 'border-red-500/40 bg-red-500/15 text-red-600 dark:text-red-400',
  HIGH: 'border-orange-500/40 bg-orange-500/15 text-orange-600 dark:text-orange-400',
  MEDIUM: 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400',
  LOW: 'border-slate-500/30 bg-slate-500/10 text-slate-600 dark:text-slate-400',
}

export function RiskBadge({ tier, className }: { tier: RiskTier; className?: string }) {
  return (
    <Badge
      variant='outline'
      className={cn('font-mono text-[11px] font-semibold tracking-wide', tierStyles[tier], className)}
    >
      {tier}
    </Badge>
  )
}

export function KevBadge({ ransomware }: { ransomware?: string }) {
  return (
    <Badge
      variant='outline'
      className='gap-1 border-rose-600/50 bg-rose-600/15 font-mono text-[11px] font-semibold text-rose-700 dark:text-rose-300'
      title={
        ransomware === 'Known'
          ? 'CISA KEV — Known Ransomware Campaign Use'
          : 'Listed in CISA Known Exploited Vulnerabilities Catalog'
      }
    >
      <Flame className='size-3' />
      KEV{ransomware === 'Known' ? ' · RW' : ''}
    </Badge>
  )
}
