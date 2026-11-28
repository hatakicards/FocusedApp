import { useRef, useState, useEffect } from 'react';
import { useOutlet, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { differenceInCalendarDays } from 'date-fns';
import { Sparkles, Dumbbell, GraduationCap, Briefcase } from 'lucide-react';
import BottomNav from './BottomNav';
import FocusyAssistant from './FocusyAssistant';
import Sidebar from './Sidebar';
import OnboardingReminder from './OnboardingReminder';
import PromotionModal from './PromotionModal';
import StatsSetupModal from './stats/StatsSetupModal';
import WeeklyReviewModal from './stats/WeeklyReviewModal';
import MilestoneChecker from './MilestoneChecker';
import FullScreenAd from './FullScreenAd';
import RatePrompt from './RatePrompt';
import PromoExpiredModal from './PromoExpiredModal';
import TrialWelcomeModal from './TrialWelcomeModal';
import TrialExpiredModal from './TrialExpiredModal';
import { useUserSettings, usePromotionCheck, useLifeStats, useSubscription, useSyncInit, useOptimisticSettingsUpdate, useRatings, useDayEntries } from '@/lib/useAppData';
import MorningCheckIn from './MorningCheckIn';
import { useAuth } from '@/lib/AuthContext';
import { useDailyReminder, useGymNudges, useLessonReminders, useEventReminders } from '@/lib/dailyReminder';
import { useAutoDayRating } from '@/lib/todayAverage';
import SensedActivityPrompt from './SensedActivityPrompt';
import { pingActivity } from '@/lib/activityPing';
import ActiveFocusHost from './ActiveFocusHost';
import { useFocusScheduler } from '@/lib/useFocusScheduler';
import { useGymStringsSync } from '@/lib/gymLocation';
import FirstRunFlow, { FIRST_RUN_KEY } from './firstrun/FirstRunFlow';
import WelcomeIntro from './welcome/WelcomeIntro';
import { setupToSettings } from '@/lib/welcomeSetup';
import PlanWelcomeFlow from './planwelcome/PlanWelcomeFlow';
import { readPlanWelcome } from '@/lib/planWelcome';
import AgeVerificationModal from './AgeVerificationModal';
import AgeBlockedScreen from './AgeBlockedScreen';
import { ageGateStatus, isAgeBlocked } from '@/lib/ageCheck';
import { TUTORIALS } from '@/lib/tutorials';
import { base44 } from '@/api/base44Client';
import { PROFILE_GRADIENTS } from '@/lib/constants';

// Le tre pagine di Personal: con Premium si passa dall'una all'altra scorrendo con il dito, e il profilo
// scelto resta quello dell'ultima pagina aperta.
const PERSONAL_PAGES = [
  { id: 'atleta', to: '/body-fuel', icon: Dumbbell },
  { id: 'studente', to: '/lezioni', icon: GraduationCap },
  { id: 'professionista', to: '/workspace', icon: Briefcase },
];

// Un gesto che parte dentro un elenco scorrevole in orizzontale (grafici, carosello) o dentro un campo
// non deve cambiare pagina.
function startsInsideHorizontalScroll(target) {
  for (let el = target; el && el !== document.body; el = el.parentElement) {
    if (el.matches?.('input, textarea, select, [role="slider"], [data-no-swipe]')) return true;
    if (el.scrollWidth > el.clientWidth + 4) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

export default function AppLayout() {
  const { data: settings, isLoading, isError, refetch } = useUserSettings();
  const sub = useSubscription();
  const { promotion, dismissPromotion } = usePromotionCheck();
  const { data: lifeStats, isLoading: statsLoading } = useLifeStats();
  const [statsFlow, setStatsFlow] = useState(null);
  const [promoExpired, setPromoExpired] = useState(false);
  const [trialWelcome, setTrialWelcome] = useState(false);
  const [trialExpiredModal, setTrialExpiredModal] = useState(false);
  const [focusyOpen, setFocusyOpen] = useState(false);
  const [rateOpen, setRateOpen] = useState(false);
  const [holdToTalk, setHoldToTalk] = useState(false);
  // Primo avvio dopo il login: arrivo, permessi, giro dell'app e prima attivita' guidata.
  const [firstRun, setFirstRun] = useState(() => {
    try {
      const on = localStorage.getItem(FIRST_RUN_KEY) === '1' || new URLSearchParams(window.location.search).get('firstrun') === '1';
      // 1.5: i mini-tutorial delle pagine non si spengono piu' qui; aspettano che il primo avvio finisca.
      return on;
    } catch { return false; }
  });
  // Benvenuto nuovo: una volta sola anche per chi era gia' dentro (senza login, che ha gia' fatto).
  const [replayFirstRun, setReplayFirstRun] = useState(false);
  useEffect(() => {
    const onReplay = () => { setReplayFirstRun(true); setFirstRun(true); };
    window.addEventListener('replay-first-run', onReplay);
    return () => window.removeEventListener('replay-first-run', onReplay);
  }, []);
  // Benvenuto al piano Pro/Premium appena attivato (vedi lib/planWelcome).
  const [planWelcome, setPlanWelcome] = useState(() => readPlanWelcome());
  useEffect(() => {
    const on = (e) => setPlanWelcome(e.detail);
    window.addEventListener('plan-welcome', on);
    return () => window.removeEventListener('plan-welcome', on);
  }, []);
  // Eta' minima: true dopo che qualcuno ha dichiarato di essere sotto soglia; ageGiven evita un lampo del
  // modulo data subito dopo che il benvenuto l'ha appena chiesta (il salvataggio arriva un attimo dopo).
  const [ageBlocked, setAgeBlocked] = useState(false);
  const [ageGiven, setAgeGiven] = useState(false);
  const [welcomeNeeded, setWelcomeNeeded] = useState(() => {
    try { return !firstRun && localStorage.getItem('welcome_v2_done') !== '1'; } catch { return false; }
  });
  const finishWelcome = async (d) => {
    try {
      localStorage.setItem('welcome_v2_done', '1');
    } catch { /* ignore */ }
    setWelcomeNeeded(false);
    if (d.birthDate) setAgeGiven(true);
    try {
      if (d.name && user && !user.isGuest) await base44.auth.updateMe({ full_name: d.name });
      if (settings?.id) {
        const patch = {};
        if (d.dream) patch.dream = d.dream;
        if (d.birthDate) patch.birth_date = d.birthDate;
        if (d.reminderTime) patch.reminder_time = d.reminderTime;
        Object.assign(patch, setupToSettings(d.setup, settings));
        if (Object.keys(patch).length) await optimisticSettingsUpdate(settings.id, patch);
      }
    } catch (e) { console.warn('Welcome save failed', e); }
  };
  const holdTimerRef = useRef(null);
  const heldRef = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();
  const outlet = useOutlet();
  const statsDismissed = useRef(false);
  const referralProcessed = useRef(false);
  const { user } = useAuth();
  const optimisticSettingsUpdate = useOptimisticSettingsUpdate();
  useSyncInit();
  const { data: ratings } = useRatings();
  const { data: dayEntries } = useDayEntries();
  useDailyReminder(settings, dayEntries);
  useAutoDayRating();
  useLessonReminders();
  useEventReminders();
  useGymNudges(ratings);
  useFocusScheduler();
  useGymStringsSync();

  // Track unique app usage â€” 1 event per person per session
  useEffect(() => {
    if (user && !user.isGuest) {
      base44.analytics.track({ eventName: 'app_session_start' });
    }
  }, [user]);

  // Ultima apertura reale dell'app (serve al pannello admin): all'avvio e ogni volta che
  // l'app torna in primo piano, con un limite di una scrittura ogni 15 minuti.
  useEffect(() => {
    if (!user || user.isGuest || !user.id) return undefined;
    pingActivity(user.id);
    const onVisible = () => { if (document.visibilityState === 'visible') pingActivity(user.id); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [user]);

  // Prompt one-time upsell right after a promo trial (e.g. NEWICEPROMO!) expires.
  useEffect(() => {
    const promoUntil = settings?.promo_until;
    if (!promoUntil) return;
    if (new Date(promoUntil).getTime() >= Date.now()) return;
    const ackKey = 'promo_expired_ack_' + promoUntil;
    if (localStorage.getItem(ackKey)) return;
    localStorage.setItem(ackKey, '1');
    setPromoExpired(true);
  }, [settings?.promo_until]);

  // Messaggio "PROVA PREMIUM GRATUITA" mostrato una sola volta, prima di
  // qualunque tutorial di pagina (vedi TutorialDialog.jsx, che aspetta il
  // flag 'trial_welcome_seen' prima di aprirsi).
  useEffect(() => {
    if (!settings?.trial_start) return;
    if (localStorage.getItem('trial_welcome_seen')) return;
    setTrialWelcome(true);
  }, [settings?.trial_start]);

  const closeTrialWelcome = () => {
    try {
      localStorage.setItem('trial_welcome_seen', '1');
      window.dispatchEvent(new Event('trial-welcome-dismissed'));
    } catch (e) { /* ignore */ }
    setTrialWelcome(false);
  };
  // Nota: TutorialDialog.jsx interroga direttamente settings?.trial_start +
  // il flag 'trial_welcome_seen' per decidere se aspettare â€” nessun altro
  // stato da coordinare qui oltre a questi due.

  // Prompt one-time a fine prova gratuita di 7 giorni, con sconto 40%.
  useEffect(() => {
    if (!sub.trialExpired || sub.isPremium) return;
    const ackKey = 'trial_expired_ack_' + settings?.trial_start;
    if (localStorage.getItem(ackKey)) return;
    localStorage.setItem(ackKey, '1');
    setTrialExpiredModal(true);
  }, [sub.trialExpired, sub.isPremium, settings?.trial_start]);

  // Process referral code from localStorage after auth
  useEffect(() => {
    if (!settings || !user || user.isGuest || referralProcessed.current) return;
    const refCode = localStorage.getItem('focused_ref_code');
    if (!refCode) return;
    referralProcessed.current = true;
    base44.functions.invoke('process-referral', {
      referral_code: refCode,
      invitee_id: user.id,
      invitee_email: user.email,
    })
      .then(() => localStorage.removeItem('focused_ref_code'))
      .catch((e) => console.error('Referral processing error:', e));
  }, [settings, user]);

  useEffect(() => {
    if (statsLoading || !settings?.onboarded || planWelcome) return;
    if (!sub.canUseLifeStats) {
      statsDismissed.current = false;
      return;
    }
    if (statsDismissed.current) return;
    if (!lifeStats || lifeStats.length === 0) {
      setStatsFlow('baseline');
      return;
    }
    const sorted = [...lifeStats].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const latest = sorted[sorted.length - 1];
    const days = differenceInCalendarDays(new Date(), new Date(latest.date + 'T00:00:00'));
    if (days >= 7) setStatsFlow('review');
  }, [statsLoading, lifeStats, settings?.onboarded, sub?.canUseLifeStats, planWelcome]);

  const statsBaseline =
    lifeStats && lifeStats.length
      ? lifeStats.find((s) => s.is_baseline) ||
        [...lifeStats].sort((a, b) => (a.created_date || '').localeCompare(b.created_date || ''))[0]
      : null;
  const outletMap = useRef({});
  outletMap.current[location.pathname] = outlet;

  const personalIdx = PERSONAL_PAGES.findIndex((p) => p.to === location.pathname);
  const swipeEnabled = personalIdx >= 0 && sub.canUseProfiles;
  const swipeStart = useRef(null);
  const onSwipeStart = (e) => {
    if (!swipeEnabled || e.touches.length !== 1 || startsInsideHorizontalScroll(e.target)) { swipeStart.current = null; return; }
    swipeStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  };
  const onSwipeEnd = (e) => {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || !swipeEnabled) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6 || Date.now() - start.t > 800) return;
    const next = PERSONAL_PAGES[personalIdx + (dx < 0 ? 1 : -1)];
    if (!next) return;
    if (settings?.id) optimisticSettingsUpdate(settings.id, { profile_type: next.id });
    navigate(next.to);
  };

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="w-8 h-8 border-2 border-muted border-t-foreground rounded-full animate-spin" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 px-6">
        <p className="text-sm text-muted-foreground text-center">Errore caricamento dati.</p>
        <button
          onClick={() => refetch()}
          className="rounded-xl bg-foreground px-5 py-2.5 text-sm font-semibold text-background"
        >
          Riprova
        </button>
      </div>
    );
  }

  if (!settings || !settings.onboarded) {
    return <OnboardingReminder />;
  }

  // Eta' minima (14): chi ha gia' una data valida resta com'e'; chi non ce l'ha (o ne ha una non credibile)
  // la inserisce una volta (solo gli account, non gli ospiti); chi e' sotto soglia non entra.
  if (ageBlocked) return <AgeBlockedScreen />;
  // Gli ospiti non devono dare la data: serve solo a chi ha un account.
  if (!welcomeNeeded && !firstRun && !ageGiven && !user?.isGuest) {
    const gate = ageGateStatus(settings.birth_date);
    if (gate === 'blocked' || (gate === 'ask' && isAgeBlocked())) return <AgeBlockedScreen />;
    if (gate === 'ask') {
      return (
        <AgeVerificationModal
          onBlocked={() => setAgeBlocked(true)}
          onSave={(birthDate) => optimisticSettingsUpdate(settings.id, { birth_date: birthDate })}
        />
      );
    }
  }

  return (
    <div className="min-h-screen bg-background md:pl-64">
      <Sidebar />
      <div
        className="fixed inset-0 pointer-events-none z-0"
        style={{ background: PROFILE_GRADIENTS[settings?.profile_type || 'base'] }}
      />
      <main
        className="relative z-10 mx-auto max-w-lg md:max-w-4xl min-h-screen overflow-x-hidden pb-36 md:pb-10 md:px-8"
        onTouchStart={onSwipeStart}
        onTouchEnd={onSwipeEnd}
      >
        {swipeEnabled && (
          <div data-tour="mode-dots" className="pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top)+8px)] z-20 flex -translate-x-1/2 items-center gap-2 md:hidden">
            {PERSONAL_PAGES.map((p, i) => (
              <p.icon key={p.id} size={i === personalIdx ? 15 : 12} strokeWidth={i === personalIdx ? 2.25 : 1.75} className={i === personalIdx ? 'text-foreground' : 'text-muted-foreground/50'} />
            ))}
          </div>
        )}
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          {outletMap.current[location.pathname]}
        </motion.div>
      </main>
      <BottomNav />
      <button
        onPointerDown={(e) => {
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          heldRef.current = false;
          clearTimeout(holdTimerRef.current);
          holdTimerRef.current = setTimeout(() => {
            heldRef.current = true;
            setFocusyOpen(true);
            setHoldToTalk(true);
            try { navigator.vibrate?.(30); } catch { /* ignore */ }
          }, 350);
        }}
        onPointerUp={() => { clearTimeout(holdTimerRef.current); setHoldToTalk(false); }}
        onPointerCancel={() => { clearTimeout(holdTimerRef.current); setHoldToTalk(false); }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => { if (heldRef.current) { heldRef.current = false; return; } setFocusyOpen(true); }}
        aria-label="Focusy"
        data-tour="focusy"
        style={{ touchAction: 'none', WebkitTouchCallout: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
        className={`fixed right-4 bottom-[calc(var(--bottom-nav-h,4.5rem)+0.75rem)] z-40 flex h-10 w-10 items-center justify-center rounded-xl bg-white text-black shadow-lg transition-transform md:hidden ${holdToTalk ? 'scale-125 animate-pulse' : 'active:scale-95'}`}
      >
        <Sparkles size={18} />
      </button>
      <FocusyAssistant hideTrigger open={focusyOpen} onOpenChange={setFocusyOpen} holdToTalk={holdToTalk} />
      <PromotionModal promotion={promotion} onDismiss={dismissPromotion} />
      {statsFlow === 'baseline' && (
        <StatsSetupModal onClose={() => { statsDismissed.current = true; setStatsFlow(null); }} />
      )}
      {statsFlow === 'review' && (
        <WeeklyReviewModal baseline={statsBaseline} onClose={() => { statsDismissed.current = true; setStatsFlow(null); }} />
      )}
      <ActiveFocusHost />
      <MilestoneChecker />
      {/* Non sopra al primo avvio, al benvenuto o al benvenuto Premium: compare quando finiscono. */}
      <MorningCheckIn enabled={!firstRun && !welcomeNeeded && !planWelcome} />
      <SensedActivityPrompt />
      <FullScreenAd enabled={!sub.adsRemoved && !firstRun && !rateOpen && !planWelcome} />
      <RatePrompt enabled={!firstRun && !welcomeNeeded && !planWelcome && !trialWelcome && !trialExpiredModal && !promoExpired} onOpenChange={setRateOpen} />
      <PromoExpiredModal open={promoExpired} onClose={() => setPromoExpired(false)} />
      <TrialWelcomeModal open={trialWelcome && !firstRun} onClose={closeTrialWelcome} />
      <TrialExpiredModal open={trialExpiredModal} onClose={() => setTrialExpiredModal(false)} />
      {firstRun && <FirstRunFlow replay={replayFirstRun} onDone={() => { setFirstRun(false); setReplayFirstRun(false); }} />}
      {planWelcome && !firstRun && !welcomeNeeded && (
        <PlanWelcomeFlow tier={planWelcome} onDone={() => setPlanWelcome(null)} />
      )}
      {welcomeNeeded && !firstRun && settings && (
        <WelcomeIntro
          existing
          initial={{ name: (user?.full_name || '').trim().split(' ')[0], dream: settings?.dream || '', birthDate: settings?.birth_date || '', reminderTime: settings?.reminder_time || '21:00' }}
          onBlocked={() => setAgeBlocked(true)}
          onDone={finishWelcome}
        />
      )}
    </div>
  );
}