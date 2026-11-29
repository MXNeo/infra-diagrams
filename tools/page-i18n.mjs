// Language of the generated pages (whiteboard, interactive export): the texts of a page's own source code are
// translated, never the texts of a drawing. The source is read literal by literal (a small JavaScript lexer, no
// parser needed); a literal, or a piece of text between two HTML tags of it, that the dictionary of the page knows
// (tools/i18n-whiteboard.mjs, tools/i18n-interactive.mjs) is replaced. Whatever comes from the model at run time is an
// expression there ("${esc(d.label)}") and therefore out of reach.
//   translateJs(js, dict, emit)   a script; translateHtml(html, dict, emit): the static markup of a page
//   emit "static": the German text itself (the interactive page, built in one language)
//   emit "runtime": a call __t("English text", …) (the whiteboard, which can switch); runtimeSource() defines __t
// A dictionary is { "English text": "German text" }. Interpolated values are {0}, {1} … in the order of the source; the
// German text may reorder or drop them. {1?a:b} gives a when value 1 is not empty (the plural "s" of the source), else b.
// {1=x?a:b}: a when value 1 is x; {1^}: value 1 spelled as a name (the source lower-cases it for an English sentence).
// "text @code" is an entry for the literals with that code just before them (a short word that is a key elsewhere).
// Comparisons, keys, cases and selectors are left alone, so a text that is also a key keeps working.

const KEYWORD_BEFORE_REGEX = /^(return|typeof|case|in|of|do|else|void|delete|throw|new|await|yield)$/;
// the argument of these calls is code (names, selectors, keys), not text
const CODE_CALL = /(?:getElementById|querySelector|querySelectorAll|createElement|createElementNS|addEventListener|removeEventListener|getAttribute|setAttribute|removeAttribute|hasAttribute|closest|matches|includes|indexOf|startsWith|endsWith|split|contains|getItem|setItem|removeItem|import|require|has|get|\$|\$\$)$/;

// the literals of a script: { start, end, parts: [text], exprs: [[from, to]], quote, prev, prev2, next }, outermost first
// (an expression of a template literal is scanned by the caller)
export function literals(js, from = 0, to = js.length) {
  const out = [];
  let i = from, prev = '', prev2 = '';
  const push = t => { prev2 = prev; prev = t; };
  const cook = raw => { try { return JSON.parse('"' + raw.replace(/\\([\s\S])|"/g, (m, c) => (m === '"' ? '\\"' : c === "'" || c === '`' || c === '$' || c === '{' ? c : c === '\n' ? '' : c === '"' || 'bfnrtu/\\'.includes(c) ? m : c === '0' ? '\\u0000' : c)).replace(/\n/g, '\\n').replace(/\t/g, '\\t').replace(/\r/g, '') + '"'); } catch { return null; } };
  while (i < to) {
    const c = js[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && js[i + 1] === '/') { const e = js.indexOf('\n', i); i = e < 0 ? to : e; continue; }
    if (c === '/' && js[i + 1] === '*') { const e = js.indexOf('*/', i); i = e < 0 ? to : e + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < to && js[j] !== c) j += js[j] === '\\' ? 2 : 1;
      const text = cook(js.slice(i + 1, j));
      out.push({ start: i, end: j + 1, parts: [text], exprs: [], quote: c, prev, prev2, bad: text == null });
      push('"'); i = j + 1; continue;
    }
    if (c === '`') {
      const L = { start: i, parts: [], exprs: [], quote: c, prev, prev2, bad: false };
      let j = i + 1, s = j;
      while (j < to && js[j] !== '`') {
        if (js[j] === '\\') { j += 2; continue; }
        if (js[j] === '$' && js[j + 1] === '{') {
          const e = closing(js, j + 2, to), p = cook(js.slice(s, j));
          L.parts.push(p); L.exprs.push([j + 2, e]); if (p == null) L.bad = true;
          j = s = e + 1; continue;
        }
        j++;
      }
      const p = cook(js.slice(s, j)); L.parts.push(p); if (p == null) L.bad = true;
      L.end = j + 1; out.push(L); push('"'); i = j + 1; continue;
    }
    if (c === '/' && (prev === '' || /^[(,=:[!&|?{};+\-*%~^<>]$/.test(prev) || KEYWORD_BEFORE_REGEX.test(prev))) {
      let j = i + 1, cls = false;
      while (j < to && (js[j] !== '/' || cls)) { if (js[j] === '\\') j++; else if (js[j] === '[') cls = true; else if (js[j] === ']') cls = false; j++; }
      j++; while (/[a-z]/.test(js[j] ?? '')) j++;
      push('/re/'); i = j; continue;
    }
    const w = /^[A-Za-z_$][\w$]*|^\d[\w.]*/.exec(js.slice(i, i + 80));
    if (w) { push(w[0]); i += w[0].length; continue; }
    push(c); i++;
  }
  for (const L of out) { let k = L.end; while (/\s/.test(js[k] ?? '')) k++; L.next = js.slice(k, k + 3); }
  return out;
}
// the "}" that closes a template expression
function closing(js, i, to) {
  let depth = 0, prev = '(';
  while (i < to) {
    const c = js[i];
    if (c === '}' && !depth) return i;
    if (c === '{') depth++; else if (c === '}') depth--;
    if (c === "'" || c === '"') { let j = i + 1; while (js[j] !== c) j += js[j] === '\\' ? 2 : 1; prev = '"'; i = j + 1; continue; }
    if (c === '`') {
      let j = i + 1;
      while (js[j] !== '`') { if (js[j] === '\\') j += 2; else if (js[j] === '$' && js[j + 1] === '{') j = closing(js, j + 2, to) + 1; else j++; }
      prev = '"'; i = j + 1; continue;
    }
    if (c === '/' && js[i + 1] === '*') { i = js.indexOf('*/', i) + 2; continue; }
    if (c === '/' && js[i + 1] === '/' ) { i = js.indexOf('\n', i); continue; }
    if (c === '/' && /[(,=:[!&|?{};+\-*%~^<>]/.test(prev)) {
      let j = i + 1, cls = false;
      while (js[j] !== '/' || cls) { if (js[j] === '\\') j++; else if (js[j] === '[') cls = true; else if (js[j] === ']') cls = false; j++; }
      prev = '/'; i = j + 1; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return to;
}
// is the literal text (and not a key, a case, a comparison, a selector, an index)?
function isText(L, js) {
  if (L.bad) return false;
  if (L.quote === '`' && (/^[A-Za-z_$]/.test(L.prev) && !KEYWORD_BEFORE_REGEX.test(L.prev))) return false;   // tagged
  if (L.prev === 'case' || L.prev === 'import' || L.prev === 'from') return false;
  if (L.next[0] === ':' && (L.prev === '{' || (L.prev === ',' && L.quote !== '`' && !ternary(js, L)))) return false;   // a key
  if (L.next[0] === '.' && L.next[1] !== '.') return /^\.(replace|split|toUpperCase|concat)/.test(js.slice(L.end).trimStart().slice(0, 14)) ? /^\.(replace|concat|toUpperCase)/.test(js.slice(L.end).trimStart()) : false;
  if (/^(===|!==|==|!=)/.test(L.next)) return false;
  if (L.prev === '=' && /[=!]=\s*$/.test(js.slice(Math.max(0, L.start - 8), L.start))) return false;
  if (L.prev === '[' && /^[\w$)\]"]/.test(L.prev2) && !KEYWORD_BEFORE_REGEX.test(L.prev2) && L.next[0] === ']') return false;   // an index
  if (L.prev === '(' && CODE_CALL.test(L.prev2)) return false;
  if (/\.style\.\w+\s*=[^=;{}]*$/.test(js.slice(Math.max(0, L.start - 120), L.start))) return false;   // el.style.display = x ? 'block' : 'none'
  return true;
}
// 'a, "x": …' is a key, 'c ? "a" : b' never follows a comma; a comma inside "c ? f(1, "x") : y" ends before ":"
const ternary = (js, L) => { let d = 0; for (let k = L.start - 1; k >= 0 && k > L.start - 400; k--) { const c = js[k]; if (c === ')' || c === ']' || c === '}') d++; else if (c === '(' || c === '[' || c === '{') { if (!d) return false; d--; } else if (!d && c === '?') return true; } return false; };

const OPEN = '\u0001', CLOSE = '\u0002';
const flatOf = L => L.parts.map((p, k) => p + (k < L.exprs.length ? `${OPEN}${k}${CLOSE}` : '')).join('');
const HOLE = /\u0001(\d+)\u0002/g;
// a piece of text as a dictionary key: its placeholders numbered from 0; used = the expressions in that order
export function keyOf(text) { const used = []; return { key: text.replace(HOLE, (_, k) => { used.push(+k); return `{${used.length - 1}}`; }), used }; }
const ATTR = /(\s(?:title|placeholder|aria-label|data-tip|data-empty|label|alt)=)("|')((?:(?!\2)[^<>])*)\2/g;

// the pieces of a text with markup: calls piece(text) for every text between tags and every title/placeholder/
// aria-label value and puts its result in place
export function pieces(flat, piece) {
  if (!/[<>]/.test(flat)) return piece(flat, true);
  const inner = t => { const m = /^([\s\S]*?)(\S[\s\S]*\S|\S)(\s*)$/.exec(t); return m ? m[1] + piece(m[2], false) + m[3] : t; };
  const attrs = t => t.replace(ATTR, (_, a, q, v) => a + q + (v.trim() ? piece(v, false) : v) + q);
  let out = '', s = flat;
  if (/^[^<]*>/.test(s) && /["'\u0002\w]\s*\/?>/.test(/^[^<]*?>/.exec(s)[0])) { const e = s.indexOf('>') + 1; out += attrs(s.slice(0, e)); s = s.slice(e); }
  for (const m of s.matchAll(/(<\/?[A-Za-z!\u0001][^<>]*(?:>|$))|([^<]+|<)/g)) out += m[1] ? attrs(m[1]) : inner(m[2]);
  return out;
}

const q = s => JSON.stringify(s).replace(/</g, '\\x3c');
const rawTpl = s => s.replace(/[\\`]|\$\{/g, m => '\\' + m).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
// the pattern of a value in a German text
const VALUE = /\{(\d)(\^|(?:=([^{}?:]*))?\?([^:{}]*(?:\{\d\}[^:{}]*)*):([^{}]*(?:\{\d\}[^{}]*)*))?\}/g;
// a German text with its values put in (T of tools/i18n-interactive.mjs; the page that can switch has its own copy)
export const formatText = (de, a) => de.replace(VALUE, (m, i, f, is, yes, no) => (yes == null ? String(a[i]) : (is != null ? String(a[i]) === is : !!a[i]) ? yes : no)).replace(/\{(\d)\}/g, (m, i) => (i in a ? a[i] : m));
// the German text with its values: parts of text and expression numbers
function german(de, used) {
  const out = [];
  let at = 0;
  for (const m of de.matchAll(VALUE)) { out.push(de.slice(at, m.index)); out.push({ k: used[+m[1]], name: m[2] === '^', is: m[3], yes: m[4], no: m[5] }); at = m.index + m[0].length; }
  out.push(de.slice(at));
  return out;
}

// emit "static" | "runtime"; seen(key, literal): every text of the script (the dictionary check); hit(key): every entry used
export function translateJs(js, dict, emit, seen = () => {}, hitKey = () => {}) {
  const near = {};   // "text @code" entries by text
  for (const k of Object.keys(dict)) { const i = k.indexOf(' @'); if (i > 0) (near[k.slice(0, i)] ??= []).push([k.slice(i + 2), k]); }
  const run = (from, to) => {
    let out = '', at = from;
    for (const L of literals(js, from, to)) {
      out += js.slice(at, L.start); at = L.end;
      const expr = k => run(...L.exprs[k]);
      const source = () => (L.exprs.length ? (() => { let s = '`', p = L.start + 1; L.exprs.forEach(([a, b], k) => { s += js.slice(p, a) + expr(k); p = b; }); return s + js.slice(p, L.end); })() : js.slice(L.start, L.end));
      if (!isText(L, js)) { out += source(); continue; }
      const flat = flatOf(L);
      const marks = [];   // of this literal (its expressions are run in between)
      let hit = false;
      const call = (key, used) => `__t(${[q(key), ...used.map(k => `(${expr(k)})`)].join(', ')})`;
      const inTpl = (key, used) => (emit === 'runtime' ? `\${${call(key, used)}}`
        : german(dict[key], used).map(x => (typeof x === 'string' ? rawTpl(x) : x.yes != null ? `\${(${x.is != null ? `String(${expr(x.k)}) === ${q(x.is)}` : expr(x.k)}) ? ${q(x.yes)} : ${q(x.no)}}` : `\${${expr(x.k)}}`)).join(''));
      const before = js.slice(Math.max(0, L.start - 140), L.start);
      const known = text => {
        const r = keyOf(text), n = near[r.key]?.find(([code]) => before.includes(code) || flat.includes(code));
        seen(r.key, L, !!n || Object.hasOwn(dict, r.key));
        if (n) r.key = n[1]; else if (!Object.hasOwn(dict, r.key)) return null;
        hitKey(r.key);
        return r;
      };
      // the whole literal
      const whole = /^\s|\s$/.test(flat) ? null : known(flat);
      if (whole) {
        out += emit === 'runtime' ? call(whole.key, whole.used) : `\`${inTpl(whole.key, whole.used)}\``;
        continue;
      }
      const body = pieces(flat, (text, all) => {
        const r = known(text.trim());
        if (!r) return text;
        hit = true;
        const holes = new Map(); r.used.forEach(k => holes.set(k, true));
        // marked, put in below: the rest of the literal still has to be escaped
        marks.push(inTpl(r.key, r.used));
        return text.replace(text.trim(), () => `\u0003${marks.length - 1}\u0004`);
      });
      if (!hit) { out += source(); continue; }
      out += '`' + rawTpl(body).replace(HOLE, (_, k) => `\${${expr(+k)}}`).replace(/\u0003(\d+)\u0004/g, (_, k) => marks[+k]) + '`';
    }
    return out + js.slice(at, to);
  };
  return run(0, js.length);
}

// the static markup of a page (script and style elements left alone)
export function translateHtml(html, dict, seen = () => {}) {
  return html.split(/(<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<!--[\s\S]*?-->)/).map((part, i) => (i % 2 ? part
    : pieces(part, text => { seen(text); return Object.hasOwn(dict, text) ? dict[text] : text; }))).join('');
}

// ---------- the page that can switch (whiteboard) ----------
// the script put in front of the page's own ones: __t("English text", values…) in the language of the drawing, and wbLang,
// which the page's few hook lines call. The language is the drawing's ("language" in wb-doc or its model); a switch
// stores the drawing for this tab, reloads the page and opens it again in the other language.
export const runtimeSource = dict => `(${String(pageLanguage).replace(/\r\n/g, '\n')})(${JSON.stringify(dict).replace(/</g, '\\u003c')});`;
function pageLanguage(DE) {
  const el = document.getElementById('wb-doc'), KEY = 'wb-language:' + location.pathname;
  let back = null;
  try { back = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch { /* no storage: nothing to restore */ }
  if (back && back.doc && el) el.textContent = JSON.stringify(back.doc).replace(/</g, '\\u003c');
  const norm = v => (/^(de|german|deutsch)/i.test(v || '') ? 'de' : v ? 'en' : null);
  const langOf = d => norm(d && (d.language || d.model && d.model.language));
  let first = null;
  try { first = JSON.parse(el.textContent); } catch { /* the page reports it */ }
  const lang = langOf(first) || 'en';
  const english = k => { const i = k.indexOf(' @'); return i > 0 ? k.slice(0, i) : k; };
  let names = null;   // lower case -> the name as it is written ("backup-server" -> "Backup-Server")
  const nameOf = v => { if (!names) { names = {}; for (const [k, x] of Object.entries(DE)) if (x.length < 30 && !/[{}.@]/.test(k + x)) for (const n of [x, k]) names[n.toLowerCase()] = names[n.toLowerCase()] || x; } const s = String(v); return names[s.toLowerCase()] || s.charAt(0).toUpperCase() + s.slice(1); };
  const de = (k, a) => DE[k].replace(/\{(\d)(\^|(?:=([^{}?:]*))?\?([^:{}]*(?:\{\d\}[^:{}]*)*):([^{}]*(?:\{\d\}[^{}]*)*))?\}/g, (m, i, f, is, yes, no) =>
    (f === '^' ? nameOf(a[i]) : yes == null ? a[i] : (is != null ? String(a[i]) === is : !!a[i]) ? yes : no)).replace(/\{(\d)\}/g, (m, i) => (i in a ? a[i] : m));
  const t = lang === 'de' ? (k, ...a) => (Object.hasOwn(DE, k) ? de(k, a) : english(k).replace(/\{(\d)\}/g, (_, i) => a[i])) : (k, ...a) => english(k).replace(/\{(\d)\}/g, (_, i) => a[i]);
  window.__t = t;
  // the default texts the page itself wrote into a drawing (names of the built-in link types, a device's type as its second
  // line, the title of the legend): from one language to the other when they are still exactly the default
  const EN = {};
  for (const [k, v] of Object.entries(DE)) if (!(v in EN)) EN[v] = english(k);
  const defaults = (doc, from, to) => {
    const put = (o, k, cur) => { const en = lang === 'de' ? EN[cur] ?? cur : cur, x = { en, de: DE[en] ?? en }; if (o[k] === x[from]) o[k] = x[to]; };
    for (const lt of doc.linkTypes || []) {
      const d = lt.builtin && LT_DEFAULT.find(x => x.id === lt.id);
      if (d) put(lt, 'name', d.name);
      // a type the page named after the model's key (importModel): "copy" -> "Copy"
      const own = DE[lt.id.charAt(0).toUpperCase() + lt.id.slice(1) + ' (link type)'], x = own && { en: lt.id.charAt(0).toUpperCase() + lt.id.slice(1), de: own };
      if (!lt.builtin && x && lt.name === x[from]) lt.name = x[to];
    }
    for (const e of doc.elements || []) {
      if (e.kind === 'legend') put(e, 'title', t('Legend'));
      if (e.kind === 'device') for (const cur of new Set([(DT[e.type] || {}).name, (MT[e.type] || {}).role])) if (cur && e.sub) put(e, 'sub', cur);
    }
  };
  const reopen = (doc, unsaved) => {
    let data = null;
    try { data = JSON.stringify({ doc: serializeDoc(), unsaved }); sessionStorage.setItem(KEY, data); } catch { /* too large or no storage */ }
    if (data == null || sessionStorage.getItem(KEY) !== data) { setDirty(true); toast(t('The drawing is too large to switch while it is open. Save it and open the saved file: it is in the chosen language.'), 9000); return; }
    dirty = false;   // no "leave site?" question, the drawing comes back
    location.reload();
  };
  window.wbLang = {
    lang,
    set(to) { if (to === lang) return; if (editing) endEdit(); doc.language = to; defaults(doc, lang, to); reopen(doc, true); },
    // a drawing was opened: one without a language takes the page's, one in the other language switches the page
    loaded(d) {
      if (lang === 'de' && norm(d.language) === 'de' && d.source) defaults({ linkTypes: (d.linkTypes || []).filter(x => !x.builtin && !((d.source.model || {}).linkTypes || {})[x.id]) }, 'en', 'de');
      if (d.relabel) { defaults(d, d.relabel, lang); delete d.relabel; }   // built with --language from a drawing in the other one
      const own = norm(d.language);
      if (!own) { if (lang === 'de') { d.language = 'de'; defaults(d, 'en', 'de'); } } else if (own !== lang) setTimeout(() => reopen(d, dirty), 0);
    },
    menu(m) {
      m.insertAdjacentHTML('beforeend', '<hr><div class="mh">Sprache / Language</div>' + [['de', 'Deutsch'], ['en', 'English']].map(([k, n]) =>
        '<button role="menuitemradio" aria-checked="' + (k === lang) + '" data-lang="' + k + '" lang="' + k + '"><span>' + n + '</span><kbd>' + (k === lang ? '✓' : '') + '</kbd></button>').join(''));
      m.querySelectorAll('[data-lang]').forEach(b => { b.onclick = () => window.wbLang.set(b.dataset.lang); });
    },
  };
  document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.lang = lang;
    if (lang === 'de') document.title = t(document.title);
    if (back && back.doc && back.unsaved) { setDirty(true); toast(t('The page is now in English. Undo history starts anew.'), 2600); }
  });
}
