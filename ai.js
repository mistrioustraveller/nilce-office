// Sends a prompt to whichever AI provider is configured in settings.
async function complete(settings, system, user) {
  const s = settings;
  let res, json;
  if (s.aiProvider === 'ollama') {
    res = await fetch(`${s.ollamaUrl.replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: s.ollamaModel,
        stream: false,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
      })
    });
    json = await res.json();
    if (!res.ok) throw new Error(json.error || `Ollama error ${res.status}`);
    return json.message.content.trim();
  }
  if (s.aiProvider === 'anthropic') {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': s.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: s.apiModel,
        max_tokens: 4096,
        system,
        messages: [{ role: 'user', content: user }]
      })
    });
    json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || `API error ${res.status}`);
    return json.content.map((b) => b.text || '').join('').trim();
  }
  // OpenAI-compatible
  res = await fetch(`${(s.apiBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.apiKey}` },
    body: JSON.stringify({
      model: s.apiModel,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }]
    })
  });
  json = await res.json();
  if (!res.ok) throw new Error(json.error?.message || `API error ${res.status}`);
  return json.choices[0].message.content.trim();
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

async function runAction(settings, action, text, options = {}) {
  const system = ACTIONS[action]?.(options);
  if (!system) throw new Error(`Unknown action: ${action}`);
  return complete(settings, system, text);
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

module.exports = { runAction, generateImage, clampSize };
