import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, RotateCcw, Search, Check } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useT, useI18n } from '@/lib/i18n';
import { useFoodCatalog, matchCatalog, searchFoods, makeLogItem, norm } from '@/lib/foodCatalog';

// Foto del piatto -> alimenti e grammi (1.6). La foto si riduce a 1024 px, va alla funzione
// food-photo (functions/api/food-photo.js) e non viene salvata. Ogni alimento riconosciuto
// si abbina al catalogo CIQUAL; se non c'e' si usano le stime del modello.
// L'utente vede tutto prima di aggiungere: puo' cambiare grammi, alimento o togliere righe.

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

const slug = (s) => norm(s).replace(/ /g, '-').slice(0, 40) || 'cibo';

function toRow(item, catalog, locale) {
  // Acqua, caffe' amaro, te' (quasi 0 kcal): niente abbinamento, "water" trovava "anguilla lessata in acqua".
  const match = item.kcal < 5 ? null : matchCatalog(catalog, { name_en: item.name_en, name_it: item.name }, locale);
  const estimate = {
    id: `photo-${slug(item.name)}`,
    name: item.name,
    kcal: item.kcal, protein: item.protein, carbs: item.carbs, lipids: item.lipids,
    source: 'photo',
  };
  // Controllo di buon senso: se la voce del catalogo ha calorie molto lontane dalla stima del
  // modello (meta' o doppio, e piu' di 60 kcal/100 g di differenza) l'abbinamento e' probabilmente
  // sbagliato ("sugo di pomodoro" -> "salsa per pizza alla panna"): si tiene la stima.
  const far = match && Math.abs(match.kcal - item.kcal) > 60
    && (match.kcal > item.kcal * 2 || match.kcal < item.kcal / 2);
  return {
    key: `${slug(item.name)}-${Math.random().toString(36).slice(2, 7)}`,
    label: item.name,
    food: match && !far ? match : estimate,
    estimate,
    grams: String(item.grams),
    confidence: item.confidence,
    on: true,
  };
}

export default function FoodPhotoSheet({ open, file, onClose, onAdd, onRetake, customFoods = [] }) {
  const t = useT();
  const { lang: locale } = useI18n(); // "it", "en"... (locale del provider e' "it-IT")
  const { foods: catalog, error: catalogError } = useFoodCatalog(open);
  const [preview, setPreview] = useState(null);
  const [phase, setPhase] = useState('idle'); // idle | working | done | error
  const [raw, setRaw] = useState(null);
  const [note, setNote] = useState('');
  const [rows, setRows] = useState(null);
  const [errorKey, setErrorKey] = useState('');
  const [changing, setChanging] = useState(null); // key della riga in cui si cambia alimento
  const [query, setQuery] = useState('');

  // Nuova foto -> analisi.
  useEffect(() => {
    if (!open || !file) return undefined;
    let alive = true;
    setPhase('working');
    setRaw(null);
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
        setRaw(items);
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

  // Righe da mostrare appena ci sono sia il risultato sia il catalogo (o il catalogo non e' arrivato).
  useEffect(() => {
    if (!raw || rows) return;
    if (!catalog && !catalogError) return;
    setRows(raw.map((it) => toRow(it, catalog, locale)));
  }, [raw, rows, catalog, catalogError, locale]);

  // Pagina sotto ferma mentre il foglio e' aperto.
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  const results = useMemo(
    () => (changing && query.trim() ? searchFoods(query, { catalog, customFoods, locale, limit: 25 }) : []),
    [changing, query, catalog, customFoods, locale],
  );

  if (!open) return null;

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const active = (rows || []).filter((r) => r.on && parseInt(r.grams, 10) > 0);
  const kcalOf = (r) => Math.round((r.food.kcal * (parseInt(r.grams, 10) || 0)) / 100);
  const total = active.reduce((sum, r) => sum + kcalOf(r), 0);

  const confirm = () => {
    const items = active.map((r) => makeLogItem(r.food, Math.min(5000, parseInt(r.grams, 10))));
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

        {phase === 'done' && !rows && (
          <div className="flex justify-center py-8 text-muted-foreground"><Loader2 size={20} className="animate-spin" /></div>
        )}

        {rows && (
          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.key} className={`rounded-2xl border border-border bg-card p-3 ${r.on ? '' : 'opacity-40'}`}>
                <div className="flex items-start justify-between gap-2">
                  <button type="button" onClick={() => { setChanging(changing === r.key ? null : r.key); setQuery(''); }} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-semibold">{r.label}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {r.food.source === 'photo' ? t('bf_photo_estimate') : r.food.name} · {r.food.kcal} {t('bf_kcal')}/100{t('bf_g')}
                    </p>
                  </button>
                  <button type="button" onClick={() => update(r.key, { on: !r.on })} aria-label={t('bf_remove_food')} className="shrink-0 text-muted-foreground">
                    {r.on ? <X size={16} /> : <RotateCcw size={15} />}
                  </button>
                </div>

                {changing === r.key && (
                  <div className="mt-2">
                    <label className="flex items-center gap-2 rounded-xl border border-input bg-background px-3 py-2">
                      <Search size={14} className="text-muted-foreground" />
                      <input
                        autoFocus
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t('bf_search_ph')}
                        className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                      />
                    </label>
                    <div className="mt-1 max-h-48 overflow-y-auto">
                      <button
                        type="button"
                        onClick={() => { update(r.key, { food: r.estimate }); setChanging(null); }}
                        className="flex w-full items-center justify-between px-2 py-2 text-left text-xs text-muted-foreground active:bg-accent"
                      >
                        {t('bf_photo_use_estimate')} ({r.estimate.kcal} {t('bf_kcal')}/100{t('bf_g')})
                        {r.food === r.estimate && <Check size={14} />}
                      </button>
                      {results.map((f) => (
                        <button
                          key={`${f.source}-${f.id}`}
                          type="button"
                          onClick={() => { update(r.key, { food: f }); setChanging(null); }}
                          className="flex w-full items-center justify-between gap-2 px-2 py-2 text-left text-sm active:bg-accent"
                        >
                          <span className="truncate">{f.name}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{f.kcal}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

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
