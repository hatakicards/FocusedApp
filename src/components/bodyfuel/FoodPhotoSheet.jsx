import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, RotateCcw } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useT, useI18n } from '@/lib/i18n';

// Foto del piatto -> alimenti e grammi (1.6). La foto si riduce a 1024 px, va alla funzione
// food-photo (functions/api/food-photo.js) e non viene salvata. Il modello restituisce cibi,
// grammi e valori per 100 g. L'utente vede tutto prima di aggiungere: puo' cambiare i grammi
// o togliere righe.

const MAX_SIDE = 1024;

async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const slug = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'cibo';

function toRow(item) {
  return {
    key: `${slug(item.name)}-${Math.random().toString(36).slice(2, 7)}`,
    name: item.name,
    kcal: item.kcal, protein: item.protein, carbs: item.carbs, lipids: item.lipids,
    grams: String(item.grams),
    on: true,
  };
}

// Voce del registro: porta con se' nome e valori per 100 g, cosi' i totali non dipendono da liste.
function toLogItem(r) {
  return {
    food_id: `photo-${slug(r.name)}`,
    grams: Math.min(5000, parseInt(r.grams, 10)),
    name: r.name,
    kcal: r.kcal, protein: r.protein, carbs: r.carbs, lipids: r.lipids,
    _id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  };
}

export default function FoodPhotoSheet({ open, file, onClose, onAdd, onRetake }) {
  const t = useT();
  const { lang: locale } = useI18n(); // "it", "en"... (locale del provider e' "it-IT")
  const [preview, setPreview] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | working | done | error
  const [note, setNote] = useState('');
  const [rows, setRows] = useState(null);
  const [errorKey, setErrorKey] = useState('');

  // Nuova foto -> analisi.
  useEffect(() => {
    if (!open || !file) return undefined;
    let alive = true;
    setPhase('working');
    setRows(null);
    setNote('');
    setErrorKey('');
    (async () => {
      try {
        const dataUrl = await shrinkPhoto(file);
        if (!alive) return;
        setPreview(dataUrl);
        const res = await base44.functions.invoke('food-photo', { image: dataUrl, mime: 'image/jpeg', locale });
        if (!alive) return;
        const items = res.data?.items || [];
        setNote(res.data?.note || '');
        if (!items.length) {
          setErrorKey('bf_photo_none');
          setPhase('error');
          return;
        }
        setRows(items.map(toRow));
        setPhase('done');
      } catch (e) {
        if (!alive) return;
        const code = e?.response?.data?.error;
        setErrorKey(code === 'daily_limit' ? 'bf_photo_daily' : (e?.status === 429 ? 'bf_photo_busy' : 'bf_photo_error'));
        setPhase('error');
      }
    })();
    return () => { alive = false; };
  }, [open, file, locale]);

  // Pagina sotto ferma mentre il foglio e' aperto.
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const active = (rows || []).filter((r) => r.on && parseInt(r.grams, 10) > 0);
  const kcalOf = (r) => Math.round((r.kcal * (parseInt(r.grams, 10) || 0)) / 100);
  const total = active.reduce((sum, r) => sum + kcalOf(r), 0);

  const confirm = () => {
    const items = active.map(toLogItem);
    if (items.length) onAdd(items);
  };

  return createPortal(
    <div className="fixed inset-0 z-[95] flex flex-col bg-background" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between px-4 pb-2" style={{ paddingTop: 'max(env(safe-area-inset-top), 16px)' }}>
        <p className="text-base font-semibold">{t('bf_photo_title')}</p>
        <button type="button" onClick={onClose} aria-label={t('chiudi')} className="flex h-9 w-9 items-center justify-center rounded-full bg-foreground/10">
          <X size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {preview && (
          <img src={preview} alt="" className="mb-4 h-44 w-full rounded-2xl object-cover" />
        )}

        {phase === 'working' && (
          <div className="flex flex-col items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 size={22} className="animate-spin" />
            {t('bf_photo_working')}
          </div>
        )}

        {phase === 'error' && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">{t(errorKey || 'bf_photo_error')}</p>
            {note && <p className="text-xs text-muted-foreground">{note}</p>}
            <button type="button" onClick={onRetake} className="flex items-center gap-1.5 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold">
              <RotateCcw size={15} /> {t('bf_photo_retake')}
            </button>
          </div>
        )}

        {rows && (
          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.key} className={`rounded-2xl border border-border bg-card p-3 ${r.on ? '' : 'opacity-40'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{r.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.kcal} {t('bf_kcal')}/100{t('bf_g')}</p>
                  </div>
                  <button type="button" onClick={() => update(r.key, { on: !r.on })} aria-label={t('bf_remove_food')} className="shrink-0 text-muted-foreground">
                    {r.on ? <X size={16} /> : <RotateCcw size={15} />}
                  </button>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    value={r.grams}
                    disabled={!r.on}
                    onChange={(e) => update(r.key, { grams: e.target.value })}
                    className="w-20 rounded-lg border border-border bg-background px-2 py-1.5 text-sm outline-none [color-scheme:dark]"
                  />
                  <span className="text-xs text-muted-foreground">{t('bf_g')}</span>
                  <span className="ml-auto text-sm font-semibold tabular-nums">{kcalOf(r)} {t('bf_kcal')}</span>
                </div>
              </div>
            ))}
            {note && <p className="px-1 pt-1 text-xs text-muted-foreground">{note}</p>}
            <p className="px-1 text-[11px] text-muted-foreground">{t('bf_photo_check')}</p>
          </div>
        )}
      </div>

      {rows && (
        <div className="border-t border-border px-4 pt-3" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 16px)' }}>
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{t('bf_photo_total')}</span>
            <span className="font-bold tabular-nums">{total} {t('bf_kcal')}</span>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onRetake} className="flex items-center justify-center rounded-xl border border-border px-3.5 py-3" aria-label={t('bf_photo_retake')}>
              <RotateCcw size={16} />
            </button>
            <button
              type="button"
              onClick={confirm}
              disabled={!active.length}
              className="flex-1 rounded-xl bg-foreground py-3 text-sm font-semibold text-background disabled:opacity-40"
            >
              {t('bf_photo_add').replace('{n}', String(active.length))}
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
