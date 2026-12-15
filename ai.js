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

module.exports = { runAction };
