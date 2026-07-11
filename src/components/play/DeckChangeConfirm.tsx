import type { DeckCount } from '@/lib/settings'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { DECK_LABELS } from './DeckSelector'

/** Mid-shoe deck change guard (SPEC A3): ends the shoe and resets the count. */
export function DeckChangeConfirm({
  target,
  onConfirm,
  onCancel,
}: {
  target: DeckCount | null
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            Switch to {target} {target === 1 ? 'deck' : 'decks'}?
          </DialogTitle>
          <DialogDescription>
            Ends the current shoe; the count resets to 0.
            {target ? ` ${DECK_LABELS[target]}.` : ''}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="secondary" onClick={onCancel}>
            Keep this shoe
          </Button>
          <Button onClick={onConfirm}>End shoe</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
