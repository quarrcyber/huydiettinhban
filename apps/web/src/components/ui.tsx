import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { useGame } from '../store';

interface ModalProps {
  title: string;
  children: ReactNode;
  onClose?: () => void;
  footer?: ReactNode;
  wide?: boolean;
}

export function Modal({ title, children, onClose, footer, wide }: ModalProps) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <motion.div
        className={`modal${wide ? ' modal--wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
      >
        <header className="modal__head">
          <h2>{title}</h2>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng">
              <X size={20} />
            </button>
          )}
        </header>
        <div className="modal__body">{children}</div>
        {footer && <footer className="modal__foot">{footer}</footer>}
      </motion.div>
    </div>
  );
}

export function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            className={`toast toast--${t.tone}`}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

const FX_TEXT = { nope: 'NOPE!', yup: 'YUP!', explode: 'BÙM!', defuse: 'GỠ BOM!' } as const;

export function FxOverlay() {
  const fx = useGame((s) => s.fx);
  return (
    <AnimatePresence>
      {fx && (
        <motion.div
          key={fx.id}
          className={`fx fx--${fx.kind}`}
          initial={{ opacity: 0, scale: 0.4, rotate: -8 }}
          animate={{ opacity: [0, 1, 1, 0], scale: [0.4, 1.15, 1, 1.05], rotate: -8 }}
          transition={{ duration: 1.1, times: [0, 0.2, 0.75, 1] }}
          aria-hidden="true"
        >
          {FX_TEXT[fx.kind]}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
