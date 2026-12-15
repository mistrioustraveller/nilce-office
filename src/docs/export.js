// Format converters for Nilce Docs: Markdown, RTF, HTML, plain text.
import TurndownService from 'turndown';

export function toMarkdown(html) {
  const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' });
  td.addRule('tables', {
    filter: 'table',
    replacement(_c, node) {
      const rows = Array.from(node.querySelectorAll('tr')).map((tr) =>
        Array.from(tr.children).map((td) => td.textContent.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim()));
      if (!rows.length) return '';
      const line = (r) => `| ${r.join(' | ')} |`;
      const sep = `| ${rows[0].map(() => '---').join(' | ')} |`;
      return `\n\n${[line(rows[0]), sep, ...rows.slice(1).map(line)].join('\n')}\n\n`;
    }
  });
  return td.turndown(html);
}

const rtfEscape = (t) => Array.from(t).map((ch) => {
  const c = ch.codePointAt(0);
  if (ch === '\\' || ch === '{' || ch === '}') return `\\${ch}`;
  if (c > 126) return `\\u${c > 32767 ? c - 65536 : c}?`;
  return ch;
}).join('');

export function toRtf(root) {
  const out = [];
  const walk = (node, fmt) => {
    if (node.nodeType === 3) { out.push(rtfEscape(node.nodeValue)); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    const f = { ...fmt };
    if (tag === 'b' || tag === 'strong') f.b = true;
    if (tag === 'i' || tag === 'em') f.i = true;
    if (tag === 'u') f.u = true;
    if (tag === 's' || tag === 'strike') f.s = true;
    const heading = /^h([1-3])$/.exec(tag);
    const open = `${f.b && !fmt.b ? '\\b ' : ''}${f.i && !fmt.i ? '\\i ' : ''}${f.u && !fmt.u ? '\\ul ' : ''}${f.s && !fmt.s ? '\\strike ' : ''}`;
    const close = `${f.s && !fmt.s ? '\\strike0 ' : ''}${f.u && !fmt.u ? '\\ul0 ' : ''}${f.i && !fmt.i ? '\\i0 ' : ''}${f.b && !fmt.b ? '\\b0 ' : ''}`;
    if (heading) { out.push(`{\\b\\fs${[0, 40, 32, 28][heading[1]]} `); node.childNodes.forEach((n) => walk(n, f)); out.push('}\\par\n'); return; }
    if (tag === 'br') { out.push('\\line '); return; }
    if (tag === 'img') return;
    if (tag === 'li') { out.push('\\bullet\\tab '); node.childNodes.forEach((n) => walk(n, f)); out.push('\\par\n'); return; }
    if (tag === 'tr') {
      Array.from(node.children).forEach((cell, i) => { if (i) out.push('\\tab '); cell.childNodes.forEach((n) => walk(n, f)); });
      out.push('\\par\n'); return;
    }
    out.push(open);
    node.childNodes.forEach((n) => walk(n, f));
    out.push(close);
    if (['p', 'div', 'blockquote'].includes(tag)) out.push('\\par\n');
  };
  root.childNodes.forEach((n) => walk(n, {}));
  return `{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Calibri;}}\\fs24 ${out.join('')}}`;
}

export function toStandaloneHtml(html, title) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<!DOCTYPE html>\n<html><head><meta charset="utf-8"><title>${esc(title)}</title>\n<style>body{font-family:Calibri,Arial,sans-serif;max-width:800px;margin:40px auto;line-height:1.5}table{border-collapse:collapse}td,th{border:1px solid #999;padding:6px 8px}img{max-width:100%}</style>\n</head><body>\n${html}\n</body></html>`;
}

export function toText(root) {
  return root.innerText.replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
