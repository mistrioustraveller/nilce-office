import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDeckJson, deckFromOutline, newDeck, applyTheme, changeLayout, themeById } from '../src/slides/model.js';

test('parses AI JSON wrapped in code fences and prose', () => {
  const raw = 'Here you go:\n```json\n{"title":"Bees","slides":[{"title":"Why bees","bullets":["Pollination","Honey"],"imagePrompt":"a bee"}]}\n```';
  const o = parseDeckJson(raw);
  assert.equal(o.title, 'Bees');
  assert.equal(o.slides[0].bullets.length, 2);
});

test('rejects output without slides', () => {
  assert.throws(() => parseDeckJson('{"title":"x"}'));
  assert.throws(() => parseDeckJson('no json here'));
});

test('builds a deck with a title slide plus one slide per outline item', () => {
  const o = parseDeckJson('{"title":"T","slides":[{"title":"A","bullets":["1","2"]},{"title":"B","bullets":["1","2","3","4","5","6"]}]}');
  const d = deckFromOutline(o, 'night');
  assert.equal(d.slides.length, 3);
  assert.notEqual(d.slides[2].layout, 'content');
  assert.equal(d.slides[0].bg, themeById('night').bg);
});

test('theme and layout changes keep the text', () => {
  const d = newDeck('clean');
  applyTheme(d, 'sunset');
  assert.equal(d.slides[0].bg, themeById('sunset').bg);
  changeLayout(d.slides[0], 'content', themeById('sunset'));
  assert.equal(d.slides[0].elements.find((e) => e.role === 'title').text, 'Presentation title');
});
