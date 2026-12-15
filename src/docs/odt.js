// Minimal OpenDocument Text (.odt) writer, so documents open in LibreOffice and similar programs.
import JSZip from 'jszip';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(node, out, fmt = {}) {
  node.childNodes.forEach((n) => {
    if (n.nodeType === 3) {
      const text = esc(n.nodeValue);
      if (!text) return;
      const style = fmt.b || fmt.i || fmt.u || fmt.s ? ` text:style-name="T${fmt.b ? 'b' : ''}${fmt.i ? 'i' : ''}${fmt.u ? 'u' : ''}${fmt.s ? 's' : ''}"` : '';
      out.push(style ? `<text:span${style}>${text}</text:span>` : text);
    } else if (n.nodeType === 1) {
      const t = n.tagName.toLowerCase();
      if (t === 'br') out.push('<text:line-break/>');
      else if (t === 'img') { /* pictures are not embedded in this basic writer */ }
      else if (t === 'a') { out.push(`<text:a xlink:type="simple" xlink:href="${esc(n.getAttribute('href') || '')}">`); inline(n, out, fmt); out.push('</text:a>'); }
      else {
        inline(n, out, {
          b: fmt.b || t === 'b' || t === 'strong', i: fmt.i || t === 'i' || t === 'em',
          u: fmt.u || t === 'u', s: fmt.s || t === 's' || t === 'strike'
        });
      }
    }
  });
}

function block(node, out) {
  node.childNodes.forEach((n) => {
    if (n.nodeType === 3) { if (n.nodeValue.trim()) out.push(`<text:p>${esc(n.nodeValue)}</text:p>`); return; }
    if (n.nodeType !== 1) return;
    const t = n.tagName.toLowerCase();
    const h = /^h([1-3])$/.exec(t);
    if (h) { const c = []; inline(n, c); out.push(`<text:h text:outline-level="${h[1]}">${c.join('')}</text:h>`); }
    else if (t === 'ul' || t === 'ol') {
      out.push('<text:list>');
      n.querySelectorAll(':scope > li').forEach((li) => { const c = []; inline(li, c); out.push(`<text:list-item><text:p>${t === 'ol' ? '' : '• '}${c.join('')}</text:p></text:list-item>`); });
      out.push('</text:list>');
    } else if (t === 'table') {
      const rows = Array.from(n.querySelectorAll('tr'));
      const cols = Math.max(1, ...rows.map((r) => r.children.length));
      out.push(`<table:table table:name="Table${Math.floor(Math.random() * 1e6)}"><table:table-column table:number-columns-repeated="${cols}"/>`);
      rows.forEach((r) => {
        out.push('<table:table-row>');
        Array.from(r.children).forEach((cell) => { const c = []; inline(cell, c); out.push(`<table:table-cell office:value-type="string"><text:p>${c.join('')}</text:p></table:table-cell>`); });
        out.push('</table:table-row>');
      });
      out.push('</table:table>');
    } else if (t === 'hr') out.push('<text:p/>');
    else if (['p', 'div', 'blockquote'].includes(t)) {
      if (n.querySelector(':scope > p, :scope > div, :scope > ul, :scope > ol, :scope > table, :scope > h1, :scope > h2, :scope > h3')) block(n, out);
      else { const c = []; inline(n, c); out.push(`<text:p>${c.join('')}</text:p>`); }
    } else { const c = []; inline(n, c); if (c.join('').trim()) out.push(`<text:p>${c.join('')}</text:p>`); }
  });
}

export async function toOdt(html) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const body = [];
  block(doc.body, body);
  const spans = ['b', 'i', 'u', 's', 'bi', 'bu', 'bs', 'iu', 'is', 'us', 'biu', 'bis', 'bus', 'ius', 'bius'];
  const styleXml = spans.map((k) => `<style:style style:name="T${k}" style:family="text"><style:text-properties${k.includes('b') ? ' fo:font-weight="bold"' : ''}${k.includes('i') ? ' fo:font-style="italic"' : ''}${k.includes('u') ? ' style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"' : ''}${k.includes('s') ? ' style:text-line-through-style="solid"' : ''}/></style:style>`).join('');
  const ns = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"';
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${ns} office:version="1.2"><office:automatic-styles>${styleXml}</office:automatic-styles><office:body><office:text>${body.join('')}</office:text></office:body></office:document-content>`;
  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
  zip.file('META-INF/manifest.xml', '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>');
  zip.file('content.xml', content);
  return zip.generateAsync({ type: 'uint8array', mimeType: 'application/vnd.oasis.opendocument.text' });
}
