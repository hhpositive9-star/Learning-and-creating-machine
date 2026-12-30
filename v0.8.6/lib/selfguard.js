// dsh-xcj 0.7.4 · RSI 自改闸（纯逻辑，不依赖宿主；test.mjs 可单独 import）
//
// 边界（别夸大）：插件层只能看工具名与参数。
//  - 文件类写/改工具（write/edit/apply_patch/…）的参数里出现受保护路径 → 拦（PROTECTED_WRITE）。
//  - 命令类工具（pwsh/bash/shell/run_code/…）里出现受保护路径且带写入特征
//    （重定向、Set-Content/Out-File/Remove-Item/Copy-Item/Move-Item、writeFileSync、
//    open(...,"w")、git apply、sed -i 等）→ 拦；只执行检测脚本（不带写入特征）放行。
//  - 绕过：脚本内部自行拼路径、间接调用、模型不调工具；这类由 B 方案哈希对账与
//    提案脚本兜底，不在本纯函数里假装能拦。

import path from "node:path";

// 0.7.7.1：插件内置保护名单（运行期自改闸与 scripts/protected-hash.mjs 共用这一份，
// 不再各写各的；库根 00-RSI-受保护文件清单.tsv 由调用方另行并入）。
export const BUILTIN_PROTECTED_RELS = Object.freeze([
  "package.json",
  "cordis.patch.yml",
  "test.mjs",
  "README.md",
  "lib/guard.js",
  "lib/selfguard.js",
  "lib/settings.js",
  "lib/index.js",
  "lib/client.js",
  "lib/identity.js",
]);

export function builtinProtectedPaths(pluginRoot) {
  const root = String(pluginRoot || "").trim();
  if (!root) return [];
  return BUILTIN_PROTECTED_RELS.map((rel) => path.join(root, ...rel.split("/")));
}

const READ_TOOL_RE =
  /(^|[_.-])(read|list|get|show|stat|find|search|grep|glob|lookup|check|view|describe|inspect|fetch|query|doctor)([_.-]|$)/i;
const WRITE_TOOL_RE =
  /(write|edit|patch|apply|delete|remove|move|rename|copy|create|mkdir|touch|chmod|exec|shell|bash|pwsh|powershell|terminal|command|run_code|python|notebook|str_replace)/i;
const SHELL_TOOL_RE = /(pwsh|powershell|bash|shell|terminal|exec|command|run_code|python|notebook)/i;
const WRITE_SIGNAL_RE =
  /(>>?|\bSet-Content\b|\bAdd-Content\b|\bOut-File\b|\bSet-ItemProperty\b|\bNew-Item\b|\bRemove-Item\b|\bCopy-Item\b|\bMove-Item\b|\bRename-Item\b|\bClear-Content\b|\bwriteFileSync\b|\bwriteFile\b|\bappendFileSync\b|\bappendFile\b|\bopen\s*\([^)]*['"](?:w|a|r\+|wb|ab)|\.write\s*\(|\btruncate\b|\brenameSync\b|\bunlinkSync\b|\brmSync\b|\bcopyFileSync\b|\bgit\s+apply\b|\bsed\s+-i\b|\bperl\s+-i\b|\bdel\s+\b|\brm\s+-|\b>)/i;

function normPath(p) {
  return String(p || "")
    .trim()
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\//g, "\\");
}

function lowerPath(p) {
  return normPath(p).toLowerCase();
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function isSelfGateWriteTool(name) {
  const n = String(name || "").trim().toLowerCase();
  if (!n) return false;
  // xcj_* / kn_* 是自己的库内工具（xcj_take 等），不是改插件文件的通用写工具
  if (n.startsWith("xcj_") || n.startsWith("kn_")) return false;
  if (READ_TOOL_RE.test(n)) return false;
  return WRITE_TOOL_RE.test(n);
}

export function isSelfGateShellTool(name) {
  return SHELL_TOOL_RE.test(String(name || ""));
}

export function parseProtectedTsv(text) {
  const out = [];
  const lines = String(text || "").split(/\r?\n/);
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const cols = line.split("\t");
    if (cols.length < 2) continue;
    if (cols[0].trim() === "类别") continue;
    const p = cols[1].trim();
    if (p) out.push(p);
  }
  return out;
}

function flattenStrings(value, out = [], depth = 0) {
  if (depth > 10 || out.length > 400) return out;
  if (typeof value === "string") {
    out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const v of value) flattenStrings(v, out, depth + 1);
    return out;
  }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) flattenStrings(value[key], out, depth + 1);
  }
  return out;
}

function hitsPath(strings, protectedPath) {
  const full = lowerPath(protectedPath);
  if (!full) return "";
  const hay = strings
    .map((s) => String(s).replace(/\//g, "\\").toLowerCase())
    .join("\n");
  if (hay.includes(full)) return protectedPath;
  return "";
}

function hitsRelativeOrBase(strings, protectedPath, cwd, allowBase) {
  const full = normPath(protectedPath);
  const base = path.win32.basename(full);
  const hay = strings.map((s) => String(s).replace(/\//g, "\\")).join("\n");
  const hLower = hay.toLowerCase();
  const candidates = [];
  if (cwd) {
    const c = normPath(cwd).replace(/\\+$/, "");
    const fl = full.toLowerCase();
    const cl = c.toLowerCase();
    if (cl && fl.startsWith(cl + "\\")) candidates.push(full.slice(c.length + 1));
  }
  if (allowBase && base) candidates.push(base);
  for (const cand of candidates) {
    if (!cand) continue;
    const re = new RegExp("(^|[\\\\/\\s\"'`(=:,;\\[])" + escapeRegExp(cand.toLowerCase()) + "($|[\\\\/\\s\"'`),;\\]])");
    if (re.test(hLower)) return protectedPath;
  }
  return "";
}

// 0.7.6：shell 命令里先剥掉 here-string / here-doc 的正文——那是要写入的数据，
// 里面提到 README.md 之类的文件名不代表要改那个文件。
function stripShellHeredocs(text) {
  let s = String(text || "");
  s = s.replace(/@'\r?\n[\s\S]*?\r?\n'@/g, "@'<heredoc>'@");
  s = s.replace(/@"\r?\n[\s\S]*?\r?\n"@/g, '@"<heredoc>"@');
  s = s.replace(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\r\n]*\r?\n[\s\S]*?\r?\n\2(?=\r?\n|$)/g, "<<HEREDOC");
  return s;
}

// 0.7.7.1：`2>&1`、`>&2`、`*>&1` 这类流合并不是写文件。旧写法把它当写入信号，
// 抽不出写目标时退回全文扫描，导致 `node test.mjs 2>&1` 误拦 test.mjs。
function stripStreamMerges(text) {
  return String(text || "").replace(/(?:[0-9*]+)?>&[0-9]+/g, " ");
}

// 0.7.7：只从写命令的「目标」参数里取路径，-Value/-InputObject 等数据正文不当目标。
function shellWriteTargetText(command) {
  const rawCmd = String(command || "");
  const cmd = stripStreamMerges(stripShellHeredocs(rawCmd));
  const parts = [];
  const cmdRe =
    /\b(Set-Content|Add-Content|Out-File|Set-ItemProperty|New-Item|Remove-Item|Copy-Item|Move-Item|Rename-Item|Clear-Content|del|rm|cp|mv)\b([^\r\n;|]*)/gi;
  let m;
  while ((m = cmdRe.exec(cmd))) {
    const verb = (m[1] || "").toLowerCase();
    const seg = m[2] || "";
    const tokRe = /"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s"'`]+)/g;
    const toks = [];
    let t;
    while ((t = tokRe.exec(seg))) {
      const v = t[1] ?? t[2] ?? t[3] ?? "";
      if (!v || /^-/.test(v)) continue;
      toks.push(v);
    }
    if (/^(?:remove-item|new-item|copy-item|move-item|rename-item|del|rm|cp|mv)$/.test(verb)) {
      // 删除/新建/复制/移动/改名：位置参数全是目标（复制两处都算）。
      if (toks.length) parts.push(toks.join("\n"));
      continue;
    }
    if (/^(?:set-content|add-content|out-file|set-itemproperty|clear-content)$/.test(verb)) {
      // 写内容类：目标是第一个位置参数，或 -Path/-LiteralPath/-File 后那个词；
      // 遇到 -Value/-InputObject/-Encoding 就停，后面的都是内容/数据，不是目标。
      let target = "";
      let wantPath = false;
      tokRe.lastIndex = 0;
      let k;
      while ((k = tokRe.exec(seg))) {
        const v = k[1] ?? k[2] ?? k[3] ?? "";
        if (!v) continue;
        if (/^-(?:value|inputobject)$/i.test(v)) break;
        if (/^-(?:encoding|delimiter|stream|asbytestream|erroraction|warningaction|informationaction)$/i.test(v)) {
          // 这些开关后面跟的是值（如 -Encoding utf8），不是目标；跳过下一个词。
          tokRe.exec(seg);
          continue;
        }
        if (/^-(?:path|literalpath|file)$/i.test(v)) { wantPath = true; continue; }
        if (/^-/.test(v)) continue;
        target = v;
        if (wantPath || target) break;
      }
      if (target && !/\s/.test(target)) parts.push(target);
    }
  }
  const redRe = /(?:^|[^>0-9])>>?\s*("[^"\r\n]+"|'[^'\r\n]+'|[^\s;|&]+)/g;
  while ((m = redRe.exec(cmd))) {
    parts.push(String(m[1] || "").replace(/^["']|["']$/g, ""));
  }
  const jsRe = /\b(?:writeFileSync|appendFileSync|writeFile|appendFile|open)\s*\(\s*["']([^"'\r\n]+)["']/g;
  while ((m = jsRe.exec(cmd))) parts.push(m[1] || "");
  // git apply：只看补丁头里的 +++ 路径和作为参数的补丁文件；不把整条命令当目标
  // （否则同一行里后面的 `node test.mjs` 会被当成在写 test.mjs）。
  const patchRe = /^\+\+\+\s+(?:b\/)?(.+?)\s*$/gm;
  while ((m = patchRe.exec(rawCmd))) {
    const p = String(m[1] || "").trim();
    if (p && p !== "/dev/null") parts.push(p);
  }
  const gitApplyRe = /\bgit\s+apply\b([^\r\n;|]*)/gi;
  while ((m = gitApplyRe.exec(cmd))) {
    const seg = m[1] || "";
    const tokRe = /"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s"'`]+)/g;
    let t;
    while ((t = tokRe.exec(seg))) {
      const v = t[1] ?? t[2] ?? t[3] ?? "";
      if (v && !/^-/.test(v)) parts.push(v);
    }
  }
  // sed -i / perl -i：把 -i 后面第一个非选项词当目标文件。
  const sedRe = /\b(?:sed|perl)\s+-i[^\r\n;|]*/gi;
  while ((m = sedRe.exec(cmd))) {
    const seg = m[0] || "";
    const tokRe = /"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s"'`]+)/g;
    let t;
    let last = "";
    while ((t = tokRe.exec(seg))) {
      const v = t[1] ?? t[2] ?? t[3] ?? "";
      if (!v || /^(?:sed|perl|-i.*)$/i.test(v)) continue;
      last = v;
    }
    if (last) parts.push(last);
  }
  return parts.join("\n");
}

// 0.7.7：非 shell 的写/改工具只取「目标路径」字段；apply_patch 只取补丁头里的文件行。
// 取不到目标字段时才退回旧行为（全文），保守不漏拦。
function targetStringsForTool(toolName, args) {
  const n = String(toolName || "").toLowerCase();
  const raw = flattenStrings(args);
  if (/patch/.test(n)) {
    const targets = [];
    for (const s of raw) {
      for (const line of String(s).split(/\r?\n/)) {
        const fileLine = /^\*\*\*\s+(?:Update|Add|Delete)\s+File:\s*(.+?)\s*$/.exec(line);
        if (fileLine && fileLine[1]) { targets.push(fileLine[1]); continue; }
        const moveLine = /^\*\*\*\s+Move\s+to:\s*(.+?)\s*$/.exec(line);
        if (moveLine && moveLine[1]) { targets.push(moveLine[1]); continue; }
        const diffLine = /^\+\+\+\s+(?:b\/)?(.+?)\s*$/.exec(line);
        if (diffLine && diffLine[1] && diffLine[1] !== "/dev/null") targets.push(diffLine[1]);
      }
    }
    return targets.length ? targets : raw;
  }
  const targets = [];
  const keyRe = /^(?:file_?path|filePath|path|file|filename|target_?file|target_?path|notebook_?path|destination|dest|destination_?path|source|source_?path|target)$/i;
  const walk = (value, depth = 0) => {
    if (depth > 10 || !value) return;
    if (Array.isArray(value)) { for (const x of value) walk(x, depth + 1); return; }
    if (typeof value === "object") {
      for (const k of Object.keys(value)) {
        if (keyRe.test(k) && typeof value[k] === "string") targets.push(value[k]);
        else walk(value[k], depth + 1);
      }
    }
  };
  walk(args);
  return targets.length ? targets : raw;
}

/**
 * 判一次工具调用是否被自改闸拦。
 * 返回 { allow, code, reason, hits }；开关关 / 非写工具直接放行。
 */
export function evaluateSelfGate({ toolName, args, protectedPaths, cwd, selfGate } = {}) {
  if (selfGate !== true) return { allow: true, code: "", reason: "", hits: [] };
  const name = String(toolName || "");
  if (!isSelfGateWriteTool(name)) return { allow: true, code: "", reason: "", hits: [] };
  const list = Array.isArray(protectedPaths) ? protectedPaths.filter(Boolean) : [];
  if (list.length === 0) return { allow: true, code: "", reason: "", hits: [] };
  const rawStrings = flattenStrings(args);
  const shell = isSelfGateShellTool(name);
  const strings = shell ? rawStrings.map((s) => stripStreamMerges(stripShellHeredocs(s))) : rawStrings;
  const joined = strings.join("\n");
  const shellWrite = !shell || WRITE_SIGNAL_RE.test(joined);
  const targetText = shell ? shellWriteTargetText(rawStrings.join("\n")) : "";
  const targetStrings = shell ? (targetText ? [targetText] : []) : targetStringsForTool(name, args);
  const hits = [];
  for (const p of list) {
    if (!shell) {
      const full = hitsPath(targetStrings, p);
      if (full) { hits.push(full); continue; }
      const rel = hitsRelativeOrBase(targetStrings, p, cwd, false);
      if (rel) hits.push(rel);
    } else if (shellWrite && targetText) {
      const full = hitsPath(targetStrings, p);
      if (full) { hits.push(full); continue; }
      const rel = hitsRelativeOrBase([targetText], p, cwd, true);
      if (rel) hits.push(rel);
    } else if (shellWrite) {
      // 有写入特征却抽不出目标（少见/间接写法）：退回全文扫描，仍保守拦。
      const full = hitsPath(strings, p);
      if (full) { hits.push(full); continue; }
      const rel = hitsRelativeOrBase(strings, p, cwd, true);
      if (rel) hits.push(rel);
    }
  }
  if (hits.length === 0) return { allow: true, code: "", reason: "", hits: [] };
  const sample = Array.from(new Set(hits)).slice(0, 3).join("；");
  const reason =
    `学创机自改闸（PROTECTED_WRITE）：${name || "工具"} 指向受保护文件（${sample}）。` +
    "受保护文件不能直接写／改；请把差异 patch、理由、测试输出、回退方案放进 00-自改提案/，由用户明确批准后再用 scripts/self-apply.mjs 应用。";
  return { allow: false, code: "PROTECTED_WRITE", reason, hits: Array.from(new Set(hits)) };
}

/**
 * 提案字段校验（机器只查齐不齐，不判内容对不对）。
 * 必需：目标 target、为什么 reason、改哪几个文件 files、测试输出 tests、回退方案 rollback。
 */
export function validateProposal(input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "提案必须是 JSON 对象" };
  }
  const missing = [];
  for (const key of ["target", "reason", "files", "tests", "rollback"]) {
    const v = input[key];
    if (Array.isArray(v)) {
      if (v.map((x) => String(x || "").trim()).filter(Boolean).length === 0) missing.push(key);
    } else if (typeof v !== "string" || !v.trim()) {
      missing.push(key);
    }
  }
  if (missing.length > 0) return { ok: false, error: `提案缺字段：${missing.join(", ")}`, missing };
  return { ok: true, error: "", missing: [] };
}

function decodeGitQuotedPath(raw) {
  let s = String(raw || "").trim();
  if (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"') {
    const chars = Array.from(s.slice(1, -1));
    const bytes = [];
    const simple = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, "\\": 92 };
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch !== "\\") {
        bytes.push(...Buffer.from(ch, "utf8"));
        continue;
      }
      const next = chars[++i];
      if (next === undefined) {
        bytes.push(92);
        break;
      }
      if (Object.prototype.hasOwnProperty.call(simple, next)) {
        bytes.push(simple[next]);
        continue;
      }
      if (/[0-7]/.test(next)) {
        let oct = next;
        while (oct.length < 3 && i + 1 < chars.length && /[0-7]/.test(chars[i + 1])) oct += chars[++i];
        bytes.push(parseInt(oct, 8) & 0xff);
        continue;
      }
      bytes.push(...Buffer.from(next, "utf8"));
    }
    s = Buffer.from(bytes).toString("utf8");
  }
  return s.replace(/^b\//, "");
}

export function parsePatchFiles(patchText) {
  const files = [];
  for (const line of String(patchText || "").split(/\r?\n/)) {
    const m = /^\+\+\+\s+(.+?)\s*$/.exec(line);
    if (!m) continue;
    const raw = m[1].trim();
    if (!raw || raw === "/dev/null") continue;
    const rel = decodeGitQuotedPath(raw);
    if (!rel || rel === "/dev/null") continue;
    if (!files.includes(rel)) files.push(rel);
  }
  return files;
}
