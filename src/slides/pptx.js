// Saving and opening .pptx files for Nilce Slides.
import PptxGenJS from 'pptxgenjs';
import JSZip from 'jszip';
import { W, H, uid } from './model.js';

const IN = 96; // layout units per inch (960 units = 10 in)
const hex = (c) => (c || '#000000').replace('#', '').toUpperCase();

export async function deckToPptx(deck, title = 'Presentation') {
  const p = new PptxGenJS();
  p.layout = 'LAYOUT_16x9';
  p.title = title;
  p.company = 'Nilce Office';
  for (const slide of deck.slides) {
    const s = p.addSlide();
    s.background = { color: hex(slide.bg) };
    for (const e of slide.elements) {
      const pos = { x: e.x / IN, y: e.y / IN, w: e.w / IN, h: e.h / IN };
      if (e.type === 'shape') {
        s.addShape(e.shape === 'ellipse' ? p.ShapeType.ellipse : p.ShapeType.rect, { ...pos, fill: { color: hex(e.fill), transparency: e.alpha != null ? Math.round((1 - e.alpha) * 100) : 0 }, line: { color: hex(e.fill), width: 0, transparency: 100 } });
      } else if (e.type === 'image') {
        if (e.src) s.addImage({ data: e.src, ...pos, sizing: { type: 'cover', w: pos.w, h: pos.h } });
      } else if (e.type === 'text') {
        const lines = String(e.text || '').split('\n');
        const opts = {
          ...pos, fontSize: Math.round(e.size * 0.75), bold: !!e.bold, italic: !!e.italic,
          color: hex(e.color), align: e.align || 'left', fontFace: e.font || 'Calibri',
          valign: e.valign || 'top', margin: 0, fit: 'shrink'
        };
        if (e.bullets) {
          s.addText(lines.map((l) => ({ text: l, options: { bullet: true, breakLine: true } })), opts);
        } else {
          s.addText(lines.map((l) => ({ text: l, options: { breakLine: true } })), opts);
        }
      }
    }
    if (slide.notes) s.addNotes(slide.notes);
  }
  return new Uint8Array(await p.write({ outputType: 'arraybuffer' }));
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp' };

export async function pptxToDeck(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const parse = (txt) => new DOMParser().parseFromString(txt, 'application/xml');
  const get = (node, name) => Array.from(node.getElementsByTagName(name));
  const first = (node, name) => node.getElementsByTagName(name)[0];

  let scale = W / 9144000;
  const pres = zip.file('ppt/presentation.xml');
  if (pres) {
    const sz = first(parse(await pres.async('string')), 'p:sldSz');
    if (sz) scale = W / Number(sz.getAttribute('cx'));
  }

  const names = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => parseInt(a.match(/(\d+)\.xml$/)[1], 10) - parseInt(b.match(/(\d+)\.xml$/)[1], 10));
  if (!names.length) throw new Error('This file has no slides.');

  const slides = [];
  for (const name of names) {
    const doc = parse(await zip.file(name).async('string'));
    const relsFile = zip.file(name.replace('slides/', 'slides/_rels/') + '.rels');
    const rels = {};
    if (relsFile) {
      for (const r of get(parse(await relsFile.async('string')), 'Relationship')) rels[r.getAttribute('Id')] = r.getAttribute('Target');
    }
    const slide = { id: uid(), layout: 'blank', bg: '#ffffff', notes: '', elements: [] };
    const bg = first(doc, 'p:bg');
    const bgClr = bg && first(bg, 'a:srgbClr');
    if (bgClr) slide.bg = `#${bgClr.getAttribute('val')}`;

    const tree = first(doc, 'p:spTree');
    const box = (node) => {
      const xfrm = first(node, 'a:xfrm');
      if (!xfrm) return null;
      const off = first(xfrm, 'a:off');
      const ext = first(xfrm, 'a:ext');
      if (!off || !ext) return null;
      return {
        x: Math.round(Number(off.getAttribute('x')) * scale), y: Math.round(Number(off.getAttribute('y')) * scale),
        w: Math.round(Number(ext.getAttribute('cx')) * scale), h: Math.round(Number(ext.getAttribute('cy')) * scale)
      };
    };
    for (const node of Array.from(tree ? tree.children : [])) {
      const tag = node.tagName;
      const b = box(node);
      if (!b) continue;
      if (tag === 'p:pic') {
        const blip = first(node, 'a:blip');
        const target = blip && rels[blip.getAttribute('r:embed')];
        if (!target) continue;
        const media = zip.file('ppt/' + target.replace(/^\.\.\//, ''));
        if (!media) continue;
        const ext = (target.split('.').pop() || 'png').toLowerCase();
        const b64 = await media.async('base64');
        slide.elements.push({ id: uid(), type: 'image', role: 'free', ...b, src: `data:${MIME[ext] || 'image/png'};base64,${b64}` });
      } else if (tag === 'p:sp') {
        const paras = get(node, 'a:p');
        const lines = paras.map((p) => get(p, 'a:t').map((t) => t.textContent).join(''));
        const txt = lines.join('\n').trim();
        const spPr = first(node, 'p:spPr');
        const fillNode = spPr && Array.from(spPr.children).find((c) => c.tagName === 'a:solidFill');
        const fillClr = fillNode && first(fillNode, 'a:srgbClr');
        if (!txt) {
          if (fillClr) slide.elements.push({ id: uid(), type: 'shape', role: 'free', shape: /ellipse/.test((first(node, 'a:prstGeom') || { getAttribute: () => '' }).getAttribute('prst')) ? 'ellipse' : 'rect', ...b, fill: `#${fillClr.getAttribute('val')}` });
          continue;
        }
        const rPr = first(node, 'a:rPr') || first(node, 'a:endParaRPr');
        const pPr = first(node, 'a:pPr');
        const clr = rPr && first(rPr, 'a:srgbClr');
        const latin = rPr && first(rPr, 'a:latin');
        const algn = pPr && pPr.getAttribute('algn');
        slide.elements.push({
          id: uid(), type: 'text', role: 'free', ...b, text: lines.join('\n'),
          size: rPr && rPr.getAttribute('sz') ? Math.round((Number(rPr.getAttribute('sz')) / 100) * (96 / 72)) : 24,
          bold: !!rPr && rPr.getAttribute('b') === '1', italic: !!rPr && rPr.getAttribute('i') === '1',
          color: clr ? `#${clr.getAttribute('val')}` : '#222222',
          align: { ctr: 'center', r: 'right', just: 'justify' }[algn] || 'left',
          font: latin ? latin.getAttribute('typeface') : 'Calibri',
          bullets: !!first(node, 'a:buChar')
        });
      }
    }
    slides.push(slide);
  }
  return { theme: 'clean', slides };
}
