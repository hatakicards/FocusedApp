import { useMemo, useRef, useState } from 'react';
import { Plus, X, Pencil, Check, Search, Camera, Loader2 } from 'lucide-react';
import { useT, useI18n } from '@/lib/i18n';
import { FOOD_CATEGORIES, resolveLogItem, computeFoodMacros } from '@/lib/foodDatabase';
import { useFoodCatalog, searchFoods, makeLogItem } from '@/lib/foodCatalog';
import { useCanPickPhoto } from '@/lib/profilePhoto';
import BottomSelect from '@/components/BottomSelect';
import CustomFoodDialog from './CustomFoodDialog';
import FoodPhotoSheet from './FoodPhotoSheet';
import FoodPhotoConsent, { useFoodPhotoConsent } from './FoodPhotoConsent';

// Registro cibo (1.6): cerca tra ~3.000 alimenti (catalogo CIQUAL + lista base + i tuoi), oppure
// scatta una foto del piatto e l'app propone alimenti e grammi. "Di' a Focusy cosa hai mangiato"
// resta in Focusy.
// onAdd riceve un array di voci gia' pronte per il registro (makeLogItem).
export default function FoodTracker({ foodLog, onAdd, onRemove, onEdit, customFoods = [], onAddCustomFood, saving = false }) {
  const t = useT();
  const { lang: locale } = useI18n(); // "it", "en"... (locale del provider e' "it-IT")
  const canPhoto = useCanPickPhoto();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [searchActive, setSearchActive] = useState(false);
  const [selected, setSelected] = useState(null);
  const [grams, setGrams] = useState('');
  const [showCustomDialog, setShowCustomDialog] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const photoInputRef = useRef(null);
  const [consentGiven, setConsent] = useFoodPhotoConsent();
  const [consentOpen, setConsentOpen] = useState(false);
  // Il tocco apre subito il selettore di iOS (Scatta foto / Libreria): il foglio si apre dopo la scelta.
  // La prima volta prima si chiede il consenso (la foto va a un'IA di terze parti).
  const openPicker = () => {
    if (photoInputRef.current) photoInputRef.current.value = '';
    photoInputRef.current?.click();
  };
  const takePhoto = () => {
    if (!consentGiven) { setConsentOpen(true); return; }
    openPicker();
  };
  const [editingIndex, setEditingIndex] = useState(null);
  const [editGrams, setEditGrams] = useState('');

  // Il catalogo grande si scarica solo quando l'utente cerca o sceglie una categoria.
  const { foods: catalog, loading: catalogLoading } = useFoodCatalog(searchActive || !!category || photoOpen);

  const results = useMemo(() => {
    if (!query.trim() && !category) return [];
    return searchFoods(query, { catalog, customFoods, locale, category, limit: query.trim() ? 40 : 300 });
  }, [query, category, catalog, customFoods, locale]);

  const pick = (food) => {
    setSelected(food);
    setQuery('');
  };

  const handleAdd = () => {
    const g = parseInt(grams, 10);
    // A-048: solo grammi veri (niente negativi o zero che falsano calorie e macro).
    if (!selected || !(g > 0) || g > 5000) return;
    onAdd([makeLogItem(selected, g)]);
    setSelected(null);
    setGrams('');
  };

  const startEdit = (index, currentGrams) => {
    setEditingIndex(index);
    setEditGrams(String(currentGrams));
  };

  const confirmEdit = () => {
    const g = parseInt(editGrams, 10);
    if (editingIndex == null || !(g > 0) || g > 5000) {
      setEditingIndex(null);
      return;
    }
    onEdit?.(editingIndex, g);
    setEditingIndex(null);
    setEditGrams('');
  };

  const selectedMacros = selected && parseInt(grams, 10) > 0
    ? Math.round((selected.kcal * parseInt(grams, 10)) / 100)
    : null;

  return (
    <div className="rounded-2xl border border-border bg-card p-4 mb-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">{t('bf_food_tracker')}</p>

      {/* Ricerca + foto */}
      <div className="mb-2 flex gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-input bg-background px-3 py-2.5">
          <Search size={16} className="shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onFocus={() => setSearchActive(true)}
            onChange={(e) => { setQuery(e.target.value); setSearchActive(true); }}
            placeholder={t('bf_search_ph')}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none [color-scheme:dark]"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label={t('bf_remove_food')} className="text-muted-foreground">
              <X size={15} />
            </button>
          )}
        </label>
        {canPhoto && (
          <button
            type="button"
            onClick={takePhoto}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-sm font-semibold text-background active:scale-[0.97]"
          >
            <Camera size={16} /> {t('bf_photo_btn')}
          </button>
        )}
      </div>

      {!query && (
        <div className="mb-2">
          <BottomSelect
            value={category}
            onValueChange={(v) => { setCategory(v === category ? '' : v); setSelected(null); }}
            placeholder={t('bf_select_category')}
            label={t('bf_select_category')}
            options={FOOD_CATEGORIES.map((cat) => ({ value: cat.id, label: t(cat.labelKey) }))}
          />
        </div>
      )}

      {category === 'personal' && !query && (
        <button
          onClick={() => setShowCustomDialog(true)}
          className="mb-2 w-full rounded-xl border border-dashed border-border py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors flex items-center justify-center gap-1.5"
        >
          <Plus size={14} /> {t('bf_add_custom_food')}
        </button>
      )}

      {/* Risultati */}
      {(query.trim() || category) && !selected && (
        <div className="mb-2 max-h-72 overflow-y-auto rounded-xl border border-border">
          {results.map((f) => (
            <button
              key={`${f.source}-${f.id}`}
              type="button"
              onClick={() => pick(f)}
              className="flex w-full items-center justify-between gap-3 border-b border-border/60 px-3 py-2.5 text-left last:border-b-0 active:bg-accent"
            >
              <span className="min-w-0 truncate text-sm">{f.name}</span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{f.kcal} {t('bf_kcal')}/100{t('bf_g')}</span>
            </button>
          ))}
          {catalogLoading && (
            <p className="flex items-center justify-center gap-2 px-3 py-3 text-xs text-muted-foreground">
              <Loader2 size={14} className="animate-spin" /> {t('bf_catalog_loading')}
            </p>
          )}
          {!catalogLoading && results.length === 0 && (
            <p className="px-3 py-3 text-center text-xs text-muted-foreground">{t('bf_search_none')}</p>
          )}
        </div>
      )}

      {/* Alimento scelto + grammi */}
      {selected && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{selected.name}</p>
            <p className="text-xs text-muted-foreground">{selected.kcal} {t('bf_kcal')}/100{t('bf_g')}{selectedMacros != null ? ` · ${selectedMacros} ${t('bf_kcal')}` : ''}</p>
          </div>
          <button type="button" onClick={() => setSelected(null)} className="shrink-0 text-muted-foreground" aria-label={t('bf_remove_food')}>
            <X size={16} />
          </button>
        </div>
      )}

      <div className="flex gap-2">
        <input
          type="number"
          inputMode="numeric"
          value={grams}
          onChange={(e) => setGrams(e.target.value)}
          placeholder={t('bf_grams_ph')}
          className="flex-1 min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none [color-scheme:dark]"
        />
        <button
          onClick={handleAdd}
          disabled={!selected || !(parseInt(grams, 10) > 0) || saving}
          className="rounded-xl bg-foreground px-4 py-2.5 text-sm font-semibold text-background disabled:opacity-40 flex items-center gap-1 shrink-0"
        >
          <Plus size={16} /> <span className="hidden sm:inline">{t('bf_add_food')}</span>
        </button>
      </div>

      {foodLog.length > 0 ? (
        <div className="mt-3 space-y-2">
          {foodLog.map((item, i) => {
            const food = resolveLogItem(item, customFoods);
            if (!food) return null;
            const macros = computeFoodMacros(item, item.grams, customFoods);
            const isEditing = editingIndex === i;
            return (
              <div key={item._id ?? i} className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{food.name}</p>
                  {isEditing ? (
                    <div className="flex items-center gap-1.5 mt-1">
                      <input
                        type="number"
                        inputMode="numeric"
                        value={editGrams}
                        onChange={(e) => setEditGrams(e.target.value)}
                        className="w-20 rounded-lg border border-border bg-background px-2 py-1 text-xs outline-none [color-scheme:dark]"
                      />
                      <span className="text-xs text-muted-foreground">{t('bf_g')}</span>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">{item.grams}{t('bf_g')} · {macros.kcal} {t('bf_kcal')} · P{macros.protein} C{macros.carbs} L{macros.lipids}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0 ml-2">
                  {isEditing ? (
                    <button onClick={confirmEdit} disabled={saving} className="text-emerald-500 hover:text-emerald-400 disabled:opacity-40">
                      <Check size={16} />
                    </button>
                  ) : (
                    <button onClick={() => startEdit(i, item.grams)} disabled={saving} className="text-muted-foreground hover:text-foreground disabled:opacity-40">
                      <Pencil size={14} />
                    </button>
                  )}
                  <button onClick={() => onRemove(i)} disabled={saving} className="text-muted-foreground hover:text-destructive disabled:opacity-40">
                    <X size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground text-center mt-3">{t('bf_no_foods')}</p>
      )}

      <p className="mt-3 text-center text-[10px] leading-snug text-muted-foreground/70">{t('bf_catalog_source')}</p>
      {canPhoto && consentGiven && (
        <button type="button" onClick={() => setConsent(false)} className="mx-auto mt-1 block text-[10px] text-muted-foreground/70 underline">
          {t('bf_photo_consent_revoke')}
        </button>
      )}

      <CustomFoodDialog
        open={showCustomDialog}
        onClose={() => setShowCustomDialog(false)}
        onSave={onAddCustomFood}
      />
      {canPhoto && (
        <>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) { setPhotoFile(f); setPhotoOpen(true); }
            }}
          />
          <FoodPhotoConsent
            open={consentOpen}
            onClose={() => setConsentOpen(false)}
            onAllow={() => { setConsent(true); setConsentOpen(false); openPicker(); }}
          />
          <FoodPhotoSheet
            open={photoOpen}
            file={photoFile}
            onClose={() => setPhotoOpen(false)}
            onRetake={openPicker}
            customFoods={customFoods}
            onAdd={(items) => { onAdd(items); setPhotoOpen(false); }}
          />
        </>
      )}
    </div>
  );
}
