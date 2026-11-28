import { useEffect, useMemo, useRef } from 'react';
import { useActivities, useRatings, useDayEntries, useSubscription, useOptimisticDayEntry } from '@/lib/useAppData';
import { useAutoActivities } from '@/lib/autoActivities';
import { todayISO } from '@/lib/productivity';

// Media dei voti (1-5) dati oggi alle attivita', piu' i voti automatici di Eating/Sleeping well.
// null se oggi non c'e' ancora nessun voto.
export function useTodayAverage() {
  const { data: activities } = useActivities();
  const { data: ratings } = useRatings();
  const sub = useSubscription();
  const today = todayISO();
  const auto = useAutoActivities(sub.canUseProfiles, today);

  return useMemo(() => {
    // Solo attivita' ancora esistenti e non archiviate (se l'elenco e' gia' caricato).
    const live = activities ? new Set(activities.filter((a) => !a.archived).map((a) => a.id)) : null;
    const values = (ratings || [])
      .filter((r) => r.date === today && r.rating && (!live || live.has(r.activity_id)))
      .map((r) => Number(r.rating));
    auto.forEach((a) => { if (a.todayRating != null) values.push(Number(a.todayRating)); });
    if (!values.length) return { avg: null, count: 0, today };
    return { avg: values.reduce((s, v) => s + v, 0) / values.length, count: values.length, today };
  }, [activities, ratings, auto, today]);
}

// Colore della media per fascia (stessi colori di RATING_COLORS): verde >= 3.5, giallo >= 2.5, rosso sotto.
export function averageColor(avg) {
  if (avg == null) return null;
  if (avg >= 3.5) return '#22C55E';
  if (avg >= 2.5) return '#EAB308';
  return '#EF4444';
}

// Dalla 1.6 il voto della giornata (day_entries.day_rating) non si chiede piu' a mano: e' la
// media arrotondata dei voti di oggi, cosi' statistiche, storico, Focus Score, widget e
// promemoria della sera continuano a leggere lo stesso campo. Montato una volta in AppLayout.
export function useAutoDayRating() {
  const { avg, today } = useTodayAverage();
  const { data: dayEntries } = useDayEntries();
  const optimisticDayEntry = useOptimisticDayEntry();
  const busy = useRef(false);

  useEffect(() => {
    if (avg == null || dayEntries === undefined || busy.current) return;
    const target = Math.min(5, Math.max(1, Math.round(avg)));
    const entry = dayEntries.find((e) => e.date === today);
    if (entry?.day_rating === target) return;
    // Una voce appena creata (id temporaneo) va prima salvata: ricrearla duplicherebbe la giornata.
    if (entry && typeof entry.id === 'string' && entry.id.startsWith('temp-')) return;
    busy.current = true;
    optimisticDayEntry(entry || null, today, target, entry?.thoughts || '')
      .catch((e) => console.warn('Auto day rating failed', e))
      .finally(() => { busy.current = false; });
  }, [avg, dayEntries, today, optimisticDayEntry]);
}
