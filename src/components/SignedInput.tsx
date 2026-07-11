import type { Ref } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface SignedInputProps {
  value: string
  onChange: (value: string) => void
  onEnter?: () => void
  id?: string
  autoFocus?: boolean
  readOnly?: boolean
  ref?: Ref<HTMLInputElement>
}

/**
 * Count entry with an explicit ± toggle: iOS numeric keypads have no minus key,
 * so a hidden-negative answer would be untypeable on a phone. Hardware keyboards
 * can still type "-" directly.
 */
export function SignedInput({ value, onChange, onEnter, id, autoFocus, readOnly, ref }: SignedInputProps) {
  const negative = value.startsWith('-')

  function toggleSign() {
    if (readOnly) return
    onChange(negative ? value.slice(1) : `-${value}`)
  }

  return (
    <div className="flex w-full gap-2">
      <button
        type="button"
        onClick={toggleSign}
        // Keep focus (and the software keyboard) on the input while toggling.
        onPointerDown={(e) => e.preventDefault()}
        disabled={readOnly}
        aria-label="Toggle negative sign"
        aria-pressed={negative}
        className={cn(
          'stat-num flex h-14 w-14 shrink-0 items-center justify-center rounded-md text-2xl ring-1 transition',
          negative
            ? 'bg-gold/12 text-gold ring-gold/50'
            : 'bg-secondary/50 text-muted-foreground ring-border/60',
          readOnly && 'cursor-default opacity-60',
        )}
      >
        ±
      </button>
      <Input
        id={id}
        ref={ref}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => {
          const v = e.target.value
          if (/^-?\d*$/.test(v)) onChange(v)
        }}
        onKeyDown={(e) => e.key === 'Enter' && onEnter?.()}
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        readOnly={readOnly}
        className={cn(
          'stat-num h-14 flex-1 text-center text-3xl font-semibold',
          readOnly && 'cursor-default opacity-60',
        )}
      />
    </div>
  )
}
