#!/usr/bin/env node
// Site translation pipeline. German pages in public/ are the source.
//   node scripts/i18n.js extract  -> i18n/source.json (every translatable string)
//   node scripts/i18n.js build    -> public/<lang>/**.html, public/i18n/<code>.js, i18n/car/<code>.html
//   node scripts/i18n.js check    -> report missing or broken translations, exit 1 if any
// Dictionaries live in i18n/<code>.json as { "<German source>": "<translation>" }.
const fs = require("fs");
const path = require("path");
const { parse } = require("parse5");

const root = path.join(__dirname, "..");
const publicDir = path.join(root, "public");
const i18nDir = path.join(root, "i18n");
const config = require(path.join(i18nDir, "config.json"));
const LANGS = config.languages;
const BASE_URL = config.baseUrl;
const DEFAULT = LANGS[0];
const TARGETS = LANGS.filter((lang) => lang.path);

const SKIP_PAGES = new Set(["admin.html", "search-console.html"]);
const SKIP_JS = new Set(["admin.js"]);
const INLINE = new Set(["a", "abbr", "b", "br", "cite", "code", "em", "i", "mark", "q", "s", "small", "span", "strong", "sub", "sup", "time", "u", "wbr"]);
const SKIP_ELEMENTS = new Set(["script", "style", "svg", "template", "noscript", "textarea"]);
const TEXT_ATTRS = new Set(["alt", "title", "placeholder", "aria-label"]);
const META_TEXT = /^(description|og:title|og:description|og:image:alt|twitter:title|twitter:description)$/;
// Strings that only the server or API data produce; the browser translates them with DG_T.
const EXTRA_JS_KEYS = [
  "Verfügbar", "Reserviert", "Verkauft", "Preis auf Anfrage", "Auf Anfrage",
  "Spam erkannt", "Kontakt fehlt oder ist zu kurz", "Formular wurde zu schnell gesendet",
  "Spam-Schutz konnte nicht bestätigt werden", "Online-Anfragen sind noch nicht mit E-Mail, Telegram oder CRM verbunden",
  "Interner Serverfehler", "Datei ist größer als 8 MB", "Datei konnte nicht verarbeitet werden", "Übertragung fehlgeschlagen"
];

const norm = (value) => value.replace(/\s+/g, " ").trim();
const hasLetters = (value) => /\p{L}/u.test(value.replace(/<[^>]*>/g, "").replace(/&[a-z#0-9]+;/gi, ""));
const escapeAttr = (value) => String(value).replace(/&(?![a-z#0-9]+;)/gi, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const decodeEntities = (value) => value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code) => {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "­", ndash: "–", mdash: "—", hellip: "…" };
  if (code[0] === "#") return String.fromCodePoint(code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10));
  return named[code.toLowerCase()] ?? match;
});

const walkFiles = (dir, base = "") => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const rel = path.posix.join(base, entry.name);
  if (entry.isDirectory()) return !base && (TARGETS.some((lang) => lang.path === entry.name) || entry.name === "i18n") ? [] : walkFiles(path.join(dir, entry.name), rel);
  return [rel];
});
const sourcePages = () => walkFiles(publicDir).filter((rel) => rel.endsWith(".html") && !SKIP_PAGES.has(rel));
// Public URL path of a page: "index.html" -> "/", "services/reparatur.html" -> "/services/reparatur".
const pageUrlPath = (rel) => (rel === "index.html" ? "/" : `/${rel.replace(/\.html$/, "").replace(/\/index$/, "")}`);
const langUrlPath = (lang, urlPath) => (lang.path ? `/${lang.path}${urlPath === "/" ? "/" : urlPath}` : urlPath);

const rewriteHref = (href, lang) => {
  if (!lang.path || !href.startsWith("/") || href.startsWith("//")) return href;
  const pathname = href.split(/[?#]/)[0];
  if (/^\/(assets|api|uploads|i18n|admin)(\/|$)/.test(pathname)) return href;
  if (/\.[a-z0-9]{2,5}$/i.test(pathname) && !pathname.endsWith(".html")) return href;
  if (TARGETS.some((target) => pathname === `/${target.path}` || pathname.startsWith(`/${target.path}/`))) return href;
  return pathname === "/" ? `/${lang.path}/${href.slice(1)}` : `/${lang.path}${href}`;
};
// Relative references ("styles.css", "services/reparatur") break one folder deeper, so make them root-relative.
const URL_ATTRS = new Set(["href", "src", "poster", "srcset", "data-src", "data-src-mobile", "data-poster"]);
const resolveUrl = (value, pageRel) => {
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/|#|\?)/i.test(value.trim())) return value;
  const dir = path.posix.dirname(pageRel);
  return path.posix.normalize(`/${dir === "." ? "" : `${dir}/`}${value.trim()}`);
};
const localizeUrlAttr = (name, value, lang, pageRel, isAnchor) => {
  if (name === "srcset") return value.split(",").map((part) => part.trim().replace(/^\S+/, (url) => resolveUrl(url, pageRel))).join(", ");
  const resolved = resolveUrl(value, pageRel);
  return isAnchor ? rewriteHref(resolved, lang) : resolved;
};
const rewriteHrefsInHtml = (html, lang, pageRel) => html.replace(/(\s(href|src)=")([^"]*)"/g, (_, prefix, name, value) => `${prefix}${localizeUrlAttr(name, value, lang, pageRel, name === "href")}"`);

/* ---------- Collect translation units from one HTML document ---------- */
// Returns { units: [{ key, start, end, kind, ... }] } with source offsets for splicing.
const collect = (source) => {
  const document = parse(source, { sourceCodeLocationInfo: true });
  const units = [];
  const inlineOnly = (node) => (node.childNodes || []).every((child) => child.nodeName === "#text" || child.nodeName === "#comment" || (INLINE.has(child.tagName) && inlineOnly(child)));
  const textOf = (node) => (node.childNodes || []).map((child) => (child.nodeName === "#text" ? child.value : textOf(child))).join("");

  const visitAttrs = (node) => {
    const loc = node.sourceCodeLocation;
    if (!loc || !loc.attrs) return;
    const attr = (name) => node.attrs.find((item) => item.name === name);
    node.attrs.forEach((item) => {
      const range = loc.attrs[item.name];
      if (!range) return;
      const translatable = TEXT_ATTRS.has(item.name)
        || (item.name === "content" && node.tagName === "meta" && META_TEXT.test((attr("name") || attr("property") || {}).value || ""))
        || (item.name === "value" && node.tagName === "input" && /^(submit|button)$/.test((attr("type") || {}).value || ""));
      if (translatable && hasLetters(item.value)) units.push({ kind: "attr", name: item.name, key: norm(item.value), start: range.startOffset, end: range.endOffset });
      if (URL_ATTRS.has(item.name) && !(node.tagName === "link" && (attr("rel") || {}).value === "canonical")) units.push({ kind: "href", name: item.name, value: item.value, anchor: node.tagName === "a", start: range.startOffset, end: range.endOffset });
      if (item.name === "lang" && node.tagName === "html") units.push({ kind: "lang", start: range.startOffset, end: range.endOffset });
      if (item.name === "href" && node.tagName === "link" && (attr("rel") || {}).value === "canonical") units.push({ kind: "url", name: "href", value: item.value, start: range.startOffset, end: range.endOffset });
      if (item.name === "content" && node.tagName === "meta" && (attr("property") || {}).value === "og:url") units.push({ kind: "url", name: "content", value: item.value, start: range.startOffset, end: range.endOffset });
      if (item.name === "content" && node.tagName === "meta" && (attr("property") || {}).value === "og:locale") units.push({ kind: "locale", start: range.startOffset, end: range.endOffset });
    });
  };

  const visit = (node) => {
    if (node.tagName) visitAttrs(node);
    if (node.tagName === "script") {
      const type = (node.attrs.find((item) => item.name === "type") || {}).value;
      const text = node.childNodes[0];
      if (type === "application/ld+json" && text && text.sourceCodeLocation) {
        const raw = source.slice(text.sourceCodeLocation.startOffset, text.sourceCodeLocation.endOffset);
        try { units.push({ kind: "jsonld", data: JSON.parse(raw), start: text.sourceCodeLocation.startOffset, end: text.sourceCodeLocation.endOffset }); } catch { /* template placeholders */ }
      }
      return;
    }
    if (SKIP_ELEMENTS.has(node.tagName)) return;
    const loc = node.sourceCodeLocation;
    const isUnit = node.tagName && !["html", "head", "body"].includes(node.tagName) && node.childNodes && node.childNodes.length
      && loc && loc.startTag && loc.endTag && inlineOnly(node) && hasLetters(textOf(node));
    if (isUnit) {
      const start = loc.startTag.endOffset;
      const end = loc.endTag.startOffset;
      const raw = source.slice(start, end);
      units.push({ kind: "html", key: norm(raw), start, end, raw });
      // Submitted option values stay German so the garage receives readable leads.
      if (node.tagName === "option" && !node.attrs.some((item) => item.name === "value")) {
        units.push({ kind: "insert", at: loc.startTag.endOffset - 1, text: ` value="${escapeAttr(norm(textOf(node)))}"` });
      }
      // Attributes on inline children are part of the snippet; only hrefs need rewriting.
      return;
    }
    (node.childNodes || []).forEach((child) => {
      if (child.nodeName === "#text") {
        const cl = child.sourceCodeLocation;
        if (!cl) return;
        const raw = source.slice(cl.startOffset, cl.endOffset);
        if (hasLetters(raw)) units.push({ kind: "html", key: norm(raw), start: cl.startOffset, end: cl.endOffset, raw });
      } else if (child.tagName || child.nodeName === "#document" || child.childNodes) {
        visit(child);
      }
    });
  };
  visit(document);
  return units;
};

const JSONLD_KEYS = new Set(["name", "description", "serviceType", "headline"]);
const walkJson = (value, fn, key = "") => {
  if (Array.isArray(value)) return value.map((item) => walkJson(item, fn, key));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walkJson(v, fn, k)]));
  if (typeof value === "string" && JSONLD_KEYS.has(key) && hasLetters(value)) return fn(value);
  return value;
};

const jsKeys = () => {
  const keys = new Set(EXTRA_JS_KEYS);
  fs.readdirSync(publicDir).filter((name) => name.endsWith(".js") && !SKIP_JS.has(name)).forEach((name) => {
    const source = fs.readFileSync(path.join(publicDir, name), "utf8");
    for (const match of source.matchAll(/\b(?:DG_[TN]|tx)\(\s*(?:[^"()]*?\?\s*)?"((?:[^"\\]|\\.)*)"(?:\s*:\s*"((?:[^"\\]|\\.)*)")?/g)) {
      [match[1], match[2]].filter((value) => value !== undefined).forEach((value) => keys.add(JSON.parse(`"${value}"`)));
    }
  });
  return [...keys];
};

/* ---------- Head block: hreflang alternates + runtime script ---------- */
const HEAD_START = "<!-- i18n -->";
const HEAD_END = "<!-- /i18n -->";
const headBlock = (lang, urlPath) => {
  const alternates = urlPath === null ? [] : [
    ...LANGS.map((item) => `<link rel="alternate" hreflang="${item.hreflang}" href="${BASE_URL}${langUrlPath(item, urlPath)}">`),
    `<link rel="alternate" hreflang="x-default" href="${BASE_URL}${urlPath}">`
  ];
  return [HEAD_START, ...alternates, `<script src="/i18n/${lang.code}.js"></script>`, HEAD_END].join("\n  ");
};
const withHeadBlock = (html, block) => {
  const pattern = new RegExp(`${HEAD_START}[\\s\\S]*?${HEAD_END}`);
  if (pattern.test(html)) return html.replace(pattern, block);
  return html.replace(/(\s*)<\/head>/, `$1  ${block}$1</head>`);
};

/* ---------- Translate one document ---------- */
const translateDocument = (source, lang, dict, missing, pageRel) => {
  const lookup = (key, where) => {
    if (Object.prototype.hasOwnProperty.call(dict, key) && dict[key]) return dict[key];
    missing.add(key);
    return null;
  };
  const edits = [];
  collect(source).forEach((unit) => {
    if (unit.kind === "html") {
      const translated = lookup(unit.key);
      if (translated == null) { edits.push({ start: unit.start, end: unit.end, text: rewriteHrefsInHtml(unit.raw, lang, pageRel) }); return; }
      const lead = unit.raw.match(/^\s*/)[0];
      const trail = unit.raw.match(/\s*$/)[0];
      edits.push({ start: unit.start, end: unit.end, text: `${lead}${rewriteHrefsInHtml(translated, lang, pageRel)}${trail}` });
    } else if (unit.kind === "attr") {
      const translated = lookup(unit.key);
      if (translated != null) edits.push({ start: unit.start, end: unit.end, text: `${unit.name}="${escapeAttr(decodeEntities(translated))}"` });
    } else if (unit.kind === "href") {
      const href = localizeUrlAttr(unit.name, unit.value, lang, pageRel, unit.anchor);
      if (href !== unit.value) edits.push({ start: unit.start, end: unit.end, text: `${unit.name}="${escapeAttr(href)}"` });
    } else if (unit.kind === "url") {
      if (unit.value.startsWith(BASE_URL)) {
        const urlPath = unit.value.slice(BASE_URL.length) || "/";
        edits.push({ start: unit.start, end: unit.end, text: `${unit.name}="${BASE_URL}${langUrlPath(lang, urlPath)}"` });
      }
    } else if (unit.kind === "lang") {
      edits.push({ start: unit.start, end: unit.end, text: `lang="${lang.hreflang}"` });
    } else if (unit.kind === "locale") {
      edits.push({ start: unit.start, end: unit.end, text: `content="${lang.locale}"` });
    } else if (unit.kind === "insert") {
      edits.push({ start: unit.at, end: unit.at, text: unit.text });
    } else if (unit.kind === "jsonld") {
      const data = walkJson(unit.data, (value) => lookup(norm(value)) ?? value);
      edits.push({ start: unit.start, end: unit.end, text: JSON.stringify(data, null, 2).replace(/</g, "\\u003c") });
    }
  });
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  let output = source;
  edits.forEach((edit) => { output = output.slice(0, edit.start) + edit.text + output.slice(edit.end); });
  return output;
};

const loadDict = (lang) => {
  const file = path.join(i18nDir, `${lang.code}.json`);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
};

const runtimeScript = (lang, strings) => `/* Generated by scripts/i18n.js. Edit i18n/${lang.code}.json instead. */
(() => {
  const LANGS = ${JSON.stringify(LANGS.map(({ code, path: dir, hreflang, label, name }) => ({ code, path: dir, hreflang, label, name })))};
  const lang = ${JSON.stringify(lang.code)};
  const prefix = ${JSON.stringify(lang.path ? `/${lang.path}` : "")};
  const strings = ${JSON.stringify(strings)};
  const pathname = location.pathname;
  const basePath = prefix && (pathname === prefix || pathname.startsWith(prefix + "/")) ? pathname.slice(prefix.length) || "/" : pathname;
  const localize = (dir, href) => {
    if (!dir || !href.startsWith("/") || href.startsWith("//") || /^\\/(assets|api|uploads|i18n|admin)(\\/|$)/.test(href)) return href;
    return href === "/" || href.startsWith("/#") || href.startsWith("/?") ? "/" + dir + "/" + href.slice(1) : "/" + dir + href;
  };
  window.DG_I18N = {
    lang, prefix, basePath,
    langs: LANGS.map((item) => ({ ...item, href: localize(item.path, basePath) + location.search }))
  };
  window.DG_T = (text, vars) => {
    let out = Object.prototype.hasOwnProperty.call(strings, text) ? strings[text] : text;
    if (vars) out = out.replace(/\\{(\\w+)\\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
    return out;
  };
  window.DG_N = (text) => text;
  window.DG_L = (href) => localize(prefix.slice(1), href);
})();
`;

/* ---------- Commands ---------- */
const command = process.argv[2];
const pages = sourcePages();

if (command === "extract") {
  const seen = new Map();
  const add = (key, where, type) => { if (!seen.has(key)) seen.set(key, { key, where, type }); };
  pages.forEach((rel) => collect(fs.readFileSync(path.join(publicDir, rel), "utf8")).forEach((unit) => {
    if (unit.kind === "html" || unit.kind === "attr") add(unit.key, rel, unit.kind === "html" && /</.test(unit.key) ? "html" : "text");
    if (unit.kind === "jsonld") walkJson(unit.data, (value) => { add(norm(value), rel, "text"); return value; });
  }));
  collect(fs.readFileSync(path.join(root, "car.html"), "utf8")).forEach((unit) => {
    if (unit.kind === "html" || unit.kind === "attr") add(unit.key, "car.html", unit.kind === "html" && /</.test(unit.key) ? "html" : "text");
  });
  jsKeys().forEach((key) => add(key, "js", "js"));
  const list = [...seen.values()];
  fs.writeFileSync(path.join(i18nDir, "source.json"), `${JSON.stringify(list, null, 2)}\n`);
  console.log(`${list.length} strings (${list.filter((item) => item.type === "js").length} from scripts) -> i18n/source.json`);
} else if (command === "build" || command === "check") {
  const source = JSON.parse(fs.readFileSync(path.join(i18nDir, "source.json"), "utf8"));
  const allKeys = new Set(source.map((item) => item.key));
  const js = jsKeys();
  let problems = 0;
  // German source pages carry hreflang alternates and the runtime too.
  if (command === "build") {
    pages.forEach((rel) => {
      const file = path.join(publicDir, rel);
      const html = fs.readFileSync(file, "utf8");
      const next = withHeadBlock(html, headBlock(DEFAULT, rel === "404.html" ? null : pageUrlPath(rel)));
      if (next !== html) fs.writeFileSync(file, next);
    });
    const carFile = path.join(root, "car.html");
    fs.writeFileSync(carFile, withHeadBlock(fs.readFileSync(carFile, "utf8"), headBlock(DEFAULT, "/fahrzeuge/{{SLUG}}")));
    fs.mkdirSync(path.join(publicDir, "i18n"), { recursive: true });
    fs.writeFileSync(path.join(publicDir, "i18n", `${DEFAULT.code}.js`), runtimeScript(DEFAULT, {}));
  }
  TARGETS.forEach((lang) => {
    const dict = loadDict(lang);
    const missing = new Set();
    const tagMismatch = [];
    Object.entries(dict).forEach(([key, value]) => {
      const tags = (text) => (text.match(/<\/?[a-z][a-z0-9]*/gi) || []).sort().join(",");
      const vars = (text) => (text.match(/\{\w+\}/g) || []).sort().join(",");
      if (tags(key) !== tags(value) || vars(key) !== vars(value)) tagMismatch.push(key);
    });
    const unused = Object.keys(dict).filter((key) => !allKeys.has(key));
    if (command === "build") {
      pages.forEach((rel) => {
        const html = fs.readFileSync(path.join(publicDir, rel), "utf8");
        const out = withHeadBlock(translateDocument(html, lang, dict, missing, rel), headBlock(lang, rel === "404.html" ? null : pageUrlPath(rel)));
        const target = path.join(publicDir, lang.path, rel);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, out);
      });
      const car = fs.readFileSync(path.join(root, "car.html"), "utf8");
      fs.mkdirSync(path.join(i18nDir, "car"), { recursive: true });
      fs.writeFileSync(path.join(i18nDir, "car", `${lang.code}.html`), withHeadBlock(translateDocument(car, lang, dict, missing, "car.html"), headBlock(lang, "/fahrzeuge/{{SLUG}}")));
      const strings = Object.fromEntries(js.filter((key) => dict[key]).map((key) => [key, dict[key]]));
      js.filter((key) => !dict[key]).forEach((key) => missing.add(key));
      fs.writeFileSync(path.join(publicDir, "i18n", `${lang.code}.js`), runtimeScript(lang, strings));
    } else {
      source.forEach((item) => { if (!dict[item.key]) missing.add(item.key); });
    }
    problems += missing.size + tagMismatch.length;
    console.log(`${lang.code}: ${Object.keys(dict).length} entries, ${missing.size} missing, ${tagMismatch.length} tag/placeholder mismatches, ${unused.length} unused`);
    [...missing].slice(0, 5).forEach((key) => console.log(`  missing: ${key.slice(0, 100)}`));
    tagMismatch.slice(0, 5).forEach((key) => console.log(`  mismatch: ${key.slice(0, 100)}`));
  });
  if (command === "check" && problems) process.exitCode = 1;
} else {
  console.log("Usage: node scripts/i18n.js extract|build|check");
  process.exitCode = 1;
}
