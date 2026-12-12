import { memo, type CSSProperties } from 'react';
import type { CardType } from '@ek/engine';
import { cardDef } from '@ek/engine';
import { ArrowDownToLine, Cat, Crosshair, Eye, Flame, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import { CARD_BACK_IMAGE, cardImage } from '../lib/cards';

const CAN_HOVER =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(hover: hover) and (pointer: fine)').matches
    : true;

interface Props {
  type?: CardType;
  cardId?: string;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  label?: string;
}

const FALLBACK_LOOK: Partial<Record<CardType, { bg: string; fg: string; icon: typeof Flame }>> = {
  imploding_kitten: { bg: '#450a0a', fg: '#fca5a5', icon: Flame },
  reverse: { bg: '#0369a1', fg: '#f0f9ff', icon: RefreshCw },
  draw_from_bottom: { bg: '#4d7c0f', fg: '#f7fee7', icon: ArrowDownToLine },
  alter_the_future: { bg: '#9d174d', fg: '#fdf2f8', icon: Eye },
  feral_cat: { bg: '#7e22ce', fg: '#faf5ff', icon: Cat },
  targeted_attack: { bg: '#c2410c', fg: '#fff7ed', icon: Crosshair },
};

export const CardView = memo(function CardView({
  type,
  cardId,
  faceDown,
  size = 'md',
  selected,
  disabled,
  onClick,
  label,
}: Props) {
  const cls = `card card--${size}${selected ? ' card--selected' : ''}${faceDown || !type ? ' card--back' : ''}`;

  if (faceDown || !type) {
    return (
      <div className={cls} aria-label={label ?? 'Lá bài úp'}>
        <img className="card__img" src={CARD_BACK_IMAGE} alt={label ?? 'Mặt sau lá bài'} decoding="async" draggable={false} />
      </div>
    );
  }

  const def = cardDef(type);
  const src = cardImage(type, cardId);
  const tooltip = `${def.nameVn} (${def.nameEn}): ${def.description}`;
  const fallback = FALLBACK_LOOK[type];
  const FallbackIcon = fallback?.icon ?? Flame;
  const fallbackStyle = fallback
    ? ({ '--face': fallback.bg, '--ink': fallback.fg } as CSSProperties)
    : undefined;

  const content = src ? (
    <>
      <img className="card__img" src={src} alt={def.nameVn} decoding="async" draggable={false} />
      <span className="card__tag">{def.nameVn}</span>
    </>
  ) : (
    <div className="card__fallback" style={fallbackStyle}>
      <span className="card__fb-title">{def.nameVn}</span>
      <FallbackIcon className="card__fb-icon" aria-hidden="true" />
      <span className="card__fb-en">{def.nameEn}</span>
    </div>
  );

  if (!onClick) {
    return (
      <div className={cls} title={tooltip}>
        {content}
      </div>
    );
  }

  return (
    <motion.button
      type="button"
      className={cls}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      title={tooltip}
      animate={{ y: selected ? -18 : 0 }}
      whileHover={disabled || !CAN_HOVER ? undefined : { y: selected ? -22 : -8 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
    >
      {content}
    </motion.button>
  );
});
