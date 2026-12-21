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

// 0.7.6：只从写命令的目标参数里找受保护文件名，不再在整条命令里按 basename 乱扫。
function shellWriteTargetText(command) {
  const cmd = stripShellHeredocs(command);
  const parts = [];
  const cmdRe =
    /\b(?:Set-Content|Add-Content|Out-File|Set-ItemProperty|New-Item|Remove-Item|Copy-Item|Move-Item|Rename-Item|Clear-Content|del|rm|cp|mv)\b([^\r\n;|]*)/gi;
  let m;
  while ((m = cmdRe.exec(cmd))) {
    const seg = m[1] || "";
    const tokRe = /"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s"'`]+)/g;
    const toks = [];
    let t;
    while ((t = tokRe.exec(seg))) {
      const v = t[1] ?? t[2] ?? t[3] ?? "";
      if (!v || /^-/.test(v)) continue;
      if (/\s/.test(v)) continue; // 引号里带空格的说明文字不是路径
      toks.push(v);
    }
    if (toks.length) parts.push(toks.join("\n"));
  }
  const redRe = /(?:^|[^>0-9])>>?\s*("[^"\r\n]+"|'[^'\r\n]+'|[^\s;|&]+)/g;
  while ((m = redRe.exec(cmd))) {
    parts.push(String(m[1] || "").replace(/^["']|["']$/g, ""));
  }
  const jsRe = /\b(?:writeFileSync|appendFileSync|writeFile|appendFile|open)\s*\(\s*["']([^"'\r\n]+)["']/g;
  while ((m = jsRe.exec(cmd))) parts.push(m[1] || "");
  if (/\b(?:git\s+apply|sed\s+-i|perl\s+-i)\b/i.test(cmd)) parts.push(cmd);
  return parts.join("\n");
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
  const strings = shell ? rawStrings.map(stripShellHeredocs) : rawStrings;
  const joined = strings.join("\n");
  const shellWrite = !shell || WRITE_SIGNAL_RE.test(joined);
  const targetText = shell ? shellWriteTargetText(rawStrings.join("\n")) : "";
  const hits = [];
  for (const p of list) {
    const full = hitsPath(strings, p);
    if (full && shellWrite) {
      hits.push(full);
      continue;
    }
    if (!shell) {
      const rel = hitsRelativeOrBase(strings, p, cwd, false);
      if (rel) hits.push(rel);
    } else if (shellWrite && targetText) {
      const rel = hitsRelativeOrBase([targetText], p, cwd, true);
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

export function parsePatchFiles(patchText) {
  const files = [];
  for (const line of String(patchText || "").split(/\r?\n/)) {
    const m = /^\+\+\+\s+(?:b\/)?(.+?)\s*$/.exec(line);
    if (!m) continue;
    const rel = m[1].trim();
    if (!rel || rel === "/dev/null") continue;
    if (!files.includes(rel)) files.push(rel);
  }
  return files;
}
