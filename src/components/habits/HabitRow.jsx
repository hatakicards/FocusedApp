import { useState } from 'react';
import { Check, Clock, Flame, Pencil, RotateCcw } from 'lucide-react';
import { useT } from '@/lib/i18n';
import FireStreak from '@/components/FireStreak';
import { fireImage } from '@/lib/v16Images';

// Una Small Habit: a sinistra la serie (fuoco + numero), il nome, e un pulsante per ogni orario
// di oggi da premere per segnarlo fatto/non fatto (anche con un solo orario; senza orario il
// pulsante dice "Oggi"). Sotto, il recupero della serie.
// slots = [{ slot, time, done }]; restore = restoreInfo() o null.
// onEdit mostra la matita (pagina dell'attivita'); onOpen apre solo toccando il nome (Oggi).
export default function HabitRow({ habit, subtitle, slots, streak, restore, onToggle, onRestore, onEdit, onOpen }) {
  const t = useT();
  const allDone = slots.length > 0 && slots.every((s) => s.done);
  const single = slots.length === 1;

  return (
    <div className="rounded-2xl border border-border bg-card">
      <div className="flex items-center gap-3 p-3">
        <HabitStreak streak={streak} />
        <button type="button" onClick={onEdit || onOpen} disabled={!onEdit && !onOpen} className="min-w-0 flex-1 text-left">
          <span className={`block truncate text-sm font-medium ${allDone ? 'text-muted-foreground line-through decoration-muted-foreground/50' : ''}`}>
            {habit.name}
          </span>
          {subtitle && (
            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{subtitle}</span>
          )}
        </button>
        {single && <SlotButton slot={slots[0]} onToggle={onToggle} label={t('sh_today_chip')} />}
        {onEdit && (
          <button type="button" onClick={onEdit} className="rounded-lg p-2 text-muted-foreground" aria-label={t('modifica')}>
            <Pencil size={14} />
          </button>
        )}
      </div>

      {!single && slots.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3 pb-3">
          {slots.map((s) => (
            <SlotButton key={s.slot} slot={s} onToggle={onToggle} label={t('sh_today_chip')} />
          ))}
        </div>
      )}

      {restore && (
        <div className="border-t border-border px-3 py-2.5">
          {restore.ready ? (
            <button type="button" onClick={onRestore} className="flex w-full items-center gap-2 text-left">
              <RotateCcw size={14} className="shrink-0" />
              <span className="flex-1 text-xs font-semibold">{t('sh_restore_btn').replace('{n}', String(restore.savedStreak))}</span>
              <span className="text-[10px] text-muted-foreground">{t('sh_restore_left').replace('{left}', String(restore.left))}</span>
            </button>
          ) : (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <RotateCcw size={13} className="mt-0.5 shrink-0" />
              {t('sh_restore_hint').replace('{n}', String(restore.savedStreak))}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

// Orario (o "Oggi") da premere per segnare fatto/non fatto.
function SlotButton({ slot, onToggle, label }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(slot.slot)}
      aria-pressed={slot.done}
      className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors active:scale-95 ${slot.done ? 'border-foreground bg-foreground text-background' : 'border-border text-foreground'}`}
    >
      {slot.done ? <Check size={12} strokeWidth={3} /> : <Clock size={12} />}
      {slot.time || label}
    </button>
  );
}

// Serie dell'abitudine: fuoco 3D piccolo e numero; se l'immagine manca, la pillola FireStreak
// (o una fiamma spenta a zero).
function HabitStreak({ streak }) {
  const on = streak > 0;
  const src = fireImage(on);
  const [failed, setFailed] = useState(null);
  if (failed === src) {
    return (
      <span className="flex min-w-11 shrink-0 justify-center">
        {on ? <FireStreak streak={streak} /> : (
          <span className="flex items-center gap-0.5 text-xs font-bold tabular-nums text-muted-foreground">
            <Flame size={14} strokeWidth={2} />0
          </span>
        )}
      </span>
    );
  }
  return (
    <span className={`flex min-w-11 shrink-0 items-center justify-center gap-0.5 text-sm font-bold tabular-nums ${on ? 'text-foreground' : 'text-muted-foreground'}`}>
      <img src={src} alt="" draggable={false} onError={() => setFailed(src)} className={`h-6 w-6 object-contain ${on ? '' : 'opacity-60'}`} />
      {streak || 0}
    </span>
  );
}
