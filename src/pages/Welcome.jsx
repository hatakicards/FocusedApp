import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { getDB } from '@/lib/guestDB';
import { safeReturnTo } from '@/lib/authReturnTo';
import WelcomeIntro from '@/components/welcome/WelcomeIntro';
import AgeBlockedScreen from '@/components/AgeBlockedScreen';
import { isAgeBlocked } from '@/lib/ageCheck';
import Step4Auth from '@/components/welcome/Step4Auth';
import { setupToSettings } from '@/lib/welcomeSetup';

const STORAGE_KEY = 'welcome_data';

export default function Welcome() {
  const { isAuthenticated, user, isLoadingAuth, guestLogin } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [data, setData] = useState({
    name: '',
    birthDate: '',
    dream: '',
    reminderTime: '21:00',
    reminderEnabled: true,
    setup: {},
  });
  const dataSaved = useRef(false);
  // Sotto l'eta' minima non si crea nessun account: il blocco resta ricordato in locale per 24 ore.
  const [ageBlocked, setAgeBlocked] = useState(() => isAgeBlocked());

  // On mount / auth change: if returning from auth with saved data, go to step 5
  useEffect(() => {
    if (isLoadingAuth) return;
    if (isAuthenticated) {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setData(parsed);
          setStep(5);
        } catch (e) {
          navigate(safeReturnTo(), { replace: true });
        }
      } else {
        // Authenticated user without welcome data → go to app (or returnTo)
        navigate(safeReturnTo(), { replace: true });
      }
    }
  }, [isAuthenticated, isLoadingAuth, navigate]);

  // Dopo il login: salva i dati del benvenuto e si entra subito nell'app, dove parte il primo avvio
  // (attivita', obiettivo, abitudine, cosa da fare, benvenuto, notifiche).
  // 1.6: niente piu' schermata "prova Premium / piani" qui (il benvenuto era troppo lungo); la prova
  // e i piani restano nel paywall. Salvataggio e "onboarded" in un solo passaggio, uno dopo l'altro:
  // prima erano due scritture in parallelo e a volte nascevano due righe di impostazioni.
  useEffect(() => {
    if (step !== 5 || !isAuthenticated || !user || dataSaved.current) return;
    dataSaved.current = true;
    (async () => {
      try {
        if (data.name && !user.isGuest) {
          await base44.auth.updateMe({ full_name: data.name });
        }
        const existing = await getDB().UserSettings.filter({ created_by_id: user.id }, '-created_date', 10);
        const settingsData = {
          birth_date: data.birthDate || existing[0]?.birth_date || null,
          dream: data.dream,
          reminder_time: data.reminderTime,
          reminder_enabled: data.reminderEnabled,
          onboarded: true,
          // Le risposte alle domande del benvenuto (se ci sono): modalita', palestra, memoria di Focusy.
          ...setupToSettings(data.setup, existing[0] || {}),
        };
        if (existing.length > 0) {
          await getDB().UserSettings.update(existing[0].id, settingsData);
        } else {
          // Nessuna prova automatica: la prova gratuita parte solo se l'utente la sceglie nel paywall.
          await getDB().UserSettings.create(settingsData);
        }
      } catch (e) {
        console.error('Error saving welcome data:', e);
      }
      localStorage.removeItem(STORAGE_KEY);
      try {
        localStorage.setItem('welcome_v2_done', '1');
        localStorage.setItem('first_run_pending', '1');
      } catch { /* ignore */ }
      navigate(safeReturnTo(), { replace: true });
    })();
  }, [step, isAuthenticated, user, data, navigate]);

  const updateData = (partial) => setData((prev) => ({ ...prev, ...partial }));

  // Dal login si torna al benvenuto.
  const handleBack = () => setStep(1);

  const handleAuthRedirect = (extra = {}) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, ...extra }));
    if (Object.keys(extra).length) updateData(extra);
  };

  // Apple Guideline 5.1.1(v): la registrazione deve essere opzionale, non un
  // prerequisito per comprare — salva i dati come prima di un redirect auth
  // reale cosi' l'effect sopra porta a step 5, ma senza nessun redirect.
  const handleGuestContinue = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    guestLogin();
  };

  if (isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="w-8 h-8 border-2 border-muted border-t-foreground rounded-full animate-spin" />
      </div>
    );
  }

  if (ageBlocked && !isAuthenticated) return <AgeBlockedScreen />;

  // If authenticated but not yet on step 5 (shouldn't normally happen), redirect
  if (isAuthenticated && step < 5 && !localStorage.getItem(STORAGE_KEY)) {
    return null;
  }

  // Il benvenuto a schermo intero: logo, nome, lingua, sogno, permessi, domande e giro dell'app.
  if (step === 1) {
    return (
      <WelcomeIntro
        initial={data}
        onBlocked={() => setAgeBlocked(true)}
        onDone={(d) => { updateData(d); setStep(4); }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-background safe-top">
      <div className="flex flex-col items-center px-6 py-8 min-h-screen max-w-md mx-auto">
        {/* Steps */}
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.25 }}
            className="flex-1 w-full"
          >
            {step === 4 && <Step4Auth data={data} onBlocked={() => setAgeBlocked(true)} onAuthRedirect={handleAuthRedirect} onGuest={handleGuestContinue} onBack={handleBack} />}
            {step === 5 && (
              <div className="flex min-h-[60vh] items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-foreground" />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}