import { useState, useContext, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';
import { InsideOverlayContext } from '@/components/ui/overlay-context';
import { cn } from '@/lib/utils';
import { useT } from '@/lib/i18n';

const TRIGGER_CLASS = 'flex w-full items-center justify-between gap-2 rounded-xl border border-input bg-background px-3.5 py-3 text-left text-sm active:bg-accent/40';

// Menu a tendina dell'app. Fuori da un popup apre un foglio dal basso; dentro un popup (Dialog o
// Drawer) la lista si apre in linea sotto il campo.
// 1.5.1: il foglio non usa piu' vaul (Drawer a trascinamento): nella WebView di iOS un tocco
// sull'opzione veniva letto come trascinamento, la lista non scorreva o la scelta non si applicava.
// Ora e' un foglio semplice, senza trascinamento, sopra la barra in basso e con il margine di sistema.
export default function BottomSelect({ value, onValueChange, options, placeholder, label }) {
  const t = useT();
  const insideOverlay = useContext(InsideOverlayContext);
  const [open, setOpen] = useState(false);
  const listRef = useRef(null);
  const selected = options.find((o) => o.value === value);
  const ph = placeholder || t('bs_seleziona_ph');
  const lbl = label || t('bs_seleziona_ph');

  // Con il foglio aperto la pagina sotto non scorre.
  useEffect(() => {
    if (!open || insideOverlay) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [open, insideOverlay]);

  // Dentro un popup la lista in linea puo' aprirsi sotto il bordo dello schermo: la portiamo in vista.
  useEffect(() => {
    if (open && insideOverlay) listRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open, insideOverlay]);

  const pick = (v) => {
    onValueChange?.(v);
    setOpen(false);
  };

  const optionButtons = options.map((option) => (
    <button
      key={option.value}
      type="button"
      onClick={() => pick(option.value)}
      className={cn(
        'flex w-full items-center justify-between rounded-xl px-3.5 py-3.5 text-left text-[15px] transition-colors active:bg-accent',
        option.value === value ? 'bg-accent font-semibold' : ''
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        {option.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: option.color }} />}
        <span className="truncate">{option.label}</span>
      </span>
      {option.value === value && <Check size={16} className="shrink-0" />}
    </button>
  ));

  const trigger = (
    <button type="button" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen((o) => !o)} className={TRIGGER_CLASS}>
      <span className={cn('min-w-0 truncate', !selected && 'text-muted-foreground')}>
        {selected ? selected.label : ph}
      </span>
      <ChevronDown size={16} className={cn('shrink-0 opacity-50 transition-transform', open && insideOverlay && 'rotate-180')} />
    </button>
  );

  // Dentro un Dialog/Drawer la lista si apre in linea sotto il campo: un secondo pannello in portale
  // sopra a un overlay modale non e' affidabile su iOS (tap letti come "fuori" dall'overlay padre).
  if (insideOverlay) {
    return (
      <div>
        {trigger}
        {open && (
          <div ref={listRef} role="listbox" className="mt-1 max-h-60 space-y-0.5 overflow-y-auto overscroll-contain rounded-xl border border-input bg-background p-1">
            {optionButtons}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {trigger}
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              key="bs"
              className="fixed inset-0 z-[120] flex items-end justify-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <button type="button" aria-label={t('chiudi')} className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
              <motion.div
                role="listbox"
                aria-label={lbl}
                className="relative flex max-h-[70vh] w-full max-w-md flex-col rounded-t-3xl border border-border bg-background pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-2xl"
                initial={{ y: 40 }}
                animate={{ y: 0 }}
                exit={{ y: 40 }}
                transition={{ type: 'spring', damping: 30, stiffness: 380 }}
              >
                <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-muted" />
                <p className="px-5 pb-2 pt-3 text-sm font-semibold">{lbl}</p>
                <div className="space-y-0.5 overflow-y-auto overscroll-contain px-2">{optionButtons}</div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
