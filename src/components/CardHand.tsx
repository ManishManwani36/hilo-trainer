import type { Card } from '@/lib/cards'
import { PlayingCard } from './PlayingCard'
import { cn } from '@/lib/utils'

export interface CardSlot {
  card: Card
  faceDown?: boolean
}

const OVERLAP: Record<'sm' | 'md' | 'lg', string> = {
  sm: '-ml-4',
  md: '-ml-6',
  lg: '-ml-9',
}

interface CardHandProps {
  slots: CardSlot[]
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/** A fanned row of overlapping cards. Deal animation staggers left→right. */
export function CardHand({ slots, size = 'md', className }: CardHandProps) {
  return (
    <div
      className={cn('flex items-end overflow-x-auto overflow-y-hidden', className)}
      style={{ WebkitOverflowScrolling: 'touch' }}
    >
      {slots.map((slot, i) => (
        <PlayingCard
          key={`${i}-${slot.card.rank}-${slot.card.suit}`}
          card={slot.card}
          faceDown={slot.faceDown}
          size={size}
          dealDelayMs={i * 65}
          className={i > 0 ? OVERLAP[size] : undefined}
        />
      ))}
    </div>
  )
}
