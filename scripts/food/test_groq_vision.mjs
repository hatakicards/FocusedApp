// Prova del riconoscimento foto con Groq (qwen) su piatti presi da Wikimedia Commons.
// Usa lo stesso prompt e la stessa pulizia della funzione vera (functions/api/food-photo.js).
// La chiave GROQ_API_KEY si legge da .dev.vars e non viene mai stampata.
// Uso: node scripts/food/test_groq_vision.mjs <file-risultati.json>
import fs from 'node:fs';
import { buildPrompt, extractJson, cleanItems } from '../../functions/api/food-photo.js';

const UA = 'FocusedFoodTest/1.0 (test script)';
const MODEL = 'qwen/qwen3.8-27b';
const WAIT_MS = 22_000; // piano gratuito: circa 8K token al minuto, una foto ne usa ~3-4K

const DISHES = [
  ['spaghetti_pomodoro', 'Spaghetti al pomodoro', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/89/Spaghetti_al_pomodoro_3.jpg/1280px-Spaghetti_al_pomodoro_3.jpg'],
  ['pizza_margherita', 'Pizza margherita', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d4/Margherita_Originale.JPG/1280px-Margherita_Originale.JPG'],
  ['lasagna', 'Lasagna bolognese', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/18/Lasagna_bolognese%2C_February_2012.jpg/1280px-Lasagna_bolognese%2C_February_2012.jpg'],
  ['risotto_milanese', 'Risotto alla milanese', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/83/Risotto_alla_Milanese.JPG/1280px-Risotto_alla_Milanese.JPG'],
  ['caesar_salad', 'Caesar salad', 'https://upload.wikimedia.org/wikipedia/commons/8/85/Caesar-salad.jpg'],
  ['hamburger_patatine', 'Hamburger con patatine', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d5/Homemade_hamburger_with_french_fries_in_Argentina.jpg/1280px-Homemade_hamburger_with_french_fries_in_Argentina.jpg'],
  ['salmone_patate_dolci', 'Salmone alla griglia con patate dolci', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d0/Liat_Portal_for_Foodie_Disorder_-_Grilled_salmon_with_sweet_potatoes.jpg/1280px-Liat_Portal_for_Foodie_Disorder_-_Grilled_salmon_with_sweet_potatoes.jpg'],
  ['colazione_inglese', 'Colazione inglese completa', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f4/Full-English-North-Wales.jpg/1280px-Full-English-North-Wales.jpg'],
  ['macedonia', 'Macedonia di frutta', 'https://upload.wikimedia.org/wikipedia/commons/3/3a/Fruit_salad_flanked_by_Sabre_flatware.jpg'],
  ['sushi', 'Piatto di sushi', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/48/Sushi_Plate_in_Organic_Sushi_Prague_4.jpg/1280px-Sushi_Plate_in_Organic_Sushi_Prague_4.jpg'],
  ['cotoletta', 'Cotoletta alla milanese', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2b/Cotoletta_alla_milanese.jpg/1280px-Cotoletta_alla_milanese.jpg'],
  ['yogurt_granola', 'Yogurt con granola e frutta', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Granola_and_Yogurt.jpg/1280px-Granola_and_Yogurt.jpg'],
  ['carbonara', 'Spaghetti alla carbonara', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2d/Spaghetti_alla_Carbonara_%28Madrid%29.JPG/1280px-Spaghetti_alla_Carbonara_%28Madrid%29.JPG'],
  ['caprese', 'Insalata caprese', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9c/Insalata_Caprese_%28from_Poznan%29.JPG/1280px-Insalata_Caprese_%28from_Poznan%29.JPG'],
  ['poke_salmone', 'Poke bowl al salmone', 'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/55/Salmon_Poke_Bowl_%28S%29_with_Spicy_mayo_sauce_-_Kitokito.jpg/1280px-Salmon_Poke_Bowl_%28S%29_with_Spicy_mayo_sauce_-_Kitokito.jpg'],
];
// Rifatti una seconda volta per vedere se la risposta cambia.
const REPEAT = ['spaghetti_pomodoro', 'hamburger_patatine', 'colazione_inglese', 'poke_salmone'];

function readKey() {
  const txt = fs.readFileSync('.dev.vars', 'utf8');
  const m = txt.match(/^GROQ_API_KEY\s*=\s*"?([^"\r\n]+)"?/m);
  if (!m) throw new Error('GROQ_API_KEY non trovata in .dev.vars');
  return m[1].trim();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchImage(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`immagine ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const mime = res.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
  return { data: buf.toString('base64'), mime, bytes: buf.length };
}

async function askGroq(key, mime, data) {
  const t0 = Date.now();
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1500,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: [
        { type: 'text', text: buildPrompt('it', '') },
        { type: 'image_url', image_url: { url: `data:${mime};base64,${data}` } },
      ] }],
    }),
  });
  const ms = Date.now() - t0;
  const body = await res.text();
  if (!res.ok) return { ok: false, status: res.status, ms, err: body.slice(0, 400) };
  const out = JSON.parse(body);
  const text = out.choices?.[0]?.message?.content || '';
  const parsed = extractJson(text);
  return {
    ok: !!parsed, ms, usage: out.usage,
    items: parsed ? cleanItems(parsed) : [], note: parsed?.note || '',
    rawItems: parsed?.items?.length ?? null,
    unparsed: parsed ? undefined : text.slice(0, 400),
  };
}

const outFile = process.argv[2];
const key = readKey();
const results = [];
// ONLY=id1,id2 per rifare solo alcuni piatti (una volta sola).
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const queue = only.length
  ? DISHES.filter((d) => only.includes(d[0])).map((d) => [...d, 1])
  : [...DISHES.map((d) => [...d, 1]), ...DISHES.filter((d) => REPEAT.includes(d[0])).map((d) => [...d, 2])];
for (let i = 0; i < queue.length; i += 1) {
  const [id, label, url, run] = queue[i];
  let r;
  try {
    const img = await fetchImage(url);
    r = await askGroq(key, img.mime, img.data);
    if (!r.ok && r.status === 429) { await sleep(60_000); r = await askGroq(key, img.mime, img.data); }
    r.imageKB = Math.round(img.bytes / 1024);
  } catch (e) {
    r = { ok: false, err: String(e.message || e) };
  }
  const kcal = (r.items || []).reduce((s, it) => s + Math.round((it.kcal * it.grams) / 100), 0);
  results.push({ id, label, url, run, ...r, totalKcalEstimate: kcal });
  console.log(`${i + 1}/${queue.length} ${id} run${run}: ${r.ok ? `${(r.items || []).length} alimenti, ${kcal} kcal, ${r.ms} ms` : `ERRORE ${r.status || ''} ${(r.err || r.unparsed || '').slice(0, 120)}`}`);
  fs.writeFileSync(outFile, JSON.stringify(results, null, 2));
  if (i < queue.length - 1) await sleep(WAIT_MS);
}
console.log('fatto');
