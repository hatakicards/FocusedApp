import { useState, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { Image } from '@/components/ui/image';
import { LogOut, Clock, Trash2, Check, Globe, Crown, Sparkles, Ban, Gift, Info } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { useActivities, useRatings, useGoals, useUserSettings, useTasks, useInvalidateAll, useLessonGrades, useDayEntries } from '@/lib/useAppData';
import { forceReminderToday, nextReminderAt, getNotificationPermission } from '@/lib/dailyReminder';
import { base44 } from '@/api/base44Client';
import { getDB } from '@/lib/guestDB';
import { LOGO_URL, CATEGORIES } from '@/lib/constants';
import { computeCategoryRank } from '@/lib/productivity';
import { useI18n, useT, LANGUAGES } from '@/lib/i18n';
import RankBadge from '@/components/RankBadge';
import TimeCapsule from '@/components/TimeCapsule';
import Archive from '@/components/Archive';
import PremiumModal from '@/components/PremiumModal';
import TutorialDialog from '@/components/TutorialDialog';
import WelcomeToProAnimation from '@/components/WelcomeToProAnimation';
import MotivationSection from '@/components/MotivationSection';
import DreamCard from '@/components/DreamCard';
import BirthDateCard from '@/components/BirthDateCard';
import { useSubscription } from '@/lib/useAppData';
import { redeemFreeCode } from '@/lib/promoCodes';
import { isRevenueCatAvailable } from '@/lib/revenueCat';
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';

export default function Profilo() {
  const { user, logout } = useAuth();
  const { data: activities } = useActivities();
  const { data: ratings } = useRatings();
  const { data: goals } = useGoals();
  const { data: settings } = useUserSettings();
  const { data: tasks } = useTasks();
  const { data: lessonGrades } = useLessonGrades();
  const invalidate = useInvalidateAll();
  const { lang, setLang, locale } = useI18n();
  const t = useT();
  const { data: dayEntries } = useDayEntries();
  const [reminderTime, setReminderTime] = useState(settings?.reminder_time || '21:00');
  const [reminderEnabled, setReminderEnabled] = useState(settings?.reminder_enabled ?? true);
  // 'idle' | 'saving' | 'saved' | 'error': il pulsante Salva mostra sempre cosa e' successo.
  const [reminderState, setReminderState] = useState('idle');
  const [notifPermission, setNotifPermission] = useState('granted');
  const reminderLoaded = useRef(false);

  // Le impostazioni arrivano dopo il primo disegno della pagina: senza questo restava l'orario di
  // default (21:00) e un Salva lo scriveva sopra a quello vero.
  useEffect(() => {
    if (!settings || reminderLoaded.current) return;
    reminderLoaded.current = true;
    setReminderTime(settings.reminder_time || '21:00');
    setReminderEnabled(settings.reminder_enabled ?? true);
  }, [settings]);

  useEffect(() => {
    getNotificationPermission().then(setNotifPermission).catch(() => {});
  }, [reminderState]);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [showPremium, setShowPremium] = useState(false);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('openPremium') === '1') {
      setShowPremium(true);
    }
  }, []);

  const [promoCode, setPromoCode] = useState('');
  const [promoStatus, setPromoStatus] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelResult, setCancelResult] = useState(null);
  const [celebrateTier, setCelebrateTier] = useState(null);
  const sub = useSubscription();

  const handleRedeemPromo = async () => {
    const code = promoCode.trim();
    if (!code) return;
    setPromoStatus('checking');
    // Questi due sconti li applica Stripe al checkout — non hanno un
    // equivalente negli acquisti in-app nativi, quindi nell'app vanno
    // riscattati da web, mai avviando un checkout Stripe dentro l'app.
    if ((code === '3MONTHS1EUR0' || code.toUpperCase() === 'BMINDSETPROMO') && isRevenueCatAvailable()) {
      setPromoStatus('web_only');
      return;
    }
    if (code === '3MONTHS1EUR0') {
      try {
        setPromoStatus('redirecting');
        const res = await base44.functions.invoke('create-promo-checkout', {
          user_id: user?.id,
          origin: window.location.origin,
        });
        const promoUrl = res?.data?.url || res?.url;
        if (promoUrl) {
          window.location.href = promoUrl;
          return;
        }
        setPromoStatus('error');
      } catch (e) {
        console.error('Promo error:', e);
        setPromoStatus('error');
      }
      return;
    }
    // 20% di sconto su tutti i piani: si ricorda il codice e si apre la scelta del piano,
    // il checkout Stripe lo applica da solo. (Sull'app iOS questo campo non c'e': li' lo
    // sconto passa dagli Offer Code di Apple.)
    if (code.toUpperCase() === 'FOCUSEDORIGINAL!') {
      try { localStorage.setItem('promo_discount', 'FOCUSEDORIGINAL!'); } catch { /* ignore */ }
      setPromoStatus('discount');
      setPromoCode('');
      setShowPremium(true);
      return;
    }
    if (code.toUpperCase() === 'BMINDSETPROMO') {
      try {
        setPromoStatus('redirecting');
        const res = await base44.functions.invoke('create-remove-ads-checkout', {
          user_id: user?.id,
          origin: window.location.origin,
          tier: 'premium',
          period: 'monthly',
          promoCode: 'BMINDSETPROMO',
        });
        const promoUrl = res?.data?.url || res?.url;
        if (promoUrl) {
          window.location.href = promoUrl;
          return;
        }
        setPromoStatus('error');
      } catch (e) {
        console.error('Promo error:', e);
        setPromoStatus('error');
      }
      return;
    }
    const result = await redeemFreeCode(code, { invalidate });
    setPromoStatus(result);
    if (result === 'success') {
      setPromoCode('');
      setCelebrateTier('premium');
    }
  };

  const handleCancelSubscription = async () => {
    setCancelling(true);
    setCancelResult(null);
    try {
      const res = await base44.functions.invoke('cancel-subscription', {});
      setCancelResult({ success: true, cancel_at: res?.data?.cancel_at || res?.cancel_at });
      invalidate();
    } catch (e) {
      console.error('Cancel error:', e);
      setCancelResult({ success: false, error: e.message || 'Errore' });
    } finally {
      setCancelling(false);
    }
  };

  const categoryRanks = CATEGORIES.map((cat) =>
    computeCategoryRank(cat.id, activities || [], ratings || [], goals || [], lessonGrades || [])
  );

  const completedGoals = (goals || [])
    .filter((g) => g.completed && g.completed_date)
    .sort((a, b) => (b.completed_date || '').localeCompare(a.completed_date || ''));
  const lastGoal = completedGoals[0];
  const lastGoalActivity = lastGoal ? (activities || []).find((a) => a.id === lastGoal.activity_id) : null;

  const handleSaveReminder = async () => {
    if (!settings || reminderState === 'saving') return;
    setReminderState('saving');
    try {
      await getDB().UserSettings.update(settings.id, {
        reminder_time: reminderTime,
        reminder_enabled: reminderEnabled,
      });
      // Chi cambia l'orario vuole vederlo arrivare: per oggi parte anche se la giornata e' gia' valutata.
      if (reminderEnabled) forceReminderToday(reminderTime);
      invalidate();
      setReminderState('saved');
      setTimeout(() => setReminderState((cur) => (cur === 'saved' ? 'idle' : cur)), 2500);
    } catch (e) {
      console.error('Save reminder failed', e);
      setReminderState('error');
    }
  };

  const savedReminderTime = settings?.reminder_time || '21:00';
  const ratedToday = (dayEntries || []).some((d) => d.date === new Date().toLocaleDateString('sv-SE') && d.day_rating);
  const nextReminder = nextReminderAt({ enabled: settings?.reminder_enabled ?? true, time: savedReminderTime, ratedToday });
  const nextReminderText = nextReminder
    ? nextReminder.toLocaleString(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    : null;
  const reminderDirty = !!settings && (reminderTime !== savedReminderTime || reminderEnabled !== (settings.reminder_enabled ?? true));

  const handleLogout = () => {
    logout();
  };

  // Abbonamenti: quello del sito (Stripe) lo annulla la cancellazione; quello di App Store / Google Play no.
  const hasWebSub = !!settings?.stripe_subscription_id;
  const hasStoreSub = ['pro', 'premium'].includes(settings?.subscription_tier) && !hasWebSub;
  const deleteWord = t('del_word');
  const deleteConfirmed = user?.isGuest || deleteText.trim().toLowerCase() === deleteWord.toLowerCase();

  const openDeleteDialog = (open) => {
    if (deleting) return;
    setDeleteOpen(open);
    if (!open) { setDeleteText(''); setDeleteError(''); }
  };

  // Ospite: i dati sono solo sul telefono, il logout li cancella. Con account: la function server cancella
  // davvero tutto; si esce solo se ci riesce, altrimenti si mostra l'errore e l'account resta com'e'.
  const handleDeleteAccount = async () => {
    if (!user || deleting || !deleteConfirmed) return;
    if (user.isGuest) {
      logout();
      return;
    }
    setDeleting(true);
    setDeleteError('');
    try {
      await base44.auth.deleteAccount();
      logout();
    } catch (e) {
      console.error('Delete account error:', e);
      setDeleteError(`${t('del_error')}${e?.message ? ` (${e.message})` : ''}`);
      setDeleting(false);
    }
  };

  return (
    <div className="px-5 safe-top pb-4">
      <div className="flex flex-col items-center mb-6">
        <div className="w-20 h-20 mb-3">
          <Image src={LOGO_URL} alt="Focused" fittingType="fit" className="w-full h-full object-contain" />
        </div>
        <h1 className="text-xl font-bold tracking-tight">{user?.isGuest ? t('guest_logged') : (user?.full_name || user?.email)}</h1>
        <p className="text-sm text-muted-foreground">{user?.isGuest ? t('guest_data_local') : user?.email}</p>
      </div>

      {/* Motivazione */}
      <MotivationSection profileType={settings?.profile_type || 'base'} />

      {/* Last goal */}
      {lastGoal && (
        <div className="rounded-2xl border border-border bg-card p-4 mb-6">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">{t('profilo_ultimo')}</p>
          <p className="text-sm font-medium">{lastGoal.title}</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            {lastGoalActivity?.name} · {new Date(lastGoal.completed_date).toLocaleDateString(lang === 'en' ? 'en-US' : lang, { day: 'numeric', month: 'short' })}
          </p>
        </div>
      )}

      {/* Il sogno, modificabile */}
      <DreamCard />
      <BirthDateCard />

      {/* Language selector */}
      <div className="rounded-2xl border border-border bg-card p-4 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Globe size={16} className="text-muted-foreground" />
          <span className="text-sm font-semibold">{t('profilo_lingua')}</span>
        </div>
        <div className="flex items-center gap-2">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              onClick={() => setLang(l.code)}
              className={`flex-1 rounded-xl overflow-hidden transition-all ${
                lang === l.code ? 'ring-2 ring-foreground' : 'opacity-50'
              }`}
            >
              <img
                src={l.flag}
                alt={l.label}
                className="w-full h-7 object-fill"
              />
            </button>
          ))}
        </div>
      </div>

      {/* Reminder */}
      <div className="rounded-2xl border border-border bg-card p-4 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Clock size={16} className="text-muted-foreground" />
          <span className="text-sm font-semibold">{t('profilo_promemoria')}</span>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="time"
            value={reminderTime}
            onChange={(e) => { setReminderTime(e.target.value); setReminderState('idle'); }}
            className="flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-foreground text-sm font-medium outline-none [color-scheme:dark]"
          />
          <button
            onClick={() => {
              setReminderEnabled(!reminderEnabled);
              setReminderState('idle');
            }}
            className={`rounded-xl px-3 py-2.5 text-xs font-medium transition-colors ${
              reminderEnabled ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground'
            }`}
          >
            {reminderEnabled ? t('profilo_attivo') : t('profilo_off')}
          </button>
        </div>
        <button
          onClick={handleSaveReminder}
          disabled={reminderState === 'saving'}
          className={`mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-colors ${
            reminderState === 'saved' ? 'bg-emerald-500 text-white' : 'bg-foreground text-background'
          } ${!reminderDirty && reminderState === 'idle' ? 'opacity-90' : ''}`}
        >
          {reminderState === 'saved' && <Check size={15} />}
          {reminderState === 'saving' ? t('salvataggio') : reminderState === 'saved' ? t('oggi_salvato') : t('salva')}
        </button>
        {reminderState === 'error' && <p className="mt-2 text-xs text-destructive">{t('profilo_rem_error')}</p>}
        {notifPermission === 'denied' && Capacitor.isNativePlatform() ? (
          <p className="mt-2 text-xs text-destructive">{t('profilo_rem_denied')}</p>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            {settings && !(settings.reminder_enabled ?? true)
              ? t('profilo_rem_off')
              : nextReminderText ? t('profilo_rem_next').replace('{when}', nextReminderText) : ''}
          </p>
        )}
      </div>

      {/* Category ranks */}
      <div className="mb-6">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-3">{t('profilo_rank_cat')}</p>
        <div className="space-y-2">
          {CATEGORIES.map((cat, idx) => {
            const rank = categoryRanks[idx];
            return (
              <div key={cat.id} className="flex items-center justify-between rounded-xl border border-border bg-card p-3">
                <span className="text-sm">{t('cat_' + cat.id + '_short')}</span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{rank.rank ? t('rank_' + rank.rank.id) : t('nessun_rank')}</span>
                  <RankBadge rankId={rank.rank?.id} categoryId={cat.id} size="sm" showName={false} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Time capsule */}
      <div className="rounded-2xl border border-border bg-card p-4 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Clock size={16} className="text-muted-foreground" />
          <span className="text-sm font-semibold">{t('profilo_capsula')}</span>
        </div>
        <TimeCapsule />
      </div>

      {/* Archivio */}
      <Archive tasks={tasks} ratings={ratings} />

      {/* Promo code redemption — non mostrato nell'app nativa: Apple vieta
          (Guideline 3.1.1) di sbloccare abbonamenti con meccanismi diversi
          dall'in-app purchase. Resta disponibile solo sul sito web. */}
      {!sub.promoActive && !isRevenueCatAvailable() && (
        <div className="rounded-2xl border border-border bg-card p-4 mb-6">
          <div className="flex items-center gap-2 mb-3">
            <Gift size={16} className="text-foreground" />
            <span className="text-sm font-semibold">{t('profilo_codice')}</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={promoCode}
              onChange={(e) => { setPromoCode(e.target.value); setPromoStatus(null); }}
              placeholder={t('profilo_codice_placeholder')}
              className="flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-foreground text-sm font-medium outline-none uppercase"
            />
            <button
              onClick={handleRedeemPromo}
              disabled={!promoCode.trim() || promoStatus === 'checking'}
              className="rounded-xl bg-foreground px-4 py-2.5 text-xs font-semibold text-background disabled:opacity-50"
            >
              {promoStatus === 'checking' ? '...' : t('profilo_codice_btn')}
            </button>
          </div>
          {promoStatus === 'success' && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-green-500">
              <Sparkles size={12} /> {t('profilo_codice_success')}
            </p>
          )}
          {promoStatus === 'discount' && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-green-500">
              <Sparkles size={12} /> {t('profilo_codice_discount')}
            </p>
          )}
          {promoStatus === 'invalid' && (
            <p className="mt-2 text-xs text-destructive">{t('profilo_codice_invalid')}</p>
          )}
          {promoStatus === 'error' && (
            <p className="mt-2 text-xs text-destructive">{t('profilo_codice_error')}</p>
          )}
          {promoStatus === 'web_only' && (
            <p className="mt-2 text-xs text-muted-foreground">{t('profilo_codice_web_only')}</p>
          )}
          {promoStatus === 'redirecting' && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-blue-400">
              <Sparkles size={12} /> {t('profilo_codice_redirecting')}
            </p>
          )}
          {promoStatus === 'already_used' && (
            <p className="mt-2 text-xs text-destructive">{t('profilo_codice_already_used')}</p>
          )}
        </div>
      )}
      {sub.promoActive && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-foreground/30 bg-foreground/5 py-3 text-sm font-medium text-foreground mb-6">
          <Sparkles size={16} /> {t('profilo_promo_active')}
        </div>
      )}

      {/* Switch to premium */}
      {!sub.isPro ? (
        <button
          onClick={() => setShowPremium(true)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-foreground py-3 text-sm font-semibold text-background mb-6"
        >
          <Crown size={16} /> {t('pm_switch')}
        </button>
      ) : (
        <div className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-medium text-muted-foreground mb-6">
          <Check size={16} /> {sub.isPremium ? 'PREMIUM' : 'PRO'}
        </div>
      )}
      <PremiumModal open={showPremium} onClose={() => setShowPremium(false)} />
      <WelcomeToProAnimation tier={celebrateTier} onClose={() => setCelebrateTier(null)} />

      {sub.isPro && settings?.stripe_subscription_id && !cancelResult?.success && (
        <div className="mb-6">
          <button
            onClick={handleCancelSubscription}
            disabled={cancelling}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
          >
            <Ban size={16} /> {cancelling ? '...' : 'Disdici abbonamento'}
          </button>
          <p className="mt-1.5 text-center text-[11px] text-muted-foreground">
            Disdici prima del rinnovo: mantieni l'accesso fino al termine del periodo pagato.
          </p>
        </div>
      )}
      {cancelResult?.success && (
        <div className="mb-6 rounded-xl border border-foreground/30 bg-foreground/5 p-3 text-center text-sm">
          <p className="font-medium text-foreground">Abbonamento disdetto</p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Attivo fino al {new Date(cancelResult.cancel_at).toLocaleDateString('it-IT')}
          </p>
        </div>
      )}
      {cancelResult && !cancelResult.success && (
        <p className="mb-6 text-center text-xs text-destructive">{cancelResult.error}</p>
      )}

      <button
        onClick={handleLogout}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
      >
        <LogOut size={16} /> {t('esci')}
      </button>

      {/* Account deletion (ospite: solo dati locali) */}
      <div className="mt-6">
        <AlertDialog open={deleteOpen} onOpenChange={openDeleteDialog}>
          <AlertDialogTrigger asChild>
            <button className="flex w-full items-center justify-center gap-2 rounded-xl border border-destructive/30 py-3 text-sm font-medium text-destructive hover:bg-destructive/10 transition-colors">
              <Trash2 size={16} /> {user?.isGuest ? t('del_local_btn') : t('profilo_elimina')}
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{user?.isGuest ? t('del_local_btn') : t('profilo_elimina')}</AlertDialogTitle>
              <AlertDialogDescription>
                {user?.isGuest ? t('del_local_desc') : t('profilo_elimina_desc')}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {hasStoreSub && (
              <p className="flex items-start gap-2 rounded-xl border border-foreground/20 bg-foreground/5 p-3 text-xs leading-snug text-foreground">
                <Info size={14} className="mt-0.5 shrink-0" /> {t('del_store_sub')}
              </p>
            )}
            {hasWebSub && !user?.isGuest && (
              <p className="text-xs text-muted-foreground">{t('del_web_sub')}</p>
            )}
            {!user?.isGuest && (
              <div className="space-y-2">
                <label htmlFor="delete-confirm" className="text-xs text-muted-foreground">
                  {t('del_confirm').replace('{word}', deleteWord)}
                </label>
                <input
                  id="delete-confirm"
                  type="text"
                  value={deleteText}
                  onChange={(e) => setDeleteText(e.target.value)}
                  placeholder={deleteWord}
                  autoComplete="off"
                  autoCapitalize="characters"
                  disabled={deleting}
                  className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-foreground/40"
                />
              </div>
            )}
            {deleteError && <p className="text-xs text-destructive">{deleteError}</p>}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>{t('annulla')}</AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => { e.preventDefault(); handleDeleteAccount(); }}
                disabled={deleting || !deleteConfirmed}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {deleting ? t('profilo_elimina_eliminazione') : user?.isGuest ? t('del_local_btn') : t('profilo_elimina_def')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      <TutorialDialog pageId="profilo" />
    </div>
  );
}