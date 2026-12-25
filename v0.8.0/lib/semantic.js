// dsh-xcj · 记忆体系步 4：语义联想层（0.7.10 候选原型）
// 本地轻量稀疏向量（字符 1/2-gram + 英文词，IDF 加权，余弦相似），离线建索引缓存 .xcj-index/semantic.json。
// 不依赖外部向量库/联网 embedding；不写原文/账本；索引缺失或损坏返回 ok:false 供回退 hybrid/literal。
import fs from "node:fs";
import path from "node:path";
import { listFiles, clip, MAX_FILES, MAX_FILE_BYTES } from "./scan.js";
import { ALIAS_FILE_NAME, INDEX_DIR_NAME, INDEX_SKIP_EVAL_PREFIX, INDEX_SKIP_RELATIVE, MAX_TOTAL_INDEX_BYTES, pathBoost, readAliases, relPosix, tokenizeText } from "./searchindex.js";

export const SEMANTIC_VERSION = "1";
export const SEMANTIC_FILE_NAME = "semantic.json";
export const MAX_SEMANTIC_BYTES = 64 * 1024 * 1024;

export function semanticIndexPath(root) {
  return path.join(path.resolve(root), INDEX_DIR_NAME, SEMANTIC_FILE_NAME);
}

export async function buildSemanticIndex({ root, outPath, maxFiles = MAX_FILES, maxFileBytes = MAX_FILE_BYTES, maxTotalBytes = MAX_TOTAL_INDEX_BYTES } = {}) {
  if (!root) throw new Error("buildSemanticIndex: 缺 root");
  const kitRoot = path.resolve(root);
  const t0 = Date.now();
  const target = path.resolve(outPath || semanticIndexPath(kitRoot));
  const listed = listFiles([kitRoot], { maxFiles });
  const picked = [];
  let skipped = 0;
  let totalBytes = 0;
  for (const file of listed.files) {
    const rel = relPosix(kitRoot, file);
    if (INDEX_SKIP_RELATIVE.some((p) => rel === p || rel.startsWith(p + "/")) || rel.startsWith(INDEX_SKIP_EVAL_PREFIX) || rel === ALIAS_FILE_NAME) {
      skipped += 1;
      continue;
    }
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      continue;
    }
    if (stat.size > maxFileBytes || totalBytes + stat.size > maxTotalBytes) {
      skipped += 1;
      continue;
    }
    totalBytes += stat.size;
    picked.push({ file, rel });
  }
  const raw = [];
  const df = new Map();
  for (const item of picked) {
    let content;
    try {
      content = fs.readFileSync(item.file, "utf8");
    } catch {
      continue;
    }
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line || line.trim().length < 4) continue;
      const toks = tokenizeText(line).filter((t) => t.length >= 2).slice(0, 24);
      if (toks.length === 0) continue;
      const tf = new Map();
      for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
      for (const t of tf.keys()) df.set(t, (df.get(t) || 0) + 1);
      raw.push({ f: item.rel, l: i + 1, x: clip(line, 120), tf });
      if (raw.length >= 40000) break;
    }
    if (raw.length >= 40000) break;
  }
  const N = raw.length || 1;
  const docs = raw.map((d) => {
    const vec = [];
    let norm = 0;
    for (const [t, n] of d.tf) {
      const w = (1 + Math.log(n)) * Math.log(1 + N / (df.get(t) || 1));
      vec.push([t, Number(w.toFixed(3))]);
      norm += w * w;
    }
    return { f: d.f, l: d.l, x: d.x, v: vec, n: Number(Math.sqrt(norm).toFixed(4)) };
  });
  const payload = { version: SEMANTIC_VERSION, root: kitRoot, builtAt: new Date().toISOString(), files: picked.length, docs: docs.length, truncated: Boolean(listed.truncated), df: Object.fromEntries(df), items: docs };
  const json = JSON.stringify(payload);
  if (Buffer.byteLength(json, "utf8") > MAX_SEMANTIC_BYTES) throw new Error(`语义索引超过大小上限 ${MAX_SEMANTIC_BYTES} B`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = target + ".tmp-" + process.pid + "-" + Date.now();
  fs.writeFileSync(tmp, json, "utf8");
  fs.rmSync(target, { force: true });
  fs.renameSync(tmp, target);
  return { outPath: target, root: kitRoot, docs: docs.length, indexedFiles: picked.length, bytes: Buffer.byteLength(json, "utf8"), ms: Date.now() - t0, scored: df.size, truncated: Boolean(listed.truncated) };
}

export async function searchSemantic({ root, terms, limit = 8, indexFile } = {}) {
  const t0 = Date.now();
  const kitRoot = path.resolve(root || ".");
  const idx = path.resolve(indexFile || semanticIndexPath(kitRoot));
  if (!fs.existsSync(idx)) return { ok: false, reason: "语义索引不存在（先跑 scripts/build-semantic.mjs）", ms: Date.now() - t0 };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(idx, "utf8"));
  } catch (error) {
    return { ok: false, reason: "语义索引损坏：" + (error?.message || String(error)), ms: Date.now() - t0 };
  }
  if (!data || data.version !== SEMANTIC_VERSION || !Array.isArray(data.items) || !data.df) {
    return { ok: false, reason: "语义索引版本不符或结构不对（可重建）", ms: Date.now() - t0 };
  }
  const N = Math.max(1, data.items.length);
  const aliases = readAliases(kitRoot);
  const results = [];
  for (const term of (Array.isArray(terms) ? terms : []).slice(0, 5)) {
    const variants = [String(term)];
    const low = String(term).toLowerCase();
    for (const v of aliases.get(low) || []) variants.push(v);
    const q = new Map();
    for (const v of variants) {
      for (const t of tokenizeText(v).filter((x) => x.length >= 2)) {
        const idf = Math.log(1 + N / (Number(data.df[t]) || 1));
        q.set(t, Math.max(q.get(t) || 0, idf));
      }
    }
    const scored = [];
    if (q.size > 0) {
      for (const d of data.items) {
        let dot = 0;
        const shared = [];
        for (const [tok, w] of d.v || []) {
          const qw = q.get(tok);
          if (qw) {
            dot += qw * w;
            shared.push(tok);
          }
        }
        if (dot <= 0 || !(d.n > 0)) continue;
        const sim = dot / d.n;
        scored.push({ file: d.f, line: d.l, text: d.x, sim, score: sim + pathBoost(d.f), shared });
      }
    }
    scored.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file) || a.line - b.line);
    const hits = scored.slice(0, limit).map((s) => ({ file: s.file, line: s.line, text: clip(s.text, 140) }));
    results.push({ term: String(term), count: scored.length, overLimit: scored.length > limit, hits });
  }
  return {
    ok: true,
    results,
    ms: Date.now() - t0,
    index: { path: idx, docs: data.docs || data.items.length, indexedFiles: data.files || 0, dirs: 0, builtAt: data.builtAt || "", truncated: Boolean(data.truncated) },
  };
}
