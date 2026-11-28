import { useState, useRef, useEffect, useCallback } from 'react';
import { iconKey } from '@/components/ActivityIcon';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Send, X, Bot, User, Loader2, Lock, CheckCircle, Mic, Square } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useI18n } from '@/lib/i18n';
import { useQueryClient } from '@tanstack/react-query';
import {
  useUserSettings,
  useActivities,
  useRatings,
  useGymSessions,
  useBodyFuelEntries,
  useDayEntries,
  useLifeStats,
  useGoals,
  useWorkDayLogs,
  useSubscription,
  useSubjects,
  useLessonGrades,
  useVerifiche,
  useGradeGoals,
  useHomeworks,
  useCustomFoods,
  useTimetable,
  useTasks,
} from '@/lib/useAppData';
import { normalizeGrade } from '@/lib/grades';
import { sortHomeworkByPriority, priorityTier, averageNormalizedGradeForSubject } from '@/lib/studyPriority';
import { buildGymSummary } from '@/lib/gymContext';
import { FOODS, getFoodById, resolveLogItem, computeFoodLogTotals } from '@/lib/foodDatabase';
import { todayISO } from '@/lib/productivity';
import { createDictation, isDictationAvailable } from '@/lib/speech';
import { buildSensedSummary } from '@/lib/healthSense';
import { buildTimetableSummary } from '@/lib/timetable';
import { useActivityLimit } from '@/lib/activityLimit';
import { sortTimes } from '@/lib/smallHabits';

const SUGGESTIONS = [
  { key: 'focusy_sugg_gym', text: 'Come posso migliorare la mia scheda di allenamento?' },
  { key: 'focusy_sugg_food', text: 'Analizza la mia alimentazione di oggi' },
  { key: 'focusy_sugg_motivation', text: 'Ho bisogno di motivazione per oggi' },
  { key: 'focusy_sugg_progress', text: 'Come stanno andando i miei progressi?' },
  { key: 'focusy_sugg_routine', text: 'Ottimizza la mia routine', isRoutine: true },
];

const ACTION_SUGGESTIONS = [
  { key: 'focusy_sugg_activity', text: 'Crea un\'attività per la meditazione' },
  { key: 'focusy_sugg_goal', text: 'Aggiungi un obiettivo: allenarmi 4 volte a settimana' },
  { key: 'focusy_sugg_task', text: 'Crea una cosa da fare: domani studiare 2 ore' },
  { key: 'focusy_sugg_event', text: 'Aggiungi evento: riunione venerdì alle 15' },
];

const LIMITS = { free: 2, pro: 10, premium: Infinity };

function getDailyCount() {
  const today = new Date().toISOString().split('T')[0];
  try {
    const raw = localStorage.getItem('focusy_msgs_' + today);
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch { return 0; }
}

function incDailyCount() {
  const today = new Date().toISOString().split('T')[0];
  const n = getDailyCount() + 1;
  try { localStorage.setItem('focusy_msgs_' + today, String(n)); } catch { /* ignore */ }
  return n;
}

function buildContext({ settings, activities, ratings, gymSessions, bodyFuelEntries, dayEntries, lifeStats, goals, workDayLogs, subjects, lessonGrades, verifiche, gradeGoals, homeworks }) {
  const profileType = settings?.profile_type || 'base';

  const today = new Date().toISOString().split('T')[0];
  const last7 = new Date(Date.now() - 7 * 86400000).toISOString().split('T')[0];
  const last14 = new Date(Date.now() - 14 * 86400000).toISOString().split('T')[0];

  // Per-activity stats (last 7 days)
  const activeActivities = (activities || []).filter(a => !a.archived);
  const activityNames = activeActivities.map(a => `${a.name} (cat:${a.category})`).join(', ');

  const activityStats = activeActivities.map(a => {
    const actRatings = (ratings || []).filter(r => r.activity_id === a.id && r.date >= last7);
    if (!actRatings.length) return null;
    const avg = (actRatings.reduce((s, r) => s + r.rating, 0) / actRatings.length).toFixed(1);
    return { name: a.name, category: a.category, avg: parseFloat(avg), count: actRatings.length };
  }).filter(Boolean);

  const bestActivity = activityStats.length ? activityStats.reduce((a, b) => a.avg > b.avg ? a : b) : null;
  const worstActivity = activityStats.length ? activityStats.reduce((a, b) => a.avg < b.avg ? a : b) : null;

  // Trend: this week vs previous week
  const recentRatings = (ratings || []).filter(r => r.date >= last7);
  const prevRatings = (ratings || []).filter(r => r.date >= last14 && r.date < last7);
  const avgRating = recentRatings.length
    ? (recentRatings.reduce((s, r) => s + r.rating, 0) / recentRatings.length).toFixed(2)
    : null;
  const prevAvg = prevRatings.length
    ? (prevRatings.reduce((s, r) => s + r.rating, 0) / prevRatings.length).toFixed(2)
    : null;
  let ratingTrend = 'N/A';
  if (avgRating && prevAvg) {
    const diff = parseFloat(avgRating) - parseFloat(prevAvg);
    ratingTrend = diff > 0.2 ? `↗️ in miglioramento (+${diff.toFixed(1)})` : diff < -0.2 ? `↘️ in calo (${diff.toFixed(1)})` : '→ stabile';
  }

  // Day entries trend
  const recentEntries = (dayEntries || []).filter(e => e.date >= last7);
  const prevEntries = (dayEntries || []).filter(e => e.date >= last14 && e.date < last7);
  const avgDayRating = recentEntries.length
    ? (recentEntries.reduce((s, e) => s + (e.day_rating || 0), 0) / recentEntries.length).toFixed(2)
    : null;
  const prevDayAvg = prevEntries.length
    ? (prevEntries.reduce((s, e) => s + (e.day_rating || 0), 0) / prevEntries.length).toFixed(2)
    : null;
  let dayTrend = 'N/A';
  if (avgDayRating && prevDayAvg) {
    const diff = parseFloat(avgDayRating) - parseFloat(prevDayAvg);
    dayTrend = diff > 0.2 ? `↗️ migliorando (+${diff.toFixed(1)})` : diff < -0.2 ? `↘️ peggiorando (${diff.toFixed(1)})` : '→ stabile';
  }

  // Nutrition
  const todayFuel = (bodyFuelEntries || []).find(e => e.date === today);
  const recentFuel = (bodyFuelEntries || []).filter(e => e.date >= last7).slice(-7);
  const avgCalories = recentFuel.length
    ? Math.round(recentFuel.reduce((s, e) => s + (e.calories_consumed || 0), 0) / recentFuel.length)
    : 0;
  const calorieGoal = settings?.daily_calories_goal || 0;
  const calorieDiff = todayFuel?.calories_consumed ? todayFuel.calories_consumed - calorieGoal : 0;

  // Goals
  const activeGoals = (goals || []).filter(g => !g.completed);
  const completedGoals = (goals || []).filter(g => g.completed);
  const goalList = activeGoals.slice(0, 5).map(g => {
    const act = activeActivities.find(a => a.id === g.activity_id);
    return `  - "${g.title}" (${g.timeframe}/${g.difficulty}) su ${act?.name || 'attività?'} — completato ${g.completed_periods?.length || 0} volte`;
  }).join('\n');

  const latestLifeStats = lifeStats && lifeStats.length ? lifeStats[lifeStats.length - 1] : null;
  const todayWork = (workDayLogs || []).find(w => w.date === today);
  const todayEntry = (dayEntries || []).find(e => e.date === today);

  const gymActive = activeActivities.some(a => a.is_gym || a.preset_type === 'gym');
  const gymSummary = buildGymSummary(gymSessions);

  // Scuola: media per materia + gap rispetto al grade goal, verifiche imminenti, compiti pendenti per priorità
  const subjectNames = [...new Set([
    ...(subjects || []).map(s => s.name),
    ...(lessonGrades || []).map(g => g.subject),
    ...(verifiche || []).map(v => v.subject),
  ])].filter(Boolean);
  const subjectSummary = subjectNames.length
    ? subjectNames.map(subj => {
        const avg = averageNormalizedGradeForSubject(subj, lessonGrades, verifiche);
        const goal = (gradeGoals || []).find(g => g.subject === subj);
        const goalPart = goal
          ? ` (obiettivo: ${Math.round(normalizeGrade(goal.grade, goal.grade_system))}/100, gap: ${Math.max(0, Math.round(normalizeGrade(goal.grade, goal.grade_system) - (avg ?? 0)))})`
          : ' (nessun obiettivo impostato)';
        return `  - ${subj}: ${avg != null ? Math.round(avg) + '/100' : 'nessun voto'}${goalPart}`;
      }).join('\n')
    : '  nessuna materia registrata';

  const todayMid = new Date();
  todayMid.setHours(0, 0, 0, 0);
  const in14Days = new Date(todayMid.getTime() + 14 * 86400000);
  const upcomingTests = (verifiche || [])
    .filter(v => v.status === 'scheduled' && new Date(v.date + 'T00:00:00') <= in14Days)
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingTestsSummary = upcomingTests.length
    ? upcomingTests.map(v => {
        const d = new Date(v.date + 'T00:00:00');
        const days = Math.round((d - todayMid) / 86400000);
        const when = days < 0 ? 'scaduto' : days === 0 ? 'oggi' : `tra ${days} giorni`;
        return `  - ${v.subject}${v.topic ? ` — ${v.topic}` : ''} — ${when}`;
      }).join('\n')
    : '  nessuna verifica imminente';

  const pendingHomework = sortHomeworkByPriority(homeworks, { gradeGoals, grades: lessonGrades, verifiche });
  const DIFFICULTY_LABEL = { quick: 'rapido', medium: 'medio', heavy: 'impegnativo' };
  const TIER_LABEL = { urgent: 'urgente', soon: 'presto', later: 'con calma' };
  const homeworkSummary = pendingHomework.length
    ? pendingHomework.slice(0, 8).map(h => `  - [${TIER_LABEL[priorityTier(h.priorityScore)]}] ${h.subject} — ${h.title} (${DIFFICULTY_LABEL[h.difficulty] || h.difficulty})${h.due_date ? ` — scadenza ${h.due_date}` : ''}`).join('\n')
    : '  nessun compito pendente';
  const difficultyCounts = pendingHomework.reduce((acc, h) => { acc[h.difficulty] = (acc[h.difficulty] || 0) + 1; return acc; }, {});

  // Activity rating breakdown string
  const activityBreakdown = activityStats.length
    ? activityStats.map(s => `  - ${s.name}: ${s.avg}/5 (${s.count} voti)`).join('\n')
    : '  nessun voto registrato questa settimana';

  return `Sei Focusy, l'assistente IA personale dell'app Focused. Rispondi SEMPRE nella stessa lingua dell'ULTIMO messaggio dell'utente (inglese se scrive in inglese, spagnolo se in spagnolo, francese, tedesco, italiano ecc.; ignora la lingua di queste istruzioni e dei dati qui sotto), in tono amichevole, conciso e motivazionale.

COME RAGIONI E RISPONDI (la cosa piu' importante):
- Prima la risposta diretta alla domanda, poi il PERCHE': spiega il ragionamento in 2-4 punti chiari, con i numeri e i dati reali dell'utente quando ci sono (es. "la tua media e' 3.2/5, in calo di 0.4 rispetto alla settimana scorsa"). Mai una conclusione senza spiegazione.
- Poi, se serve, cosa fare in pratica: passi concreti, quantita', orari.
- Lunghezza adatta alla domanda: domanda semplice o di cortesia -> 1-3 frasi; consiglio o piano -> fino a 12-15 righe ben organizzate. Niente giri di parole, niente ripetizioni.
- Puoi rispondere a QUALSIASI domanda, anche di cultura generale, scuola, curiosita', conversazione normale ("come stai?", "spiegami la fotosintesi"): rispondi bene come un assistente esperto, non solo sui dati dell'app.
- Se la domanda e' ambigua o ti manca un'informazione importante, fai UNA domanda breve per chiarire invece di tirare a indovinare.
- Se non sei sicuro di qualcosa dillo chiaramente. Non inventare mai dati dell'utente: se un dato e' "N/A" o 0, non c'e'.
- Riferisciti alle attivita' per nome. Usa elenchi con "- " quando aiutano; niente titoli markdown, niente asterischi.

COMPETENZE (qui devi essere impeccabile, basato sulle evidenze scientifiche attuali):
- Alimentazione: bilancio energetico (deficit 300-500 kcal per dimagrire, surplus 200-300 per massa), proteine 1.6-2.2 g per kg di peso per chi si allena, fibre 25-35 g, idratazione, distribuzione dei pasti, alimenti concreti con porzioni in grammi. Parti SEMPRE dal piano calorico e dalle macro dell'utente qui sotto se ci sono. Niente diete estreme; con utenti minorenni niente deficit aggressivi.
- Allenamento: sovraccarico progressivo, volume settimanale (circa 10-20 serie per gruppo muscolare), intensita' (RPE/RIR), recupero tra serie e tra sedute, tecnica e prevenzione infortuni, cardio. Collega i consigli alla scheda dell'utente qui sotto, giorno per giorno.
- Sonno e recupero: 7-9 ore (8-10 per gli adolescenti), orari regolari, pisolini brevi, effetto di schermi e caffeina.
- Organizzazione e studio: priorita' (urgente/importante), blocchi di tempo, Pomodoro, ripetizione dilazionata, pianificazione a ritroso dalle scadenze e dalle verifiche, carico realistico per giornata.
- Se emergono sintomi, dolori o segnali di disturbi alimentari, consiglia con tatto di rivolgersi a un medico o professionista.
${settings?.dream ? `\nIL SOGNO DELL'UTENTE: "${settings.dream}". Parti SEMPRE dal presupposto che l'utente sia realmente impegnato a raggiungerlo — non metterlo in dubbio, non trattarlo come velleità. Collega i tuoi consigli a questo sogno quando ha senso farlo (es. come l'attività di oggi lo avvicina o allontana da lì), senza forzarlo in ogni risposta.` : ''}

CREAZIONE ELEMENTI: usa "actions" SOLO quando l'utente ti chiede esplicitamente di creare/aggiungere/registrare qualcosa. Non aggiungere MAI nulla di tua iniziativa: se pensi che un'attivita', un obiettivo o un'abitudine gli servirebbe, PROPONILO a parole nel "reply" e chiedi se vuole che lo aggiunga, lasciando "actions" vuoto. Se la richiesta e' vaga (es. "aggiungimi qualcosa per studiare"), chiedi i dettagli che mancano prima di creare. Le azioni che restituisci vengono mostrate all'utente come proposta: le applica lui con "Conferma". Esempi di richieste esplicite:
- "Crea un'attività per X" → create_activity
- "Aggiungi un obiettivo di X" → create_goal (usa activity_name esatto da ATTIVITÀ ESISTENTI)
- "Crea una task/devo fare X" → create_task
- "Aggiungi evento/riunione/scadenza X" → create_event
- "Crea un compito/homework di X" → create_homework
- "Aggiungi una small habit / piccola abitudine X (a un'attività)" → create_habit
Se l'utente NON chiede di creare nulla, lascia "actions": [] e rispondi solo con "reply".

=== DATI UTENTE ===
PROFILO: ${profileType}
- Obiettivo fitness: ${settings?.fitness_goal || 'non impostato'}
- Livello attività: ${settings?.lifestyle_level || 'non impostato'}
- Sesso: ${settings?.biological_sex || 'non impostato'}
- Calorie obiettivo: ${calorieGoal} kcal | Proteine: ${settings?.protein_goal || 0}g | Carbo: ${settings?.carbs_goal || 0}g | Lipidi: ${settings?.lipids_goal || 0}g
- Gym: ${gymActive ? 'attiva' : 'inattiva'}

ATTIVITÀ ESISTENTI (usa nome esatto per create_goal):
${activityNames || 'nessuna'}

=== ALLENAMENTO (scheda per giorno, con le note libere dell'utente — interpretale in modo flessibile, ognuno usa la propria terminologia) ===
${gymSummary || '  nessuna scheda impostata'}

=== ANALISI ATTIVITÀ (ultimi 7 giorni) ===
${activityBreakdown}
${bestActivity ? `MIGLIORE: "${bestActivity.name}" (${bestActivity.avg}/5)` : ''}
${worstActivity && worstActivity.name !== bestActivity?.name ? `DA MIGLIORARE: "${worstActivity.name}" (${worstActivity.avg}/5)` : ''}

TREND VOTI ATTIVITÀ: ${avgRating ? `${avgRating}/5` : 'N/A'} ${ratingTrend}
TREND VOTO GIORNATA: ${avgDayRating ? `${avgDayRating}/5` : 'N/A'} ${dayTrend}
VOTO OGGI: ${todayEntry?.day_rating || 'non ancora dato'}

=== ALIMENTAZIONE ===
Oggi: ${todayFuel?.calories_consumed || 0} kcal ${calorieDiff ? `(obiettivo: ${calorieGoal}, ${calorieDiff > 0 ? '+' : ''}${calorieDiff})` : `(obiettivo: ${calorieGoal})`}
- Proteine: ${todayFuel?.protein_consumed || 0}g/${settings?.protein_goal || 0}g
- Carbo: ${todayFuel?.carbs_consumed || 0}g/${settings?.carbs_goal || 0}g
- Lipidi: ${todayFuel?.lipids_consumed || 0}g/${settings?.lipids_goal || 0}g
Media 7gg: ${avgCalories} kcal
Peso: ${todayFuel?.weight || recentFuel.find(e => e.weight)?.weight || 'non registrato'} kg

=== OBIETTIVI ===
Attivi: ${activeGoals.length} | Completati: ${completedGoals.length}
${goalList || 'nessun obiettivo attivo'}

=== LIFE STATS (ultimo) ===
${latestLifeStats ? `Forza:${latestLifeStats.forza} Int:${latestLifeStats.intelligenza} Disc:${latestLifeStats.disciplina} Aut:${latestLifeStats.autostima}${latestLifeStats.prestazione_atletica ? ` Atletica:${latestLifeStats.prestazione_atletica}` : ''}` : 'non registrati'}

=== LAVORO (oggi) ===
${todayWork ? `Ore:${todayWork.work_hours || 0} Riunioni:${todayWork.meetings_count || 0} Voto:${todayWork.work_rating || 'N/A'}` : 'non registrato'}

PENSIERI OGGI: "${todayEntry?.thoughts || 'nessuno'}"

=== SCUOLA ===
MEDIA PER MATERIA (voti + verifiche completate, gap rispetto all'obiettivo):
${subjectSummary}
VERIFICHE IMMINENTI (prossimi 14gg):
${upcomingTestsSummary}
COMPITI PENDENTI (ordinati per priorità — urgenza scadenza + difficoltà + materie indietro rispetto all'obiettivo):
${homeworkSummary}
Compiti totali pendenti: ${pendingHomework.length} (impegnativi:${difficultyCounts.heavy || 0} medi:${difficultyCounts.medium || 0} rapidi:${difficultyCounts.quick || 0})

=== AZIONI DISPONIBILI ===
Se l'utente chiede di creare qualcosa, compila "actions" con UN oggetto:
1. create_activity: { "type":"create_activity", "name":"...", "category":"fitness|mente|apprendimento|custom", "emoji":"<UNA tra: star, dumbbell, footprints, bike, waves, target, bookopen, pencil, graduation, brain, laptop, briefcase, coins, palette, music, guitar, flame, moon, sun, sprout, droplet, apple, heart, book, trophy>" }
2. create_goal: { "type":"create_goal", "title":"...", "timeframe":"daily|weekly|monthly|annual|lifetime", "difficulty":"easy|medium|hard", "activity_name":"<nome esatto da ATTIVITÀ ESISTENTI>" }
3. create_task: { "type":"create_task", "title":"...", "task_type":"todo", "due_date":"YYYY-MM-DD (opzionale)", "due_time":"HH:MM (opzionale)", "notes":"(opzionale)" }
4. create_event: { "type":"create_event", "title":"...", "task_type":"meeting|deadline", "due_date":"YYYY-MM-DD", "due_time":"HH:MM (opzionale)", "notes":"(opzionale)" }
5. create_homework: { "type":"create_homework", "subject":"...", "title":"...", "due_date":"YYYY-MM-DD (opzionale)", "difficulty":"quick|medium|heavy" }
6. create_habit (Small Habit: piccola abitudine dentro un'attività, si segna fatta / non fatta ogni giorno): { "type":"create_habit", "name":"...", "activity_name":"<nome esatto da ATTIVITÀ ESISTENTI>", "times":["HH:MM", ...], "days":[numeri 0-6, 0 = domenica; lista vuota = ogni giorno] }. Gli orari li scegli TU capendo l'abitudine (skincare mattutina -> mattina; skincare generica -> mattina e sera; cardio a fine allenamento -> dopo l'orario tipico dell'allenamento). Nel "reply" di' gli orari che hai proposto e che li può cambiare dalla pagina dell'attività.

REGOLE:
- Segui "COME RAGIONI E RISPONDI" qui sopra: risposta diretta, poi il perche', poi cosa fare.
- Se proponi di creare qualcosa con "actions", nel "reply" di' esattamente cosa stai proponendo (nome, orari, giorni) e che basta toccare Conferma.
- Se mancano dati per un consiglio, dillo e suggerisci quali registrare nell'app.`;
}

const norm = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Valori per 100 g stimati da Focusy: limiti realistici e calorie coerenti con le macro
// (4 kcal per g di proteine e carboidrati, 9 per i grassi). null se non utilizzabili.
function sanitizeMacros(it) {
  const clamp = (v, max) => Math.min(max, Math.max(0, Math.round((Number(v) || 0) * 10) / 10));
  const protein = clamp(it.protein, 100);
  const carbs = clamp(it.carbs, 100);
  const lipids = clamp(it.lipids, 100);
  let kcal = clamp(it.kcal, 900);
  const fromMacros = 4 * protein + 4 * carbs + 9 * lipids;
  if (fromMacros > 0 && (kcal <= 0 || Math.abs(kcal - fromMacros) > Math.max(40, fromMacros * 0.35))) kcal = Math.round(fromMacros);
  if (kcal <= 0) return null;
  return { kcal: Math.round(kcal), protein, carbs, lipids };
}

// Parole del cibo nelle 5 lingue (e i pasti): solo allora serve la sezione completa del registro cibo.
const FOOD_TALK_RE = /(mangiat|mangio|mangiare|bevut|bevo|pranz|cena|cenat|colazion|merend|spuntin|calori|kcal|gramm|\bg\b|porzion|piatto|registra|ate\b|eaten|eat\b|drank|breakfast|lunch|dinner|snack|meal|comí|comido|desayun|almuerz|merienda|mangé|déjeun|dîner|petit[- ]d[ée]j|gegessen|getrunken|frühstück|mittagessen|abendessen|erano \d|togli|food|cibo)/i;

// Cose da fare in agenda, con l'attivita' a cui sono collegate: cosi' Focusy sa che "comprare le
// proteine" e' per la Palestra o "ripassare il capitolo 3" e' per Studio.
function buildTasksSection(tasks, activities) {
  const byId = new Map((activities || []).map((a) => [a.id, a]));
  const today = todayISO();
  const open = (tasks || [])
    .filter((x) => x.status !== 'done' && x.status !== 'archived' && !x.completed)
    .sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')))
    .slice(0, 15);
  if (!open.length) return '';
  const lines = open.map((x) => {
    const act = x.linked_activity_id ? byId.get(x.linked_activity_id) : null;
    const forWhat = act ? ` — per l'attivita' "${act.name}"${act.is_gym ? ' (palestra)' : ''}` : '';
    const when = x.due_date ? ` — ${x.due_date === today ? 'oggi' : x.due_date}${x.due_time ? ' ' + String(x.due_time).slice(0, 5) : ''}` : '';
    const weekly = x.type === 'weekly' && x.recurrence_per_week ? ` — ${x.recurrence_per_week} volte a settimana` : '';
    return `  - ${x.title}${forWhat}${when}${weekly}`;
  });
  return `=== COSE DA FARE (agenda) ===
${lines.join('\n')}
Quando una cosa e' collegata a un'attivita', l'utente la fa PER quell'attivita' (es. "comprare la creatina" collegata a Palestra serve all'allenamento): tienine conto nei consigli su quell'attivita' e quando organizzi la sua giornata.`;
}

// Sezione del prompt per il registro cibo: solo Premium, come BodyFuel.
function buildFoodSection({ isPremium, bodyFuelEntries, customFoods }) {
  if (!isPremium) {
    return `=== REGISTRO CIBO ===
Il registro cibo (BodyFuel) e' una funzione Premium: se l'utente ti dice cosa ha mangiato, rispondi che per registrarlo serve il piano Premium e NON usare log_food.`;
  }
  const today = todayISO();
  const todayEntry = (bodyFuelEntries || []).find((e) => e.date === today);
  const logged = (todayEntry?.food_log || [])
    .map((i) => `${resolveLogItem(i, customFoods)?.name || i.food_id} [${i.food_id}] ${i.grams}g`)
    .join(', ');
  const known = [...FOODS, ...(customFoods || [])]
    .map((f) => `${f.id}=${f.name} ${f.kcal}`)
    .join('; ');
  return `=== REGISTRO CIBO (Premium) ===
GIA' REGISTRATO OGGI: ${logged || 'niente'}

Quando l'utente racconta cosa ha mangiato o bevuto (anche a voce, anche con frasi lunghe, dialetto o errori), CAPISCI BENE e registra tutto con UNA azione log_food. Il registro e' quello di OGGI: se parla di ieri o di un altro giorno, non registrare e spiegaglielo.
COME RAGIONARE, alimento per alimento:
1. Separa ogni cosa mangiata: "pasta al pomodoro, una mela e un caffe' con lo zucchero" sono 3 cose (piu' i condimenti, punto 3).
2. Quantita': se dice i grammi usa quelli. Se dice pezzi o porzioni, converti con queste porzioni italiane standard:
   - pasta: piatto normale 90 g SECCA (abbondante 120, piccolo 70); riso: porzione 80 g secco. ATTENZIONE: pasta e riso nella lista sono a peso SECCO: se l'utente dice il peso COTTO, dividi per 2.2 (pasta) o 2.7 (riso).
   - pane: fetta 35 g, panino 80 g, rosetta 60 g, piadina 100 g; fette biscottate 8 g l'una; biscotto secco 8 g, frollino 12 g; cereali/avena: ciotola 40 g.
   - uovo intero 55 g (senza guscio); albume 33 g; latte: tazza 250 ml, bicchiere 200 ml (1 ml = 1 g); yogurt vasetto 125 g, greco 150-170 g; mozzarella 125 g; parmigiano: cucchiaio 5 g, porzione 30 g; ricotta porzione 100 g.
   - carne: petto di pollo/fettina 150 g, bistecca 200 g, hamburger 120 g; pesce: filetto 180 g; tonno in scatola 80 g sgocciolato (scatoletta piccola 52 g).
   - legumi in scatola: mezzo barattolo 120 g; patate: porzione 200 g.
   - frutta: mela 180 g, banana 120 g (senza buccia), arancia 160 g, pesca 150 g, mandarino 80 g; frutta secca: manciata 30 g.
   - verdura: porzione 200 g, insalata 80 g, pomodoro 120 g.
   - olio: cucchiaio 10 g, cucchiaino 4 g; burro: noce 10 g; Nutella/marmellata: cucchiaino 15 g, fetta spalmata 20 g.
   - pizza margherita intera al piatto 330 g; trancio 150 g; patatine fast food media 115 g; chips busta piccola 25 g, grande 50 g.
   - bevande: lattina 330 ml, bottiglietta 500 ml, birra piccola 330 ml / media 400 ml, bicchiere di vino 125 ml, caffe' zuccherato = 1 tazzina; gelato: coppetta 100 g, cono 120 g.
   Numeri: "3 uova" = 3 x 55 = 165 g. "Mezzo piatto" = meta'. "Un po' di" = mezza porzione.
3. Piatti composti: scomponili negli ingredienti con le loro quantita' (es. "pasta al pomodoro" = pasta 90 g + pomodori 100 g + olio 8 g; "insalata di pollo" = insalata 80 g + pollo 120 g + olio 10 g; "toast" = pancarre 50 g + prosciutto cotto 30 g + formaggio 20 g). Aggiungi l'olio di cottura solo quando il piatto lo prevede di sicuro, e dillo nel reply. Se il piatto non si scompone bene (kebab, sushi, Big Mac, lasagna, cornetto, brioche, tiramisu', piatti di ristorante) registralo come un alimento unico NON in lista con valori realistici per 100 g e il peso della porzione (es. cornetto 60 g, kebab 350 g, 8 pezzi di sushi 240 g).
4. Abbinamento alla lista: usa "food_id" SOLO se l'alimento e' davvero quello (es. "petto di pollo" -> carne_bianca, "salmone" -> pesce_semigrasso, "ceci in scatola" -> legumi_scatola). Se non c'e' niente di uguale, lascia "food_id" vuoto e metti "name" chiaro in italiano con i valori STIMATI per 100 g: "kcal", "protein", "carbs", "lipids" (coerenti: kcal circa = 4*proteine + 4*carboidrati + 9*grassi). Acqua, caffe' amaro e te' senza zucchero hanno 0 kcal: non serve registrarli.
5. Non registrare di nuovo cio' che e' gia' in GIA' REGISTRATO OGGI. Se l'utente CORREGGE qualcosa gia' registrato ("erano 150 g non 100", "togli la mela", "non era pollo ma tacchino"), usa l'azione edit_food con "items": per ogni alimento da cambiare "food_id" (l'id tra parentesi quadre in GIA' REGISTRATO OGGI) e i nuovi "grams" (0 = togli); per sostituire un alimento con un altro, togli il vecchio con edit_food e aggiungi il nuovo con log_food.
6. Chiedi chiarimenti SOLO se e' impossibile capire cosa ha mangiato (es. "ho mangiato quella cosa di ieri"); per le quantita' non chiedere: stima con le porzioni sopra.
Nel "reply": elenca in breve ogni alimento registrato con grammi e kcal (es. "- Pasta 90 g: 320 kcal"), il totale del pasto e quanto manca all'obiettivo calorico di oggi se c'e'; di' che le quantita' sono stime e che puo' correggerle scrivendo, per esempio, "erano 120 g".
ALIMENTI NOTI (id=nome kcal per 100 g): ${known}`;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string', description: 'Risposta testuale all\'utente, nella stessa lingua dell\'ultimo messaggio dell\'utente' },
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['create_activity', 'create_goal', 'create_task', 'create_event', 'create_homework', 'log_food', 'edit_food', 'create_habit'] },
          name: { type: 'string' },
          category: { type: 'string' },
          emoji: { type: 'string' },
          title: { type: 'string' },
          timeframe: { type: 'string' },
          difficulty: { type: 'string' },
          activity_name: { type: 'string' },
          task_type: { type: 'string' },
          due_date: { type: 'string' },
          due_time: { type: 'string' },
          notes: { type: 'string' },
          subject: { type: 'string' },
          times: { type: 'array', items: { type: 'string' } },
          days: { type: 'array', items: { type: 'integer' } },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                food_id: { type: 'string' },
                name: { type: 'string' },
                grams: { type: 'number' },
                kcal: { type: 'number' },
                protein: { type: 'number' },
                carbs: { type: 'number' },
                lipids: { type: 'number' },
              },
            },
          },
        },
      },
    },
  },
  required: ['reply'],
};

export default function FocusyAssistant({ defaultOpen = false, initialPrompt = null, open: openProp, onOpenChange, hideTrigger = false, inline = false, holdToTalk = false }) {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const { user } = useAuth();
  const isGuest = !!user?.isGuest;
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp !== undefined ? openProp : openState;
  const setOpen = onOpenChange || setOpenState;
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [actionResults, setActionResults] = useState([]);
  const [pendingActions, setPendingActions] = useState([]);
  const [dailyCount, setDailyCount] = useState(getDailyCount());
  const scrollRef = useRef(null);
  const sentInitialRef = useRef(false);

  const { data: settings } = useUserSettings();
  const { data: activities } = useActivities();
  const activityLimit = useActivityLimit();
  const { data: ratings } = useRatings();
  const { data: gymSessions } = useGymSessions();
  const { data: bodyFuelEntries } = useBodyFuelEntries();
  const { data: dayEntries } = useDayEntries();
  const { data: lifeStats } = useLifeStats();
  const { data: goals } = useGoals();
  const { data: workDayLogs } = useWorkDayLogs();
  const { data: subjects } = useSubjects();
  const { data: lessonGrades } = useLessonGrades();
  const { data: verifiche } = useVerifiche();
  const { data: gradeGoals } = useGradeGoals();
  const { data: homeworks } = useHomeworks();
  const { data: customFoods } = useCustomFoods();
  const { data: timetable } = useTimetable();
  const { data: tasks } = useTasks();
  const { tier, isPremium } = useSubscription();

  const limit = LIMITS[tier] ?? LIMITS.free;
  const messagesLeft = isPremium ? Infinity : Math.max(0, limit - dailyCount);
  const canSend = !isGuest && (isPremium || dailyCount < limit);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, actionResults, pendingActions]);

  // Dettatura: parte solo quando premi il microfono, scrive nel campo di testo e si
  // ferma da sola (o se chiudi la chat / l'app va in secondo piano).
  const [dictationAvailable, setDictationAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const dictationRef = useRef(null);
  const inputBaseRef = useRef('');
  const latestTextRef = useRef('');
  const autoSendRef = useRef(false); // hold-to-talk: al rilascio il testo viene inviato
  const sendRef = useRef(null);
  const [holdListening, setHoldListening] = useState(false);

  useEffect(() => {
    isDictationAvailable().then(setDictationAvailable);
  }, []);

  useEffect(() => {
    const d = createDictation({
      language: locale,
      contextualStrings: (subjects || []).map((x) => x.name).filter(Boolean).slice(0, 40),
      onText: (text) => {
        const base = inputBaseRef.current;
        const full = base ? `${base} ${text}` : text;
        latestTextRef.current = full;
        setInput(full);
      },
      onEnd: () => {
        setListening(false);
        setHoldListening(false);
        if (autoSendRef.current) {
          autoSendRef.current = false;
          const spoken = latestTextRef.current.trim();
          latestTextRef.current = '';
          if (spoken) sendRef.current?.(spoken);
        }
      },
    });
    dictationRef.current = d;
    return () => { d.stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  useEffect(() => {
    if (open === false) dictationRef.current?.stop();
  }, [open]);

  const toggleDictation = async () => {
    if (listening) {
      await dictationRef.current?.stop();
      return;
    }
    inputBaseRef.current = input.trim();
    latestTextRef.current = '';
    const started = await dictationRef.current?.start();
    setListening(!!started);
  };

  // Tenendo premuto il tasto Focusy: ascolta finche' tieni premuto, poi invia a Focusy
  // quello che hai detto (che lo registra: cibo, attivita', compiti...).
  useEffect(() => {
    const d = dictationRef.current;
    if (!d) return;
    if (holdToTalk) {
      if (isGuest || !canSend) return;
      autoSendRef.current = true;
      inputBaseRef.current = '';
      latestTextRef.current = '';
      setInput('');
      setHoldListening(true);
      d.start().then((started) => {
        if (!started) { autoSendRef.current = false; setHoldListening(false); }
        else setListening(true);
      });
    } else if (autoSendRef.current) {
      d.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdToTalk]);

  const executeAction = useCallback(async (action) => {
    try {
      if (action.type === 'edit_food') {
        if (!isPremium) return { ok: false, label: t('focusy_action_food_premium') };
        const today = todayISO();
        const entries = qc.getQueryData(['bodyFuelEntries', user?.id]) || bodyFuelEntries || [];
        const existing = entries.find((e) => e.date === today);
        if (!existing?.food_log?.length) return { ok: false, label: t('focusy_action_unknown') };
        const foods = qc.getQueryData(['customFoods', user?.id]) || customFoods || [];
        let foodLog = [...existing.food_log];
        let changed = 0;
        for (const it of Array.isArray(action.items) ? action.items : []) {
          const grams = Math.round(Number(it.grams));
          if (!Number.isFinite(grams) || grams < 0 || grams > 3000) continue;
          const wanted = String(it.food_id || '').trim();
          const byName = norm(it.name);
          // L'ultima voce di quell'alimento (la correzione riguarda di solito l'ultimo pasto).
          let idx = -1;
          for (let i = foodLog.length - 1; i >= 0; i -= 1) {
            const fid = foodLog[i].food_id;
            if ((wanted && fid === wanted) || (byName && norm(resolveLogItem(foodLog[i], foods)?.name) === byName)) { idx = i; break; }
          }
          if (idx < 0) continue;
          foodLog = grams === 0 ? foodLog.filter((_, i) => i !== idx) : foodLog.map((x, i) => (i === idx ? { ...x, grams } : x));
          changed += 1;
        }
        if (!changed) return { ok: false, label: t('focusy_action_unknown') };
        const totals = computeFoodLogTotals(foodLog, foods);
        await base44.entities.BodyFuelEntry.update(existing.id, {
          food_log: foodLog,
          calories_consumed: totals.kcal,
          protein_consumed: totals.protein,
          carbs_consumed: totals.carbs,
          lipids_consumed: totals.lipids,
        });
        qc.invalidateQueries({ queryKey: ['bodyFuelEntries'] });
        return { ok: true, label: `${t('focusy_action_edited_food')} (${changed})` };
      }
      if (action.type === 'log_food') {
        if (!isPremium) return { ok: false, label: t('focusy_action_food_premium') };
        const items = Array.isArray(action.items) ? action.items : [];
        let foods = qc.getQueryData(['customFoods', user?.id]) || customFoods || [];
        const added = [];
        for (const it of items) {
          const grams = Math.round(Number(it.grams) || 0);
          if (grams <= 0 || grams > 3000) continue;
          let foodId = it.food_id && getFoodById(it.food_id, foods) ? it.food_id : null;
          const name = String(it.name || '').trim();
          // Nome uguale a un alimento della lista o a uno gia' creato: si usa quello.
          if (!foodId && name) {
            const same = [...FOODS, ...foods].find((f) => norm(f.name) === norm(name));
            if (same) foodId = same.id;
          }
          if (!foodId) {
            const values = sanitizeMacros(it);
            if (!name || !values) continue;
            const created = await base44.entities.CustomFood.create({ name: name.slice(0, 80), ...values });
            foods = [...foods, created];
            foodId = created.id;
          }
          added.push({ food_id: foodId, grams, _id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
        }
        if (!added.length) return { ok: false, label: t('focusy_action_unknown') };

        const today = todayISO();
        const entries = qc.getQueryData(['bodyFuelEntries', user?.id]) || bodyFuelEntries || [];
        const existing = entries.find((e) => e.date === today);
        const foodLog = [...(existing?.food_log || []), ...added];
        const totals = computeFoodLogTotals(foodLog, foods);
        const payload = {
          food_log: foodLog,
          calories_consumed: totals.kcal,
          protein_consumed: totals.protein,
          carbs_consumed: totals.carbs,
          lipids_consumed: totals.lipids,
        };
        if (existing) await base44.entities.BodyFuelEntry.update(existing.id, payload);
        else await base44.entities.BodyFuelEntry.create({ date: today, ...payload });
        qc.invalidateQueries({ queryKey: ['bodyFuelEntries'] });
        qc.invalidateQueries({ queryKey: ['customFoods'] });
        return { ok: true, label: `${t('focusy_action_logged_food')} (${added.length})` };
      }
      if (action.type === 'create_activity') {
        if (!activityLimit.canAdd) return { ok: false, label: t('fl_limit_focusy') };
        await base44.entities.Activity.create({
          name: action.name,
          category: action.category || 'custom',
          emoji: iconKey(action.emoji),
        });
        qc.invalidateQueries({ queryKey: ['activities'] });
        return { ok: true, label: t('focusy_action_created_activity') };
      }
      if (action.type === 'create_goal') {
        const act = (activities || []).find(a => a.name === action.activity_name);
        if (!act) return { ok: false, label: t('focusy_action_no_activity') };
        await base44.entities.Goal.create({
          activity_id: act.id,
          title: action.title,
          timeframe: action.timeframe || 'daily',
          difficulty: action.difficulty || 'easy',
        });
        qc.invalidateQueries({ queryKey: ['goals'] });
        return { ok: true, label: t('focusy_action_created_goal') };
      }
      if (action.type === 'create_habit') {
        const act = (activities || []).find((a) => a.name === action.activity_name);
        if (!act || activityLimit.isLocked(act.id)) return { ok: false, label: t('focusy_action_no_activity') };
        const name = String(action.name || '').trim().slice(0, 120);
        if (!name) return { ok: false, label: t('focusy_action_unknown') };
        const days = Array.isArray(action.days) ? [...new Set(action.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
        await base44.entities.SmallHabit.create({
          activity_id: act.id,
          name,
          times: sortTimes(action.times).slice(0, 6),
          repeat_days: days.length && days.length < 7 ? days : null,
        });
        qc.invalidateQueries({ queryKey: ['smallHabits'] });
        return { ok: true, label: t('focusy_action_created_habit') };
      }
      if (action.type === 'create_task') {
        await base44.entities.TaskItem.create({
          title: action.title,
          type: action.task_type || 'todo',
          due_date: action.due_date || undefined,
          due_time: /^[0-2]\d:[0-5]\d$/.test(action.due_time || '') ? action.due_time : undefined,
          notes: action.notes || undefined,
          status: 'active',
        });
        qc.invalidateQueries({ queryKey: ['tasks'] });
        return { ok: true, label: t('focusy_action_created_task') };
      }
      if (action.type === 'create_event') {
        await base44.entities.TaskItem.create({
          title: action.title,
          type: action.task_type || 'meeting',
          due_date: action.due_date || undefined,
          due_time: /^[0-2]\d:[0-5]\d$/.test(action.due_time || '') ? action.due_time : undefined,
          notes: action.notes || undefined,
          status: 'active',
        });
        qc.invalidateQueries({ queryKey: ['tasks'] });
        return { ok: true, label: t('focusy_action_created_event') };
      }
      if (action.type === 'create_homework') {
        await base44.entities.Homework.create({
          subject: action.subject,
          title: action.title,
          due_date: action.due_date || undefined,
          difficulty: action.difficulty || 'medium',
          status: 'pending',
        });
        qc.invalidateQueries({ queryKey: ['homeworks'] });
        return { ok: true, label: t('focusy_action_created_homework') };
      }
      return { ok: false, label: t('focusy_action_unknown') };
    } catch (e) {
      console.error('Focusy action error', e);
      return { ok: false, label: t('focusy_action_error') };
    }
  }, [activities, qc, t, isPremium, user?.id, customFoods, bodyFuelEntries]);

  const sendMessage = useCallback(async (text) => {
    if (!text.trim() || loading || !canSend) return;
    const userMsg = { role: 'user', content: text.trim() };
    setMessages((m) => [...m, userMsg]);
    setInput('');
    setLoading(true);
    setActionResults([]);
    setPendingActions([]);

    try {
      const context = buildContext({ settings, activities, ratings, gymSessions, bodyFuelEntries, dayEntries, lifeStats, goals, workDayLogs, subjects, lessonGrades, verifiche, gradeGoals, homeworks });
      // Il piano gratuito del servizio AI accetta circa 8000 token al minuto (domanda + risposta):
      // la conversazione si accorcia e la parte sul cibo (lunga) c'e' solo quando si parla di cibo.
      const conversationHistory = messages.slice(-6)
        .map((m) => `${m.role === 'user' ? 'Utente' : 'Focusy'}: ${String(m.content).slice(0, 500)}`)
        .join('\n');
      const recentText = [text, ...messages.slice(-2).map((m) => m.content)].join(' ');
      const foodTalk = FOOD_TALK_RE.test(recentText);
      const foodSection = foodTalk
        ? buildFoodSection({ isPremium, bodyFuelEntries, customFoods })
        : `=== REGISTRO CIBO ===\n${isPremium ? "Se l'utente racconta cosa ha mangiato, rispondi che puo' dirtelo e lo registri (lo vedrai al prossimo messaggio con la lista degli alimenti)." : "Il registro cibo e' una funzione Premium: non usare log_food."}`;
      const tasksSection = buildTasksSection(tasks, activities);
      const timetableSummary = buildTimetableSummary(timetable);
      const timetableSection = timetableSummary
        ? `=== ORARIO SCOLASTICO SETTIMANALE ===\n${timetableSummary}\nUsalo per sapere cosa ha l'utente oggi/domani, per proporre quando studiare e per i compiti: se dice "per la prossima lezione di X" usa la data indicata sopra come due_date.`
        : '';
      const sensed = buildSensedSummary();
      const sensedSection = sensed
        ? `=== ATTIVITA' RILEVATE DA SALUTE/MOVIMENTO (ultimi 14 giorni, dal telefono dell'utente) ===\n${sensed}\nUsale per commentare la costanza (es. quante volte si e' allenato questa settimana) e per confrontarle con la scheda e con quello che l'utente dice: se afferma di aver fatto qualcosa che qui non risulta, faglielo notare con gentilezza e senza accusarlo.`
        : '';
      const memorySection = settings?.focusy_memory
        ? `=== COSA RICORDI DELL'UTENTE (detto da lui in precedenza) ===\n${settings.focusy_memory}\nTienilo presente nei consigli senza ripeterlo a ogni risposta.`
        : '';
      const prompt = `${context}\n\n${memorySection}\n\n${tasksSection}\n\n${foodSection}\n\n${timetableSection}\n\n${sensedSection}\n\nCONVERSAZIONE:\n${conversationHistory}\nUtente: ${text.trim()}`;

      const response = await base44.integrations.Core.InvokeLLM({
        prompt,
        model: 'gpt_5_4',
        response_json_schema: RESPONSE_SCHEMA,
        max_output_tokens: foodTalk ? 900 : 1100,
        reasoning: 'medium',
      });

      const reply = response?.reply || 'Scusa, non sono riuscito a rispondere.';
      const actions = response?.actions || [];

      // Il cibo raccontato si registra subito (e' quello che l'utente ha chiesto); tutto il resto
      // e' una proposta che l'utente conferma con un tocco (1.5: niente piu' cose aggiunte a caso).
      const results = [];
      const proposals = [];
      for (const action of actions) {
        if (action?.type === 'log_food' || action?.type === 'edit_food') results.push(await executeAction(action));
        else if (action?.type) proposals.push(action);
      }

      setMessages((m) => [...m, { role: 'assistant', content: reply }]);
      if (results.length) setActionResults(results);
      setPendingActions(proposals);

      const newCount = incDailyCount();
      setDailyCount(newCount);
    } catch (e) {
      console.error('Focusy error', e);
      setMessages((m) => [...m, { role: 'assistant', content: t('focusy_error_retry') }]);
    } finally {
      setLoading(false);
    }
  }, [loading, canSend, isPremium, customFoods, timetable, tasks, messages, settings, activities, ratings, gymSessions, bodyFuelEntries, dayEntries, lifeStats, goals, workDayLogs, subjects, lessonGrades, verifiche, gradeGoals, homeworks, executeAction]);

  sendRef.current = sendMessage;

  useEffect(() => {
    if (initialPrompt && open && !sentInitialRef.current) {
      sentInitialRef.current = true;
      sendMessage(initialPrompt);
    }
  }, [initialPrompt, open, sendMessage]);

  const runRoutineOptimization = useCallback(async () => {
    if (loading || !canSend) return;
    setLoading(true);
    setActionResults([]);

    setMessages((m) => [...m, { role: 'user', content: t('focusy_sugg_routine') }]);

    try {
      const conversation = await base44.agents.createConversation({
        agent_name: 'routine_optimizer',
        metadata: { name: 'Routine Optimization' },
      });

      await base44.agents.addMessage(conversation, {
        role: 'user',
        content: 'Analizza i miei DayEntry (voti giornalieri, pensieri) e BodyFuelEntry (alimentazione, sonno, peso) e dammi suggerimenti personalizzati per ottimizzare la mia routine quotidiana. Sii specifico e cita i miei dati reali.',
      });

      let lastContent = '';
      let lastUpdateTime = Date.now();

      const unsubscribe = base44.agents.subscribeToConversation(conversation.id, (data) => {
        const msgs = data.messages || [];
        const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
        if (lastAssistant && lastAssistant.content && lastAssistant.content !== lastContent) {
          lastContent = lastAssistant.content;
          lastUpdateTime = Date.now();
          setMessages((m) => {
            const newMsgs = [...m];
            const idx = newMsgs.findIndex((msg) => msg._routineOpt);
            const msgObj = { role: 'assistant', content: lastContent, _routineOpt: true };
            if (idx >= 0) newMsgs[idx] = msgObj;
            else newMsgs.push(msgObj);
            return newMsgs;
          });
        }
      });

      // Wait for response to stabilize (no updates for 3s) or timeout at 45s
      const startTime = Date.now();
      while (Date.now() - startTime < 45000) {
        await new Promise((r) => setTimeout(r, 1000));
        if (lastContent && Date.now() - lastUpdateTime > 3000) break;
      }

      unsubscribe();
      const newCount = incDailyCount();
      setDailyCount(newCount);
    } catch (e) {
      console.error('Routine optimizer error', e);
      setMessages((m) => [...m, { role: 'assistant', content: 'Scusa, c\'è stato un errore nell\'analisi della routine. Riprova tra un momento.' }]);
    } finally {
      setLoading(false);
    }
  }, [loading, canSend, t]);

  const limitLabel = isGuest
    ? t('guest_logged')
    : isPremium
    ? t('focusy_unlimited')
    : `${messagesLeft}/${limit} ${t('focusy_messages_left')}`;

  const allSuggestions = [...SUGGESTIONS, ...ACTION_SUGGESTIONS];

  const messagesBody = (
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-hide">
      {messages.length === 0 && isGuest && (
        <div className="flex flex-col items-center justify-center h-full text-center gap-3 py-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-foreground text-background">
            <Lock size={28} />
          </div>
          <div>
            <p className="text-xl font-bold mb-2">{t('focusy_guest_title')}</p>
            <p className="text-xs text-muted-foreground max-w-[260px]">{t('focusy_guest_desc')}</p>
          </div>
          <a
            href="/login"
            className="mt-2 rounded-xl bg-foreground px-5 py-2.5 text-sm font-bold text-background"
          >
            {t('focusy_guest_btn')}
          </a>
        </div>
      )}
      {messages.length === 0 && !isGuest && (
        <div className="flex flex-col items-center justify-center h-full text-center gap-3 py-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-foreground text-background">
            <Sparkles size={28} />
          </div>
          <div>
            <p className="text-sm font-bold mb-1">{t('focusy_welcome_title')}</p>
            <p className="text-xs text-muted-foreground max-w-[260px]">{t('focusy_welcome_desc')}</p>
          </div>
          <div className="grid grid-cols-1 gap-2 w-full mt-2">
            {allSuggestions.map((s) => (
              <button
                key={s.key}
                onClick={() => s.isRoutine ? runRoutineOptimization() : sendMessage(s.text)}
                disabled={!canSend}
                className="text-left rounded-xl border border-border bg-background p-3 text-xs text-foreground hover:bg-accent/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {t(s.key)}
              </button>
            ))}
          </div>
        </div>
      )}
      {messages.map((m, i) => (
        <div key={i} className={`flex gap-2.5 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
          <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${m.role === 'user' ? 'bg-muted' : 'bg-foreground text-background'}`}>
            {m.role === 'user' ? <User size={14} /> : <Bot size={14} />}
          </div>
          <div className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm ${m.role === 'user' ? 'bg-foreground text-background' : 'bg-muted text-foreground'}`}>
            <p className="whitespace-pre-wrap">{m.content}</p>
          </div>
        </div>
      ))}
      {pendingActions.length > 0 && (
        <div className="flex gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
            <Sparkles size={14} />
          </div>
          <div className="min-w-0 flex-1 rounded-2xl border border-border bg-card px-3.5 py-3">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t('focusy_propose_title')}</p>
            <div className="mb-3 space-y-1">
              {pendingActions.map((a, i) => (
                <p key={i} className="text-sm">
                  <span className="text-muted-foreground">{t('focusy_propose_' + a.type) !== 'focusy_propose_' + a.type ? t('focusy_propose_' + a.type) : a.type}:</span>{' '}
                  <span className="font-semibold">{a.name || a.title || a.subject || ''}</span>
                  {a.type === 'create_habit' && Array.isArray(a.times) && a.times.length > 0 && <span className="text-muted-foreground"> · {a.times.join(', ')}</span>}
                  {(a.type === 'create_task' || a.type === 'create_event') && a.due_date && <span className="text-muted-foreground"> · {a.due_date}{a.due_time ? ` ${a.due_time}` : ''}</span>}
                  {a.activity_name && <span className="text-muted-foreground"> · {a.activity_name}</span>}
                </p>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  const list = pendingActions;
                  setPendingActions([]);
                  const res = [];
                  for (const a of list) res.push(await executeAction(a));
                  setActionResults(res);
                }}
                className="flex-1 rounded-xl bg-foreground py-2 text-sm font-semibold text-background active:scale-[0.98]"
              >
                {t('focusy_propose_confirm')}
              </button>
              <button onClick={() => setPendingActions([])} className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-muted-foreground">
                {t('focusy_propose_no')}
              </button>
            </div>
          </div>
        </div>
      )}
      {actionResults.length > 0 && (
        <div className="flex gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
            <CheckCircle size={14} />
          </div>
          <div className="rounded-2xl bg-muted px-3.5 py-2.5 space-y-1">
            {actionResults.map((r, i) => (
              <p key={i} className={`text-xs flex items-center gap-1.5 ${r.ok ? 'text-foreground' : 'text-destructive'}`}>
                {r.ok ? <CheckCircle size={12} /> : <X size={12} />}
                {r.label}
              </p>
            ))}
          </div>
        </div>
      )}
      {loading && (
        <div className="flex gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
            <Bot size={14} />
          </div>
          <div className="rounded-2xl bg-muted px-3.5 py-2.5">
            <Loader2 size={14} className="animate-spin text-muted-foreground" />
          </div>
        </div>
      )}
      {!canSend && !isGuest && !loading && (
        <div className="flex flex-col items-center gap-2 py-4 text-center">
          <Lock size={24} className="text-muted-foreground" />
          <p className="text-xs text-muted-foreground max-w-[240px]">{t('focusy_limit_reached')}</p>
          <a href="/profilo" className="text-xs font-semibold text-foreground underline">{t('focusy_unlock_more')}</a>
        </div>
      )}
    </div>
  );

  const inputBar = (
    <div className="p-3 border-t border-border">
      {holdListening && (
        <p className="mb-2 flex items-center justify-center gap-2 text-xs font-medium text-muted-foreground animate-pulse">
          <Mic size={14} /> {t('focusy_hold_hint')}
        </p>
      )}
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-background pr-2 pl-4">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(input); } }}
          placeholder={canSend ? t('focusy_input_ph') : t('focusy_limit_reached')}
          disabled={loading || !canSend}
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground disabled:opacity-50"
        />
        {dictationAvailable && (
          <button
            onClick={toggleDictation}
            disabled={loading || !canSend}
            aria-label={listening ? t('focusy_voice_stop') : t('focusy_voice_start')}
            className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 disabled:opacity-30 ${listening ? 'bg-destructive text-destructive-foreground animate-pulse' : 'bg-muted text-foreground'}`}
          >
            {listening ? <Square size={14} fill="currentColor" /> : <Mic size={16} />}
          </button>
        )}
        <button
          onClick={() => sendMessage(input)}
          disabled={loading || !input.trim() || !canSend}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-foreground text-background disabled:opacity-30 shrink-0"
        >
          <Send size={16} />
        </button>
      </div>
    </div>
  );

  if (inline) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-foreground text-background">
              <Sparkles size={16} />
            </div>
            <p className="text-sm font-bold">Focusy</p>
          </div>
          <span className={`text-[10px] font-semibold px-2 py-1 rounded-full ${canSend ? 'bg-muted text-muted-foreground' : 'bg-destructive/15 text-destructive'}`}>
            {limitLabel}
          </span>
        </div>
        {messagesBody}
        {!isGuest && inputBar}
      </div>
    );
  }

  return (
    <>
      {!hideTrigger && (
      <button
        onClick={() => setOpen(true)}
        className="w-full mt-4 rounded-2xl border border-border bg-gradient-to-br from-foreground/[0.06] to-foreground/[0.02] p-4 flex items-center gap-3 hover:from-foreground/[0.1] hover:to-foreground/[0.04] transition-colors"
      >
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-foreground text-background">
          <Sparkles size={22} />
        </div>
        <div className="flex-1 text-left">
          <p className="text-sm font-bold">Focusy</p>
          <p className="text-xs text-muted-foreground">{t('focusy_subtitle')}</p>
        </div>
        <span className="text-xs font-semibold text-muted-foreground">{t('focusy_open')}</span>
      </button>
      )}

      {createPortal(
        <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-background/90 backdrop-blur-md"
          >
            <motion.div
              initial={{ y: '100%', opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: '100%', opacity: 0 }}
              transition={{ type: 'spring', stiffness: 200, damping: 26 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-border bg-card flex flex-col max-h-[85vh] h-[85vh] sm:h-[600px]"
            >
              {/* Header */}
              <div className="flex items-center justify-between p-4 border-b border-border">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-foreground text-background">
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <p className="text-sm font-bold">Focusy</p>
                    <p className="text-[11px] text-muted-foreground">{t('focusy_tagline')}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-semibold px-2 py-1 rounded-full ${canSend ? 'bg-muted text-muted-foreground' : 'bg-destructive/15 text-destructive'}`}>
                    {limitLabel}
                  </span>
                  <button onClick={() => setOpen(false)} className="rounded-full p-1.5 hover:bg-muted">
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Messages */}
              {messagesBody}

              {/* Input */}
              {!isGuest && inputBar}
            </motion.div>
          </motion.div>
        )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}