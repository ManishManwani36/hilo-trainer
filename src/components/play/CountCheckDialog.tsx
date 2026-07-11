import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface CountCheckDialogProps {
  open: boolean
  correctRC: number
  onResult: (correct: boolean) => void
  onClose: () => void
}

/** Fires after every 3rd round (SPEC §59). Ask → reveal → record once. */
export function CountCheckDialog({ open, correctRC, onResult, onClose }: CountCheckDialogProps) {
  const [input, setInput] = useState('')
  const [revealed, setRevealed] = useState<boolean | null>(null)
  const fmt = (n: number) => (n < 0 ? `−${Math.abs(n)}` : String(n))

  function submit() {
    const parsed = parseInt(input, 10)
    if (Number.isNaN(parsed)) return
    const correct = parsed === correctRC
    setRevealed(correct)
    onResult(correct)
  }

  function close() {
    setInput('')
    setRevealed(null)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Count check</DialogTitle>
          <DialogDescription>
            {revealed === null
              ? "What's the running count right now?"
              : 'Keep it in your head — the shoe carries over.'}
          </DialogDescription>
        </DialogHeader>

        {revealed === null ? (
          <>
            <Input
              autoFocus
              value={input}
              onChange={(e) => setInput(e.target.value.replace(/[^-\d]/g, ''))}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              className="stat-num h-14 text-center text-3xl font-semibold"
            />
            <Button size="lg" onClick={submit}>
              Check count
            </Button>
          </>
        ) : (
          <>
            <div className="flex items-center justify-center gap-6 py-2">
              <div className="text-center">
                <div className="text-[0.62rem] tracking-wide text-muted-foreground uppercase">
                  You said
                </div>
                <div className="stat-num text-2xl font-semibold">{fmt(parseInt(input, 10))}</div>
              </div>
              <div className="text-center">
                <div className="text-[0.62rem] tracking-wide text-muted-foreground uppercase">
                  Actual
                </div>
                <div className="stat-num text-2xl font-semibold text-gold">{fmt(correctRC)}</div>
              </div>
            </div>
            <div
              className={cn(
                'stat-num text-center text-sm font-semibold',
                revealed ? 'text-gold' : 'text-suit-red',
              )}
            >
              {revealed ? 'Spot on.' : 'Recalibrate and keep going.'}
            </div>
            <Button size="lg" onClick={close}>
              Continue
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
