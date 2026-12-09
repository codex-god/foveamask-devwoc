const binary = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return s; };
const bytes = s => Uint8Array.from(s, c => c.charCodeAt(0));
const tokens = /\((?:\\[\s\S]|[^\\()]|\((?:\\[\s\S]|[^\\()])*\))*\)|<[\da-f\s]*>|\[|\]|\/[^\s<>\[\](){}/%]+|[-+]?(?:\d+\.?\d*|\.\d+)|%[^\r\n]*|[^\s<>\[\](){}/%]+/gi;
const stringBytes = t => {
  if (t[0] === '<') { const h = t.slice(1, -1).replace(/\s/g, ''); return bytes((h + (h.length % 2 ? '0' : '')).replace(/../g, v => String.fromCharCode(parseInt(v, 16)))); }
  return bytes(t.slice(1, -1).replace(/\\([0-7]{1,3}|\r\n|[\s\S])/g, (_, c) => /^[0-7]+$/.test(c) ? String.fromCharCode(parseInt(c, 8) & 255) : ({ n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', '\r': '', '\n': '', '\r\n': '' }[c] ?? c)));
};
const pairs = h => h.replace(/\s/g, '').match(/.{1,2}/g) || [];
const unicode = h => new TextDecoder('utf-16be').decode(Uint8Array.from(pairs(h), v => parseInt(v, 16)));
const hex = n => n.toString(16).toUpperCase();
const western = new TextDecoder('windows-1252');

function cmap(source) {
  const map = new Map();
  for (const block of source.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of block[1].matchAll(/<([\da-f]+)>\s*<([\da-f\s]+)>/gi)) map.set(m[1].toUpperCase(), unicode(m[2]));
  for (const block of source.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) for (const m of block[1].matchAll(/<([\da-f]+)>\s*<([\da-f]+)>\s*(?:<([\da-f]+)>|\[([^\]]*)\])/gi)) {
    const first = parseInt(m[1], 16), last = parseInt(m[2], 16);
    const list = m[4] ? Array.from(m[4].matchAll(/<([\da-f\s]+)>/gi), v => unicode(v[1])) : null;
    if (last - first > 16384) continue;
    for (let i = first; i <= last; i++) {
      const key = hex(i).padStart(m[1].length, '0');
      if (list) { if (list[i - first] !== undefined) map.set(key, list[i - first]); }
      else { const value = (BigInt('0x' + m[3]) + BigInt(i - first)).toString(16).padStart(m[3].length, '0'); map.set(key, unicode(value)); }
    }
  }
  return map;
}

const ref = (s, key) => Number(s?.match(new RegExp('/' + key + '\\s+(\\d+)\\s+\\d+\\s+R\\b'))?.[1]);
const refs = s => Array.from((s || '').matchAll(/(\d+)\s+\d+\s+R\b/g), m => Number(m[1]));
const matrix = [1, 0, 0, 1, 0, 0];
const transform = (m, n) => [m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]];

function spans(content, fonts) {
  let args = [], array = null, active = false, tm = matrix, line = matrix, ctm = matrix, stack = [], leading = 0, font, size = 12;
  let spacing = 0, wordSpacing = 0, scale = 1;
  const out = [];
  const shift = (x, y) => { line = transform(line, [1, 0, 0, 1, x, y]); tm = line; };
  // Advance of one glyph in text space, from the font's own /Widths or /W table (with Tc, Tw and Tz applied).
  // A guessed width is not enough: Chrome places every word, and some kerned pairs, with their own Td, and a guess
  // turned those runs into "E cology" and "consum ers.O nly".
  const advance = (code, single) => {
    const w = font?.widths?.get(code) ?? (font?.composite && font?.widths ? font.dw : null);
    return ((w == null ? 480 : w) * size / 1000 + spacing + (single && code === 32 ? wordSpacing : 0)) * scale;
  };
  const show = list => {
    if (!active) return;
    let text = '', width = 0;
    for (const value of list) {
      if (typeof value === 'number') { width -= value * size / 1000 * scale; if (value < -160 && text && !/\s$/.test(text)) text += ' '; continue; }
      const data = stringBytes(value);
      let part = '';
      if (font?.map?.size) {
        for (let i = 0; i < data.length;) {
          let match = false;
          for (const len of font.lengths) {
            if (i + len > data.length) continue;
            const key = Array.from(data.subarray(i, i + len), b => hex(b).padStart(2, '0')).join('');
            if (font.map.has(key)) { part += font.map.get(key); width += advance(parseInt(key, 16), len === 1); i += len; match = true; break; }
          }
          if (!match) {
            const len = font.composite ? 2 : 1;
            width += advance(len === 2 ? (data[i] << 8) | (data[i + 1] ?? 0) : data[i], len === 1);
            i += len; part += '\uFFFD';
          }
        }
      } else if (font?.composite) { for (let i = 0; i + 1 < data.length; i += 2) width += advance((data[i] << 8) | data[i + 1], false); }
      else { part = western.decode(data); for (const b of data) width += advance(b, true); }
      text += part;
    }
    const [a,b,c,d,x,y] = transform(ctm, tm);
    if (text.trim() && Math.abs(b) < Math.abs(a) * 0.25) out.push({ text, x, y, end: x + width * a, size: Math.max(1, size * Math.hypot(c, d)) });
    tm = transform(tm, [1, 0, 0, 1, width, 0]);
  };
  for (const match of content.matchAll(tokens)) {
    const t = match[0];
    if (t[0] === '%') continue;
    if (t === '[') { array = []; continue; }
    if (t === ']') { args.push(array || []); array = null; continue; }
    if (/^[<(\/]/.test(t) || Number.isFinite(Number(t))) { (array || args).push(Number.isFinite(Number(t)) ? Number(t) : t); continue; }
    if (array) continue;
    switch (t) {
      case 'q': stack.push(ctm); break;
      case 'Q': ctm = stack.pop() || matrix; break;
      case 'cm': if (args.length === 6 && args.every(Number.isFinite)) ctm = transform(ctm, args); break;
      case 'BT': active = true; tm = line = matrix; break;
      case 'ET': active = false; break;
      case 'Tf': font = fonts.get(args[0]); size = Math.abs(args[1]) || 12; break;
      case 'Tm': if (args.length === 6 && args.every(Number.isFinite)) tm = line = args; break;
      case 'TL': leading = args[0] || 0; break;
      case 'Tc': spacing = Number(args[0]) || 0; break;
      case 'Tw': wordSpacing = Number(args[0]) || 0; break;
      case 'Tz': scale = (Number.isFinite(args[0]) ? args[0] : 100) / 100; break;
      case 'TD': leading = -(args[1] || 0); shift(args[0] || 0, args[1] || 0); break;
      case 'Td': shift(args[0] || 0, args[1] || 0); break;
      case 'T*': shift(0, -leading); break;
      case '"': case "'": shift(0, -leading); if (typeof args.at(-1) === 'string') show([args.at(-1)]); break;
      case 'Tj': if (typeof args[0] === 'string') show([args[0]]); break;
      case 'TJ': if (Array.isArray(args[0])) show(args[0]); break;
    }
    args = [];
  }
  return out;
}

function order(items) {
  const bands = [];
  for (const s of items.sort((a,b) => b.y - a.y || a.x - b.x)) {
    let band = bands.at(-1);
    if (!band || Math.abs(band.y - s.y) > Math.max(1.5, s.size * 0.22)) { band = { y: s.y, items: [] }; bands.push(band); }
    band.items.push(s);
  }
  const lines = bands.flatMap(({ items, y }) => {
    const row = [];
    for (const s of items.sort((a,b) => a.x - b.x)) {
      const last = row.at(-1);
      const gap = last ? s.x - last.end : Infinity;
      if (!last || gap > Math.max(16, s.size * 1.6)) row.push({ ...s, y, characters: s.text.trim().length });
      else { last.text += (gap > s.size * 0.15 && !/^\s/.test(s.text) && !/\s$/.test(last.text) ? ' ' : '') + s.text; last.end = Math.max(last.end, s.end); last.characters = last.text.trim().length; }
    }
    return row;
  });
  if (!lines.length) return '';
  let lo = Infinity, hi = -Infinity;
  for (const r of lines) { lo = Math.min(lo, r.x); hi = Math.max(hi, r.end); }
  let split = null, best = 0;
  for (const factor of [0.46, 0.48, 0.50, 0.52, 0.54]) {
    const x = lo + (hi - lo) * factor;
    let left = 0, right = 0, crosses = 0;
    for (const r of lines) if (r.characters >= 10) { if (r.end < x + 2) left++; else if (r.x > x - 2) right++; else crosses++; }
    const score = Math.min(left, right);
    if (score >= 3 && score > crosses && score > best) { best = score; split = x; }
  }
  const paragraph = rows => rows.map(r => r.text.trim()).join('\n');
  if (split === null) return paragraph(lines);
  const blocks = [], left = [], right = [];
  const flush = () => { if (left.length) blocks.push(paragraph(left.splice(0))); if (right.length) blocks.push(paragraph(right.splice(0))); };
  for (const r of lines) {
    if (r.end < split + 2) left.push(r);
    else if (r.x > split - 2) right.push(r);
    else { flush(); blocks.push(r.text.trim()); }
  }
  flush();
  return blocks.join('\n\n');
}

export async function extractPdf(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a PDF under 20 MB, or paste its text.');
  const raw = binary(new Uint8Array(await file.arrayBuffer()));
  if (!/^%PDF-/.test(raw.slice(0, 8))) throw new Error('Choose a PDF file, or paste your text.');
  if (/\/Encrypt\s+\d+\s+\d+\s+R\b/.test(raw)) throw new Error('This PDF is encrypted. Open an unlocked copy or paste its text.');
  const objects = new Map();
  const begin = /(?:^|[\r\n])\s*(\d+)\s+\d+\s+obj\b/g;
  let m;
  while ((m = begin.exec(raw))) {
    const end = raw.indexOf('endobj', begin.lastIndex);
    if (end < 0) break;
    const object = raw.slice(begin.lastIndex, end);
    const marker = /\bstream(?:\r\n|\n|\r)/.exec(object);
    let data = null;
    const dict = marker ? object.slice(0, marker.index) : object;
    if (marker) {
      const offset = begin.lastIndex + marker.index + marker[0].length;
      const length = /\/Length\s+(\d+)\b(?!\s+\d+\s+R\b)/.exec(dict);
      const stop = length ? offset + Number(length[1]) : raw.indexOf('endstream', offset);
      if (stop >= offset && stop <= raw.length) {
        data = raw.slice(offset, stop);
        const next = raw.indexOf('endobj', stop);
        if (next > end) { begin.lastIndex = next + 6; }
      }
    }
    objects.set(Number(m[1]), { dict, data });
    begin.lastIndex = Math.max(begin.lastIndex, end + 6);
  }
  let decodedBytes = 0;
  const decode = object => {
    if (!object?.data) return Promise.resolve('');
    if (object.decoded) return object.decoded;
    object.decoded = (async () => {
      if (!/\/Filter\b/.test(object.dict)) return object.data;
      if (!/\/Filter\s*(?:\/FlateDecode\b|\[\s*\/FlateDecode\s*\])/.test(object.dict)) throw new Error('This PDF uses a text encoding we cannot read. Paste its text instead.');
      const reader = new Blob([bytes(object.data)]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
      const chunks = [];
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          decodedBytes += value.byteLength;
          if (decodedBytes > 40 * 1024 * 1024) { await reader.cancel(); throw new Error('This PDF expands beyond the reader limit. Try a shorter PDF.'); }
          chunks.push(binary(value));
        }
      } finally { reader.releaseLock(); }
      return chunks.join('');
    })();
    return object.decoded;
  };
  for (const object of [...objects.values()]) if (/\/Type\s*\/ObjStm\b/.test(object.dict)) {
    const plain = await decode(object);
    const first = Number(object.dict.match(/\/First\s+(\d+)/)?.[1]);
    if (!Number.isFinite(first)) continue;
    const header = plain.slice(0, first).trim().split(/\s+/).map(Number);
    for (let i = 0; i + 1 < header.length; i += 2) if (!objects.has(header[i])) objects.set(header[i], { dict: plain.slice(first + header[i + 1], i + 3 < header.length ? first + header[i + 3] : undefined) });
  }
  // Glyph advances in thousandths of an em. Simple fonts: /FirstChar and /Widths. Type0 fonts: the descendant
  // CIDFont's /W ranges ("c [w1 w2 ...]" or "first last w") and its /DW default.
  const arrayAt = (s, from) => {
    const start = s.indexOf('[', from);
    if (start < 0) return null;
    for (let i = start, depth = 0; i < s.length; i++) {
      if (s[i] === '[') depth++;
      else if (s[i] === ']' && --depth === 0) return s.slice(start + 1, i);
    }
    return null;
  };
  const arrayOf = (dict, key) => {
    const m = new RegExp('/' + key + '\\s*(?:\\[|(\\d+)\\s+\\d+\\s+R\\b)').exec(dict || '');
    if (!m) return null;
    return m[1] ? arrayAt(objects.get(Number(m[1]))?.dict || '', 0) : arrayAt(dict, m.index);
  };
  const numbers = s => s.match(/\[|\]|[-+]?(?:\d+\.?\d*|\.\d+)/g) || [];
  const simpleWidths = dict => {
    const list = arrayOf(dict, 'Widths'), first = Number(dict.match(/\/FirstChar\s+(\d+)/)?.[1]);
    if (list == null || !Number.isFinite(first)) return { widths: null };
    const widths = new Map();
    numbers(list).forEach((w, i) => widths.set(first + i, Number(w)));
    return { widths };
  };
  const cidWidths = dict => {
    const child = objects.get(refs(arrayOf(dict, 'DescendantFonts') || '')[0] ?? ref(dict, 'DescendantFonts'))?.dict || '';
    const dw = Number(child.match(/\/DW\s+([\d.]+)/)?.[1]) || 1000;
    if (!child) return { widths: null, dw };
    const widths = new Map(), t = numbers(arrayOf(child, 'W') || '');
    for (let i = 0; i < t.length;) {
      const first = Number(t[i++]);
      if (!Number.isFinite(first)) continue;
      if (t[i] === '[') { i++; for (let c = first; i < t.length && t[i] !== ']';) widths.set(c++, Number(t[i++])); i++; }
      else {
        const last = Number(t[i++]), w = Number(t[i++]);
        if (last - first <= 65535) for (let c = first; c <= last; c++) widths.set(c, w);
      }
    }
    return { widths, dw };
  };
  const fontCache = new Map();
  const getFont = async id => {
    if (fontCache.has(id)) return fontCache.get(id);
    const dict = objects.get(id)?.dict || '';
    const map = cmap(await decode(objects.get(ref(dict, 'ToUnicode'))));
    const lengths = [...new Set(Array.from(map.keys(), key => key.length / 2))].sort((a,b) => b-a);
    const composite = /\/Subtype\s*\/Type0\b/.test(dict);
    const font = { map, lengths, composite, ...(composite ? cidWidths(dict) : simpleWidths(dict)) };
    fontCache.set(id, font);
    return font;
  };
  const visited = new Set(), pages = [];
  function walk(id, resources = '') {
    if (visited.has(id)) return;
    visited.add(id);
    const dict = objects.get(id)?.dict || '';
    const resource = objects.get(ref(dict, 'Resources'))?.dict || dict.match(/\/Resources\s*(<<[\s\S]*)/)?.[1] || resources;
    if (/\/Type\s*\/Page\b/.test(dict)) pages.push({ dict, resource });
    for (const next of refs(dict.match(/\/Kids\s*\[([^\]]*)\]/)?.[1])) walk(next, resource);
  }
  const catalog = [...objects.values()].find(o => /\/Type\s*\/Catalog\b/.test(o.dict));
  walk(ref(catalog?.dict, 'Pages'));
  if (!pages.length) throw new Error('We could not open the pages in this PDF. Try another file or paste its text.');
  const output = [];
  let unreadable = 0;
  for (const { dict, resource } of pages) {
    const fontDict = objects.get(ref(resource, 'Font'))?.dict || resource.match(/\/Font\s*<<([\s\S]*?)>>/)?.[1] || '';
    const fonts = new Map();
    for (const match of fontDict.matchAll(/(\/[^\s<>/]+)\s+(\d+)\s+\d+\s+R\b/g)) fonts.set(match[1], await getFont(Number(match[2])));
    const ids = refs(dict.match(/\/Contents\s*\[([^\]]*)\]/)?.[1]);
    if (!ids.length && Number.isFinite(ref(dict, 'Contents'))) ids.push(ref(dict, 'Contents'));
    const contents = [];
    for (const id of ids) contents.push(await decode(objects.get(id)));
    const text = order(spans(contents.join('\n'), fonts)).normalize('NFKC');
    if (/[\p{L}\p{N}]/u.test(text)) output.push(text);
    else unreadable++;
  }
  if (!output.length) throw new Error('We found no selectable text. If the PDF is scanned, paste text from an OCR copy.');
  return { text: output.join('\n\n'), pages: output.length, unreadable, hasUnmappedText: output.some(text => text.includes('\uFFFD')) };
}
