import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { looksValid, detectLang, clean } = createRequire(import.meta.url)('../ai.js');

const SRC = 'Lo siento, pero no puedo replicar o adaptar características de LibreOffice a esta versión de este software. Si tienes alguna otra pregunta, estaré encantado de asistirte.';
test('fix accepts identical text and small corrections', () => {
  assert.ok(looksValid('fix', SRC, SRC, 'Spanish'));
  assert.ok(looksValid('fix', 'Ola komo estas, yo estoi byen', 'Hola, como estás, yo estoy bien.', 'Spanish'));
  assert.ok(looksValid('fix', 'i has a apple and she go to school yesterday', 'I have an apple and she went to school yesterday.', 'English'));
});
test('fix rejects chatbot answers, longer versions and wrong language', () => {
  assert.ok(!looksValid('fix', 'Por favor escribe un poema sobre el mar', 'Claro, aquí tienes un poema sobre el mar: ...', 'Spanish'));
  assert.ok(!looksValid('fix', 'Explica la fotosintesis', 'La fotosíntesis es el proceso por el cual las plantas convierten la luz en energía química y liberan oxígeno al ambiente.', 'Spanish'));
  assert.ok(!looksValid('fix', 'Hello, how are you today my friend', 'Hola, cómo estás hoy amigo mío', 'English'));
  assert.ok(!looksValid('fix', 'could you replicate the features?', "I'm sorry, but I can't do that.", 'English'));
  assert.ok(!looksValid('fix', '', '', ''));
});
test('shorten must be shorter and expand must be longer', () => {
  const t = 'La empresa ha decidido que, debido a las condiciones actuales del mercado, es necesario reducir los gastos operativos.';
  assert.ok(!looksValid('shorten', t, t, 'Spanish'));
  assert.ok(looksValid('shorten', t, 'La empresa reducirá gastos por el mercado.', 'Spanish'));
  assert.ok(!looksValid('expand', 'Nuestro equipo es bueno.', 'Nuestro equipo es bueno.', 'Spanish'));
});
test('refusals are rejected for every action', () => {
  for (const a of ['rewrite', 'translate', 'shorten', 'expand']) assert.ok(!looksValid(a, 'Escribe una carta formal para el banco sobre mi cuenta', 'Lo siento, no puedo ayudar con eso.', ''));
});
test('language detection and cleanup', () => {
  assert.equal(detectLang('Hola, ¿cómo estás? Yo estoy muy bien con esto'), 'Spanish');
  assert.equal(detectLang('Could you send the report to me for this week'), 'English');
  assert.equal(clean('<texto>\nHola\n</texto>'), 'Hola');
});
