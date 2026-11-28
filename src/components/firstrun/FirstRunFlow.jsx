import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, CircleHelp, ListChecks, Loader2, Repeat, Target } from 'lucide-react';
import { Image } from '@/components/ui/image';
import { LOGO_URL } from '@/lib/constants';
import { getDB } from '@/lib/guestDB';
import { useAuth } from '@/lib/AuthContext';
import { useT } from '@/lib/i18n';
import { useUserSettings } from '@/lib/useAppData';
import { askPermission, isNativeApp, permissionState } from '@/lib/permissions';
import { TUTORIALS } from '@/lib/tutorials';
import SpotlightTour from './SpotlightTour';

export const FIRST_RUN_KEY = 'first_run_pending';

const todayStr = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const SUGGESTIONS = [
  { key: 'fr_s_train', category: 'fitness' },
  { key: 'fr_s_study', category: 'apprendimento' },
  { key: 'fr_s_read', category: 'apprendimento' },
  { key: 'fr_s_med', category: 'mente' },
];

// I quattro passi in cui si crea qualcosa: la barretta in alto conta questi.
const BUILD = ['activity', 'goal', 'habit', 'task'];

const shell = 'pointer-events-auto fixed inset-0 z-[90] flex flex-col bg-black text-white';
const primary = 'w-full rounded-2xl bg-white py-3.5 text-sm font-semibold text-black transition-transform active:scale-[0.98] disabled:opacity-40';
const chip = (on) => `rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${on ? 'bg-white text-black' : 'border border-white/20 text-white/70'}`;
const input = 'w-full rounded-xl border border-white/20 bg-white/5 px-4 py-3 text-sm outline-none placeholder:text-white/30 focus:border-white/50';

function Card({ icon: Icon, title, text, children }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
      transition={{ duration: 0.3 }}
      className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6"
    >
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10">
        <Icon size={30} strokeWidth={1.6} />
      </div>
      <h2 className="mb-2 text-2xl font-bold tracking-tight">{title}</h2>
      <p className="mb-6 text-sm leading-relaxed text-white/60">{text}</p>
      {children}
    </motion.div>
  );
}

// Primo avvio dopo il login (1.6, 24/11/2026, ordine deciso dal founder):
// 1. prima attivita' (cosa sono le attivita' e il voto da 1 a 5), 2. obiettivo, 3. piccola abitudine,
// 4. cosa da fare, 5. "Benvenuto su Focused: se ti serve qualcosa premi il ? in alto", 6. notifiche
// (solo nell'app, con un solo "Continua" che apre la richiesta di iOS: Apple 5.1.1(iv)).
// Obiettivo, abitudine e cosa da fare si possono saltare. Le spiegazioni delle pagine non si aprono
// piu' da sole: si aprono dal "?".
export default function FirstRunFlow({ onDone, replay = false }) {
  const t = useT();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { data: settings } = useUserSettings();
  const [stage, setStage] = useState(replay ? 'tour' : 'activity');
  const [busy, setBusy] = useState(false);
  const [askNotif, setAskNotif] = useState(false);

  const [actName, setActName] = useState('');
  const [actCategory, setActCategory] = useState('custom');
  const [activity, setActivity] = useState(null);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalFrame, setGoalFrame] = useState('weekly');
  const [habitName, setHabitName] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDay, setTaskDay] = useState(0);
  const [taskTime, setTaskTime] = useState('18:00');
  const [reminderTime, setReminderTime] = useState('21:00');

  // Gli ospiti si chiamano "Guest": meglio nessun nome che quello.
  const name = user?.isGuest ? '' : (user?.full_name || '').trim().split(' ')[0];
  const actLabel = activity?.name || actName.trim();

  useEffect(() => {
    if (settings?.reminder_time) setReminderTime(settings.reminder_time);
  }, [settings?.reminder_time]);

  // Le notifiche si chiedono solo nell'app e solo se non sono gia' decise.
  useEffect(() => {
    if (replay || !isNativeApp()) return;
    permissionState('notifications').then((st) => setAskNotif(st !== 'granted' && st !== 'denied')).catch(() => {});
  }, [replay]);

  const finish = () => {
    try {
      localStorage.removeItem(FIRST_RUN_KEY);
      // Le spiegazioni delle pagine restano sul "?", non si aprono piu' da sole sopra l'app appena vista.
      if (!replay) Object.keys(TUTORIALS).forEach((id) => localStorage.setItem(`tutorial_seen_${id}`, '1'));
    } catch { /* ignore */ }
    onDone?.();
  };

  const run = async (fn, next) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { console.error(e); }
    setBusy(false);
    setStage(next);
  };

  const createActivity = () => run(async () => {
    const a = await getDB().Activity.create({ name: actName.trim(), category: actCategory, emoji: 'star' });
    setActivity(a);
    qc.invalidateQueries({ queryKey: ['activities'] });
  }, 'goal');

  const createGoal = () => run(async () => {
    if (!activity?.id) return;
    await getDB().Goal.create({ activity_id: activity.id, title: goalTitle.trim(), timeframe: goalFrame, difficulty: 'easy' });
    qc.invalidateQueries({ queryKey: ['goals'] });
  }, 'habit');

  const createHabit = () => run(async () => {
    if (!activity?.id) return;
    await getDB().SmallHabit.create({ activity_id: activity.id, name: habitName.trim().slice(0, 120), times: [], repeat_days: null });
    qc.invalidateQueries({ queryKey: ['smallHabits'] });
  }, 'task');

  const createTask = () => run(async () => {
    await getDB().TaskItem.create({
      title: taskTitle.trim(), type: 'todo', due_date: todayStr(taskDay), due_time: taskTime || undefined, status: 'active',
      ...(activity?.id ? { linked_activity_id: activity.id } : {}),
    });
    qc.invalidateQueries({ queryKey: ['tasks'] });
  }, 'welcome');

  const afterWelcome = () => (askNotif ? setStage('notif') : finish());

  const enableNotifications = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const st = await askPermission('notifications');
      if (settings?.id) {
        await getDB().UserSettings.update(settings.id, { reminder_time: reminderTime, reminder_enabled: st === 'granted' || !!settings.reminder_enabled });
        qc.invalidateQueries({ queryKey: ['userSettings'] });
      }
    } catch (e) { console.error(e); }
    setBusy(false);
    finish();
  };

  const skip = (next) => (
    <button onClick={() => setStage(next)} disabled={busy} className="mt-3 w-full py-2 text-xs text-white/40">{t('fr_skip')}</button>
  );
  const saveBtn = (onClick, disabled) => (
    <button onClick={onClick} disabled={disabled || busy} className={primary}>
      {busy ? <Loader2 size={16} className="mx-auto animate-spin" /> : t('fr_continue')}
    </button>
  );

  let body = null;
  if (stage === 'tour') {
    body = <SpotlightTour key="tour" onDone={() => setStage('activity')} />;
  } else if (stage === 'activity') {
    body = (
      <Card key={stage} icon={ListChecks} title={t('fr_act_t')} text={t('fr2_act_d')}>
        <div className="mb-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s.key} onClick={() => { setActName(t(s.key)); setActCategory(s.category); }} className={chip(actName === t(s.key))}>
              {t(s.key)}
            </button>
          ))}
        </div>
        <input value={actName} onChange={(e) => { setActName(e.target.value); setActCategory('custom'); }} placeholder={t('fr_act_ph')} className={`${input} mb-4`} />
        {saveBtn(createActivity, !actName.trim())}
      </Card>
    );
  } else if (stage === 'goal') {
    body = (
      <Card key={stage} icon={Target} title={t('fr2_goal_t')} text={t('fr2_goal_d').replace('{act}', actLabel)}>
        <input value={goalTitle} onChange={(e) => setGoalTitle(e.target.value)} placeholder={t('fr2_goal_ph')} className={`${input} mb-3`} />
        <div className="mb-4 flex gap-2">
          <button onClick={() => setGoalFrame('daily')} className={chip(goalFrame === 'daily')}>{t('fr_daily')}</button>
          <button onClick={() => setGoalFrame('weekly')} className={chip(goalFrame === 'weekly')}>{t('fr_weekly')}</button>
        </div>
        {saveBtn(createGoal, !goalTitle.trim())}
        {skip('habit')}
      </Card>
    );
  } else if (stage === 'habit') {
    body = (
      <Card key={stage} icon={Repeat} title={t('fr2_habit_t')} text={t('fr2_habit_d').replace('{act}', actLabel)}>
        <input value={habitName} onChange={(e) => setHabitName(e.target.value)} placeholder={t('fr2_habit_ph')} className={`${input} mb-4`} />
        {saveBtn(createHabit, !habitName.trim())}
        {skip('task')}
      </Card>
    );
  } else if (stage === 'task') {
    body = (
      <Card key={stage} icon={Check} title={t('fr2_task_t')} text={t('fr2_task_d')}>
        <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder={t('fr_task_ph')} className={`${input} mb-3`} />
        <div className="mb-4 flex items-center gap-2">
          <button onClick={() => setTaskDay(0)} className={chip(taskDay === 0)}>{t('fr_today')}</button>
          <button onClick={() => setTaskDay(1)} className={chip(taskDay === 1)}>{t('fr_tomorrow')}</button>
          <span className="ml-2 text-xs text-white/50">{t('fr_at')}</span>
          <input type="time" value={taskTime} onChange={(e) => setTaskTime(e.target.value)} className="rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-xs [color-scheme:dark]" />
        </div>
        {saveBtn(createTask, !taskTitle.trim())}
        {skip('welcome')}
      </Card>
    );
  } else if (stage === 'welcome') {
    body = (
      <motion.div
        key="welcome"
        initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
        transition={{ duration: 0.35 }}
        className="mx-auto flex w-full max-w-sm flex-1 flex-col px-6 pb-10"
      >
        <div className="flex flex-1 flex-col items-center justify-center text-center">
          <motion.div
            initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 140, damping: 14 }}
            className="mb-8 h-24 w-24"
          >
            <Image src={LOGO_URL} alt="" fittingType="fit" className="h-full w-full object-contain" />
          </motion.div>
          <h2 className="text-3xl font-bold tracking-tight">
            {name ? t('fr2_welcome_t_name').replace('{name}', name) : t('fr2_welcome_t')}
          </h2>
          <div className="mt-8 flex items-center gap-3 rounded-2xl border border-white/15 bg-white/5 p-4 text-left">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/30">
              <CircleHelp size={20} strokeWidth={1.7} />
            </span>
            <p className="text-sm leading-snug text-white/70">{t('fr2_welcome_d')}</p>
          </div>
        </div>
        <button onClick={afterWelcome} className={primary}>{t(askNotif ? 'fr_continue' : 'fr2_start')}</button>
      </motion.div>
    );
  } else if (stage === 'notif') {
    body = (
      <Card key={stage} icon={Bell} title={t('fr2_notif_t')} text={t('fr2_notif_d')}>
        {/* Come apparira' la notifica sul telefono */}
        <div className="mb-4 flex items-start gap-3 rounded-[22px] border border-white/10 bg-white/[0.12] p-3.5">
          <span className="h-9 w-9 shrink-0 overflow-hidden rounded-[9px] bg-black">
            <Image src={LOGO_URL} alt="" fittingType="fit" className="h-full w-full object-contain" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate text-[13px] font-semibold">{name ? t('notif_evening_title').replace('{name}', name) : t('notif_evening_title_anon')}</span>
              <span className="shrink-0 text-[11px] text-white/45">{reminderTime}</span>
            </span>
            <span className="mt-0.5 block text-[13px] leading-snug text-white/80">{t('notif_evening_body')}</span>
          </span>
        </div>
        <label className="mb-6 flex items-center justify-between rounded-2xl border border-white/15 bg-white/5 px-4 py-3">
          <span className="text-sm font-semibold">{t('wl_nt_time')}</span>
          <input type="time" value={reminderTime} onChange={(e) => e.target.value && setReminderTime(e.target.value)} className="bg-transparent text-base font-semibold outline-none [color-scheme:dark]" />
        </label>
        {/* Apple 5.1.1(iv): un solo "Continua" che porta sempre alla richiesta di iOS; qualunque risposta chiude. */}
        <button onClick={enableNotifications} disabled={busy} className={primary}>
          {busy ? <Loader2 size={16} className="mx-auto animate-spin" /> : t('fr_continue')}
        </button>
      </Card>
    );
  }

  // Durante il giro l'app sotto deve restare visibile: niente fondo nero.
  if (stage === 'tour') return createPortal(<div className="pointer-events-auto fixed inset-0 z-[90]">{body}</div>, document.body);

  const buildIdx = BUILD.indexOf(stage);
  return createPortal(
    <div className={shell}>
      {buildIdx >= 0 && (
        <div className="mx-auto flex w-full max-w-sm gap-1.5 px-6 pt-[calc(env(safe-area-inset-top)+1rem)]">
          {BUILD.map((s, i) => (
            <span key={s} className={`h-1 flex-1 rounded-full transition-colors ${i <= buildIdx ? 'bg-white' : 'bg-white/20'}`} />
          ))}
        </div>
      )}
      <AnimatePresence mode="wait">{body}</AnimatePresence>
    </div>,
    document.body
  );
}
