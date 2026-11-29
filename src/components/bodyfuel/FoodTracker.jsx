import { useRef, useState } from 'react';
import { X, Pencil, Check, Camera, Sparkles } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { resolveLogItem, computeFoodMacros } from '@/lib/foodDatabase';
import { useCanPickPhoto } from '@/lib/profilePhoto';
import FoodPhotoSheet from './FoodPhotoSheet';
import FoodPhotoConsent, { useFoodPhotoConsent } from './FoodPhotoConsent';

// Registro cibo (1.6): due riquadri affiancati sotto le macro, "Foto" e "Dillo a Focusy", nello
// stile dei riquadri delle macro. Senza titolo e senza cornice. Se oggi c'e' gia' qualcosa, sotto
// compare la lista (grammi modificabili, voci da togliere).
// onAdd riceve un array di voci gia' pronte per il registro (FoodPhotoSheet).
// onFocusy: apre Focusy (manca nel popup di un giorno passato, Focusy registra solo oggi).
export default function FoodTracker({ foodLog, onAdd, onRemove, onEdit, onFocusy, customFoods = [], saving = false }) {
  const t = useT();
  const canPhoto = useCanPickPhoto();
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoFile, setPhotoFile] = useState(null);
  const photoInputRef = useRef(null);
  const [consentGiven, setConsent] = useFoodPhotoConsent();
  const [consentOpen, setConsentOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState(null);
  const [editGrams, setEditGrams] = useState('');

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

  const showPhoto = canPhoto;
  const showFocusy = !!onFocusy;

  return (
    <div>
      {(showPhoto || showFocusy) && (
        <div className={`grid gap-3 ${showPhoto && showFocusy ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {showPhoto && (
            <button
              type="button"
              onClick={takePhoto}
              disabled={saving}
              className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-4 text-center transition-colors active:bg-accent disabled:opacity-50"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-black" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.25)' }}>
                <Camera size={20} strokeWidth={1.75} />
              </span>
              <span className="text-sm font-bold leading-none">{t('bf_photo_btn')}</span>
            </button>
          )}
          {showFocusy && (
            <button
              type="button"
              onClick={onFocusy}
              className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-4 text-center transition-colors active:bg-accent"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-black" style={{ boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.25)' }}>
                <Sparkles size={20} strokeWidth={1.75} />
              </span>
              <span className="text-sm font-bold leading-none">{t('bf_tell_focusy')}</span>
            </button>
          )}
        </div>
      )}

      {foodLog.length > 0 && (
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
      )}

      {showPhoto && consentGiven && (
        <button type="button" onClick={() => setConsent(false)} className="mx-auto mt-3 block text-[10px] text-muted-foreground/70 underline">
          {t('bf_photo_consent_revoke')}
        </button>
      )}

      {showPhoto && (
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
            onAdd={(items) => { onAdd(items); setPhotoOpen(false); }}
          />
        </>
      )}
    </div>
  );
}
