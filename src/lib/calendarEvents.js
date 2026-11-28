import { useCallback } from 'react';
import { useTasks, useVerifiche, useGymSessions, useUserSettings, useFocusSessions, useTimetable, useHomeworks, useBooks, useSmallHabits, useSmallHabitLogs, useActivities } from '@/lib/useAppData';
import { recurringSchedules, toMinutes } from '@/lib/focusSchedule';
import { isScheduled, indexLogs, isSlotDone } from '@/lib/smallHabits';
import { useActivityLimit } from '@/lib/activityLimit';

const pad = (n) => String(n).padStart(2, '0');
export const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDateKey = (k) => new Date(`${k}T12:00:00`);
const WEEKDAY_IDS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const hhmm = (v) => (v ? String(v).slice(0, 5) : null);
// Le attivita' settimanali salvano i giorni come 'mon'...'sun' (TaskForm, ProjectPlanner).
const MON_SUN = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const isWeeklyOn = (task, monIdx) => task.type === 'weekly'
  && Array.isArray(task.weekdays)
  && (task.weekdays.includes(MON_SUN[monIdx]) || task.weekdays.includes(monIdx));

// Tutto quello che finisce nel calendario di Organize, per un giorno: task e eventi con
// orario, verifiche, allenamento, programmi Focus Time ricorrenti e orario scolastico.
// Restituisce { timed: [...], allDay: [...] }; ogni evento ha kind, title, start, end e i
// dati per aprirlo (task, locked).
export function useCalendarEvents() {
  const { data: tasks } = useTasks();
  const { data: verifiche } = useVerifiche();
  const { data: gymSessions } = useGymSessions();
  const { data: settings } = useUserSettings();
  const { data: focusSessions } = useFocusSessions();
  const { data: timetable } = useTimetable();
  const { data: homeworks } = useHomeworks();
  const { data: books } = useBooks();
  const { data: habits } = useSmallHabits();
  const { data: habitLogs } = useSmallHabitLogs();
  const { data: activities } = useActivities();
  const limit = useActivityLimit();

  return useCallback((day) => {
    const key = dateKey(day);
    const monIdx = (day.getDay() + 6) % 7; // 0 = lunedi'
    const timed = [];
    const allDay = [];

    for (const task of tasks || []) {
      if (task.status === 'archived') continue;
      const weekly = isWeeklyOn(task, monIdx);
      const onDay = task.due_date === key
        || weekly
        || (task.type === 'project' && !task.due_date && task.expiry_date === key);
      if (!onDay) continue;
      const kind = task.type === 'meeting' ? 'meeting' : task.type === 'deadline' ? 'deadline' : 'task';
      // Una attivita' settimanale e' "fatta" solo nel giorno in cui l'hai completata.
      const done = task.status === 'done' && (!weekly || task.due_date === key || task.completed_date === key);
      const ev = { id: `t-${task.id}-${key}`, kind, title: task.title, task, done, start: hhmm(task.due_time), end: hhmm(task.end_time) };
      (ev.start ? timed : allDay).push(ev);
    }

    for (const v of verifiche || []) {
      if (v.status === 'scheduled' && v.date === key) allDay.push({ id: `v-${v.id}`, kind: 'verifica', title: `${v.subject}${v.topic ? ` - ${v.topic}` : ''}`, start: null, end: null });
    }

    for (const h of homeworks || []) {
      if (h.due_date === key && h.status !== 'done') {
        allDay.push({ id: `h-${h.id}`, kind: 'deadline', title: `${h.subject ? `${h.subject} - ` : ''}${h.title}`, start: null, end: null });
      }
    }

    for (const b of books || []) {
      if (b.status === 'reading' && b.target_date === key) {
        allDay.push({ id: `b-${b.id}`, kind: 'lesson', title: b.title, start: null, end: null });
      }
    }

    // Una scheda creata vale come Gym attivo (stessa regola di GymActions/GymToday).
    if (settings?.gym_enabled || (gymSessions || []).length > 0) {
      const g = (gymSessions || []).find((s) => s.day_of_week === WEEKDAY_IDS[day.getDay()]);
      if (g) allDay.push({ id: `g-${g.id}`, kind: 'gym', title: g.title || 'Gym', start: null, end: null });
    }

    for (const s of recurringSchedules(focusSessions)) {
      if (s.schedule_active === false || !s.repeat_days.includes(day.getDay())) continue;
      timed.push({ id: `f-${s.id}-${key}`, kind: 'focus', title: s.title, start: s.start_time, end: s.end_time, locked: !!s.block_mode && s.block_mode !== 'off' });
    }

    for (const slot of timetable || []) {
      if (slot.weekday !== monIdx + 1) continue;
      timed.push({ id: `l-${slot.id}-${key}`, kind: 'lesson', title: slot.subject, start: hhmm(slot.start_time), end: hhmm(slot.end_time) });
    }

    // 1.5.1: le Small Habits previste quel giorno. Con orario vanno nella griglia (15 minuti
    // ciascuna, una per orario: skincare 07:30 e 22:00 = due eventi); senza orario tra le cose del giorno.
    const liveActivities = new Map((activities || []).filter((a) => !a.archived).map((a) => [a.id, a]));
    for (const h of habits || []) {
      if (h.archived || !liveActivities.has(h.activity_id) || limit.isLocked(h.activity_id) || !isScheduled(h, key)) continue;
      const index = indexLogs(habitLogs, h.id);
      const times = (h.times || []).length ? h.times : [null];
      times.forEach((time, slot) => {
        const ev = {
          id: `sh-${h.id}-${slot}-${key}`, kind: 'habit', title: h.name, habit: h, slot, date: key,
          done: isSlotDone(index, key, slot), activityName: liveActivities.get(h.activity_id)?.name,
          start: hhmm(time), end: null,
        };
        if (ev.start) {
          const m = toMinutes(ev.start) + 15;
          ev.end = `${pad(Math.min(23, Math.floor(m / 60)))}:${pad(m >= 24 * 60 ? 59 : m % 60)}`;
          timed.push(ev);
        } else {
          allDay.push(ev);
        }
      });
    }

    timed.sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    return { timed, allDay };
  }, [tasks, verifiche, gymSessions, settings?.gym_enabled, focusSessions, timetable, homeworks, books, habits, habitLogs, activities, limit]);
}

// Durata a video di un evento con orario: se manca la fine, un'ora.
export function eventSpan(ev) {
  const s = toMinutes(ev.start);
  let e = ev.end ? toMinutes(ev.end) : s + 60;
  if (!Number.isFinite(e) || e <= s) e = s + 60;
  return { s, e };
}

// Dispone eventi sovrapposti in corsie affiancate (stile Google Calendar).
export function layoutLanes(events) {
  const items = events.map((ev) => ({ ev, ...eventSpan(ev) })).sort((a, b) => a.s - b.s || a.e - b.e);
  const laneEnds = [];
  const placed = items.map((it) => {
    let lane = laneEnds.findIndex((end) => end <= it.s);
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(it.e); } else laneEnds[lane] = it.e;
    return { ...it, lane };
  });
  // Numero di corsie del gruppo di sovrapposizione di ciascun evento.
  return placed.map((p) => {
    const overlapping = placed.filter((q) => q.s < p.e && q.e > p.s);
    const lanes = Math.max(...overlapping.map((q) => q.lane)) + 1;
    return { ...p, lanes };
  });
}
