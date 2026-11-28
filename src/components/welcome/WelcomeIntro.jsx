import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Info } from 'lucide-react';
import { Image } from '@/components/ui/image';
import { LOGO_URL } from '@/lib/constants';
import { birthDateBounds, isPlausibleBirthDate, meetsMinAge, markAgeBlocked } from '@/lib/ageCheck';
import { useT } from '@/lib/i18n';

// Benvenuto a schermo intero, prima del login (e una volta sola anche per chi e' gia' dentro).
// 1.6 (24/11/2026, richiesta del founder: "troppo lungo e pesante"): solo logo, nome, eta' e sogno,
// una cosa per schermata, poi il login. Permessi, domande e giro dell'app non stanno piu' qui:
// dopo il login il primo avvio (FirstRunFlow) fa creare attivita', obiettivo, abitudine e cosa da fare,
// e solo alla fine chiede le notifiche. Gli altri permessi si chiedono quando servono.
const STAGES = ['splash', 'name', 'age', 'dream'];

const shell = 'fixed inset-0 z-[95] flex flex-col overflow-y-auto bg-black text-white';
const titaniumBtn = 'titanium-bg flex w-full items-center justify-center gap-2 rounded-2xl py-4 text-base font-bold active:scale-[0.98] transition-transform disabled:opacity-30';
const field = 'w-full rounded-2xl border border-white/15 bg-white/5 px-4 py-4 text-base font-medium outline-none focus:border-white/40';

function Page({ children }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -12 }}
      transition={{ duration: 0.3 }}
      className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pb-8 pt-4"
    >
      {children}
    </motion.div>
  );
}

// onDone({ name, birthDate, dream, reminderTime, setup, permsAsked })
// La data di nascita qui e' facoltativa (gli ospiti non la devono dare; e' obbligatoria solo alla creazione
// dell'account, in Step4Auth). Se viene inserita ed e' sotto l'eta' minima non si prosegue, si ricorda il
// blocco e si chiama onBlocked() (nessun dato esce da qui).
export default function WelcomeIntro({ initial = {}, onDone, onBlocked }) {
  const t = useT();
  const [stage, setStage] = useState('splash');
  const [name, setName] = useState(initial.name || '');
  const [birthDate, setBirthDate] = useState(initial.birthDate || '');
  const [showWhy, setShowWhy] = useState(false);
  const [dream, setDream] = useState(initial.dream || '');

  const idx = STAGES.indexOf(stage);
  const goBack = () => setStage(STAGES[Math.max(1, idx - 1)]);

  // Splash: parte da solo dopo qualche secondo, o al tocco.
  useEffect(() => {
    if (stage !== 'splash') return undefined;
    const id = setTimeout(() => setStage('name'), 2600);
    return () => clearTimeout(id);
  }, [stage]);

  const finish = () => onDone({
    name: name.trim(),
    birthDate: isPlausibleBirthDate(birthDate) ? birthDate : '',
    dream: dream.trim(),
    reminderTime: initial.reminderTime || '21:00',
    setup: initial.setup || {},
    // Le notifiche le chiede il primo avvio, come ultimo passo.
    permsAsked: false,
  });

  const continueFromAge = () => {
    if (isPlausibleBirthDate(birthDate) && !meetsMinAge(birthDate)) {
      markAgeBlocked();
      onBlocked?.();
      return;
    }
    setStage('dream');
  };

  let body = null;
  if (stage === 'splash') {
    body = (
      <motion.div
        key="splash"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.8 }}
        onClick={() => setStage('name')}
        className="relative flex flex-1 cursor-pointer flex-col items-center justify-center px-8 text-center"
      >
        <div className="titanium-glow pointer-events-none absolute inset-x-0 top-0 h-2/3" />
        <motion.div
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 1, ease: 'easeOut' }}
          className="relative mb-10 h-28 w-28"
        >
          <Image src={LOGO_URL} alt="Focused" fittingType="fit" className="h-full w-full object-contain" />
        </motion.div>
        <motion.h1
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5, duration: 0.7 }}
          className="relative text-4xl font-bold leading-tight tracking-tight"
        >
          {t('wl_welcome')}
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1, duration: 0.7 }}
          className="titanium-text relative mt-3 text-lg font-medium"
        >
          {t('wl_tagline')}
        </motion.p>
      </motion.div>
    );
  } else if (stage === 'name') {
    body = (
      <Page key="name">
        <div className="flex flex-1 flex-col justify-center">
          <h1 className="mb-8 text-3xl font-bold tracking-tight">{t('wl_name_t')}</h1>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) setStage('age'); }}
            placeholder={t('wl_name_ph')}
            autoFocus
            className={field}
          />
        </div>
        <button onClick={() => setStage('age')} disabled={!name.trim()} className={`${titaniumBtn} mt-8`}>{t('wl_continue')}</button>
      </Page>
    );
  } else if (stage === 'age') {
    body = (
      <Page key="age">
        <div className="flex flex-1 flex-col justify-center">
          <div className="mb-2 flex items-center gap-2">
            <h1 className="text-3xl font-bold tracking-tight">{t('wl_age_t')}</h1>
            <button type="button" onClick={() => setShowWhy((v) => !v)} aria-label={t('wl_birth')} className="text-white/50"><Info size={18} /></button>
          </div>
          <p className="mb-6 text-sm text-white/50">{showWhy ? t('wl_birth_why') : t('wl_age_d')}</p>
          <input
            type="date"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
            min={birthDateBounds().min}
            max={birthDateBounds().max}
            className={`${field} [color-scheme:dark]`}
          />
        </div>
        <button onClick={continueFromAge} className={`${titaniumBtn} mt-8`}>{t('wl_continue')}</button>
      </Page>
    );
  } else if (stage === 'dream') {
    body = (
      <Page key="dream">
        <div className="flex flex-1 flex-col justify-center">
          <h1 className="mb-2 text-3xl font-bold tracking-tight">{t('wl_dream_t')}</h1>
          <p className="mb-6 text-sm text-white/50">{t('wl_dream_d')}</p>
          <textarea
            value={dream}
            onChange={(e) => setDream(e.target.value)}
            placeholder={t('wl_dream_ph')}
            rows={4}
            autoFocus
            className={`${field} resize-none`}
          />
        </div>
        <button onClick={finish} disabled={!dream.trim()} className={`${titaniumBtn} mt-8`}>{t('wl_continue')}</button>
      </Page>
    );
  }

  return (
    <div className={shell}>
      {stage !== 'splash' && (
        <div className="mx-auto flex w-full max-w-md items-center gap-3 px-6 pt-[calc(env(safe-area-inset-top)+1rem)]">
          {stage !== 'name' ? (
            <button onClick={goBack} aria-label={t('wl_back')} className="text-white/60">
              <ArrowLeft size={20} />
            </button>
          ) : <span className="w-5" />}
          <div className="flex flex-1 gap-1">
            {STAGES.slice(1).map((s, i) => (
              <span key={s} className={`h-1 flex-1 rounded-full ${i < idx ? 'titanium-bg' : 'bg-white/15'}`} />
            ))}
          </div>
        </div>
      )}
      <AnimatePresence mode="wait">{body}</AnimatePresence>
    </div>
  );
}
