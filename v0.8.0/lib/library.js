// dsh-xcj 0.8.0 · 图书馆只读总览（现场从文件派生，不写任何文件）
// 边界：只读目录、统计与列表；不写、不改、不删；不改卡、不碰 3D/图谱。
// 口径：
//  - 卡片 = 15-卡包 下按 lib/kinds.js isCardFile 认得的 .md；跳过 _/. 目录。
//  - 文科/理科 = 30-文科 / 31-理科 下除 00- 页与 README 之外的 .md；跳过 _/. 目录。
//  - 日记 = 库根往上找 20-日记（记忆包目录），只数 YYYY-MM-DD.md。
//  - 借书 = 00-借书账.tsv 表头后的数据行（跳过空行/# 注释）。
//  - 最近动过 = 库根下 .md/.tsv 按 mtime 倒序前 8（跳过 90-底、_/.、node_modules）。

import fs from "node:fs";
import path from "node:path";
import { isCardFile, kindOf } from "./kinds.js";

const SKIP_DIRS = new Set(["node_modules", "90-底", ".git", "__pycache__"]);

function skipDir(name) {
  return !name || name.startsWith(".") || name.startsWith("_") || SKIP_DIRS.has(name);
}

function toIso(mtime) {
  try {
    return new Date(mtime).toISOString();
  } catch {
    return "";
  }
}

function isNoteFile(name) {
  if (!/\.md$/i.test(name)) return false;
  if (/^00-/.test(name) || /^README/i.test(name) || /^_/.test(name)) return false;
  return true;
}

function readText(filePath) {
  try {
    return fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  } catch {
    return "";
  }
}

export function resolveDiaryDir(root) {
  const abs = path.resolve(String(root || "."));
  const candidates = [
    path.resolve(abs, "../../../记忆包/20-日记"),
    path.resolve(abs, "../../记忆包/20-日记"),
    path.resolve(abs, "记忆包/20-日记"),
    path.resolve(abs, "../20-日记"),
    path.resolve(abs, "20-日记"),
  ];
  for (const dir of candidates) {
    try {
      if (fs.statSync(dir).isDirectory()) return dir;
    } catch {
      /* 试下一个候选 */
    }
  }
  return "";
}

export function countBorrowRows(root) {
  const file = path.join(path.resolve(String(root || ".")), "00-借书账.tsv");
  const text = readText(file);
  if (!text) return 0;
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return 0;
  let rows = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("#")) continue;
    if (i === 0 && /借书|来源|题名|书名|档/.test(line) && line.includes("\t")) continue;
    rows++;
  }
  return rows;
}

function countCardTree(cardRoot) {
  const cards = { count: 0, groups: [], kinds: {} };
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    let inThisGroup = 0;
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (skipDir(entry.name)) continue;
        walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name);
      } else if (entry.isFile() && isCardFile(entry.name)) {
        inThisGroup++;
        cards.count++;
        const k = kindOf(entry.name);
        cards.kinds[k] = (cards.kinds[k] || 0) + 1;
      }
    }
    if (inThisGroup > 0) {
      cards.groups.push({ path: rel || ".", count: inThisGroup });
    }
  };
  walk(cardRoot, "");
  cards.groups.sort((a, b) => b.count - a.count || a.path.localeCompare(b.path, "zh-CN"));
  return cards;
}

function countNotes(areaRoot, area) {
  const notes = [];
  let count = 0;
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (skipDir(entry.name)) continue;
        walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name);
      } else if (entry.isFile() && isNoteFile(entry.name)) {
        count++;
        let mtime = "";
        let bytes = 0;
        try {
          const st = fs.statSync(path.join(dir, entry.name));
          mtime = toIso(st.mtimeMs);
          bytes = st.size;
        } catch {
          /* 只读，不因单文件失败中断 */
        }
        notes.push({
          rel: (rel ? `${rel}/` : "") + entry.name,
          title: entry.name.replace(/\.md$/i, ""),
          area,
          mtime,
          bytes,
        });
      }
    }
  };
  walk(areaRoot, "");
  return { area, count, notes };
}

function scanDiaries(diaryDir) {
  if (!diaryDir) return { count: 0, diaries: [] };
  let entries = [];
  try {
    entries = fs.readdirSync(diaryDir, { withFileTypes: true });
  } catch {
    return { count: 0, diaries: [] };
  }
  const diaries = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/^\d{4}-\d{2}-\d{2}\.md$/.test(entry.name)) continue;
    let mtime = "";
    let bytes = 0;
    try {
      const st = fs.statSync(path.join(diaryDir, entry.name));
      mtime = toIso(st.mtimeMs);
      bytes = st.size;
    } catch {
      /* 忽略不可读 */
    }
    diaries.push({ name: entry.name, date: entry.name.slice(0, 10), mtime, bytes });
  }
  diaries.sort((a, b) => b.date.localeCompare(a.date) || b.name.localeCompare(a.name));
  return { count: diaries.length, diaries };
}

function scanRecent(root) {
  const recent = [];
  const walk = (dir, rel) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (skipDir(entry.name)) continue;
        walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name);
      } else if (entry.isFile() && /\.(md|tsv)$/i.test(entry.name)) {
        let st;
        try {
          st = fs.statSync(path.join(dir, entry.name));
        } catch {
          continue;
        }
        recent.push({
          rel: (rel ? `${rel}/` : "") + entry.name,
          mtime: toIso(st.mtimeMs),
          bytes: st.size,
          _ms: st.mtimeMs,
        });
      }
    }
  };
  walk(root, "");
  recent.sort((a, b) => b._ms - a._ms || a.rel.localeCompare(b.rel, "zh-CN"));
  return recent.slice(0, 8).map(({ rel, mtime, bytes }) => ({ rel, mtime, bytes }));
}

/** 主入口：给库根目录，返回图书馆只读总览（不写盘）。 */
export function summarizeLibrary(root) {
  const abs = path.resolve(String(root || "."));
  let exists = false;
  try {
    exists = fs.statSync(abs).isDirectory();
  } catch {
    exists = false;
  }
  const base = {
    root: abs,
    exists,
    generatedAt: new Date().toISOString(),
    cardCount: 0,
    groupCount: 0,
    shelfCount: 0,
    groups: [],
    kindCounts: [],
    wenkeCount: 0,
    likeCount: 0,
    noteCount: 0,
    notes: [],
    diaryDir: "",
    diaryCount: 0,
    diaries: [],
    borrowCount: 0,
    recent: [],
  };
  if (!exists) return base;

  const cards = countCardTree(path.join(abs, "15-卡包"));
  const wenke = countNotes(path.join(abs, "30-文科"), "文科");
  const like = countNotes(path.join(abs, "31-理科"), "理科");
  const diaryDir = resolveDiaryDir(abs);
  const diary = scanDiaries(diaryDir);
  const allNotes = [...wenke.notes, ...like.notes].sort(
    (a, b) => String(b.mtime).localeCompare(String(a.mtime)) || a.rel.localeCompare(b.rel, "zh-CN")
  );
  const shelves = new Set(cards.groups.map((g) => String(g.path).split("/")[0]));

  return {
    ...base,
    cardCount: cards.count,
    groupCount: cards.groups.length,
    shelfCount: shelves.size,
    groups: cards.groups,
    kindCounts: Object.entries(cards.kinds)
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind, "zh-CN")),
    wenkeCount: wenke.count,
    likeCount: like.count,
    noteCount: allNotes.length,
    notes: allNotes.slice(0, 60),
    diaryDir,
    diaryCount: diary.count,
    diaries: diary.diaries.slice(0, 20),
    borrowCount: countBorrowRows(abs),
    recent: scanRecent(abs),
  };
}
