import type { CardType } from '@ek/engine';
import { cardDef } from '@ek/engine';
import { motion } from 'motion/react';
import { CARD_BACK_IMAGE, cardImage } from '../lib/cards';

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

export function CardView({ type, cardId, faceDown, size = 'md', selected, disabled, onClick, label }: Props) {
  const cls = `card card--${size}${selected ? ' card--selected' : ''}${faceDown || !type ? ' card--back' : ''}`;

  if (faceDown || !type) {
    return (
      <div className={cls} aria-label={label ?? 'Lá bài úp'}>
        <img className="card__img" src={CARD_BACK_IMAGE} alt={label ?? 'Mặt sau lá bài'} draggable={false} />
      </div>
    );
  }

  const def = cardDef(type);
  const src = cardImage(type, cardId);
  const tooltip = `${def.nameVn} (${def.nameEn}): ${def.description}`;
  const content = (
    <>
      <img className="card__img" src={src} alt={def.nameVn} draggable={false} />
      <span className="card__tag">{def.nameVn}</span>
    </>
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
      layout
      className={cls}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      title={tooltip}
      animate={{ y: selected ? -18 : 0 }}
      whileHover={disabled ? undefined : { y: selected ? -22 : -8 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
    >
      {content}
    </motion.button>
  );
}
