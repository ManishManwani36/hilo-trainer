import type { CSSProperties } from 'react'
import type { Card, Suit } from '@/lib/cards'
import { cn } from '@/lib/utils'

// U+FE0E (text variation selector) forces monochrome text glyphs so our CSS
// color wins — otherwise ♥/♦ render as color emoji on macOS/iOS.
const GLYPH: Record<Suit, string> = {
  spades: '♠︎',
  hearts: '♥︎',
  diamonds: '♦︎',
  clubs: '♣︎',
}

function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds'
}

const SIZE_W: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: '2.1rem',
  sm: '2.9rem',
  md: '3.75rem',
  lg: '6.5rem',
}

interface PlayingCardProps {
  card?: Card
  faceDown?: boolean
  size?: 'xs' | 'sm' | 'md' | 'lg'
  dealDelayMs?: number
  className?: string
}

/** Pure CSS/SVG playing card. Cream face, gold-lattice back, 3D flip on reveal. */
export function PlayingCard({
  card,
  faceDown = false,
  size = 'md',
  dealDelayMs = 0,
  className,
}: PlayingCardProps) {
  const red = card ? isRedSuit(card.suit) : false
  const glyph = card ? GLYPH[card.suit] : ''
  const style = {
    '--pc-w': SIZE_W[size],
    animationDelay: `${dealDelayMs}ms`,
  } as CSSProperties

  return (
    <div
      className={cn('pc', faceDown && 'is-down', className)}
      style={style}
      role="img"
      aria-label={faceDown || !card ? 'face-down card' : `${card.rank} of ${card.suit}`}
    >
      <div className="pc-inner">
        <div className={cn('pc-face', red && 'is-red')}>
          {card && (
            <>
              <span className="pc-corner tl">
                <span className="pc-rank">{card.rank}</span>
                <span className="pc-suit-sm">{glyph}</span>
              </span>
              <span className="pc-pip" aria-hidden>
                {glyph}
              </span>
              <span className="pc-corner br">
                <span className="pc-rank">{card.rank}</span>
                <span className="pc-suit-sm">{glyph}</span>
              </span>
            </>
          )}
        </div>
        <div className="pc-back" />
      </div>
    </div>
  )
}
