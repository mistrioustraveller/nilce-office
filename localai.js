// Free AI that runs inside the app (llama.cpp through node-llama-cpp). No account, no key, works offline.
// The user downloads a model once; this file downloads it with progress and runs it.
const fs = require('fs');
const path = require('path');
const https = require('https');

const MODELS = [
  {
    id: 'rapido', name: 'Rápido (Qwen 2.5, 1.5B)', description: 'Funciona bien en cualquier PC. Ideal para corregir, traducir y crear presentaciones.',
    file: 'qwen2.5-1.5b-instruct-q4_k_m.gguf', size: 1117320736,
    url: 'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf'
  },
  {
    id: 'calidad', name: 'Mejor calidad (Qwen 2.5, 3B)', description: 'Respuestas mejores, pero más lentas. Recomendado con 8 GB de memoria o más.',
    file: 'qwen2.5-3b-instruct-q4_k_m.gguf', size: 2104932768,
    url: 'https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf'
  }
];

// Models shipped inside the installer live in <resources>/models.
let bundledDir = null;
function setBundledDir(d) { bundledDir = d; }
function modelPath(dir, m) {
  if (bundledDir) { const b = path.join(bundledDir, m.file); if (fs.existsSync(b)) return b; }
  return path.join(dir, m.file);
}

function listModels(dir) {
  return MODELS.map((m) => ({ id: m.id, name: m.name, description: m.description, size: m.size, downloaded: fs.existsSync(modelPath(dir, m)) }));
}

// Best downloaded model: prefers the one the user chose, otherwise the first available.
function activeModel(dir, preferredId) {
  const have = MODELS.filter((m) => fs.existsSync(modelPath(dir, m)));
  return have.find((m) => m.id === preferredId) || have[0] || null;
}

let currentDownload = null;

function download(dir, id, onProgress) {
  const model = MODELS.find((m) => m.id === id);
  if (!model) return Promise.reject(new Error('Modelo desconocido.'));
  if (currentDownload) return Promise.reject(new Error('Ya hay una descarga en curso.'));
  fs.mkdirSync(dir, { recursive: true });
  const finalPath = modelPath(dir, model);
  const partPath = `${finalPath}.part`;
  let cancelled = false;
  let activeReq = null;

  const promise = new Promise((resolve, reject) => {
    const fetchUrl = (url, redirects) => {
      if (redirects > 8) return reject(new Error('Demasiadas redirecciones al descargar el modelo.'));
      const start = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
      const headers = { 'User-Agent': 'NilceOffice' };
      if (start > 0) headers.Range = `bytes=${start}-`;
      activeReq = https.get(url, { headers }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          return fetchUrl(new URL(res.headers.location, url).toString(), redirects + 1);
        }
        if (res.statusCode === 416) { // already complete
          res.resume();
          fs.renameSync(partPath, finalPath);
          return resolve(model);
        }
        if (res.statusCode !== 200 && res.statusCode !== 206) {
          res.resume();
          return reject(new Error(`El servidor de descarga respondió con el error ${res.statusCode}.`));
        }
        const resumed = res.statusCode === 206;
        const total = (resumed ? start : 0) + Number(res.headers['content-length'] || 0) || model.size;
        let received = resumed ? start : 0;
        const out = fs.createWriteStream(partPath, { flags: resumed ? 'a' : 'w' });
        let last = 0;
        res.on('data', (chunk) => {
          received += chunk.length;
          const now = Date.now();
          if (now - last > 250) { last = now; onProgress({ id, received, total }); }
        });
        res.pipe(out);
        out.on('finish', () => {
          if (cancelled) return reject(new Error('Descarga cancelada.'));
          if (received < total * 0.98) return reject(new Error('La descarga se interrumpió. Vuelve a intentarlo: continuará donde quedó.'));
          fs.renameSync(partPath, finalPath);
          onProgress({ id, received: total, total });
          resolve(model);
        });
        res.on('error', reject);
        out.on('error', reject);
      });
      activeReq.on('error', (err) => reject(cancelled ? new Error('Descarga cancelada.') : err));
    };
    fetchUrl(model.url, 0);
  }).finally(() => { currentDownload = null; });

  currentDownload = { cancel: () => { cancelled = true; if (activeReq) activeReq.destroy(); } };
  return promise;
}

function cancelDownload() {
  if (currentDownload) currentDownload.cancel();
}

function removeModel(dir, id) {
  const m = MODELS.find((x) => x.id === id);
  if (!m) return;
  for (const f of [modelPath(dir, m), `${modelPath(dir, m)}.part`]) {
    try { fs.unlinkSync(f); } catch { /* not there */ }
  }
  unload();
}

// ---- Running the model ----
let loaded = null;
let llamaPromise = null;
let queue = Promise.resolve();

function unload() {
  const l = loaded;
  loaded = null;
  if (l) { Promise.resolve(l.context.dispose()).catch(() => {}); Promise.resolve(l.model.dispose()).catch(() => {}); }
}

async function loadModelFile(file) {
  if (loaded && loaded.file === file) return loaded;
  unload();
  const { getLlama } = await import('node-llama-cpp');
  llamaPromise ||= getLlama({ gpu: false, build: 'never', progressLogs: false });
  const llama = await llamaPromise;
  const model = await llama.loadModel({ modelPath: file });
  const context = await model.createContext({ contextSize: 4096 });
  loaded = { file, llama, model, context };
  return loaded;
}

// Runs one prompt. Requests are queued: a local model answers one at a time.
function complete(file, system, user, { schema, maxTokens = 2048, temperature, repeatPenalty } = {}) {
  const job = queue.then(async () => {
    const l = await loadModelFile(file);
    const { LlamaChatSession } = await import('node-llama-cpp');
    const sequence = l.context.getSequence();
    const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: system });
    try {
      const opts = { maxTokens, temperature: temperature ?? (schema ? 0.5 : 0.1) };
      if (repeatPenalty) opts.repeatPenalty = { lastTokens: 64, penalty: 1.03 };
      if (schema) opts.grammar = await l.llama.createGrammarForJsonSchema(schema);
      return (await session.prompt(user, opts)).trim();
    } finally {
      session.dispose();
      sequence.dispose();
    }
  });
  queue = job.catch(() => {});
  return job;
}

module.exports = { setBundledDir, MODELS, listModels, activeModel, modelPath, download, cancelDownload, removeModel, complete, unload };
