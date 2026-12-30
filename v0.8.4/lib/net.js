// dsh-xcj 0.7.0 · 查四层·联网（net）—— 只取回候选，不判「空不空」
//
// 四层里的后三层（别人/人类/世界）靠公开网页搜。0.7.0 起默认多源并发：
//   bing-rss（无 key，可用 XCJ_SEARCH_URL 换地址）／so360（公开 HTML）／
//   hn（Hacker News Algolia API）／stackexchange（Stack Exchange API）／
//   crossref（Crossref API）／github（GitHub 仓库搜索 API，无 token 时易限流）
// 每源独立超时、独立失败；一源挂了不拖累其它源，全部失败才算「网络失败」。
// 环境变量 XCJ_SEARCH_SOURCES 可只留某些源（逗号分隔，如 "bing-rss,so360"）。
// 库层用 scan.js 同款扫描。机器只报「找到哪些」，四层各答「空在哪」仍归控卡位。
import { TOTAL_MAX_FILES, TOTAL_SCAN_MS, commonBase, listFiles, readExtraRoots, resolveRoots, searchFiles } from "./scan.js";

const TIMEOUT_MS = 8000;
const MAX_HITS = 5;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 dsh-xcj";

export const DEFAULT_SOURCES = Object.freeze([
  "bing-rss",
  "so360",
  "hn",
  "stackexchange",
  "crossref",
  "github",
]);

export const SOURCE_LABELS = Object.freeze({
  "bing-rss": "Bing RSS",
  so360: "360 搜索",
  hn: "Hacker News",
  stackexchange: "Stack Exchange",
  crossref: "Crossref",
  github: "GitHub",
});

function decodeEntities(s) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return "";
      }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try {
        return String.fromCodePoint(parseInt(dec, 10));
      } catch {
        return "";
      }
    })
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function stripTags(s) {
  return decodeEntities(decodeEntities(String(s || "")).replace(/<[^>]+>/g, " "));
}

function cleanText(s) {
  return stripTags(s).replace(/\s+/g, " ").trim();
}

function decodeXml(s) {
  return cleanText(s);
}

/** 解析 Bing RSS；纯函数，可离线测。 */
export function parseRss(xml, maxHits = MAX_HITS) {
  const out = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(String(xml || "")))) {
    if (out.length >= maxHits) break;
    const item = m[1];
    const pick = (tag) => {
      const mm = item.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return mm ? decodeXml(mm[1]) : "";
    };
    const title = pick("title");
    const link = pick("link");
    const desc = pick("description");
    if (title || link) out.push({ title, link, desc: desc.slice(0, 160) });
  }
  return out;
}

/** 解析 360 搜索结果页（公开 HTML）；只认 class 含 res-title 的 h3，优先 data-mdurl。 */
export function parseSo(html, maxHits = MAX_HITS) {
  const text = String(html || "");
  const out = [];
  const re = /<h3\b[^>]*class="[^"]*\bres-title\b[^"]*"[^>]*>([\s\S]*?)<\/h3>/gi;
  let m;
  while ((m = re.exec(text)) && out.length < maxHits) {
    const inner = m[1];
    const aOpen = (inner.match(/<a\b[^>]*>/i) || [""])[0];
    const aBody = (inner.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || "";
    const title = cleanText(aBody);
    if (!title) continue;
    const md = aOpen.match(/data-mdurl="([^"]+)"/i);
    const href = aOpen.match(/href="([^"]+)"/i);
    const link = decodeEntities((md && md[1]) || (href && href[1]) || "");
    const tail = text.slice(m.index + m[0].length, m.index + m[0].length + 2500);
    let desc = "";
    for (const cls of ["res-desc", "res-list-summary", "mh-desc", "g-text", "summary"]) {
      const dm = tail.match(new RegExp(`<[^>]+class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/`, "i"));
      if (dm) {
        desc = cleanText(dm[1]).slice(0, 160);
        if (desc) break;
      }
    }
    out.push({ title, link, desc });
  }
  return out;
}

/** 解析 Hacker News Algolia 搜索结果（JSON）。 */
export function parseHn(json, maxHits = MAX_HITS) {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  const arr = Array.isArray(data && data.hits) ? data.hits : [];
  const out = [];
  for (const h of arr) {
    if (out.length >= maxHits || !h) continue;
    const title = cleanText(h.title || h.story_title || "");
    const link = String(h.url || (h.objectID ? `https://news.ycombinator.com/item?id=${h.objectID}` : ""));
    if (!title && !link) continue;
    const bits = [];
    if (h.points != null) bits.push(`${h.points} points`);
    if (h.author) bits.push(String(h.author));
    if (h.created_at) bits.push(String(h.created_at).slice(0, 10));
    out.push({ title: title || link, link, desc: bits.join(" · ").slice(0, 160) });
  }
  return out;
}

/** 解析 Stack Exchange API 搜索结果（JSON）。 */
export function parseStack(json, maxHits = MAX_HITS) {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  const arr = Array.isArray(data && data.items) ? data.items : [];
  const out = [];
  for (const it of arr) {
    if (out.length >= maxHits || !it) continue;
    const title = cleanText(it.title || "");
    const link = String(it.link || "");
    if (!title && !link) continue;
    const bits = [];
    if (it.score != null) bits.push(`score ${it.score}`);
    if (it.answer_count != null) bits.push(`${it.answer_count} answers${it.is_answered ? " · 已采纳" : ""}`);
    if (Array.isArray(it.tags) && it.tags.length) bits.push(it.tags.join(","));
    out.push({ title: title || link, link, desc: bits.join(" · ").slice(0, 160) });
  }
  return out;
}

/** 解析 Crossref works 搜索结果（JSON）。 */
export function parseCrossref(json, maxHits = MAX_HITS) {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  const items = data && data.message && Array.isArray(data.message.items) ? data.message.items : [];
  const out = [];
  for (const it of items) {
    if (out.length >= maxHits || !it) continue;
    const rawTitle = Array.isArray(it.title) ? it.title[0] : it.title;
    const title = cleanText(rawTitle || "");
    const link = it.DOI ? `https://doi.org/${it.DOI}` : String(it.URL || "");
    if (!title && !link) continue;
    const bits = [];
    const cont = Array.isArray(it["container-title"]) ? it["container-title"][0] : it["container-title"];
    if (cont) bits.push(cleanText(cont));
    const year =
      (it.issued && it.issued["date-parts"] && it.issued["date-parts"][0] && it.issued["date-parts"][0][0]) ||
      (it.created && it.created["date-parts"] && it.created["date-parts"][0] && it.created["date-parts"][0][0]);
    if (year) bits.push(String(year));
    if (Array.isArray(it.author) && it.author.length) {
      const names = it.author.slice(0, 3).map((a) => cleanText(a && (a.family || a.name) || ""));
      if (names.filter(Boolean).length) bits.push(names.filter(Boolean).join("、"));
    }
    out.push({ title: title || link, link, desc: bits.join(" · ").slice(0, 160) });
  }
  return out;
}

/** 解析 GitHub 仓库搜索 API 结果（JSON）。 */
export function parseGithub(json, maxHits = MAX_HITS) {
  const data = typeof json === "string" ? JSON.parse(json) : json;
  const items = Array.isArray(data && data.items) ? data.items : [];
  const out = [];
  for (const it of items) {
    if (out.length >= maxHits || !it) continue;
    const title = cleanText(it.full_name || it.name || "");
    const link = String(it.html_url || "");
    if (!title && !link) continue;
    const bits = [];
    if (it.stargazers_count != null) bits.push(`★${it.stargazers_count}`);
    if (it.language) bits.push(String(it.language));
    if (it.description) bits.push(cleanText(it.description));
    out.push({ title: title || link, link, desc: bits.join(" · ").slice(0, 160) });
  }
  return out;
}

/** 生成搜索地址：默认 Bing RSS；XCJ_SEARCH_URL 可给模板（含 {q}）或前缀。 */
export function buildSearchUrl(q, template = process.env.XCJ_SEARCH_URL) {
  const t = String(template || "").trim();
  const eq = encodeURIComponent(q);
  if (t) return t.includes("{q}") ? t.replaceAll("{q}", eq) : t + eq;
  return `https://www.bing.com/search?q=${eq}&format=rss&setlang=zh-CN`;
}

function sourceUrl(name, q, template) {
  const eq = encodeURIComponent(q);
  switch (name) {
    case "bing-rss":
      return buildSearchUrl(q, template);
    case "so360":
      return `https://www.so.com/s?q=${eq}`;
    case "hn":
      return `https://hn.algolia.com/api/v1/search?query=${eq}&hitsPerPage=5`;
    case "stackexchange":
      return `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${eq}&site=stackoverflow&pagesize=5`;
    case "crossref":
      return `https://api.crossref.org/works?query=${eq}&rows=5`;
    case "github":
      return `https://api.github.com/search/repositories?q=${eq}&per_page=5`;
    default:
      return "";
  }
}

function parseBySource(name, text, count) {
  switch (name) {
    case "bing-rss":
      return parseRss(text, count);
    case "so360":
      return parseSo(text, count);
    case "hn":
      return parseHn(text, count);
    case "stackexchange":
      return parseStack(text, count);
    case "crossref":
      return parseCrossref(text, count);
    case "github":
      return parseGithub(text, count);
    default:
      return [];
  }
}

async function fetchSource(name, q, { count, timeoutMs, fetchImpl, template }) {
  const url = sourceUrl(name, q, template);
  const label = SOURCE_LABELS[name] || name;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctl.signal, headers: { "user-agent": UA, accept: "*/*" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const hits = parseBySource(name, text, count);
    return { name, label, url, ok: true, hits, bytes: Buffer.byteLength(text, "utf8") };
  } catch (e) {
    return {
      name,
      label,
      url,
      ok: false,
      hits: [],
      error: e && e.name === "AbortError" ? `超时（${timeoutMs}ms）` : e && e.message ? e.message : String(e),
    };
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeSources(input = process.env.XCJ_SEARCH_SOURCES) {
  const raw = Array.isArray(input) ? input : String(input || "").split(",");
  const picked = raw.map((s) => String(s).trim()).filter((s) => DEFAULT_SOURCES.includes(s));
  return picked.length ? Array.from(new Set(picked)) : Array.from(DEFAULT_SOURCES);
}

/**
 * 多源并发搜：每源独立失败，结果按 link（退化用 title）去重，命中带 source。
 * @returns {Promise<{q:string,hits:Array,sourceResults:Array,okCount:number,error:string}>}
 */
export async function searchMulti(q, opts = {}) {
  const count = Math.max(1, Math.min(MAX_HITS, Number(opts.count) || 4));
  const timeoutMs = Math.max(200, Math.min(30000, Number(opts.timeoutMs) || TIMEOUT_MS));
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const template = opts.template !== undefined ? opts.template : process.env.XCJ_SEARCH_URL;
  const names = normalizeSources(opts.sources !== undefined ? opts.sources : process.env.XCJ_SEARCH_SOURCES);

  const sourceResults = await Promise.all(
    names.map((name) => fetchSource(name, q, { count, timeoutMs, fetchImpl, template }))
  );

  const seen = new Set();
  const hits = [];
  for (const r of sourceResults) {
    if (!r.ok) continue;
    for (const h of r.hits) {
      const key = String(h.link || h.title || "")
        .trim()
        .toLowerCase()
        .replace(/\/+$/, "");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      hits.push({ ...h, source: r.name });
    }
  }
  const okCount = sourceResults.filter((r) => r.ok).length;
  const error =
    okCount === 0
      ? sourceResults.map((r) => `${r.name}: ${r.error || "失败"}`).join("；")
      : "";
  return { q, hits, sourceResults, okCount, total: sourceResults.length, error };
}

export async function bingRss(q, { count = MAX_HITS, timeoutMs = TIMEOUT_MS, fetchImpl = globalThis.fetch, template } = {}) {
  const url = buildSearchUrl(q, template !== undefined ? template : process.env.XCJ_SEARCH_URL);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { signal: ctl.signal, headers: { "user-agent": UA } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    return { q, url, hits: parseRss(xml, count), bytes: Buffer.byteLength(xml, "utf8") };
  } catch (e) {
    return { q, url, hits: [], error: e && e.message ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 查内外：只分两层——本地（库内扫描）／网络（多源公开页）。
 * 三层分不出来就不硬分，只区分内外；网络默认多源并发（见 DEFAULT_SOURCES）。
 * @param {string} root 学创机根
 * @param {string} q 查的词或句
 * @param {{count?: number, roots?: string[], sources?: string[], timeoutMs?: number, fetchImpl?: Function}} opts
 */
export async function check4(root, q, opts = {}) {
  const count = Math.max(1, Math.min(MAX_HITS, Number(opts.count) || 4));
  const terms = String(q || "").trim();
  if (!terms) throw new Error("xcj_check4: q 为空——给它一个词或一句短话。");
  const hasRoots = Array.isArray(opts.roots) && opts.roots.length > 0;
  const extraRoots = hasRoots ? [] : readExtraRoots(root);
  const roots = hasRoots ? resolveRoots(root, opts.roots) : [root, ...extraRoots];
  const { files, dirs, truncated } = listFiles(roots, extraRoots.length > 0 ? { maxFiles: TOTAL_MAX_FILES } : {});
  const relBase = extraRoots.length > 0 ? commonBase(roots) : root;
  const libScan = searchFiles(files, relBase, [terms], 8, { scanMs: extraRoots.length > 0 ? TOTAL_SCAN_MS : 12000 });
  const local = {
    scanned: { files: files.length, dirs: dirs.length, ms: libScan.ms, truncated: Boolean(truncated || libScan.truncated) },
    ...(extraRoots.length > 0 ? { scope: roots } : {}),
    hits: libScan.results[0] ? libScan.results[0].hits : [],
    count: libScan.results[0] ? libScan.results[0].count : 0,
  };
  const web = await searchMulti(terms, {
    count,
    sources: opts.sources,
    timeoutMs: opts.timeoutMs,
    fetchImpl: opts.fetchImpl,
  });
  return {
    q: terms,
    本地: local,
    网络: {
      q: terms,
      url: (web.sourceResults && web.sourceResults[0] && web.sourceResults[0].url) || "",
      hits: web.hits,
      sources: (web.sourceResults || []).map((r) => ({
        name: r.name,
        label: r.label || r.name,
        url: r.url,
        ok: r.ok,
        count: r.hits ? r.hits.length : 0,
        bytes: r.bytes || 0,
        ...(r.error ? { error: r.error } : {}),
      })),
      okCount: web.okCount,
      total: web.total,
      error: web.error,
    },
  };
}
