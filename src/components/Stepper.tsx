import { Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

interface StepperProps {
  value: number
  min: number
  max: number
  onChange: (next: number) => void
  disabled?: boolean
  suffix?: string
}

export function Stepper({ value, min, max, onChange, disabled, suffix }: StepperProps) {
  const dec = () => onChange(Math.max(min, value - 1))
  const inc = () => onChange(Math.min(max, value + 1))
  const atMin = value <= min
  const atMax = value >= max

  const btn =
    'flex size-12 items-center justify-center rounded-xl bg-secondary text-foreground ring-1 ring-border transition active:translate-y-px disabled:opacity-30 disabled:active:translate-y-0'

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={dec}
        disabled={disabled || atMin}
        aria-label="Decrease"
        className={btn}
      >
        <Minus className="size-5" />
      </button>
      <div className="min-w-[4.5rem] text-center">
        <span className="stat-num text-3xl font-semibold text-gold">{value}</span>
        {suffix && (
          <span className="ml-1 text-sm text-muted-foreground">{suffix}</span>
        )}
      </div>
      <button
        type="button"
        onClick={inc}
        disabled={disabled || atMax}
        aria-label="Increase"
        className={cn(btn)}
      >
        <Plus className="size-5" />
      </button>
    </div>
  )
}
