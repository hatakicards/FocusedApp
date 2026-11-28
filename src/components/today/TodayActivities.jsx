import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Plus, Star, Lock, Flame } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useActivities, useRatings, useSubscription, useOptimisticRating } from '@/lib/useAppData';
import { useT } from '@/lib/i18n';
import { computeStreak, todayISO } from '@/lib/productivity';
import { useAutoActivities, AUTO_ACTIVITIES } from '@/lib/autoActivities';
import { useActivityLimit } from '@/lib/activityLimit';
import PremiumModal from '@/components/PremiumModal';
import FreeLimitNotice from '@/components/today/FreeLimitNotice';
import ActivityIcon from '@/components/ActivityIcon';
import ActivityForm from '@/components/ActivityForm';
import FallbackImg from '@/components/FallbackImg';
import { fireImage } from '@/lib/v16Images';
import { RATING_COLORS } from '@/lib/constants';

// Le attivita' dell'utente dentro Today: caselle quadrate, tre per riga, con il simbolo al
// centro, il nome sotto e il voto di oggi (1-5) in basso con un solo tocco.
// Tocco sul simbolo o sul nome per il dettaglio; la serie e' in basso a destra.
// "Eating well" e "Sleeping well" (Premium) stanno in cima, ognuna su una riga intera: leggono
// il voto da BodyFuel/Athlete e non si votano a mano.

// Fuoco piccolo con il numero della serie (immagine 3D della 1.6, fallback all'icona).
function MiniStreak({ streak }) {
  if (!streak || streak <= 0) return <span />;
  return (
    <span className="flex items-center gap-0.5 text-[11px] font-bold tabular-nums text-orange-300">
      <FallbackImg
        src={fireImage(true)}
        className="h-4 w-4 object-contain"
        fallback={<Flame size={12} strokeWidth={2.5} className="fill-orange-300/40" />}
      />
      {streak}
    </span>
  );
}

// Voto di oggi: il pulsante sta nella casella, la barra 1-5 si apre sopra la casella ma larga
// quanto serve (la casella da sola e' troppo stretta per cinque pulsanti comodi).
const BAR_W = 232;
function VoteButton({ value, onChange }) {
  const ref = useRef(null);
  const [rect, setRect] = useState(null);
  const open = () => setRect(ref.current?.closest('[data-tile]')?.getBoundingClientRect() || ref.current?.getBoundingClientRect() || null);
  const close = () => setRect(null);
  const left = rect ? Math.max(8, Math.min(window.innerWidth - BAR_W - 8, rect.left + rect.width / 2 - BAR_W / 2)) : 0;
  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={open}
        className={`flex h-7 min-w-7 items-center justify-center rounded-full text-[11px] font-bold transition-transform active:scale-90 ${value ? 'text-white' : 'border border-border text-muted-foreground'}`}
        style={value ? { backgroundColor: RATING_COLORS[value] } : undefined}
      >
        {value || <Star size={12} />}
      </button>
      {createPortal(
        <AnimatePresence>
          {rect && (
            <motion.div
              key="vote-bar"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="fixed inset-0 z-[90]"
              onClick={close}
            >
              <motion.div
                initial={{ y: 8, scale: 0.96 }}
                animate={{ y: 0, scale: 1 }}
                exit={{ y: 8, scale: 0.96 }}
                transition={{ duration: 0.16 }}
                onClick={(e) => e.stopPropagation()}
                className="fixed flex h-12 items-center justify-between rounded-2xl border border-white/15 bg-neutral-900 px-2.5 shadow-2xl shadow-black/70"
                style={{ width: BAR_W, left, top: Math.max(8, rect.bottom - 56) }}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => { onChange(n); close(); }}
                    className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold active:scale-90 ${value === n ? 'text-white' : 'bg-foreground/10 text-muted-foreground'}`}
                    style={value === n ? { backgroundColor: RATING_COLORS[n] } : undefined}
                  >
                    {n}
                  </button>
                ))}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

// Casella quadrata: simbolo e nome; sotto, a sinistra il voto di oggi (tocco per sceglierlo)
// e a destra la serie.
function Tile({ icon, name, streak, onOpen, left }) {
  return (
    <div data-tile className="titanium-tile relative col-span-2 flex aspect-square min-w-0 flex-col rounded-2xl border border-border/70 p-2">
      <button onClick={onOpen} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 text-center">
        <ActivityIcon name={icon} size={30} className="text-foreground" />
        <span className="w-full truncate px-0.5 text-xs font-semibold">{name}</span>
      </button>
      <div className="flex h-7 items-center justify-between">
        {left}
        <MiniStreak streak={streak} />
      </div>
    </div>
  );
}

// Casella con il lucchetto (piano gratuito): sfumata, con "Sblocca con ..." al posto del voto.
// Un tocco apre i piani.
function LockedTile({ icon, name, label, onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="titanium-tile relative col-span-2 flex aspect-square min-w-0 flex-col rounded-2xl border border-border/70 p-2 text-left active:scale-[0.98]"
      aria-label={`${name}. ${label}`}
    >
      <span className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 text-center opacity-35">
        <ActivityIcon name={icon} size={30} className="text-foreground" />
        <span className="w-full truncate px-0.5 text-xs font-semibold">{name}</span>
      </span>
      <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-foreground/10">
        <Lock size={11} />
      </span>
      <span className="flex min-h-7 items-center justify-center rounded-full bg-foreground/10 px-1.5 py-1 text-center text-[10px] font-semibold leading-tight">
        {label}
      </span>
    </button>
  );
}

// Eating well / Sleeping well: due per riga (meta' riga ciascuno, un po' piu' larghi delle
// caselle) e alti esattamente quanto una casella: (larghezza della griglia - 2 spazi) / 3,
// calcolata con le unita' del contenitore (cqw).
function WideTile({ icon, name, sub, onOpen, right, locked = false }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="titanium-tile relative col-span-3 flex min-w-0 flex-col rounded-2xl border border-border/70 p-2 text-left active:scale-[0.99]"
      style={{ height: 'calc((100cqw - 1.25rem) / 3)' }}
      aria-label={name}
    >
      <span className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 text-center">
        <ActivityIcon name={icon} size={30} className={`shrink-0 text-foreground ${locked ? 'opacity-35' : ''}`} />
        <span className={`w-full truncate px-1 text-xs font-semibold ${locked ? 'opacity-35' : ''}`}>{name}</span>
        {sub && <span className="w-full truncate px-1 text-[10px] font-medium text-muted-foreground">{sub}</span>}
      </span>
      {locked ? (
        <span className="absolute right-2 top-2">{right}</span>
      ) : (
        <span className="flex shrink-0 items-center justify-between gap-2">{right}</span>
      )}
    </button>
  );
}

export default function TodayActivities() {
  const navigate = useNavigate();
  const t = useT();
  const { data: activities } = useActivities();
  const { data: ratings } = useRatings();
  const sub = useSubscription();
  const optimisticRate = useOptimisticRating();
  const [formOpen, setFormOpen] = useState(false);
  const [premiumOpen, setPremiumOpen] = useState(false);
  const today = todayISO();
  const auto = useAutoActivities(sub.canUseProfiles, today);
  const limit = useActivityLimit();
  const unlockLabel = t('fl_unlock_premium');

  const list = (activities || [])
    .filter((a) => !a.archived && !a.is_gym && !a.preset_type)
    .sort((a, b) => (a.category || '').localeCompare(b.category || ''));

  return (
    <section>
      <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{t('today_attivita')}</h2>

      <div className="grid grid-cols-6 gap-2.5" style={{ containerType: 'inline-size' }}>
        {!sub.canUseProfiles && AUTO_ACTIVITIES.map((a) => (
          <WideTile
            key={a.id}
            icon={a.icon}
            name={t(a.nameKey)}
            locked
            sub={unlockLabel}
            onOpen={() => setPremiumOpen(true)}
            right={<span className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground/10"><Lock size={13} /></span>}
          />
        ))}

        {auto.map((a) => (
          <WideTile
            key={a.id}
            icon={a.icon}
            name={t(a.nameKey)}
            onOpen={() => navigate(`/abitudine/${a.id.replace('auto-', '')}`)}
            right={(
              <>
                {a.todayRating == null ? (
                  <span className="flex h-7 min-w-7 items-center justify-center rounded-full border border-dashed border-border text-xs text-muted-foreground">-</span>
                ) : (
                  <span className="flex h-7 min-w-7 items-center justify-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: RATING_COLORS[a.todayRating] }}>{a.todayRating}</span>
                )}
                <MiniStreak streak={a.streak} />
              </>
            )}
          />
        ))}

        {list.map((activity) => {
          const aRatings = (ratings || []).filter((r) => r.activity_id === activity.id);
          const streak = computeStreak(aRatings);
          const todayRating = aRatings.find((r) => r.date === today)?.rating;
          if (limit.isLocked(activity.id)) {
            return (
              <LockedTile key={activity.id} icon={activity.emoji} name={activity.name} label={t('fl_unlock_pro')} onOpen={() => setPremiumOpen(true)} />
            );
          }
          return (
            <Tile
              key={activity.id}
              icon={activity.emoji}
              name={activity.name}
              streak={streak}
              onOpen={() => navigate(`/attivita/${activity.id}`)}
              left={<VoteButton value={todayRating} onChange={(v) => optimisticRate(activity.id, today, v)} />}
            />
          );
        })}

        <button
          onClick={() => (limit.canAdd ? setFormOpen(true) : setPremiumOpen(true))}
          className="col-span-2 flex aspect-square min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border px-1.5 text-muted-foreground active:scale-[0.98]"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border">
            {limit.canAdd ? <Plus size={18} /> : <Lock size={16} />}
          </span>
          <span className="text-center text-[11px] font-semibold leading-tight">{limit.canAdd ? t('nuova') : t('fl_limit_tile')}</span>
          {!limit.canAdd && <span className="text-center text-[9px] leading-tight">{t('fl_limit_hint')}</span>}
        </button>
      </div>

      {list.length === 0 && auto.length === 0 && (
        <p className="mt-3 text-center text-xs text-muted-foreground">{t('at_nessuna')}</p>
      )}

      <ActivityForm open={formOpen} onClose={() => setFormOpen(false)} activity={null} />
      <PremiumModal open={premiumOpen} onClose={() => setPremiumOpen(false)} />
      <FreeLimitNotice />
    </section>
  );
}
