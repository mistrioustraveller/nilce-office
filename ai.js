// Text AI. The default mode ("auto") needs no setup: it uses the free model downloaded inside the app,
// then Ollama if it is running, then a free online service. Errors are written in Spanish for the user.
const local = require('./localai');

class AiError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

const MSG = {
  noAi: 'No hay una IA disponible todavía. Descarga la IA gratuita (funciona sin conexión y sin claves) desde Ajustes de IA, o conecta Ollama o una clave en línea.',
  busy: 'El servicio gratuito en línea está ocupado (solo permite una respuesta cada 45 segundos). Espera un momento y vuelve a intentarlo, o descarga la IA gratuita para usarla sin límites y sin conexión.',
  offline: 'No se pudo conectar a internet. Comprueba tu conexión, o descarga la IA gratuita para usarla sin conexión.',
  ollamaDown: 'No se pudo conectar con Ollama. Comprueba que esté instalado y abierto, o usa la IA gratuita incluida en la app.',
  badKey: 'El servicio en línea rechazó la clave. Revisa la clave y el modelo en Ajustes de IA.'
};

const isNetworkError = (err) => /fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|network|terminated|socket|aborted|timeout/i.test(String(err && (err.message + ' ' + (err.cause && err.cause.message))));

async function readJson(res) {
  const text = await res.text();
  try { return JSON.parse(text); } catch { return { raw: text }; }
}

async function viaOllama(s, system, user, schema) {
  let res;
  try {
    res = await fetch(`${s.ollamaUrl.replace(/\/$/, '')}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(300000),
      body: JSON.stringify({ model: s.ollamaModel, stream: false, ...(schema ? { format: schema } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: user }] })
    });
  } catch (err) { throw new AiError(MSG.ollamaDown, 'UNAVAILABLE'); }
  const json = await readJson(res);
  if (!res.ok) {
    if (res.status === 404 || /not found/i.test(json.error || '')) {
      throw new AiError(`Ollama no tiene el modelo "${s.ollamaModel}". Descárgalo con el comando: ollama pull ${s.ollamaModel}. O usa la IA gratuita incluida en la app.`, 'UNAVAILABLE');
    }
    throw new AiError(`Ollama devolvió un error: ${json.error || res.status}`, 'FAILED');
  }
  return json.message.content.trim();
}

async function viaAnthropic(s, system, user) {
  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(180000),
      body: JSON.stringify({ model: s.apiModel, max_tokens: 4096, system, messages: [{ role: 'user', content: user }] })
    });
  } catch (err) { throw new AiError(MSG.offline, 'UNAVAILABLE'); }
  const json = await readJson(res);
  if (res.status === 401 || res.status === 403) throw new AiError(MSG.badKey, 'FAILED');
  if (!res.ok) throw new AiError(`El servicio en línea devolvió un error: ${json.error?.message || res.status}`, 'FAILED');
  return json.content.map((b) => b.text || '').join('').trim();
}

async function viaOpenAi(s, base, key, model, system, user, extra = {}, timeout = 180000) {
  let res;
  try {
    res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, signal: AbortSignal.timeout(timeout),
      body: JSON.stringify({ ...(model ? { model } : {}), messages: [{ role: 'system', content: system }, { role: 'user', content: user }], ...extra })
    });
  } catch (err) { throw new AiError(MSG.offline, 'UNAVAILABLE'); }
  const json = await readJson(res);
  if (res.status === 401 || res.status === 403) throw new AiError(MSG.badKey, 'FAILED');
  if (res.status === 402 || res.status === 429 || res.status === 503) {
    const wait = Number(/retry after (\d+)s/i.exec(JSON.stringify(json))?.[1] || res.headers.get('retry-after') || 0);
    const e = new AiError(MSG.busy, 'BUSY');
    e.wait = wait;
    throw e;
  }
  if (!res.ok) throw new AiError(`El servicio en línea devolvió un error: ${json.error?.message || res.status}`, 'FAILED');
  return json.choices[0].message.content.trim();
}

// Free online service (no key). It allows one answer every ~45 s, so wait and retry once or twice.
async function viaFreeOnline(s, system, user) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await viaOpenAi(s, 'https://text.pollinations.ai', '', '', system, user, {}, 120000);
    } catch (err) {
      lastErr = err;
      if (err.code !== 'BUSY' || attempt === 2) break;
      await new Promise((r) => setTimeout(r, Math.min(60, Math.max(5, err.wait || 45)) * 1000 + 500));
    }
  }
  throw lastErr;
}

// ctx = { modelsDir }
async function complete(settings, ctx, system, user, opts = {}) {
  const s = settings;
  const provider = s.aiProvider || 'auto';
  const model = local.activeModel(ctx.modelsDir, s.localModel);
  const useLocal = () => local.complete(local.modelPath(ctx.modelsDir, model), system, user, { schema: opts.schema, maxTokens: opts.maxTokens });

  if (provider === 'anthropic') return viaAnthropic(s, system, user);
  if (provider === 'openai-compatible') return viaOpenAi(s, s.apiBaseUrl || 'https://api.openai.com/v1', s.apiKey, s.apiModel, system, user);

  const attempts = [];
  if (provider === 'ollama') attempts.push(['ollama', () => viaOllama(s, system, user, opts.schema)]);
  if (model && provider !== 'online') attempts.push(['local', useLocal]);
  if (provider === 'auto') attempts.push(['ollama', async () => {
    const tags = await fetch(`${s.ollamaUrl.replace(/\/$/, '')}/api/tags`, { signal: AbortSignal.timeout(1500) }).then((r) => r.json()).catch(() => null);
    if (!tags || !(tags.models || []).some((m) => m.name === s.ollamaModel || m.name === `${s.ollamaModel}:latest`)) throw new AiError(MSG.ollamaDown, 'UNAVAILABLE');
    return viaOllama(s, system, user, opts.schema);
  }]);
  attempts.push(['online', () => viaFreeOnline(s, system, user)]);

  let firstError = null;
  for (const [name, run] of attempts) {
    try {
      return await run();
    } catch (err) {
      if (!firstError) firstError = err;
      if (err.code === 'FAILED' && name === 'local') firstError = err;
      if (name === 'local' && !(err instanceof AiError)) {
        firstError = new AiError(`La IA local no pudo responder: ${err.message}. Intenta de nuevo o vuelve a descargar el modelo en Ajustes de IA.`, 'FAILED');
      }
    }
  }
  // Nothing worked. If the user has no local model, point them to the free download.
  if (!model && (firstError && (firstError.code === 'UNAVAILABLE' || firstError.code === 'BUSY'))) {
    const e = new AiError(firstError.code === 'BUSY' ? MSG.busy : MSG.noAi, 'NO_AI');
    throw e;
  }
  throw firstError || new AiError(MSG.noAi, 'NO_AI');
}

// Long texts are processed in pieces so small models keep up and never run out of memory.
function chunkLines(text, max = 1600) {
  const chunks = [];
  let cur = '';
  for (const line of text.split('\n')) {
    if (cur && (cur.length + line.length + 1) > max) { chunks.push(cur); cur = ''; }
    cur = cur ? `${cur}\n${line}` : line;
  }
  if (cur) chunks.push(cur);
  return chunks;
}

const DECK_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    slides: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          bullets: { type: 'array', items: { type: 'string' } },
          notes: { type: 'string' },
          imagePrompt: { type: 'string' }
        },
        required: ['title', 'bullets', 'notes', 'imagePrompt']
      }
    }
  },
  required: ['title', 'slides']
};

// Small local models drift into English; tell them which language the text is in.
function detectLang(text) {
  const w = ` ${text.toLowerCase().replace(/[^a-záéíóúñüàâçèêëîïôûùœã\s]/g, ' ')} `;
  const score = (list) => list.reduce((n, x) => n + (w.includes(` ${x} `) ? 1 : 0), 0);
  const langs = {
    Spanish: score(['el', 'la', 'los', 'las', 'de', 'que', 'y', 'en', 'un', 'una', 'es', 'por', 'con', 'para', 'como', 'yo', 'estoy', 'estoi', 'ola', 'hola', 'komo', 'esta', 'mi', 'no']) + (/[ñ¿¡]/.test(text) ? 2 : 0),
    English: score(['the', 'and', 'is', 'are', 'to', 'of', 'in', 'that', 'it', 'for', 'with', 'this', 'was', 'i', 'you', 'have', 'not']),
    Portuguese: score(['o', 'os', 'as', 'um', 'uma', 'não', 'você', 'são', 'com', 'para', 'uma', 'está']) + (/[ãõ]/.test(text) ? 2 : 0),
    French: score(['le', 'la', 'les', 'des', 'est', 'une', 'pour', 'avec', 'dans', 'je', 'vous', 'ne', 'pas', 'que'])
  };
  const best = Object.entries(langs).sort((a, b) => b[1] - a[1])[0];
  return best[1] >= 1 ? best[0] : '';
}
const RULES = 'Reply with only the resulting text, with no explanations, quotes or markdown. Keep the original line breaks.';

const ACTIONS = {
  formula: () => 'You are a spreadsheet expert (Excel-compatible formulas). Reply with exactly one formula that starts with "=" and nothing else. Use English function names and comma separators. Use cell references relative to the selected cell when the request mentions neighbouring data.',
  explain: () => 'You are a spreadsheet teacher. Explain what the formula does in a few short, plain sentences, then mention one common mistake to avoid. No markdown.',
  deck: (o) => `You design presentation outlines. Reply with ONLY valid JSON, no markdown, in this exact shape: {"title": string, "slides": [{"title": string, "bullets": [string, string, string], "notes": string, "imagePrompt": string}]}. Create exactly ${Math.min(20, Math.max(3, Number(o.count) || 8))} content slides. Each slide has 3 to 5 short bullets (under 12 words each), speaker notes of one or two sentences, and imagePrompt: a short English description of a fitting picture, or an empty string if no picture suits. Write in the same language as the topic.`,
  fix: () => `You are a careful proofreader. Correct spelling, grammar and punctuation without changing the meaning, tone or language. ${RULES}`,
  rewrite: (o) => `You are an expert editor. Rewrite the text in a ${o.style || 'clear'} writing style, keeping the meaning and the language. ${RULES}`,
  translate: (o) => `You are a professional translator. Translate the text into ${o.language || 'English'}, preserving meaning and tone. ${RULES}`,
  shorten: () => `Make the text shorter and tighter, keeping its meaning and language. ${RULES}`,
  expand: () => `Expand the text with a little more detail, keeping its meaning, tone and language. ${RULES}`
};

async function runAction(settings, ctx, action, text, options = {}) {
  let system = ACTIONS[action]?.(options);
  if (system && ['fix', 'rewrite', 'shorten', 'expand'].includes(action)) {
    const lang = detectLang(text);
    if (lang) system += ` The text is written in ${lang}. Your reply MUST be in ${lang}. Never translate it.`;
  }
  if (!system) throw new AiError(`Acción desconocida: ${action}`, 'FAILED');
  if (action === 'deck') return complete(settings, ctx, system, text, { schema: DECK_SCHEMA, maxTokens: 3000 });
  if (['formula', 'explain'].includes(action)) return complete(settings, ctx, system, text, { maxTokens: 600 });
  const parts = chunkLines(text);
  const out = [];
  for (const part of parts) out.push(await complete(settings, ctx, system, part, { maxTokens: 1500 }));
  return out.join('\n');
}

// ---- Image generation ----
// Default: Pollinations (free, no key; small logo, limited speed). Optional: a local Stable Diffusion
// server (AUTOMATIC1111 API), or any OpenAI-compatible images API with your own key.
async function toDataUrl(res, fallbackType) {
  const type = (res.headers.get('content-type') || fallbackType).split(';')[0];
  const buf = Buffer.from(await res.arrayBuffer());
  if (!type.startsWith('image/')) throw new Error('The image service did not return a picture.');
  return `data:${type};base64,${buf.toString('base64')}`;
}

function clampSize(w, h, maxSide = 768) {
  const k = Math.min(1, maxSide / Math.max(w, h));
  const round = (n) => Math.max(64, Math.round((n * k) / 16) * 16);
  return { width: round(w), height: round(h) };
}

async function generateImage(settings, prompt, w = 768, h = 768) {
  const s = settings;
  const provider = s.imageProvider || 'pollinations';
  const signal = AbortSignal.timeout(180000);
  if (provider === 'automatic1111') {
    const { width, height } = clampSize(w, h, 1024);
    const res = await fetch(`${(s.sdUrl || 'http://127.0.0.1:7860').replace(/\/$/, '')}/sdapi/v1/txt2img`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
      body: JSON.stringify({ prompt, width, height, steps: 25 })
    });
    const json = await res.json();
    if (!res.ok || !json.images || !json.images[0]) throw new Error('The local Stable Diffusion server did not return an image.');
    return `data:image/png;base64,${json.images[0]}`;
  }
  if (provider === 'openai-compatible') {
    const res = await fetch(`${(s.imageBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/images/generations`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.imageKey}` }, signal,
      body: JSON.stringify({ model: s.imageModel || undefined, prompt, n: 1, response_format: 'b64_json' })
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || `Image API error ${res.status}`);
    const item = json.data[0];
    if (item.b64_json) return `data:image/png;base64,${item.b64_json}`;
    return toDataUrl(await fetch(item.url, { signal }), 'image/png');
  }
  const { width, height } = clampSize(w, h, 768);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&nologo=true&seed=${Math.floor(Math.random() * 1e6)}`;
  const headers = s.imageKey ? { Authorization: `Bearer ${s.imageKey}` } : {};
  const res = await fetch(url, { headers, signal });
  if (res.status === 402 || res.status === 429) {
    throw new Error('The free image service is busy (it allows about one image every 45 seconds). Wait a moment and try again.');
  }
  if (!res.ok) throw new Error(`The image service returned an error (${res.status}).`);
  return toDataUrl(res, 'image/jpeg');
}

module.exports = { runAction, generateImage, clampSize, AiError };
