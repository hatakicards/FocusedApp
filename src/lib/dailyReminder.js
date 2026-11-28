import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { format } from 'date-fns';
import { useT } from '@/lib/i18n';
import { useActivities, useGymSessions, useSubscription, useTimetable } from '@/lib/useAppData';
import { useCalendarEvents } from '@/lib/calendarEvents';
import { useAuth } from '@/lib/AuthContext';
import { getRecentEvents, typicalHour } from '@/lib/healthSense';

// Promemoria serale: una notifica locale all'orario scelto dall'utente. iOS non
// permette di condizionare una notifica ripetuta, quindi se ne programmano le
// prossime DAYS_AHEAD come singole e si riprogrammano a ogni apertura dell'app o
// quando cambia qualcosa. Cosi', se oggi hai gia' valutato la giornata, quella di
// stasera salta e la streak non ti viene "ricordata" a sproposito.
const BASE_ID = 7000;
// iOS tiene al massimo 64 notifiche programmate e butta le ultime: 10 sere + 10 palestra + 30 lezioni
// + fine sessione e prova restano sotto il tetto anche con tutto attivo
// (7 sere + 7 palestra + 16 lezioni + 16 attivita' + 8 Focus + 2 = 56).
const DAYS_AHEAD = 7;
// Le versioni precedenti ne programmavano fino a 14 (sera/palestra) e 36 (lezioni): si cancellano tutte.
const LEGACY_DAYS = 14;
const LEGACY_LESSONS = 36;

// Plugin nativo di Focused (build dalla 1.2 in poi): le notifiche non dipendono piu' dal pacchetto
// @capacitor/local-notifications, che su alcuni telefoni non mostrava mai la richiesta di permesso.
const FocusedNotifications = registerPlugin('FocusedNotifications');

// Stessa interfaccia del plugin del pacchetto, cosi' il resto del file resta uguale. Le date vanno al
// lato nativo in millisecondi.
const nativeNotifications = {
  checkPermissions: () => FocusedNotifications.status(),
  requestPermissions: () => FocusedNotifications.ask(),
  async schedule({ notifications }) {
    const res = await FocusedNotifications.scheduleAll({
      notifications: notifications.map((n) => ({
        id: n.id,
        title: n.title,
        body: n.body,
        ...(n.schedule?.at ? { at: new Date(n.schedule.at).getTime() } : {}),
      })),
    });
    if (res?.errors?.length) noteError('programmazione', res.errors[0]);
    try { localStorage.setItem(SYNC_KEY, new Date().toISOString()); } catch { /* ignore */ }
    return { notifications: notifications.map((n) => ({ id: n.id })), native: res };
  },
  cancel: ({ notifications }) => FocusedNotifications.cancelIds({ ids: notifications.map((n) => n.id) }),
  getPending: () => FocusedNotifications.pendingList(),
  getDelivered: () => FocusedNotifications.deliveredList(),
};

async function loadPlugin() {
  if (!Capacitor.isNativePlatform()) return null;
  if (Capacitor.isPluginAvailable('FocusedNotifications')) return nativeNotifications;
  try {
    const mod = await import('@capacitor/local-notifications');
    return mod.LocalNotifications;
  } catch (e) {
    noteError('plugin', e);
    return null;
  }
}

// L'ultimo errore delle notifiche resta salvato: la scheda di prova in Profilo lo mostra, cosi'
// si vede cosa non va anche senza i log del telefono.
const ERR_KEY = 'notif_last_error';
// Ora dell'ultima volta che l'app ha riprogrammato le notifiche (qualunque tipo).
const SYNC_KEY = 'notif_last_sync';
function noteError(where, e) {
  try { localStorage.setItem(ERR_KEY, `${where}: ${e?.message || e}`); } catch { /* ignore */ }
}

// Stato delle notifiche su questo dispositivo + prova: serve a capire se il permesso c'e',
// quante notifiche sono in coda e se una di prova arriva davvero.
export async function notificationDiagnostics() {
  const LN = await loadPlugin();
  let lastError = null;
  try { lastError = localStorage.getItem(ERR_KEY); } catch { /* ignore */ }
  // 'native' = plugin di Focused (build 53 in poi), 'package' = quello del pacchetto (build vecchie).
  const engine = Capacitor.isNativePlatform() ? (Capacitor.isPluginAvailable('FocusedNotifications') ? 'native' : 'package') : 'web';
  if (!LN) {
    const permission = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
    return { native: false, engine, permission, pending: 0, lastError };
  }
  try {
    const status = await LN.checkPermissions();
    const { notifications } = await LN.getPending();
    const details = status.alert
      ? `avvisi ${status.alert} · stile ${status.style ?? '?'} · suono ${status.sound} · blocco ${status.lock} · centro ${status.center} · riepilogo ${status.summary ?? '?'}`
      : null;
    // Vecchie build senza deliveredList: la diagnostica funziona lo stesso.
    let delivered = null;
    try { delivered = LN.getDelivered ? (await LN.getDelivered()).ids.length : null; } catch { /* ignore */ }
    // Prossime tre notifiche in coda con l'ora in cui iOS le farebbe partire (solo quelle a data fissa).
    const next = notifications
      .filter((n) => n.at)
      .sort((a, b) => a.at - b.at)
      .slice(0, 3)
      .map((n) => new Date(n.at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }));
    let lastSync = null;
    try { lastSync = localStorage.getItem(SYNC_KEY); } catch { /* ignore */ }
    return { native: true, engine, permission: status.display, details, pending: notifications.length, delivered, next, lastSync, lastError };
  } catch (e) {
    noteError('diagnostica', e);
    return { native: true, engine, permission: 'error', pending: 0, lastError: String(e?.message || e) };
  }
}

// Prova passo per passo: restituisce anche una traccia (permesso, coda, orario previsto) che la scheda
// in Profilo mostra, cosi' si capisce a che punto si ferma. seconds = 0 manda la notifica subito.
export async function sendTestNotification(title, body, seconds = 6) {
  const LN = await loadPlugin();
  if (!LN) return { ok: false, reason: 'web' };
  const trace = [];
  try {
    const before = await LN.checkPermissions();
    trace.push(`permesso: ${before.display}`);
    if (!(await ensurePermission(LN))) return { ok: false, reason: 'denied', trace };
    const at = new Date(Date.now() + seconds * 1000);
    const notification = { id: 7999, title, body };
    if (seconds > 0) notification.schedule = { at };
    const res = await LN.schedule({ notifications: [notification] });
    trace.push(`schedule: ${JSON.stringify(res?.native ?? res?.notifications ?? res)}`);
    const { notifications } = await LN.getPending();
    trace.push(`in coda: ${notifications.length}`);
    if (seconds > 0 && !notifications.some((n) => n.id === 7999)) {
      noteError('prova', 'non messa in coda da iOS');
      return { ok: false, reason: 'not_queued', trace };
    }
    return { ok: true, trace };
  } catch (e) {
    noteError('prova', e);
    return { ok: false, reason: String(e?.message || e), trace };
  }
}

// Le sincronizzazioni (sera, lezioni, palestra) partono insieme all'apertura dell'app: se il permesso
// non e' ancora stato chiesto lo chiedono una volta sola, non tre popup in fila.
let permissionPending = null;
async function ensurePermission(LN) {
  let { display } = await LN.checkPermissions();
  if (display === 'prompt' || display === 'prompt-with-rationale') {
    if (!permissionPending) {
      permissionPending = LN.requestPermissions().finally(() => { permissionPending = null; });
    }
    ({ display } = await permissionPending);
  }
  return display === 'granted';
}

// Dopo aver programmato controlla che iOS le abbia davvero messe in coda: schedule() risponde ok
// anche quando iOS poi rifiuta la singola notifica, e senza questo controllo non si vedrebbe mai.
async function confirmQueued(LN, where, expected, idFrom, idTo) {
  try {
    const { notifications } = await LN.getPending();
    const queued = notifications.filter((n) => n.id >= idFrom && n.id < idTo).length;
    if (queued < expected) noteError(where, `in coda ${queued} su ${expected}`);
    else localStorage.removeItem(ERR_KEY);
  } catch { /* ignore */ }
}

async function cancelAll(LN) {
  await LN.cancel({
    notifications: Array.from({ length: LEGACY_DAYS }, (_, i) => ({ id: BASE_ID + i })),
  });
}

// Permesso notifiche: sul telefono tramite il plugin nativo, sul web con l'API del browser.
// Restituisce true se concesso. Si chiama dopo aver spiegato all'utente a cosa servono.
export async function requestNotificationPermission() {
  const LN = await loadPlugin();
  if (LN) {
    try { return await ensurePermission(LN); } catch { return false; }
  }
  if (typeof Notification === 'undefined') return false;
  try {
    if (Notification.permission === 'default') await Notification.requestPermission();
    return Notification.permission === 'granted';
  } catch {
    return false;
  }
}

// Stato del permesso notifiche: 'granted' | 'denied' | 'prompt' (mai chiesto).
export async function getNotificationPermission() {
  const LN = await loadPlugin();
  try {
    if (LN) {
      const { display } = await LN.checkPermissions();
      return display === 'granted' ? 'granted' : display === 'denied' ? 'denied' : 'prompt';
    }
    if (typeof Notification === 'undefined') return 'denied';
    return Notification.permission === 'default' ? 'prompt' : Notification.permission;
  } catch {
    return 'prompt';
  }
}

// Chi salva un nuovo orario in Profilo vuole vederlo funzionare subito: per oggi il promemoria parte
// comunque, anche se la giornata e' gia' valutata. Si ricorda "giorno|orario" cosi' vale solo per oggi
// e solo per l'orario appena scelto.
const FORCE_KEY = 'notif_force_today';
export function forceReminderToday(time) {
  try { localStorage.setItem(FORCE_KEY, `${format(new Date(), 'yyyy-MM-dd')}|${time}`); } catch { /* ignore */ }
  // Anche se l'orario e' lo stesso di prima le impostazioni non cambiano: si avvisa l'hook di riprogrammare.
  try { window.dispatchEvent(new Event('focused-reminder-saved')); } catch { /* ignore */ }
}
function isForcedToday(time) {
  try { return localStorage.getItem(FORCE_KEY) === `${format(new Date(), 'yyyy-MM-dd')}|${time}`; } catch { return false; }
}

function parseTime(time) {
  const [hh, mm] = String(time || '21:00').split(':').map((n) => parseInt(n, 10));
  return { hour: Number.isFinite(hh) ? hh : 21, minute: Number.isFinite(mm) ? mm : 0 };
}

// Le sere in cui il promemoria e' in programma, come date: serve sia a programmarle sia a dire
// all'utente quando arriva la prossima.
function eveningTimes({ time, ratedToday }) {
  const { hour, minute } = parseTime(time);
  const now = Date.now();
  const list = [];
  for (let i = 0; i < DAYS_AHEAD; i += 1) {
    const at = new Date();
    at.setDate(at.getDate() + i);
    at.setHours(hour, minute, 0, 0);
    if (at.getTime() <= now + 5000) continue;
    if (i === 0 && ratedToday && !isForcedToday(time)) continue;
    list.push({ id: BASE_ID + i, at });
  }
  return list;
}

export function nextReminderAt({ enabled, time, ratedToday }) {
  if (!enabled) return null;
  return eveningTimes({ time, ratedToday })[0]?.at || null;
}

// Le sincronizzazioni partono una dopo l'altra: l'effetto riparte ogni volta che arriva il nome, il
// permesso o un dato, e due giri in parallelo potevano lasciare in coda notifiche appena disattivate.
let eveningQueue = Promise.resolve();
export function syncDailyReminder(args) {
  eveningQueue = eveningQueue.then(() => runDailyReminder(args), () => runDailyReminder(args));
  return eveningQueue;
}

async function runDailyReminder({ enabled, time, ratedToday, title, body }) {
  const LN = await loadPlugin();
  if (!LN) return;
  try {
    await cancelAll(LN);
    if (!enabled) return;
    if (!(await ensurePermission(LN))) return;

    const notifications = eveningTimes({ time, ratedToday }).map(({ id, at }) => ({
      id,
      title,
      body,
      schedule: { at, allowWhileIdle: true },
    }));
    if (notifications.length) {
      await LN.schedule({ notifications });
      await confirmQueued(LN, 'promemoria', notifications.length, BASE_ID, BASE_ID + DAYS_AHEAD);
    }
  } catch (e) {
    console.warn('Daily reminder sync failed', e);
    noteError('promemoria', e);
  }
}

// Richiamo per chi smette di aprire l'app: le notifiche della sera durano solo DAYS_AHEAD giorni e si
// riprogrammano all'apertura, quindi un utente che sparisce dopo due volte non riceverebbe piu' niente.
// Questa serie parte dopo 2, 4, 7, 11, 16 e 25 giorni e si sposta in avanti a ogni apertura: se usi
// l'app non esce mai, se sparisci arriva. Rispetta l'interruttore dei promemoria.
const WINBACK_BASE_ID = 7800;
const WINBACK_DAYS = [2, 4, 7, 11, 16, 25];
const WINBACK_HOUR = 18;
const WINBACK_MINUTE = 30;

export async function syncWinBack({ enabled, bodies, title }) {
  const LN = await loadPlugin();
  if (!LN) return;
  try {
    await LN.cancel({ notifications: WINBACK_DAYS.map((_, i) => ({ id: WINBACK_BASE_ID + i })) });
    if (!enabled) return;
    if (!(await ensurePermission(LN))) return;
    const notifications = WINBACK_DAYS.map((days, i) => {
      const at = new Date();
      at.setDate(at.getDate() + days);
      at.setHours(WINBACK_HOUR, WINBACK_MINUTE, 0, 0);
      return { id: WINBACK_BASE_ID + i, title, body: bodies[i], schedule: { at, allowWhileIdle: true } };
    });
    await LN.schedule({ notifications });
  } catch (e) {
    console.warn('Win-back sync failed', e);
    noteError('richiamo', e);
  }
}

export function useDailyReminder(settings, dayEntries) {
  const t = useT();
  const { user } = useAuth();
  const firstName = (user?.full_name || '').trim().split(' ')[0];
  const title = firstName ? t('notif_evening_title').replace('{name}', firstName) : t('notif_evening_title_anon');
  const body = t('notif_evening_body');
  const enabled = settings?.reminder_enabled ?? true;
  const time = settings?.reminder_time;
  const ready = !!settings && dayEntries !== undefined;
  const todayKey = format(new Date(), 'yyyy-MM-dd');
  // Il promemoria invita a votare le attivita' di oggi. Dalla 1.6 day_rating e' la media dei voti
  // di oggi (lib/todayAverage.js): basta un voto a un'attivita' e quello di stasera salta.
  const ratedToday = (dayEntries || []).some((d) => d.date === todayKey && d.day_rating);

  const [saveTick, setSaveTick] = useState(0);
  useEffect(() => {
    const bump = () => setSaveTick((n) => n + 1);
    window.addEventListener('focused-reminder-saved', bump);
    return () => window.removeEventListener('focused-reminder-saved', bump);
  }, []);

  // A fine giornata, all'orario scelto (di default le 21): "Ei Marco" + invito a votare le attivita'.
  // Se oggi hai gia' votato almeno un'attivita', quella di stasera salta.
  useEffect(() => {
    if (!ready) return;
    syncDailyReminder({ enabled, time, ratedToday, title, body });
  }, [ready, enabled, time, ratedToday, title, body, saveTick]);

  const wbKey = [1, 2, 3, 4, 5, 6].map((n) => t(`notif_wb_${n}`)).join('|');
  useEffect(() => {
    if (!ready) return;
    syncWinBack({ enabled, title: 'Focused', bodies: wbKey.split('|') });
  }, [ready, enabled, wbKey]);
}

// Promemoria prima di ogni lezione dell'orario scolastico: 5 minuti prima esce
// "Pronto per Matematica? Inizia tra 5 minuti. Appena finisci valutala su Focused!".
// iOS tiene al massimo 64 notifiche programmate: per le lezioni ne bastano i prossimi giorni
// e si riprogrammano a ogni apertura.
const LESSON_BASE_ID = 7400;
const LESSON_DAYS = 5;
const LESSON_MAX = 16;
const LESSON_LEAD_MIN = 5;

export async function syncLessonReminders({ slots, titleFor, body }) {
  const LN = await loadPlugin();
  if (!LN) return;
  try {
    await LN.cancel({
      notifications: Array.from({ length: LEGACY_LESSONS }, (_, i) => ({ id: LESSON_BASE_ID + i })),
    });
    if (!slots?.length) return;
    if (!(await ensurePermission(LN))) return;

    const now = Date.now();
    const planned = [];
    for (let i = 0; i < LESSON_DAYS; i += 1) {
      const day = new Date();
      day.setDate(day.getDate() + i);
      const weekday = day.getDay() === 0 ? 7 : day.getDay(); // 1 = lunedi ... 7 = domenica
      for (const slot of slots) {
        if (slot.weekday !== weekday || !slot.start_time) continue;
        const [hh, mm] = String(slot.start_time).slice(0, 5).split(':').map((n) => parseInt(n, 10));
        if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm - LESSON_LEAD_MIN, 0, 0);
        if (at.getTime() <= now + 5000) continue;
        planned.push({ at, subject: slot.subject });
      }
    }
    planned.sort((a, b) => a.at - b.at);
    const notifications = planned.slice(0, LESSON_MAX).map((p, i) => ({
      id: LESSON_BASE_ID + i,
      title: titleFor(p.subject),
      body,
      schedule: { at: p.at, allowWhileIdle: true },
    }));
    if (notifications.length) {
      await LN.schedule({ notifications });
      await confirmQueued(LN, 'lezioni', notifications.length, LESSON_BASE_ID, LESSON_BASE_ID + LESSON_MAX);
    }
  } catch (e) {
    console.warn('Lesson reminder sync failed', e);
    noteError('lezioni', e);
  }
}

export function useLessonReminders() {
  const t = useT();
  const { data: slots } = useTimetable();
  const titleTpl = t('notif_lesson_title');
  const body = t('notif_lesson_body');
  const key = (slots || []).map((s) => `${s.weekday}${s.start_time}${s.subject}`).join('|');

  useEffect(() => {
    if (slots === undefined) return;
    syncLessonReminders({ slots, titleFor: (subject) => titleTpl.replace('{subject}', subject || ''), body });
  }, [key, titleTpl, body, slots === undefined]);
}

// Notifica di fine sessione Focus Time: serve quando l'utente esce da Focused per
// la durata della sessione (blocco app attivo) e deve sapere che e' finita.
const SESSION_END_ID = 7100;

export async function scheduleSessionEnd(endAt, title, body) {
  const LN = await loadPlugin();
  if (!LN) return;
  try {
    if (!(await ensurePermission(LN))) return;
    await LN.cancel({ notifications: [{ id: SESSION_END_ID }] });
    await LN.schedule({
      notifications: [{ id: SESSION_END_ID, title, body, schedule: { at: endAt, allowWhileIdle: true } }],
    });
  } catch (e) {
    console.warn('Session end notification failed', e);
    noteError('fine sessione', e);
  }
}

export async function cancelSessionEnd() {
  const LN = await loadPlugin();
  if (!LN) return;
  try {
    await LN.cancel({ notifications: [{ id: SESSION_END_ID }] });
  } catch { /* ignore */ }
}

// Spinta sugli allenamenti in scheda: nei giorni in cui hai una sessione in programma
// ("Oggi hai Push day, che stai aspettando?"), all'ora in cui di solito ti alleni
// (dedotta dagli allenamenti rilevati, altrimenti le 18). Salta oggi se hai gia'
// fatto l'allenamento. Si riprogramma a ogni apertura, come il promemoria serale.
const GYM_NUDGE_BASE_ID = 7200;
const WEEKDAY_IDS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export async function syncGymNudges({ enabled, sessions, doneToday, hour, titleFor, genericBody }) {
  const LN = await loadPlugin();
  if (!LN) return;
  try {
    await LN.cancel({
      notifications: Array.from({ length: LEGACY_DAYS }, (_, i) => ({ id: GYM_NUDGE_BASE_ID + i })),
    });
    if (!enabled || !sessions?.length) return;
    if (!(await ensurePermission(LN))) return;

    const now = Date.now();
    const notifications = [];
    for (let i = 0; i < DAYS_AHEAD; i += 1) {
      const at = new Date();
      at.setDate(at.getDate() + i);
      at.setHours(hour, 0, 0, 0);
      if (at.getTime() <= now + 5000) continue;
      if (i === 0 && doneToday) continue;
      const session = sessions.find((s) => s.day_of_week === WEEKDAY_IDS[at.getDay()]);
      if (!session) continue;
      notifications.push({
        id: GYM_NUDGE_BASE_ID + i,
        title: 'Focused',
        body: session.title ? titleFor(session.title) : genericBody,
        schedule: { at, allowWhileIdle: true },
      });
    }
    if (notifications.length) {
      await LN.schedule({ notifications });
      await confirmQueued(LN, 'palestra', notifications.length, GYM_NUDGE_BASE_ID, GYM_NUDGE_BASE_ID + DAYS_AHEAD);
    }
  } catch (e) {
    console.warn('Gym nudge sync failed', e);
    noteError('palestra', e);
  }
}

export function useGymNudges(ratings) {
  const t = useT();
  const { data: sessions } = useGymSessions();
  const { data: activities } = useActivities();
  const { isPro } = useSubscription();
  const ready = sessions !== undefined && ratings !== undefined;
  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const gymIds = new Set((activities || []).filter((a) => a.is_gym || a.preset_type === 'gym').map((a) => a.id));
  const ratedGym = (ratings || []).some((r) => r.date === todayKey && gymIds.has(r.activity_id));
  const sensedGym = getRecentEvents(2).some((e) => e.kind === 'gym' && e.date === todayKey);
  const doneToday = ratedGym || sensedGym;
  const planned = (sessions || []).filter((s) => (s.exercises || []).some((e) => e?.name?.trim()));
  const plannedKey = planned.map((s) => `${s.day_of_week}:${s.title || ''}`).join('|');
  const hour = typicalHour('gym');
  const template = t('sense_nudge_gym');
  const genericBody = t('sense_nudge_gym_generic');

  useEffect(() => {
    if (!ready) return;
    syncGymNudges({
      enabled: isPro,
      sessions: planned,
      doneToday,
      hour,
      titleFor: (title) => template.replace('{title}', title),
      genericBody,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, isPro, doneToday, plannedKey, hour, template, genericBody]);
}

// Attivita', riunioni e scadenze con un orario: "Titolo, inizia tra 5 minuti" e, all'ora, "Titolo, appena
// iniziata". Per i programmi Focus Time ricorrenti solo "Focus Session appena iniziata". Le lezioni hanno il
// loro promemoria a parte. Si riprogramma a ogni apertura e quando cambia qualcosa.
const EVENT_BASE_ID = 7600;
const EVENT_MAX = 16;
const FOCUS_BASE_ID = 7700;
const FOCUS_MAX = 8;
const EVENT_DAYS = 7;
const EVENT_LEAD_MIN = 5;

export async function syncEventReminders({ items, focusBody, soonBody, nowBody }) {
  const LN = await loadPlugin();
  if (!LN) return;
  try {
    await LN.cancel({ notifications: Array.from({ length: EVENT_MAX }, (_, i) => ({ id: EVENT_BASE_ID + i })) });
    await LN.cancel({ notifications: Array.from({ length: FOCUS_MAX }, (_, i) => ({ id: FOCUS_BASE_ID + i })) });
    if (!items.length) return;
    if (!(await ensurePermission(LN))) return;

    const now = Date.now();
    const events = [];
    const focus = [];
    for (const it of items) {
      if (it.kind === 'focus') {
        if (it.at.getTime() > now + 5000) focus.push({ title: it.title, body: focusBody, at: it.at });
        continue;
      }
      const lead = new Date(it.at.getTime() - EVENT_LEAD_MIN * 60000);
      if (lead.getTime() > now + 5000) events.push({ title: it.title, body: soonBody, at: lead });
      if (it.at.getTime() > now + 5000) events.push({ title: it.title, body: nowBody, at: it.at });
    }
    const byTime = (a, b) => a.at - b.at;
    const toNotifications = (list, base, max) => list.sort(byTime).slice(0, max).map((n, i) => ({
      id: base + i, title: n.title, body: n.body, schedule: { at: n.at, allowWhileIdle: true },
    }));
    const batch = [...toNotifications(events, EVENT_BASE_ID, EVENT_MAX), ...toNotifications(focus, FOCUS_BASE_ID, FOCUS_MAX)];
    if (batch.length) await LN.schedule({ notifications: batch });
  } catch (e) {
    console.warn('Event reminder sync failed', e);
    noteError('attivita', e);
  }
}

export function useEventReminders() {
  const t = useT();
  const getEvents = useCalendarEvents();
  const soonBody = t('notif_event_soon');
  const nowBody = t('notif_event_now');
  const focusBody = t('notif_focus_now');

  const items = [];
  for (let i = 0; i < EVENT_DAYS; i += 1) {
    const day = new Date();
    day.setDate(day.getDate() + i);
    for (const ev of getEvents(day).timed) {
      if (!ev.start || ev.kind === 'lesson' || ev.done) continue;
      const [hh, mm] = ev.start.split(':').map((n) => parseInt(n, 10));
      if (!Number.isFinite(hh) || !Number.isFinite(mm)) continue;
      items.push({ kind: ev.kind === 'focus' ? 'focus' : 'event', title: ev.title, at: new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm, 0, 0) });
    }
  }
  const key = items.map((x) => `${x.kind}|${x.title}|${x.at.getTime()}`).join(';');

  useEffect(() => {
    syncEventReminders({ items, focusBody, soonBody, nowBody });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, focusBody, soonBody, nowBody]);
}
