import Anthropic from '@anthropic-ai/sdk';
import { getSupabaseAdmin, getUserFromRequest, jsonResponse } from './_shared/supabaseAdmin.js';

// Foto del piatto -> alimenti, grammi stimati e valori per 100 g.
// Il modello che guarda la foto si sceglie dalle variabili di Cloudflare Pages, senza toccare il codice:
//   FOOD_VISION_PROVIDER = anthropic | groq   (se manca: Claude se c'e' la chiave, altrimenti Groq)
//   ANTHROPIC_API_KEY / GROQ_API_KEY
// Gemini non si usa: i termini dell'API Gemini vietano app usate da minori di 18 anni.
//   FOOD_VISION_MODEL    = id del modello (facoltativo, altrimenti il default del provider)
// L'app poi abbina ogni alimento al catalogo CIQUAL (src/lib/foodCatalog.js) per i valori veri;
// le stime del modello restano solo per cio' che nel catalogo non c'e'.
// La foto non viene salvata: passa al provider e basta.

const MAX_BASE64 = 4_000_000; // ~3 MB di immagine; l'app la riduce prima a 1024 px
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

const DEFAULT_MODELS = {
  anthropic: 'claude-haiku-5-5',
  groq: 'qwen/qwen3.8-27b',
};

const LANG_NAMES = { it: 'italiano', en: 'English', es: 'español', fr: 'français', de: 'Deutsch' };

export function buildPrompt(locale, hint) {
  const lang = LANG_NAMES[locale] || 'italiano';
  return `Sei un nutrizionista. Guarda la foto e riconosci quello che la persona sta per mangiare o bere: il piatto o la ciotola in primo piano, i contorni, il pane e i condimenti visibili, e la bevanda solo se e' chiaramente la sua (bicchiere pieno accanto al piatto).
NON contare: piatti di altre persone o sullo sfondo, bicchieri vuoti o d'acqua (l'acqua ha 0 kcal, non serve), bottiglie chiuse, decorazioni, contenitori (es. un'anguria svuotata usata come ciotola: conta la frutta dentro, non il guscio). Se non sei sicuro che una bevanda ci sia, non metterla.
Attenzione ai cibi bianchi e cremosi: yogurt (denso, in vasetto o coppa, spesso con frutta o granola) non e' latte; ricotta, mozzarella e burrata hanno consistenze diverse. Distingui patate e patate dolci (arancioni), fagiolini e asparagi, pomodoro grigliato e ketchup.
Per ogni alimento stima il peso in grammi di quello che si vede nel piatto (porzione reale, non 100 g). Usa i riferimenti visivi (piatto da 26 cm, posate, mani, confezioni).
Riferimenti di porzione: piatto di pasta normale 90 g secca = circa 200 g cotta; riso porzione 80 g secco = 210 g cotto; fetta di pane 35 g; petto di pollo 150 g; bistecca 200 g; filetto di pesce 180 g; uovo 55 g; mela 180 g; banana 120 g; pizza margherita intera 330 g; cucchiaio d'olio 10 g; lattina 330 g.
I piatti composti scomponili in ingredienti solo quando si distinguono bene (es. pasta al pomodoro = pasta cotta + sugo di pomodoro + olio); un piatto unico tipo lasagna, pizza, panino, sushi, kebab, torta lascialo intero.
Per ogni alimento dai:
- "name": nome breve e chiaro in ${lang}, come lo direbbe una persona ("Spaghetti al pomodoro", "Petto di pollo alla griglia").
- "name_en": lo stesso nome in inglese semplice, stile tabella nutrizionale ("Dried pasta, cooked", "Chicken, breast, grilled", "Tomato sauce").
- "grams": peso stimato in grammi (numero intero).
- "kcal", "protein", "carbs", "lipids": valori PER 100 g dell'alimento cosi' com'e' nel piatto (cotto se e' cotto), coerenti: kcal circa = 4*proteine + 4*carboidrati + 9*grassi.
- "confidence": "alta", "media" o "bassa".
Se nella foto non c'e' cibo, restituisci "items" vuoto e spiega in "note".
In "note" (in ${lang}, massimo una frase) di' cosa non era sicuro, per esempio l'olio che non si vede.${hint ? `\nL'utente aggiunge: "${hint.slice(0, 200)}"` : ''}
Rispondi SOLO con JSON: {"items":[{"name":"","name_en":"","grams":0,"kcal":0,"protein":0,"carbs":0,"lipids":0,"confidence":"media"}],"note":""}`;
}

function pickProvider(env) {
  const wanted = String(env.FOOD_VISION_PROVIDER || '').toLowerCase();
  const has = { anthropic: !!env.ANTHROPIC_API_KEY, groq: !!env.GROQ_API_KEY };
  if (wanted && has[wanted]) return wanted;
  return ['anthropic', 'groq'].find((p) => has[p]) || null;
}

export function extractJson(text) {
  if (!text) return null;
  const s = String(text).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(s); } catch { /* sotto */ }
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) {
    try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
  }
  return null;
}

// Claude con la libreria ufficiale di Anthropic. Output strutturato (lo schema sotto garantisce
// JSON valido) e sforzo "low": per riconoscere un piatto basta, e costa meno.
const ITEMS_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          name_en: { type: 'string' },
          grams: { type: 'number' },
          kcal: { type: 'number' },
          protein: { type: 'number' },
          carbs: { type: 'number' },
          lipids: { type: 'number' },
          confidence: { type: 'string', enum: ['alta', 'media', 'bassa'] },
        },
        required: ['name', 'name_en', 'grams', 'kcal', 'protein', 'carbs', 'lipids', 'confidence'],
        additionalProperties: false,
      },
    },
    note: { type: 'string' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
};

async function callAnthropic({ env, model, mime, data, prompt }) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  try {
    const response = await client.messages.create({
      model,
      max_tokens: 16000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ITEMS_SCHEMA } },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mime, data } },
          { type: 'text', text: prompt },
        ],
      }],
    });
    if (response.stop_reason === 'refusal') {
      return { ok: false, status: 422, errText: `refusal: ${response.stop_details?.category || ''}` };
    }
    const text = response.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { ok: true, text, usage: response.usage };
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return { ok: false, status: 429, errText: error.message };
    if (error instanceof Anthropic.APIError) return { ok: false, status: error.status || 502, errText: error.message };
    throw error;
  }
}

async function callGroqVision({ env, model, mime, data, prompt }) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model,
      max_tokens: 1500,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: `data:${mime};base64,${data}` } },
        ],
      }],
    }),
  });
  if (!res.ok) return { ok: false, status: res.status, errText: await res.text() };
  const out = await res.json();
  return { ok: true, text: out.choices?.[0]?.message?.content || '' };
}

const CALLERS = { anthropic: callAnthropic, groq: callGroqVision };

const num = (v, max) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 10) / 10, max) : null;
};

export function cleanItems(raw) {
  const items = Array.isArray(raw?.items) ? raw.items : [];
  return items
    .map((it) => {
      const grams = Math.round(Number(it.grams) || 0);
      const kcal = num(it.kcal, 900);
      const protein = num(it.protein, 100);
      const carbs = num(it.carbs, 100);
      const lipids = num(it.lipids, 100);
      const name = String(it.name || '').trim().slice(0, 80);
      if (!name || grams <= 0 || grams > 3000 || [kcal, protein, carbs, lipids].includes(null)) return null;
      return {
        name,
        name_en: String(it.name_en || '').trim().slice(0, 100),
        grams,
        kcal, protein, carbs, lipids,
        confidence: ['alta', 'media', 'bassa'].includes(it.confidence) ? it.confidence : 'media',
      };
    })
    .filter(Boolean)
    .slice(0, 12);
}

export async function onRequestPost({ request, env }) {
  try {
    const supabaseAdmin = getSupabaseAdmin(env);
    const user = await getUserFromRequest(request, supabaseAdmin);
    if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const { image, mime = 'image/jpeg', locale = 'it', hint = '' } = await request.json();
    if (!image || typeof image !== 'string') return jsonResponse({ error: 'missing image' }, 400);
    if (!ALLOWED_MIME.includes(mime)) return jsonResponse({ error: 'unsupported image type' }, 400);
    const data = image.replace(/^data:[^;]+;base64,/, '');
    if (data.length > MAX_BASE64) return jsonResponse({ error: 'image too large' }, 413);

    const provider = pickProvider(env);
    if (!provider) return jsonResponse({ error: 'no vision provider configured' }, 500);
    const model = env.FOOD_VISION_MODEL || DEFAULT_MODELS[provider];

    const result = await CALLERS[provider]({ env, model, mime, data, prompt: buildPrompt(locale, String(hint || '')) });
    if (!result.ok) {
      console.error('food-photo: provider error', provider, result.status, String(result.errText).slice(0, 500));
      const status = result.status === 429 ? 429 : 502;
      // Groq gratuito: limite di token o richieste al giorno (TPD/RPD) finito -> l'app lo dice chiaro.
      const daily = status === 429 && /per day|TPD|RPD|daily/i.test(String(result.errText));
      return jsonResponse({ error: daily ? 'daily_limit' : (status === 429 ? 'busy' : 'vision request failed') }, status);
    }

    const parsed = extractJson(result.text);
    if (!parsed) {
      console.error('food-photo: unparsable output', provider, String(result.text).slice(0, 500));
      return jsonResponse({ error: 'vision output not readable' }, 502);
    }
    return jsonResponse({ items: cleanItems(parsed), note: String(parsed.note || '').slice(0, 300), provider });
  } catch (error) {
    console.error('food-photo error', error);
    return jsonResponse({ error: 'server error' }, 500);
  }
}
