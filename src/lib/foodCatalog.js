import { useEffect, useState } from 'react';
import { FOODS } from '@/lib/foodDatabase';

// Catalogo grande dei cibi: tabella CIQUAL 2020 (Anses, licenza CC BY 4.0), 2.909 alimenti
// con nomi italiani e inglesi e valori per 100 g. Sta in public/data e si scarica solo
// quando serve (ricerca o foto); il service worker lo tiene in cache.
// Fonte da citare: "Anses. 2020. Ciqual French food composition table."
const CATALOG_URL = '/data/foods-ciqual-v1.json';

let catalogPromise = null;
let catalogCache = null;

export function loadFoodCatalog() {
  if (catalogCache) return Promise.resolve(catalogCache);
  if (!catalogPromise) {
    catalogPromise = fetch(CATALOG_URL)
      .then((r) => {
        if (!r.ok) throw new Error(`catalog ${r.status}`);
        return r.json();
      })
      .then((data) => {
        catalogCache = (data.foods || []).map((f) => ({ ...f, _it: norm(f.it), _en: norm(f.en) }));
        return catalogCache;
      })
      .catch((e) => {
        catalogPromise = null;
        throw e;
      });
  }
  return catalogPromise;
}

export function useFoodCatalog(enabled = true) {
  const [foods, setFoods] = useState(catalogCache);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    // Gia' scaricato da un altro componente: basta prenderlo.
    if (catalogCache) {
      setFoods(catalogCache);
      return undefined;
    }
    let alive = true;
    loadFoodCatalog()
      .then((f) => { if (alive) setFoods(f); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [enabled]);
  return { foods, loading: enabled && !foods && !error, error };
}

export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim();
}

// Nome da mostrare: italiano per l'italiano, inglese per le altre lingue (per ora).
export function catalogName(food, locale) {
  return locale === 'it' ? food.it : food.en;
}

// Parole che spostano il risultato: chi cerca "pollo" vuole il pollo semplice prima delle
// preparazioni confezionate, e prima il cotto/crudo generico che i casi strani.
const PENALTY_WORDS = ['confezionat', 'prepacked', 'in scatola', 'canned', 'liofilizzat', 'dehydrated', 'surgelat', 'frozen', 'label rouge', 'bio '];

function scoreFood(f, tokens, field) {
  const name = f[field];
  let score = 0;
  for (const tk of tokens) {
    const idx = name.indexOf(tk);
    if (idx < 0) return -1;
    score += idx === 0 ? 30 : (name[idx - 1] === ' ' ? 18 : 6);
  }
  score -= name.length / 8;
  for (const w of PENALTY_WORDS) if (name.includes(w)) score -= 6;
  if (name.includes('media') || name.includes('average')) score += 4;
  return score;
}

// Cerca tra lista fissa (72), cibi personali e catalogo. Restituisce oggetti uniformi:
// { id, name, category, kcal, protein, carbs, lipids, source: 'base' | 'personal' | 'catalog' }.
export function searchFoods(query, { catalog, customFoods = [], locale = 'it', category = '', limit = 40 } = {}) {
  const tokens = norm(query).split(' ').filter(Boolean);
  const field = locale === 'it' ? '_it' : '_en';
  const out = [];

  const base = [
    ...FOODS.map((f) => ({ ...f, source: 'base' })),
    ...(customFoods || []).map((f) => ({ ...f, category: 'personal', source: 'personal' })),
  ];
  for (const f of base) {
    if (category && f.category !== category) continue;
    const n = norm(f.name);
    if (!tokens.length) { out.push({ f, s: 0 }); continue; }
    const s = scoreFood({ _x: n }, tokens, '_x');
    if (s >= 0 || tokens.every((tk) => n.includes(tk))) out.push({ f, s: s + 10 });
  }

  if (catalog && category !== 'personal') {
    for (const c of catalog) {
      if (category && c.c !== category) continue;
      const s = tokens.length ? scoreFood(c, tokens, field) : 0;
      if (tokens.length && s < 0) continue;
      out.push({
        f: {
          id: c.id, name: catalogName(c, locale), category: c.c,
          kcal: c.kcal, protein: c.protein, carbs: c.carbs, lipids: c.lipids, source: 'catalog',
        },
        s,
      });
    }
  }

  if (tokens.length) out.sort((a, b) => b.s - a.s);
  return out.slice(0, limit).map((x) => x.f);
}

// Voce del registro per un alimento trovato: per il catalogo e la foto salva anche nome e
// valori, cosi' i totali non dipendono dal catalogo caricato.
export function makeLogItem(food, grams) {
  const item = { food_id: food.id, grams, _id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
  if (food.source === 'catalog' || food.source === 'photo') {
    item.name = food.name;
    item.kcal = food.kcal;
    item.protein = food.protein;
    item.carbs = food.carbs;
    item.lipids = food.lipids;
  }
  return item;
}

// Miglior corrispondenza nel catalogo per un cibo riconosciuto dalla foto (nome inglese e
// italiano). Se nessuna parola combacia restituisce null e si usano le stime del modello.
// Nel piatto il cibo e' quasi sempre cotto: se il nome non dice "crudo", le voci crude perdono punti
// e quelle col metodo di cottura giusto ne guadagnano.
const COOK_WORDS = ['cooked', 'grilled', 'roasted', 'baked', 'fried', 'boiled', 'steamed', 'braised', 'sauteed', 'pan fried'];
// Parole "neutre" del catalogo che non contano come differenze rispetto al nome cercato.
const NEUTRAL = new Set(['and', 'or', 'with', 'w', 'without', 'wo', 'of', 'in', 'the', 'a', 'pulp', 'peel', 'skin', 'flesh', 'raw', 'cooked', 'average', 'food', 'type', 'style', 'all', 'types', 'e', 'g', 'unsalted', 'salted', 'plain']);
// Parole della voce del catalogo che il nome cercato non ha ("tart", "nectar", "prepacked"...).
function extraWords(c, q) {
  const qWords = new Set(q.split(' '));
  let extra = 0;
  for (const w of c._en.split(' ')) {
    if (w.length > 2 && !NEUTRAL.has(w) && !COOK_WORDS.includes(w) && !qWords.has(w) && !qWords.has(`${w}s`) && !qWords.has(w.replace(/s$/, ''))) {
      // Le voci industriali pesano doppio: dal piatto fotografato non si capisce che sia confezionato.
      extra += HEAVY.has(w) ? 2 : 1;
    }
  }
  return extra;
}

const HEAVY = new Set(['prepacked', 'canned', 'dehydrated', 'reconstituted', 'frozen', 'instant', 'powder']);

// Ogni parola cercata deve essere una parola intera della voce (anche al plurale):
// "water" non trova "watercress".
function wordStartMatch(name, tokens) {
  const words = new Set(name.split(' '));
  return tokens.every((tk) => words.has(tk) || words.has(`${tk}s`) || words.has(`${tk}es`) || words.has(tk.replace(/e?s$/, '')));
}

function cookAdjust(c, q) {
  const qRaw = /\braw\b|\bcrud/.test(q);
  let adj = 0;
  // Frutta e verdura si mangiano spesso crude: per loro "crudo" non e' un difetto.
  const rawOk = c.c === 'frutta' || c.c === 'verdura';
  if (!qRaw && !rawOk && (/\braw\b/.test(c._en))) adj -= 15;
  // Ogni parola in piu' rispetto al nome cercato ("tart", "nectar", "jam") toglie punti.
  // Al massimo -9, cosi' i nomi lunghi e descrittivi non perdono contro voci sbagliate ma corte.
  adj -= Math.min(3, extraWords(c, q)) * 3;
  if (qRaw && (/\braw\b/.test(c._en))) adj += 12;
  // Polveri, liofilizzati e secchi solo se il nome lo dice (un cappuccino nel piatto e' gia' pronto).
  if (!/powder|dried|dehydrat|polvere|secc/.test(q) && /powder|dehydrated|\bdried\b/.test(c._en)) adj -= 14;
  for (const w of COOK_WORDS) if (q.includes(w) && c._en.includes(w)) adj += 8;
  if (!qRaw && c._en.includes('cooked')) adj += 3;
  return adj;
}

export function matchCatalog(catalog, { name_en, name_it }, locale = 'it') {
  if (!catalog) return null;
  const qAll = norm(`${name_en} ${name_it}`);
  const tryQuery = (q, field) => {
    const tokens = norm(q).split(' ').filter((t) => t.length > 2 && !COOK_WORDS.includes(t) && t !== 'raw');
    if (!tokens.length) return null;
    // Prima tutte le parole, poi (con 3 o piu' parole) le prime due. Mai una parola sola presa
    // da un nome lungo: "insalata di pollo" non deve diventare "pollo".
    const tries = tokens.length >= 3 ? [tokens.length, 2] : [tokens.length];
    for (const n of tries) {
      const sub = tokens.slice(0, n);
      let best = null;
      for (const c of catalog) {
        if (!wordStartMatch(c[field], sub)) continue;
        // Voce con piu' di una parola in piu' ("Risotto ai frutti di mare, confezionato" per
        // "Risotto"): meglio la stima del modello che un piatto diverso.
        if (extraWords(c, qAll) > 2) continue;
        let s = scoreFood(c, sub, field);
        if (s < 0) continue;
        s += cookAdjust(c, qAll);
        if (!best || s > best.s) best = { c, s };
      }
      if (best) return best.c;
    }
    return null;
  };
  const c = tryQuery(name_en, '_en') || tryQuery(name_it, '_it');
  if (!c) return null;
  return {
    id: c.id, name: catalogName(c, locale), category: c.c,
    kcal: c.kcal, protein: c.protein, carbs: c.carbs, lipids: c.lipids, source: 'catalog',
  };
}
