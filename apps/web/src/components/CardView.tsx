import { memo, type CSSProperties } from 'react';
import type { CardType } from '@ek/engine';
import { cardDef } from '@ek/engine';
import {
  ArrowDownToLine,
  ArrowUpDown,
  Bomb,
  Cat,
  Crosshair,
  Eye,
  EyeOff,
  FastForward,
  Flame,
  RefreshCw,
  Shield,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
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
  streaking_kitten: { bg: '#0f766e', fg: '#f0fdfa', icon: Shield },
  super_skip: { bg: '#1d4ed8', fg: '#eff6ff', icon: FastForward },
  see_the_future_5x: { bg: '#be185d', fg: '#fdf2f8', icon: Eye },
  alter_the_future_5x: { bg: '#86198f', fg: '#fdf4ff', icon: Sparkles },
  swap_top_and_bottom: { bg: '#0e7490', fg: '#ecfeff', icon: ArrowUpDown },
  garbage_collection: { bg: '#3f6212', fg: '#f7fee7', icon: Trash2 },
  catomic_bomb: { bg: '#991b1b', fg: '#fef2f2', icon: Bomb },
  mark: { bg: '#b45309', fg: '#fffbeb', icon: Tag },
  curse_of_the_cat_butt: { bg: '#4c1d95', fg: '#f5f3ff', icon: EyeOff },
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
    if (onClick) {
      return (
        <motion.button
          type="button"
          className={cls}
          onClick={onClick}
          disabled={disabled}
          aria-pressed={selected}
          aria-label={label ?? 'Lá bài úp'}
          animate={{ y: selected ? -18 : 0 }}
          whileHover={disabled || !CAN_HOVER ? undefined : { y: selected ? -22 : -8 }}
          transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        >
          <img className="card__img" src={CARD_BACK_IMAGE} alt={label ?? 'Mặt sau lá bài'} decoding="async" draggable={false} />
        </motion.button>
      );
    }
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
