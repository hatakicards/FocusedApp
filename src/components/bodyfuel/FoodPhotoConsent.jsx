import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { useT } from '@/lib/i18n';

// Consenso prima della prima foto analizzata (Apple 5.1.2(i), GDPR art. 6(1)(a) e 9(2)(a)):
// la foto va a un'IA di terze parti (Groq, USA). Senza consenso la foto non parte; si puo'
// sempre inserire i cibi a mano. Il consenso si revoca dal registro cibo.
const KEY = 'focused_ai_photo_consent_v1';
const EVENT = 'focused-ai-photo-consent';

function read() {
  try { return localStorage.getItem(KEY) === 'yes'; } catch { return false; }
}

export function useFoodPhotoConsent() {
  const [given, setGiven] = useState(read);
  useEffect(() => {
    const sync = () => setGiven(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  const set = (yes) => {
    try {
      if (yes) localStorage.setItem(KEY, 'yes');
      else localStorage.removeItem(KEY);
    } catch { /* senza storage il consenso vale solo per questa sessione */ }
    setGiven(yes);
    window.dispatchEvent(new Event(EVENT));
  };
  return [given, set];
}

export default function FoodPhotoConsent({ open, onAllow, onClose }) {
  const t = useT();
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[96] flex items-end justify-center bg-black/60" onClick={onClose} role="dialog" aria-modal="true">
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-3xl border border-border bg-card px-5 pt-5"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 20px)' }}
      >
        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-foreground/10">
          <Sparkles size={18} />
        </span>
        <p className="mb-2 text-base font-semibold">{t('bf_photo_consent_title')}</p>
        <p className="mb-2 text-sm leading-relaxed text-muted-foreground">{t('bf_photo_consent_body')}</p>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">{t('bf_photo_consent_manual')}</p>
        <Link to="/privacy" onClick={onClose} className="mb-4 inline-block text-xs underline text-muted-foreground">
          {t('bf_photo_consent_privacy')}
        </Link>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-border py-3 text-sm font-semibold">
            {t('bf_photo_consent_no')}
          </button>
          <button type="button" onClick={onAllow} className="flex-1 rounded-xl bg-foreground py-3 text-sm font-semibold text-background">
            {t('bf_photo_consent_yes')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
