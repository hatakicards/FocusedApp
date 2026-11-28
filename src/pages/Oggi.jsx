import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gift, Lightbulb, Megaphone, Settings, ChevronRight, Flame } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import { isRevenueCatAvailable } from '@/lib/revenueCat';
import { useUserSettings, useSubscription, useInvalidateAll } from '@/lib/useAppData';
import { getDB } from '@/lib/guestDB';
import { useT, useI18n } from '@/lib/i18n';
import ProfileSelector from '@/components/ProfileSelector';
import PremiumModal from '@/components/PremiumModal';
import FocusyAssistant from '@/components/FocusyAssistant';
import PullToRefresh from '@/components/PullToRefresh';
import TutorialDialog from '@/components/TutorialDialog';
import HelpButton from '@/components/HelpButton';
import FallbackImg from '@/components/FallbackImg';
import ReminderNudge from '@/components/today/ReminderNudge';
import TodayActivities from '@/components/today/TodayActivities';
import TodayGoals from '@/components/today/TodayGoals';
import TodayHabits from '@/components/today/TodayHabits';
import GreatDayCelebration from '@/components/GreatDayCelebration';
import { useAuth } from '@/lib/AuthContext';
import { useAppStreak } from '@/lib/appStreak';
import { useOverall } from '@/lib/overall';
import { useTodayAverage, averageColor } from '@/lib/todayAverage';
import { HERO_IMAGE, HERO_FALLBACK, fireImage } from '@/lib/v16Images';

// Riquadro di vetro scuro sopra il cielo dell'hero.
// Con "tint" (colore esadecimale) tutto il riquadro si colora, sempre semitrasparente.
function HeroGlass({ as = 'div', onClick, ariaLabel, tint, children }) {
  const Tag = as;
  return (
    <Tag
      onClick={onClick}
      aria-label={ariaLabel}
      style={tint ? { backgroundColor: `${tint}8C`, borderColor: `${tint}CC` } : undefined}
      className={`pointer-events-auto flex w-[40%] max-w-[240px] flex-col items-start rounded-2xl border border-white/20 bg-black/35 px-3.5 py-3 text-left text-white shadow-lg shadow-black/20 backdrop-blur-md transition-colors ${onClick ? 'transition-transform active:scale-[0.97]' : ''}`}
    >
      {children}
    </Tag>
  );
}

// Serie di giorni di fila (fa qualcosa di concreto ogni giorno). Fuoco 2D fermo, spento a 0.
function HeroStreakBox() {
  const t = useT();
  const { streak } = useAppStreak();
  const on = streak > 0;
  return (
    <HeroGlass>
      <span className="flex items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center">
          <FallbackImg
            src={fireImage(on)}
            className="h-9 w-9 object-contain"
            fallback={<Flame size={26} strokeWidth={2} className={on ? 'fill-orange-400/40 text-orange-400' : 'text-white/45'} />}
          />
        </span>
        <span className="text-3xl font-bold leading-none tabular-nums">{streak}</span>
      </span>
      <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-white/70">
        {streak === 1 ? t('today_streak_day1') : t('today_streak_days')}
      </span>
    </HeroGlass>
  );
}

const CELEBRATED_PREFIX = 'great_day_celebrated_';

export default function Oggi() {
  const isMobile = useIsMobile();
  const t = useT();
  const { locale } = useI18n();
  const navigate = useNavigate();
  const invalidate = useInvalidateAll();
  const { data: settings } = useUserSettings();
  const sub = useSubscription();
  const { user } = useAuth();
  const firstName = (user?.full_name || '').trim().split(' ')[0];
  const [celebrate, setCelebrate] = useState(0);
  const [showPremium, setShowPremium] = useState(false);
  const { overall } = useOverall();
  const { avg, today } = useTodayAverage();
  // Arrotondata a un decimale prima di scegliere il colore, cosi' "3,5" e' sempre verde.
  const avg1 = avg == null ? null : Math.round(avg * 10) / 10;

  // "Ottima giornata": la prima volta che la media di oggi arriva a 4 o piu', non a ogni voto.
  useEffect(() => {
    if (avg == null || avg < 4) return;
    try {
      if (localStorage.getItem(CELEBRATED_PREFIX + today)) return;
      localStorage.setItem(CELEBRATED_PREFIX + today, '1');
    } catch { return; }
    setCelebrate(Math.round(avg));
  }, [avg, today]);

  const handleProfileChange = async (profileType) => {
    if (!settings) return;
    try {
      await getDB().UserSettings.update(settings.id, { profile_type: profileType });
      invalidate();
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <PullToRefresh onRefresh={invalidate}>
    <div className="px-5 pb-8 flex flex-col min-h-screen">
      {/* === Hero: la F 3D a sinistra, a destra sul cielo serie, Overall e media di oggi === */}
      <div className="relative mb-4" style={isMobile ? { width: '100vw', marginLeft: '-20px' } : {}}>
        <div className={`relative w-full ${isMobile ? 'aspect-[3/4]' : 'aspect-[16/9] rounded-3xl overflow-hidden'} pointer-events-none select-none overflow-hidden`}>
          <FallbackImg
            src={HERO_IMAGE}
            fallbackSrc={HERO_FALLBACK}
            className="w-full h-full object-cover object-center"
          />
        </div>
        <div className="absolute inset-0 flex flex-col px-4 pt-10 pb-4">
          <HelpButton pageId="oggi" light className="pointer-events-auto absolute right-4 top-10 z-10" />
          <h1 className="text-xl font-bold tracking-tight text-center text-white leading-tight px-2">
            {firstName ? t('today_hello').replace('{name}', firstName) : t('today_hello_anon')}
          </h1>

          <div className="flex flex-1 flex-col items-end justify-center gap-2.5 pt-6">
            <HeroStreakBox />
            <HeroGlass as="button" onClick={() => navigate('/hero')} ariaLabel={t('hero_open')}>
              <span className="titanium-text text-3xl font-bold leading-none tabular-nums">{overall}</span>
              <span className="mt-1 flex items-center gap-0.5 text-[11px] font-semibold uppercase tracking-wider text-white/70">
                {t('hero_overall')} <ChevronRight size={12} />
              </span>
            </HeroGlass>
            <HeroGlass tint={averageColor(avg1)}>
              <span
                className={`text-3xl font-bold leading-none tabular-nums ${avg1 == null ? 'text-white/45' : 'text-white'}`}
              >
                {avg1 == null ? '-' : avg1.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              </span>
              <span className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-white/85">{t('today_avg_label')}</span>
            </HeroGlass>
          </div>
        </div>
      </div>

      {/* === Attivita' (ex Abitudini), compatte === */}
      <div className="relative z-10 mt-2 mb-6 space-y-4">
        <ReminderNudge />
        <TodayActivities />
        <TodayHabits />
        <TodayGoals />
      </div>

      {/* === Chat con Focusy: sale a coprire la base della statua, niente taglio netto === */}
      {isMobile ? (
        <div className="relative z-10 mb-6" style={{ width: '100vw', marginLeft: '-20px' }}>
          <div className="rounded-t-3xl border border-border bg-card overflow-hidden h-[380px]">
            <FocusyAssistant inline />
          </div>
        </div>
      ) : (
        <div className="mb-6 rounded-2xl border border-border bg-card overflow-hidden h-[420px]">
          <FocusyAssistant inline />
        </div>
      )}

      {/* === Selezione profilo === */}
      <div className="mb-4" data-tour="profile-selector">
        <ProfileSelector
          value={settings?.profile_type || 'base'}
          onChange={handleProfileChange}
          compact
          lockedProfiles={sub.canUseProfiles ? [] : ['atleta', 'studente', 'professionista']}
          onLockedClick={() => setShowPremium(true)}
        />
      </div>
      <PremiumModal open={showPremium} onClose={() => setShowPremium(false)} />

      {/* === Invita amici / Dream / Work with us ===
          "Invita amici" premia con mesi premium gratuiti fuori dall'in-app
          purchase (Guideline 3.1.1): non va mostrato nell'app nativa. */}
      <div className={`grid gap-2.5 mb-3 ${isRevenueCatAvailable() ? 'grid-cols-2' : 'grid-cols-3'}`}>
        {!isRevenueCatAvailable() && (
          <button
            onClick={() => navigate('/invita')}
            className="flex flex-col items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-center hover:bg-emerald-500/10 transition-colors"
          >
            <Gift size={18} className="text-emerald-500" />
            <span className="text-[11px] font-semibold leading-tight">{t('profilo_invita')}</span>
          </button>
        )}
        <button
          onClick={() => navigate('/dream')}
          className="flex flex-col items-center gap-2 rounded-2xl border border-foreground/20 bg-foreground/5 p-3 text-center hover:bg-foreground/10 transition-colors"
        >
          <Lightbulb size={18} className="text-foreground" />
          <span className="text-[11px] font-semibold leading-tight">{t('dream_btn')}</span>
        </button>
        <button
          onClick={() => navigate('/work-with-us')}
          className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-card p-3 text-center hover:bg-accent/30 transition-colors"
        >
          <Megaphone size={18} className="text-foreground" />
          <span className="text-[11px] font-semibold leading-tight">{t('wwu_btn')}</span>
        </button>
      </div>

      {/* === Impostazioni profilo === */}
      <button
        onClick={() => navigate('/profilo')}
        className="flex w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 mb-6 hover:bg-accent/30 transition-colors"
      >
        <div className="w-9 h-9 rounded-full bg-foreground/10 flex items-center justify-center shrink-0">
          <Settings size={16} className="text-foreground" />
        </div>
        <span className="flex-1 text-left text-sm font-semibold">{t('home_impostazioni_profilo')}</span>
        <ChevronRight size={18} className="text-muted-foreground" />
      </button>
    </div>
    <GreatDayCelebration rating={celebrate} onClose={() => setCelebrate(0)} />
    <TutorialDialog pageId="oggi" />
    </PullToRefresh>
  );
}
