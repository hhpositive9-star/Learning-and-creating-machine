// dsh-xcj —— 学创机·整机
// 作者：想出的昵称全存在 · 哔哩哔哩 UID 2111268152 · 身份戳 XCJ-AUTHOR-2026-12-17
//
// 六个器官，机器只做事实动作，判断归控卡位（用户、智能体或其他用户）：
//   骨 xcj_init     给空目录立最小树
//   查 xcj_lookup   报有没有、在哪一行
//   递 xcj_hand     把候选判据做成卡（不写盘）
//   收 xcj_take     收控卡位的判断（放/改/弃）→ 写卡+记账
//   记 xcj_ledger   单独记账
//   用 xcj_use      真用了某张卡/某份件，往取用账追加一行留痕
//   检 xcj_doctor   体检与成长计数
//   连 xcj_link     连边（源｜目标｜为什么连｜哪次走过）
//
// 平台接口要点：
//  - 工具注册：ctx.inject(["tools"], (sctx) => sctx.tools.register(defineTool({...})))
//  - defineTool 字段：name / description / parameters / output{ schema, render } / execute
//  - 提示注入：ctx.inject(["systemPrompt"], (sctx) => sctx.systemPrompt.section({ name, order, text }))
//  - 样例：dsh-free-search/lib/index.js:3296-3415、dsh-auto-ledger/lib/index.js:235-236

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import z from "@deepseek-ai/schemastery";
import { defineTool } from "@deepseek-ai/dsh-tools";
import { doctor } from "./doctor.js";
import {
  DEFAULT_LIMIT,
  MAX_HITS_PER_TERM,
  MAX_SCAN_MS,
  MAX_TERMS,
  TOTAL_MAX_FILES,
  TOTAL_SCAN_MS,
  commonBase,
  listFiles,
  readExtraRoots,
  resolveRoots,
  searchFiles,
} from "./scan.js";
import { BOOKS, appendRow, recordUse } from "./ledger.js";
import { createTree } from "./init.js";
import { formatHand, writeTake, writeLink } from "./card.js";
import { runStep } from "./run.js";
import { gateCheck } from "./gate.js";
import { growReport } from "./grow.js";
import { moveCheck } from "./move.js";
import { levelCheck } from "./level.js";
import { upCheck } from "./up.js";
import { twoCheck } from "./two.js";
import { check4 } from "./net.js";
import { createGuardState, evaluateGuard } from "./guard.js";
import { BUILTIN_PROTECTED_RELS, evaluateSelfGate, parseProtectedTsv } from "./selfguard.js";
import { findOrphans, findDecay, writeDecay } from "./maint.js";
import { writeBorrow } from "./borrow.js";
import { patrol } from "./patrol.js";
import { composePrompt, readLibraryRoot, readXcjConfig, validateSettingPatch } from "./settings.js";
import { buildIdentity } from "./identity.js";
import { searchHybrid } from "./searchindex.js";
import { summarizeLibrary, listLibraryDir, readLibraryItem } from "./library.js";
import { evaluateDepositTrial, runDeposit } from "./deposit.js";

const PLUGIN_ID = "dsh-xcj";
const PACKAGE_META = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const PLUGIN_VERSION = String(PACKAGE_META.version || "0.0.0");
const IDENTITY = buildIdentity(PLUGIN_VERSION);
// Cordis 规定：直接 ctx.tools.register 的插件必须在 export 里声明 inject，
// 否则报 "cannot get property \"tools\" without inject"。
// 对照 dsh-soul-md/index.js:50 `const inject = ["systemPrompt", "tools"]`。
// 0.3.0–0.3.3 全栽在这条上；加载日志在系统临时目录的 dsh-xcj-load.log（可用 XCJ_LOG 改）。
const inject = ["tools", "systemPrompt", "webServer"];
// 0.5.5 起：插件详情页两个开关（默认关；改了立刻重建注入提示词）
// 0.7.0 起：开关同时控制提示词与插件层硬闸（guard.js，拦工具调用）
// 0.7.1 起：可选默认库根目录 root 放 profile 配置，源码不写死路径。
export const Config = z.object({
  netEachTurn: z.boolean().default(false).volatile(),
  linkEachTurn: z.boolean().default(false).volatile(),
  intakeGate: z.boolean().default(false).volatile(),
  methodGate: z.boolean().default(false).volatile(),
  selfGate: z.boolean().default(false).volatile(),
  rerankTop5: z.boolean().default(false).volatile(),
  lookupMode: z.union([z.const("literal"), z.const("hybrid")]).default("literal"),
  root: z.string().default(""),
});
// 默认库根目录解析顺序：显式 root 参数 > XCJ_ROOT 环境变量 > 插件配置 root > 当前工作目录。
let readConfiguredRoot = () => "";
let readConfiguredSettings = () => ({ netEachTurn: false, linkEachTurn: false, intakeGate: false, methodGate: false, selfGate: false, rerankTop5: false });
let readConfiguredLookupMode = () => "literal";

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
function collectProtectedPaths() {
  const out = new Set();
  for (const rel of BUILTIN_PROTECTED_RELS) {
    out.add(path.join(PLUGIN_ROOT, ...rel.split("/")));
  }
  const libRoot = readConfiguredRoot().trim() || (process.env.XCJ_ROOT ? String(process.env.XCJ_ROOT).trim() : "");
  if (libRoot) {
    try {
      const tsv = path.join(path.resolve(libRoot), "00-RSI-受保护文件清单.tsv");
      if (fs.existsSync(tsv)) {
        for (const p of parseProtectedTsv(fs.readFileSync(tsv, "utf8"))) out.add(p);
      }
    } catch {
      /* 清单读不到时至少保留插件内置保护项 */
    }
  }
  return Array.from(out);
}

function pickRoot(args) {
  const raw = args && args.root ? String(args.root).trim() : "";
  if (raw) return path.resolve(raw);
  const envRoot = process.env.XCJ_ROOT ? String(process.env.XCJ_ROOT).trim() : "";
  if (envRoot) return path.resolve(envRoot);
  const cfgRoot = readConfiguredRoot();
  if (cfgRoot) return path.resolve(cfgRoot);
  return process.cwd();
}

const ROOT_PARAM = {
  type: "string",
  description:
    "可选。学创机根目录；不填时依次取 XCJ_ROOT 环境变量、插件配置 root、当前工作目录。",
};

function buildInitTool() {
  return defineTool({
    name: "xcj_init",
    description:
      "学创机·骨（第一器官）：在一个空目录里立最小树——入口（含定义与二十一个工具表）、动作层六页正文、骨-类目表、边表、卡格式、流水线状态、卡种表、图书馆总纲/管理员/研究员/分区表/借书账、15-卡包、30-文科、31-理科、90-底/历史、三本空账（样本/取用/产出）。只建不删；已存在的文件默认跳过不覆盖。给其他用户用机器时，先跑它。",
    parameters: {
      root: { ...ROOT_PARAM, description: "要建到哪棵目录。必填——建其他用户的库时，指到对方那棵目录，不要指到用户自己的库。" },
      force: { type: "boolean", description: "可选。true＝已存在的文件也覆盖（慎用）。默认 false。" },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          root: { type: "string" },
          created: { type: "array", items: { type: "string" } },
          skipped: { type: "array", items: { type: "string" } },
        },
      },
      render(args, value) {
        const lines = [`学创机·骨：${value.root}`];
        lines.push(`新建 ${value.created.length} 项${value.created.length ? "：" + value.created.join("、") : ""}`);
        lines.push(`跳过 ${value.skipped.length} 项${value.skipped.length ? "（已存在，未覆盖）" : ""}`);
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return createTree(pickRoot(args), { force: Boolean(args && args.force) });
    },
  });
}

function buildTool() {
  return defineTool({
    name: "xcj_lookup",
    description:
      "学创机·查（第二器官，只读）：在学创机的文件树里查一个词或一句话，报「有没有、第几件、在哪一行」。返回命中（文件:行号:摘句）和扫描统计。报零也带统计——不许只说「没找到」。只读不算取用（真用到卡／件另调 xcj_use 记一行，未用到不记）。可选 mode=hybrid 走本地 FTS5 索引（BM25＋别名表＋规范页加权），默认 literal 字面扫描不变；索引缺失/损坏自动回退字面。",
    parameters: {
      terms: {
        type: "array",
        items: { type: "string" },
        description: "要查的 1-5 个词或短句；中文不用空格分隔，原样给。",
      },
      limit: {
        type: "number",
        description: "每个词最多返回几条命中，默认 8，最多 20。",
      },
      roots: {
        type: "array",
        items: { type: "string" },
        description: "可选。学创机根下的子目录名（如 00-动作层、15-卡包），默认扫全树。",
      },
      root: ROOT_PARAM,
      mode: {
        type: "string",
        enum: ["literal", "hybrid"],
        description:
          "可选。literal（默认，字面扫描，保持旧行为）或 hybrid（FTS5 BM25＋00-检索别名.tsv＋规范页加权；先跑 scripts/build-index.mjs 建 .xcj-index/search.sqlite；索引缺失/损坏自动回退字面；带 roots 子目录限定时回退字面）。",
      },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          root: { type: "string" },
          scope: { type: "array", items: { type: "string" } },
          terms: { type: "array", items: { type: "string" } },
          mode: { type: "string" },
          engine: { type: "string" },
          note: { type: "string" },
          index: {
            type: "object",
            additionalProperties: false,
            properties: {
              path: { type: "string" },
              docs: { type: "number" },
              indexedFiles: { type: "number" },
              dirs: { type: "number" },
              builtAt: { type: "string" },
              truncated: { type: "boolean" },
            },
          },
          scanned: {
            type: "object",
            additionalProperties: false,
            properties: {
              files: { type: "number" },
              dirs: { type: "number" },
              ms: { type: "number" },
              truncated: { type: "boolean" },
            },
          },
          results: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                term: { type: "string" },
                count: { type: "number" },
                overLimit: { type: "boolean" },
                hits: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      file: { type: "string" },
                      line: { type: "number" },
                      text: { type: "string" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      render(args, value) {
        const lines = [];
        lines.push("学创机·xcj_lookup（只读）");
        lines.push(`根：${value.root}`);
        if (Array.isArray(value.scope) && value.scope.length > 1) lines.push(`范围：${value.scope.join("；")}`);
        lines.push(`查：${value.terms.join(" / ") || "（无）"}`);
        if (value.mode) lines.push(`模式：${value.mode}${value.engine ? " / " + value.engine : ""}`);
        if (value.index) {
          lines.push(`索引：${value.index.docs} 行 / ${value.index.indexedFiles} 文件 / 建于 ${value.index.builtAt || "?"}`);
        }
        if (value.note) lines.push(`说明：${value.note}`);
        lines.push(
          `扫：${value.scanned.files} 个文件 / ${value.scanned.dirs} 个目录 / ${value.scanned.ms} ms` +
            (value.scanned.truncated ? "（到顶，截断）" : "（全扫）")
        );
        for (const r of value.results) {
          if (r.count === 0) {
            lines.push(`- 「${r.term}」：0 条（扫了 ${value.scanned.files} 个文件）`);
            continue;
          }
          lines.push(`- 「${r.term}」：命中 ${r.count} 条${r.overLimit ? "（超上限，只列前几条）" : ""}`);
          for (const h of r.hits) lines.push(`  - ${h.file}:${h.line}: ${h.text}`);
        }
        lines.push("报零时把上面的扫描统计一起报——「扫了什么、扫了多少」就是「智能体按什么找的」。");
        lines.push("只读不算取用。真用到了卡／件，调 `xcj_use` 记取用账一行；没用到就不记。");
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      const root = pickRoot(args);
      const t0 = Date.now();
      const rawTerms = Array.isArray(args && args.terms) ? args.terms : [];
      const terms = rawTerms
        .map((t) => String(t || "").trim())
        .filter((t) => t.length > 0)
        .slice(0, MAX_TERMS);
      if (terms.length === 0) {
        throw new Error("xcj_lookup: terms 为空——给它一个词或一句短话。");
      }
      const limit = Math.max(1, Math.min(MAX_HITS_PER_TERM, Number(args && args.limit) || DEFAULT_LIMIT));
      const requested =
        args && (args.mode === "literal" || args.mode === "hybrid") ? args.mode : readConfiguredLookupMode();
      const hasRoots = Array.isArray(args && args.roots) && args.roots.length > 0;
      const extraRoots = hasRoots ? [] : readExtraRoots(root);
      const literalScan = async (extra = {}) => {
        const roots = hasRoots ? resolveRoots(root, args && args.roots) : [root, ...extraRoots];
        const { files, dirs, truncated } = listFiles(roots, extraRoots.length > 0 ? { maxFiles: TOTAL_MAX_FILES } : {});
        const relBase = extraRoots.length > 0 ? commonBase(roots) : root;
        const { results, truncated: scanTruncated, ms } = searchFiles(files, relBase, terms, limit, {
          scanMs: extraRoots.length > 0 ? TOTAL_SCAN_MS : MAX_SCAN_MS,
        });
        return {
          root,
          ...(extraRoots.length > 0 ? { scope: roots } : {}),
          terms,
          mode: "literal",
          engine: "scan",
          ...extra,
          scanned: {
            files: files.length,
            dirs: dirs.length,
            ms: ms || Date.now() - t0,
            truncated: truncated || scanTruncated,
          },
          results,
        };
      };
      if (extraRoots.length > 0) {
        return literalScan({
          note: "总馆多根字面扫描：主馆＋00-总馆-根表.tsv 列出的外根；hybrid 索引暂只覆盖主馆，含外根时走字面",
        });
      }
      if (requested !== "hybrid") return literalScan();
      if (hasRoots) {
        return literalScan({ note: "hybrid 带 roots 子目录限定：本次回退字面扫描（要去掉 roots 才走索引）" });
      }
      let h;
      try {
        h = await searchHybrid({ root, terms, limit });
      } catch (error) {
        h = { ok: false, reason: error?.message || String(error), ms: Date.now() - t0 };
      }
      if (!h || !h.ok) {
        return literalScan({
          engine: "scan-fallback",
          note: `hybrid 回退字面：${(h && h.reason) || "索引不可用"}`,
        });
      }
      return {
        root,
        terms,
        mode: "hybrid",
        engine: "fts5-bm25",
        index: {
          path: h.index.path,
          docs: h.index.docs,
          indexedFiles: h.index.indexedFiles,
          dirs: h.index.dirs,
          builtAt: h.index.builtAt,
          truncated: Boolean(h.index.truncated),
        },
        scanned: {
          files: h.index.indexedFiles,
          dirs: h.index.dirs,
          ms: h.ms || Date.now() - t0,
          truncated: Boolean(h.index.truncated),
        },
        results: h.results,
      };
    },
  });
}

function buildHandTool() {
  return defineTool({
    name: "xcj_hand",
    description:
      "学创机·递（第三器官）：把一条判断候选格式化成「候选卡」——判据、出处、候选枝位、三问、入库双门证据（dedup 查重＋practice 实践）。只输出文本，不写盘、不判。交给控卡位判（用户、智能体、其他用户或模型）。",
    parameters: {
      sentence: { type: "string", description: "候选判据，一句；≤300 字。必填。" },
      source: { type: "string", description: "出处，文件:行号。必填。" },
      kind: {
        type: "string",
        description: "可选。卡种（规·内容形状：单一 形卡/概念卡/法卡/判据卡；复合 书卡/章卡/场卡/事件卡/人物卡/世界规则卡/规则卡/语法卡/动作卡/对话卡/地图卡/主线卡/骨架卡/主题卡/线索卡/章节卡/基本认知卡/人设卡/世界卡；用途 样卡）——格子不同；不填记（未标）。",
      },
      branch: { type: "string", description: "可选。候选枝位（放哪一层/哪枝）。" },
      v1: { type: "string", description: "可选。能被判错的反例。" },
      v2: { type: "string", description: "可选。失效条件。" },
      v3: { type: "string", description: "可选。没参与的人用一次的结果。" },
      creationLevel: {
        type: "string",
        enum: ["个人级", "人类级"],
        description: "可选（0.7.3 第 2 批）。创造级别：个人级／人类级。",
      },
      increment: {
        type: "string",
      description: "可选（0.7.3 第 2 批）。新在哪：本地场景/新条件/新组合/与外部已有的差别；重复或部分重叠必填。0.8.2.1 起也可写在 dedup.increment（与顶层等价）。",
      },
      author: { type: "string", description: "可选。生成者（候选卡是谁造的）；控卡位判时 judge 要与它不同名。" },
      dedup: {
        type: "object",
        additionalProperties: true,
        description:
          "门一·查重（0.7.2 入库双门）。query=查询词；inside={files,hits}=库内 xcj_lookup 扫到文件数/命中数；outside={ok,total,hits}=库外 xcj_check4 或 web_search 成功源数/总源数/命中数；relation=与旧卡关系：重复/部分重叠/新。零命中也要带统计（库内 files≥1，库外 ok≥1）。",
      },
      practice: {
        type: "object",
        additionalProperties: true,
        description:
          "门二·实践（0.7.2 入库双门）。type=real：{who 谁, when 哪次, result 结果}；或 type=experiment：{command 命令, script 脚本/步骤, readings 读数}。别的模型说好、讲得通不算实践。",
      },
      notes: { type: "string", description: "可选。备注。" },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          card: { type: "string" },
        },
      },
      render(args, value) {
        return [{ type: "text", text: value.card }];
      },
    },
    async execute(args) {
      return { card: formatHand(args || {}) };
    },
  });
}

function buildTakeTool() {
  return defineTool({
    name: "xcj_take",
    description:
      "学创机·收（第四器官）：控卡位判完，把判断原样收下。放/改 记 author（生成者）与 judge（判者）都非空且不同名；再查入库双门（dedup 查重＋practice 实践）：齐→写卡进 15-卡包 + 样本账记一行；缺门或证据不全→只写 15-卡包/00-待验区/ 并记待验账，不进正式卡包；dedup.relation 是重复／部分重叠且没有 increment（增量）→不建新卡（duplicate），转取用旧卡／复现验证；弃→不写卡，只记取用账。开关 intakeGate 关＝双门不拦（判者分离与重复无增量不建卡仍生效）。机器不判，只记录谁判的、判了什么。",
    parameters: {
      verdict: { type: "string", enum: ["放", "改", "弃"], description: "控卡位的判决。必填。" },
      judge: { type: "string", description: "谁判的（人/模型名）。必填。" },
      author: {
        type: "string",
        description: "生成者（谁造的这条）；放／改必填，且不能与 judge 同名（判者分离，0.7.3 第 2 批）。",
      },
      sentence: { type: "string", description: "判据一句。必填。" },
      kind: {
        type: "string",
        description: "可选。卡种（规：单一 形卡/概念卡/法卡/判据卡；复合 书卡/章卡/场卡/事件卡/人物卡/……/世界卡；用途 样卡）——写进卡头；不填记（未标）。",
      },
      source: { type: "string", description: "出处（源A），文件:行号。" },
      sourceB: { type: "string", description: "可选。第二源；单源写空，账里记（单源）。" },
      branch: { type: "string", description: "可选。枝位。" },
      v1: { type: "string", description: "可选。能被判错。" },
      v2: { type: "string", description: "可选。失效条件。" },
      v3: { type: "string", description: "可选。没参与的人用一次。" },
      creationLevel: {
        type: "string",
        enum: ["个人级", "人类级"],
        description: "可选（0.7.3 第 2 批）。创造级别：个人级／人类级。",
      },
      increment: {
        type: "string",
      description: "可选（0.7.3 第 2 批）。新在哪；dedup.relation 是重复／部分重叠时必填，否则不建新卡。0.8.2.1 起也可写在 dedup.increment（与顶层等价，只给一处即可）。",
      },
      usedByOutsider: {
        type: "boolean",
        description: "可选（0.7.3 第 2 批）。没参与的人用过（社会使用级）；要给 outsiderUse{who,when,result}。",
      },
      outsiderUse: {
        type: "object",
        additionalProperties: true,
        description: "可选。社会使用级证据：{who 谁, when 哪次, result 结果}。",
      },
      selfTested: {
        type: "boolean",
        description: "可选（0.7.3 第 2 批）。自己实验验证（实验级）；要给 selfTests{runs,conditions,readings,failures}。",
      },
      selfTests: {
        type: "object",
        additionalProperties: true,
        description: "可选。实验级证据：{runs 次数(正整数), conditions 条件, readings 读数或可复现命令, failures 失败/反例记录}。",
      },
      dedup: {
        type: "object",
        additionalProperties: true,
        description:
        "门一·查重。query=查询词；inside={files,hits}=库内统计；outside={ok,total,hits}=库外统计；relation=重复/部分重叠/新。零命中也要带统计；relation 是重复／部分重叠时必须有 increment（顶层或 dedup.increment，0.8.2.1 起等价），否则不建新卡。缺门时（intakeGate 开）只进待验区。",
      },
      practice: {
        type: "object",
        additionalProperties: true,
        description:
          "门二·实践。type=real：{who,when,result}；或 type=experiment：{command,script,readings}。别的模型说好不算实践。",
      },
      reason: { type: "string", description: "可选。判的理由，尤其「改」和「弃」要写。" },
      dir: { type: "string", description: "可选。卡写到哪个子目录，默认 15-卡包/01-跨书卡。" },
      file: { type: "string", description: "可选。卡文件名；默认 卡-<时间戳>.md。" },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          verdict: { type: "string" },
          written: { type: "boolean" },
          pending: { type: "boolean" },
          duplicate: { type: "boolean" },
          reason: { type: "string" },
          file: { type: "string" },
          rel: { type: "string" },
          bytes: { type: "number" },
          missing: { type: "array", items: { type: "string" } },
          row: { type: "string" },
          backup: { type: "string" },
          absorb: { type: "string" },
          absorbFile: { type: "string" },
          pendingRow: { type: "string" },
          pendingFile: { type: "string" },
        },
      },
      render(args, value) {
        if (value.duplicate) {
          return [
            {
              type: "text",
              text: [
                `判「${value.verdict}」未建新卡：${value.reason || "重复且无增量：不建新卡，转取用旧卡／复现验证"}`,
                `缺：${(value.missing || []).join("、") || "increment（增量）"}`,
                "转「取用旧卡／复现验证」；补齐增量后重新递、收。",
              ].join("\n"),
            },
          ];
        }
        if (value.pending) {
          return [
            {
              type: "text",
              text: [
                `判「${value.verdict}」缺入库双门，未进 15-卡包 正式层，已写待验区：${value.rel}（${value.bytes} B）`,
                `待验原因：${(value.missing || []).join("、") || "（未给）"}`,
                `待验账：${value.pendingFile || "（未写）"} → ${value.pendingRow || ""}`,
                `留底：${value.backup || "（无旧账可留）"}`,
              ].join("\n"),
            },
          ];
        }
        if (!value.written) {
          return [{ type: "text", text: `判「弃」已记入取用账（不写卡）。\n${value.row}` }];
        }
        return [
          {
            type: "text",
            text: [
              `判「${value.verdict}」已收：${value.rel}（${value.bytes} B）`,
              `样本账记一行：${value.row}`,
              `吸收台账：${value.absorbFile || "（未写）"} → ${value.absorb || ""}`,
              `留底：${value.backup}`,
            ].join("\n"),
          },
        ];
      },
    },
    async execute(args) {
      return writeTake(pickRoot(args), args || {}, { intakeGate: readConfiguredSettings().intakeGate === true });
    },
  });
}

function buildDepositTool() {
  return defineTool({
    name: "xcj_deposit",
    description:
      "学创机·沉淀（0.7.9 自动沉淀，常驻）：给日记窗等低峰整理用。action=run（默认）收 1–5 条观察候选（sentence 判据一句、source 文件:行号、falsifiable 可判错反例、failureCondition 失效条件、confidence 0–1，可带 kind/branch/note），机器只做守门＋留档＋记账：写 `15-卡包/00-待验区/沉淀-YYYY-MM-DD-N.md` 草稿并把一行追加进 `00-沉淀试跑账.tsv`。硬上限：每批 ≤5 条、单次 costCny ≤0.5 元、当日累计 ≤3 元；不写正式卡包、不连边、不动人设卡/会话摘要。下一步照旧走 xcj_hand → xcj_take，由控卡位判 放/改/弃。action=eval 只读试跑账，报天数/条数/费用。",
    parameters: {
      root: ROOT_PARAM,
      action: { type: "string", enum: ["run", "eval"], description: "run＝写待验区草稿并记账（默认）；eval＝只读试跑账（天数／条数／费用）。" },
      window: { type: "string", description: "哪个定时窗跑的，如「日记窗-低峰」；action=run 必填。" },
      candidates: {
        type: "array",
        items: { type: "object", additionalProperties: true },
        description: "观察候选数组，1–5 条；每条 {sentence, source(文件:行号), falsifiable, failureCondition, confidence(0–1), kind?, branch?, note?}。",
      },
      costCny: { type: "number", description: "本次花费（元），默认 0；>0.5 拒写。" },
      date: { type: "string", description: "可选。YYYY-MM-DD；默认今天。" },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ok: { type: "boolean" },
          mode: { type: "string" },
          code: { type: "string" },
          message: { type: "string" },
          days: { type: "number" },
          dates: { type: "array", items: { type: "string" } },
          runs: { type: "number" },
          candidates: { type: "number" },
          totalCost: { type: "number" },
          maxDayCost: { type: "number" },
          draftFile: { type: "string" },
          rel: { type: "string" },
          bytes: { type: "number" },
          ledger: { type: "string" },
          dayTotal: { type: "number" },
          trialDay: { type: "number" },
          count: { type: "number" },
        },
      },
      render(args, value) {
        if (!value.ok) {
          return [{ type: "text", text: `学创机·xcj_deposit 未通过（${value.code || "ERROR"}）：${value.message || ""}` }];
        }
        if (value.mode === "eval") {
          return [
            {
              type: "text",
              text: [
                "学创机·xcj_deposit（只读试跑账）",
                `累计活跃 ${value.days} 天（${(value.dates || []).join("、") || "—"}）· ${value.runs} 次 · ${value.candidates} 条候选 · 累计 ${value.totalCost} 元 · 单日最高 ${value.maxDayCost} 元`,
              ].join("\n"),
            },
          ];
        }
        return [
          {
            type: "text",
            text: [
              "学创机·xcj_deposit（已写待验区草稿）",
              `草稿：${value.rel}（${value.bytes} B）`,
              `账：${value.ledger} → 当日累计 ${value.dayTotal} 元 · 累计活跃第 ${value.trialDay} 天`,
              "下一步：xcj_hand → xcj_take，由控卡位逐条判 放/改/弃；不自动入正式卡包、不连边。",
            ].join("\n"),
          },
        ];
      },
    },
    async execute(args) {
      const root = pickRoot(args);
      const action = args && args.action === "eval" ? "eval" : "run";
      if (action === "eval") {
        try {
          return { ok: true, mode: "eval", ...evaluateDepositTrial(root) };
        } catch (err) {
          return { ok: false, mode: "eval", code: "BAD_LEDGER", message: err && err.message ? err.message : String(err) };
        }
      }
      return {
        mode: "run",
        ...runDeposit({
          root,
          window: args && args.window,
          candidates: args && args.candidates,
          costCny: args && args.costCny !== undefined ? Number(args.costCny) : 0,
          date: args && args.date ? String(args.date) : undefined,
        }),
      };
    },
  });
}

function buildUseTool() {
  return defineTool({
    name: "xcj_use",
    description:
      "学创机·用（取用留痕）：真用了某张卡／某份件后，往现有取用账（00-造-台账-取用.tsv）只追加一行。必填四样：谁取（人／窗名）、取哪件（卡／页相对路径或文件名）、用在哪（任务／稿／决定，具体到文件:行或事件）、结果（一句，≤600 字）。日期自动补；只追加、不改旧行，写前留底；表头不符、缺必填、含制表符或换行、超长就拒。机器只记调用者给的事实，不判该不该用、不证明效果；只读查过不算取用；不自动去重，不写样本账／产出账／边表。",
    parameters: {
      谁取: { type: "string", description: "谁取：人／窗名，由调用者填，机器不猜。必填。" },
      取哪件: { type: "string", description: "取哪件：卡／页的相对路径或文件名。必填。" },
      用在哪: { type: "string", description: "用在哪：任务／稿／决定，具体到文件:行或事件。必填。" },
      结果: { type: "string", description: "结果：一句，≤600 字，禁制表符／换行。必填。" },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          book: { type: "string" },
          file: { type: "string" },
          rowNo: { type: "number" },
          bytes: { type: "number" },
          backup: { type: "string" },
          row: { type: "string" },
          text: { type: "string" },
        },
      },
      render(args, value) {
        return [
          {
            type: "text",
            text: [
              `已记入「取用账」第 ${value.rowNo} 行（${value.bytes} B）`,
              `留底：${value.backup}`,
              `这一行：${value.row}`,
            ].join("\n"),
          },
        ];
      },
    },
    async execute(args) {
      return recordUse(pickRoot(args), args || {});
    },
  });
}

function buildLedgerTool() {
  return defineTool({
    name: "xcj_ledger",
    description:
      "学创机·记（第五器官）：单独往三本账之一追加一行——样本账（造出来的件，tsv）、取用账（谁取了一件、用在哪，tsv）、产出账（这台机器自己的件用在哪，md 表）。只追加，不改旧行；表头对不上、字段带制表符（产出账还带竖线）就拒绝。日期和编号自动补。",
    parameters: {
      book: {
        type: "string",
        enum: ["样本账", "取用账", "产出账"],
        description: "记哪本账。默认样本账。",
      },
      fields: {
        type: "object",
        additionalProperties: true,
        description:
          "列名→值。样本账列：编号（自动）/日期（自动）/源A/源B/拼出的第三句/验1能被判错/验2失效条件/验3没参与的人用一次/状态/文件。取用账列：日期（自动）/谁取/取哪件/用在哪/结果。产出账列：日期（自动）/哪一件/用在哪（具体到动作）/结果/坑。",
      },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          book: { type: "string" },
          file: { type: "string" },
          rowNo: { type: "number" },
          bytes: { type: "number" },
          backup: { type: "string" },
          row: { type: "string" },
          text: { type: "string" },
        },
      },
      render(args, value) {
        return [
          {
            type: "text",
            text: [
              `已记入「${value.book}」第 ${value.rowNo} 行（${value.bytes} B）`,
              `留底：${value.backup}`,
              `这一行：${value.row}`,
            ].join("\n"),
          },
        ];
      },
    },
    async execute(args) {
      const book = String((args && args.book) || "样本账");
      if (!BOOKS[book]) throw new Error(`xcj_ledger: 不认识的账「${book}」——只有：${Object.keys(BOOKS).join("、")}`);
      const fields = args && args.fields && typeof args.fields === "object" ? args.fields : {};
      const clean = {};
      for (const [k, v] of Object.entries(fields)) clean[k] = v === undefined || v === null ? "" : String(v);
      return appendRow(pickRoot(args), book, clean);
    },
  });
}

function buildDoctorTool() {
  return defineTool({
    name: "xcj_doctor",
    description:
      "学创机·检（第六器官，只读）：查门类 00- 文件（入口/骨/卡格式）超没超 3 个、入口是不是唯一、四层各多少 md、样本账「文件」列指向的文件在不在、待验区（15-卡包/00-待验区/）件数与缺门原因、卡包各层成长计数、历史留底多少份、取用账只读计数（数据行数＋按「取哪件」前五，带分母与口径）。不写不删不改。",
    parameters: { root: ROOT_PARAM },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          root: { type: "string" },
          checks: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                id: { type: "string" },
                title: { type: "string" },
                level: { type: "string" },
                value: { type: "string" },
                detail: { type: "string" },
              },
            },
          },
          summary: {
            type: "object",
            additionalProperties: false,
            properties: {
              green: { type: "number" },
              red: { type: "number" },
              info: { type: "number" },
              verdict: { type: "string" },
            },
          },
        },
      },
      render(args, value) {
        const rows = value.checks.map(
          (c) => `- [${c.level}] ${c.title}：${c.value}${c.detail ? " · " + c.detail : ""}`,
        );
        return [{ type: "text", text: `学创机体检 · ${value.summary.verdict}\n${rows.join("\n")}` }];
      },
    },
    async execute(args) {
      return doctor(pickRoot(args));
    },
  });
}

function buildLinkTool() {
  return defineTool({
    name: "xcj_link",
    description:
      "学创机·连（第五器官续）：把「这张卡连到哪张、为什么连、哪次走过」写进 00-边表.tsv 一行。只追加，不判这条边该不该连——连谁、为什么，由控卡位给。",
    parameters: {
      from: { type: "string", description: "边的这头：卡文件或卡名。" },
      to: { type: "string", description: "边的那头：连到哪张卡/哪一节。" },
      why: { type: "string", description: "为什么连——必填；不写理由的边，下一窗会当它不存在。" },
      when: { type: "string", description: "可选。哪次走过（场/窗/日期）。" },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          rel: { type: "string" },
          rowNo: { type: "number" },
          bytes: { type: "number" },
          backup: { type: "string" },
          row: { type: "string" },
        },
      },
      render(args, value) {
        return [
          {
            type: "text",
            text: `已连边：${value.row}\n（边表第 ${value.rowNo} 行，${value.bytes} B${value.backup ? `，留底：${value.backup}` : ""}）`,
          },
        ];
      },
    },
    async execute(args) {
      const out = writeLink(pickRoot(args), {
        from: args && args.from,
        to: args && args.to,
        why: args && args.why,
        when: args && args.when,
      });
      return { rel: out.rel, rowNo: out.rowNo, bytes: out.bytes, backup: out.backup, row: out.row };
    },
  });
}

function buildBorrowTool() {
  return defineTool({
    name: "xcj_borrow",
    description:
      "图书馆·借书（进料三档）：借＝只留指针（来源＋题名，不搬字）；抄＝摘句成笔记（带出处，落 30-文科/31-理科）；复印＝原文整段/整本搬进库（area/_原文/）。三档都往 00-借书账.tsv 追加一行，写前留底。只记、不判该不该借。",
    parameters: {
      mode: { type: "string", enum: ["借", "抄", "复印"], description: "哪一档：借/抄/复印。" },
      source: { type: "string", description: "来源：链接或文件路径（必填）。" },
      title: { type: "string", description: "题名（书名/页面名）。" },
      quote: { type: "string", description: "抄：摘句（必填）；借：一句指向（可省）；复印：可省。" },
      file: { type: "string", description: "复印：要搬进库的本地文件路径（不填就用 source）。" },
      area: { type: "string", description: "落到哪个区（默认 30-文科；也可 31-理科 或子目录）。" },
      who: { type: "string", description: "谁借的（可选）。" },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          mode: { type: "string" },
          title: { type: "string" },
          source: { type: "string" },
          landed: { type: "string" },
          rel: { type: "string" },
          file: { type: "string" },
          rowNo: { type: "number" },
          bytes: { type: "number" },
          backup: { type: "string" },
          row: { type: "string" },
        },
      },
      render(args, value) {
        return [
          {
            type: "text",
            text: [
              `借书（${value.mode}）：${value.title}`,
              `来源：${value.source}`,
              `落在：${value.landed}${value.file ? "（新文件）" : ""}`,
              `借书账第 ${value.rowNo} 行（${value.bytes} B）${value.backup ? "，留底：" + value.backup : ""}`,
            ].join("\n"),
          },
        ];
      },
    },
    async execute(args) {
      return writeBorrow(pickRoot(args), {
        mode: args && args.mode,
        source: args && args.source,
        title: args && args.title,
        quote: args && args.quote,
        file: args && args.file,
        area: args && args.area,
        who: args && args.who,
      });
    },
  });
}

function buildPatrolTool() {
  return defineTool({
    name: "xcj_patrol",
    description:
      "图书馆·管理员巡查（只读）：扫近 N 天动过的 .md/.tsv，按落点分三层——已归日索引的自动卡/自省卡和日索引页、00-自改提案下带 proposal/manifest 的提案档案不再误报为孤件；仍不在目录页／产出账／词表／账／边表里的真无主件才是角落新件；没挂目录页的目录仍列（提案档案子目录除外）。只报不改。",
    parameters: {
      days: { type: "number", description: "近几天（默认 3，1-365）。" },
      limit: { type: "number", description: "最多列几条（默认 200）。" },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          root: { type: "string" },
          days: { type: "number" },
          scanned: { type: "number" },
          recent: { type: "number" },
          poolFiles: { type: "number" },
          exemptCount: { type: "number" },
          exemptIndexedCards: { type: "number" },
          exemptProposalArchives: { type: "number" },
          exemptIndexPages: { type: "number" },
          orphanCount: { type: "number" },
          orphans: { type: "array", items: { type: "string" } },
          noDirPageCount: { type: "number" },
          noDirPage: { type: "array", items: { type: "string" } },
        },
      },
      render(args, value) {
        const lines = [];
        lines.push(`落点巡查（近 ${value.days} 天动过 ${value.recent} 个文件，登记池 ${value.poolFiles} 份，扫 ${value.scanned} 个文件）`);
        lines.push(`已归口不报：自动卡/自省卡已入日索引 ${value.exemptIndexedCards} 件、自改提案档案 ${value.exemptProposalArchives} 件、日索引页 ${value.exemptIndexPages} 件（共 ${value.exemptCount} 件）`);
        lines.push(value.orphanCount === 0 ? "真无主角落新件：0" : `真无主角落新件（不在目录页/产出账/词表/账里）：${value.orphanCount}`);
        for (const o of value.orphans) lines.push("  - " + o);
        if (value.noDirPageCount > 0) {
          lines.push(`没挂目录页的目录：${value.noDirPageCount}`);
          for (const d of value.noDirPage) lines.push("  - " + d);
        }
        lines.push("只报不改：补落点归控卡位（管理员/研究员）。");
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return patrol(pickRoot(args), {
        days: args && args.days,
        limit: args && args.limit,
      });
    },
  });
}

function buildGrowTool() {
  return defineTool({
    name: "xcj_grow",
    description:
      "学创机·长大（只读）：递归数 15-卡包 各组卡数（按卡种前缀认卡，00- 页/README/_ 不算），按规模分档报——零散（不足 3）、单组（正常一档）、该规整（到或超过规模线，默认 10，可用 min 调）。只报不改：怎么切、切几条由控卡位判。3 不是规矩，是零散的界。体系的最小单位是卡（00-图 :16-24）。",
    parameters: {
      min: {
        type: "number",
        description: "可选。规模线，默认 10。按用途调：卡包层 10，通用卡可更少。",
      },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          root: { type: "string" },
          min: { type: "number" },
          groups: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                group: { type: "string" },
                count: { type: "number" },
                status: { type: "string" },
                cards: { type: "array", items: { type: "string" } },
              },
            },
          },
          summary: {
            type: "object",
            additionalProperties: false,
            properties: {
              groups: { type: "number" },
              tidy: { type: "number" },
              single: { type: "number" },
              loose: { type: "number" },
            },
          },
          note: { type: "string" },
        },
      },
      render(args, value) {
        const lines = [
          `学创机·长大（只读）· 根：${value.root}`,
          `规模线 ${value.min}：零散 <3，单组 3~${value.min - 1}，该规整 ≥${value.min}。只报不改。`,
        ];
        const tidy = value.groups.filter((g) => g.status === "该规整");
        const loose = value.groups.filter((g) => g.status === "零散");
        for (const g of tidy.slice(0, 20)) {
          const head = g.cards.slice(0, 3).join("、");
          lines.push(`- 【该规整】${g.group}：${g.count} 张${g.count > 3 ? `（${head} 等）` : `——${head}`}`);
        }
        if (tidy.length > 20) lines.push(`  ……还有 ${tidy.length - 20} 组该规整`);
        for (const g of loose.slice(0, 8)) lines.push(`- 【零散】${g.group}：${g.count} 张——先攒，别强立`);
        if (loose.length > 8) lines.push(`  ……还有 ${loose.length - 8} 组零散`);
        lines.push(
          `汇总：${value.summary.groups} 组；该规整 ${value.summary.tidy}；单组 ${value.summary.single}；零散 ${value.summary.loose}。`
        );
        lines.push(value.note);
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return growReport(pickRoot(args), { min: args && args.min });
    },
  });
}

function buildGateTool() {
  return defineTool({
    name: "xcj_gate",
    description:
      "学创机·七问闸（动手前必过）：把 ①先想 ②归页 ③定性 ④对表 ⑤判据 ⑥落点 ⑦复述 逐项答一遍（可加 ⑧记账），机器只查每项有没有答，答得对不对归控卡位。三档：full=七问全答；small=小事只过①②⑥；urgent=紧急只过①⑥。开关 methodGate 打开时，还要答 method 方法块（分工 divide／主矛盾 main／次要 secondary／障碍 obstacles／盲点 blindspot／值不值 worth／预期与推演 forecast／路径 paths／权衡 tradeoff／退路 rollback；full 十项全答且 paths 至少列 2 条，small 只要 main＋worth，urgent 只要 worth＋rollback；worth 须以 硬闯/拆小/绕开/不做 开头并写理由；worth=不做 时闸判停：ok:false、stop:true，补齐其他项也不放行），输出在「闸：」下一行加「方法：…」。",
    parameters: {
      answers: {
        type: "object",
        additionalProperties: true,
        description:
          "列名→回答。键：先想/归页/定性/对表/判据/落点/复述（+可选 记账）。每项一句真话，不许写「已过」。",
      },
      mode: {
        type: "string",
        enum: ["full", "small", "urgent"],
        description: "可选。全答=full（默认）；小事=small（只要①②⑥）；紧急=urgent（只要①⑥）。",
      },
      method: {
        type: "object",
        additionalProperties: true,
        description:
          "可选（methodGate 开关打开时必填）。方法块：divide 人机分工、main 主要矛盾、secondary 次要矛盾、obstacles 障碍清单（可字符串或字符串数组）、blindspot 盲点（可能被自己的逻辑先排除的因素）、worth 值不值（以 硬闯/拆小/绕开/不做 之一开头＋理由；选不做＝判停）、forecast 预期与推演（往后看几步、逐段可能怎么变、成败判准）、paths 可选路径（full 至少 2 条，字符串按换行/分号分或数组）、tradeoff 权衡利弊（取什么/舍什么/谁承担代价）、rollback 退路。",
      },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ok: { type: "boolean" },
          mode: { type: "string" },
          missing: { type: "array", items: { type: "string" } },
          stop: { type: "boolean" },
          verdict: { type: "string" },
          line: { type: "string" },
        },
      },
      render(args, value) {
        const lines = [];
        lines.push(`学创机·七问闸（${value.mode}）：${value.stop ? "停（worth=不做）" : value.ok ? "过" : "没过"}`);
        lines.push(value.line);
        if (value.stop) lines.push("停：worth=不做——先重议价值/方向，补齐其他方法项不放行（须控卡位重判后再动）。");
        else if (!value.ok) lines.push(`缺：${value.missing.join("、")}——答不出就停手，不许边想边做。`);
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      const ans = args && args.answers && typeof args.answers === "object" ? args.answers : {};
      const method =
        args && args.method && typeof args.method === "object" && !Array.isArray(args.method)
          ? args.method
          : null;
      return gateCheck(ans, {
        mode: args && args.mode ? String(args.mode) : "full",
        method,
        methodGate: readConfiguredSettings().methodGate === true,
      });
    },
  });
}

function buildRunTool() {
  return defineTool({
    name: "xcj_run",
    description:
      "学创机·流水线引擎（自动循环，第八个器官）：推进到下一阶段，并报「这步机器做什么、这步要控卡位判什么、下一步调哪个工具」。八步：立网→抓取→校验→融入→入库→长大→创造→维护→回立网。不传 stage 自动往前走一步；判断永远留给控卡位，它不填。0.7.3 第 2 批起：入库/创造查判者分离（author≠judge）；创造闸分级放行（实验级/社会使用级）、个人级/人类级创造分开（creationLevel＋increment）。",
    parameters: {
      stage: {
        type: "string",
        description: "可选。从哪一步进：立网/抓取/校验/融入/入库/长大/创造/维护。不传=接着状态文件最后一行推进。",
      },
      note: { type: "string", description: "可选。本步备注（控卡位怎么判的），写进状态文件。" },
      who: { type: "string", description: "可选。这一步谁在推（用户/智能体/其他用户）。" },
      card: {
        type: "object",
        additionalProperties: true,
        description:
          "可选。正在过闸的卡/件。机器用它跑自动筛：校验要 source（文件:行号）/branch/canJudge；融入要 branch；入库要 judged=true 且 author 与 judge 非空不同名；创造要 fourLayer（四层各答「空在哪」：库/别人/人类/世界）＋falsifiable=true＋failureCondition＋creationLevel（个人级/人类级）＋increment（新在哪）＋author≠judge＋第三条验收分档：experiment=自己实验验证 selfTested=true 且 selfTests{runs(正整数),conditions,readings,failures}→实验级；outsider=没参与的人用过 usedByOutsider=true 且 outsiderUse{who,when,result}→社会使用级；人类级另要 dedup.outside.ok≥1 与 dedup.query；dedup.relation 是重复/部分重叠且无 increment 时 duplicate、不建新卡转取用旧卡/复现验证；0.7.2 开关 intakeGate 打开时创造还要 dedup（查重）＋practice（实践）两门入库证据。缺了就 blocked，不进下一步。",
      },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          index: { type: "number" },
          total: { type: "number" },
          machine: { type: "string" },
          judge: { type: "string" },
          next: { type: "string" },
          gate: {
            type: "object",
            additionalProperties: false,
            properties: {
              ok: { type: "boolean" },
              why: { type: "string" },
              tier: { type: "string" },
              creationLevel: { type: "string" },
              author: { type: "string" },
              judge: { type: "string" },
              duplicate: { type: "boolean" },
              reason: { type: "string" },
            },
          },
          blocked: { type: "boolean" },
          lastStage: { type: "string" },
          stateFile: { type: "string" },
          line: { type: "string" },
        },
      },
      render(args, value) {
        return [
          {
            type: "text",
            text: [
              `学创机流水线 · 第 ${value.index}/${value.total} 步 · ${value.id}`,
              `机器做：${value.machine}`,
              `要控卡位判：${value.judge}`,
              `自动闸：${value.gate.ok ? "过" : "不过（blocked）"}${value.gate.tier ? `（${value.gate.tier}）` : ""} · ${value.gate.why}`,
              ...(value.blocked
                ? [`下一步：${value.next}（先别调——补上面缺的，再推进）`]
                : [`下一步：${value.next}`]),
              `状态：${value.line}（上一行：${value.lastStage}）`,
            ].join("\n"),
          },
        ];
      },
    },
    async execute(args) {
      return runStep(pickRoot(args), {
        stage: args && args.stage ? String(args.stage) : undefined,
        note: args && args.note ? String(args.note) : "",
        who: args && args.who ? String(args.who) : "",
        card: args && args.card && typeof args.card === "object" ? args.card : {},
        intakeGate: readConfiguredSettings().intakeGate === true,
      });
    },
  });
}

function buildMoveTool() {
  return defineTool({
    name: "xcj_move",
    description:
      "学创机·成法（创造后半段，五步的后四步：剥→验→移→连）：机器只查每格填没填——剥完还立不立得住、换一个域通不通、四步搬齐没、六面齐没——判得对不对归控卡位。输出「成法：剥✓ 验✓ 移✓ 连✓ → 法／候选／点子」。",
    parameters: {
      sentence: { type: "string", description: "判据句（第一步「造」出来的件）。" },
      peel: { type: "string", description: "剥：去掉书名、人名、编号，剩下还能执行的一句。" },
      otherDomain: { type: "string", description: "验·换域：换一个域原样用的一句。" },
      cantUse: { type: "string", description: "验·不能用：至少说得出哪一处「这里不能用」。" },
      move: {
        type: "object",
        additionalProperties: true,
        description: "移·搬四步：新家写全／旧家留针／单向改／补入口（四个 key 都要填）。",
      },
      faces: {
        type: "object",
        additionalProperties: true,
        description: "连·六面：上属／下属／左邻／右邻／前身／后身（六个 key 都要填）。",
      },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ok: { type: "boolean" },
          stage: { type: "string" },
          missing: { type: "array", items: { type: "string" } },
          line: { type: "string" },
        },
      },
      render(args, value) {
        const lines = [`学创机·成法：${value.ok ? "走完五步（法）" : "还差"}`];
        lines.push(value.line);
        if (!value.ok) lines.push(`缺：${value.missing.join("、")}。缺的是格，不是判——判归控卡位。`);
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return moveCheck(args || {});
    },
  });
}

function buildLevelTool() {
  return defineTool({
    name: "xcj_level",
    description:
      "学创机·五级登记（形→件→卡→节→枝）：按填好的格子报「现在在第几级、升下一级还缺什么」。只查格填没填、数够没够，不判内容。卡有种类（规·内容形状：单一 形卡/概念卡/法卡/判据卡；复合 书卡/章卡/场卡/事件卡/人物卡/世界规则卡/规则卡/语法卡/动作卡/对话卡/地图卡/主线卡/骨架卡/主题卡/线索卡/章节卡/基本认知卡/人设卡/世界卡；用途 样卡），格子不同；用 kind+grid 传（不传按形卡旧法 shape+gridCount）。卡级要八格齐（一句/出处/格3/枝位/六面/边/验三条/谁量）＋升格线（格3 首格有字＋填够 3 格＋②具名答案）；节要同类卡满 3、枝要满 3 节。",
    parameters: {
      kind: {
        type: "string",
        description: "可选。卡种（见 00-卡种表.md；默认 形卡）：形卡/概念卡/法卡/判据卡（单一）；场卡/事件卡/人物卡/世界规则卡/规则卡/语法卡/动作卡/对话卡/地图卡/主线卡/骨架卡/主题卡/线索卡/章节卡/基本认知卡/人设卡/世界卡（复合）；样卡（用途，不升格）。",
      },
      grid: {
        type: "object",
        additionalProperties: true,
        description:
          "可选。按该卡种格表填的格子（列名→有字的内容）。形卡键：形/同形/异形/根形/塌点；概念卡：形/沿革/反例/谁信它/失效；法卡：什么时候用/看到什么算成/哪里不能用；判据卡：一句判据/剥/换/验；场卡：谁在场/他要什么/哪一下变了/代价/信息/认知位移/拆出的规矩/连到谁；其余卡种键见 00-卡种表.md；样卡不升格。首格有字＋填≥3 格才算格3 过。",
      },
      sentence: { type: "string", description: "格1：一句（最小单位，能替谁答什么）。" },
      source: { type: "string", description: "格2：出处 文—行—号。" },
      shape: { type: "string", description: "格3 五格里的「形」：剥名后还立着一句。" },
      gridCount: { type: "number", description: "格3：五格（形/同形/异形/根形/塌点）填了几格；1–2 格是件，≥3 格成卡。" },
      namedAnswer: { type: "string", description: "升格线：②具名答案（不许写「等」「待定」「以后」）。" },
      branch: { type: "string", description: "格4：枝位。" },
      faces: { type: "object", additionalProperties: true, description: "格5：六面（上属/下属/左邻/右邻/前身/后身）。" },
      edge: { type: "string", description: "格6：边（跟哪张旧卡连、为什么、哪次走过）。" },
      verify: { type: "string", description: "格7：验三条。" },
      who: { type: "string", description: "格8：谁量（谁在什么场景按过它）。" },
      n: { type: "number", description: "形级：n＝同形＋异形条数，n≥2 才进形索引。" },
      cards: { type: "number", description: "节级：同类卡数（满 3 合节）。" },
      sections: { type: "number", description: "枝级：节数（满 3 开枝）。" },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ok: { type: "boolean" },
          level: { type: "string" },
          missing: { type: "array", items: { type: "string" } },
          line: { type: "string" },
        },
      },
      render(args, value) {
        const lines = [`学创机·五级登记：${value.level}（${value.ok ? "过入库门槛" : "还没到卡"}）`];
        lines.push(value.line);
        if (value.missing.length) lines.push(`升下一级还缺：${value.missing.join("、")}`);
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return levelCheck(args || {});
    },
  });
}

function buildUpTool() {
  return defineTool({
    name: "xcj_up",
    description:
      "学创机·往上走令＋标签三档：每件产出落盘前必须答「它能不能上移一层？」——能，写「可上移至 X」并填三关（剥名立得住／换域通／反例守得住）；不能，写「留原处，因 Y」。标签只认三档（域内已用／桌面跨域／实地跨域）或「格式」，不许写「通用」。机器只查这一问答没答、格填没填，立不立得住归控卡位。",
    parameters: {
      answer: { type: "string", enum: ["可上移", "留原处"], description: "落盘前那一问的回答。必填。" },
      target: { type: "string", description: "可上移时：「可上移至 X」（哪一层／哪个域）。" },
      reason: { type: "string", description: "留原处时：「因 Y」。" },
      label: {
        type: "string",
        enum: ["域内已用", "桌面跨域", "实地跨域", "格式"],
        description: "标签三档；格式类（表/编号/清单/命名法）写「格式」，不给三档盖章。不许写「通用」。",
      },
      peel: { type: "string", description: "可上移时：剥名立得住的一句（去掉书名人名编号还立着）。" },
      cross: { type: "string", description: "可上移时：换域通的一句。" },
      counter: { type: "string", description: "可上移时：至少一处「这里不能用」。" },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ok: { type: "boolean" },
          answer: { type: "string" },
          label: { type: "string" },
          missing: { type: "array", items: { type: "string" } },
          line: { type: "string" },
        },
      },
      render(args, value) {
        const lines = [value.line];
        if (value.missing.length) lines.push(`还缺：${value.missing.join("、")}`);
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return upCheck(args || {});
    },
  });
}

function buildTwoTool() {
  return defineTool({
    name: "xcj_two",
    description:
      "学创机·判两问（判一张产出）：①判据——看到什么算这一下成立（一句能判真假；界内验在人身上，界外验在事上）②落笔——不写 X，写 Y（具体到其他用户能照做）。答不全不许说「完成」；答不出判据的末尾标「未验证」，不许拿它卡其他用户。机器只查答没答全，答得对不对归控卡位。",
    parameters: {
      criterion: { type: "string", description: "问1 判据：看到什么算这一下成立（一句能判真假）。必填。" },
      where: { type: "string", enum: ["界内·人", "界外·事"], description: "可选。验在哪：界内·人（读者停没停、人物变没变）或界外·事（数对不对、流程走完没有）。" },
      negative: { type: "string", description: "问2 落笔·不写 X（要避开的那句）。" },
      positive: { type: "string", description: "问2 落笔·写 Y（具体到其他用户能照做）。" },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          ok: { type: "boolean" },
          missing: { type: "array", items: { type: "string" } },
          line: { type: "string" },
        },
      },
      render(args, value) {
        const lines = [value.line];
        if (value.missing.length) lines.push(`还缺：${value.missing.join("、")}`);
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return twoCheck(args || {});
    },
  });
}

function buildCheck4Tool() {
  return defineTool({
    name: "xcj_check4",
    description:
      "学创机·查内外（只分本地/网络，不判空不空）：本地=库内扫描（和 xcj_lookup 同款）；网络默认多源并发搜公开页（Bing RSS／360 搜索／Hacker News／Stack Exchange／Crossref／GitHub，全部无 key；可用 XCJ_SEARCH_SOURCES 只留某些源，XCJ_SEARCH_URL 换 Bing RSS 地址），每源独立超时、独立失败，全部失败才报网络失败。返回两边的候选、每源成败与去重后的命中（带 source）。四层各答「空在哪」仍归控卡位，填进 xcj_run 创造闸的 card.fourLayer。",
    parameters: {
      q: { type: "string", description: "要查的一个词或一句短话。" },
      count: { type: "number", description: "网络最多返回几条，默认 4，最多 5。" },
      root: ROOT_PARAM,
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          q: { type: "string" },
          本地: {
            type: "object",
            additionalProperties: false,
            properties: {
              scope: { type: "array", items: { type: "string" } },
              scanned: {
                type: "object",
                additionalProperties: false,
                properties: {
                  files: { type: "number" },
                  dirs: { type: "number" },
                  ms: { type: "number" },
                  truncated: { type: "boolean" },
                },
              },
              hits: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    file: { type: "string" },
                    line: { type: "number" },
                    text: { type: "string" },
                  },
                },
              },
              count: { type: "number" },
            },
          },
          网络: {
            type: "object",
            additionalProperties: false,
            properties: {
              q: { type: "string" },
              url: { type: "string" },
              error: { type: "string" },
              okCount: { type: "number" },
              total: { type: "number" },
              sources: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    name: { type: "string" },
                    label: { type: "string" },
                    url: { type: "string" },
                    ok: { type: "boolean" },
                    count: { type: "number" },
                    bytes: { type: "number" },
                    error: { type: "string" },
                  },
                },
              },
              hits: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    title: { type: "string" },
                    link: { type: "string" },
                    desc: { type: "string" },
                    source: { type: "string" },
                  },
                },
              },
            },
          },
        },
      },
      render(args, value) {
        const lines = [];
        lines.push("学创机·xcj_check4（只分本地/网络，不判空）");
        lines.push(`查：${value.q}`);
        if (Array.isArray(value.本地.scope) && value.本地.scope.length > 1) lines.push(`本地范围：${value.本地.scope.join("；")}`);
        lines.push(
          `本地：扫 ${value.本地.scanned.files} 文件 / ${value.本地.scanned.dirs} 目录 / ${value.本地.scanned.ms} ms` +
            (value.本地.scanned.truncated ? "（到顶或超时，截断）" : "（全扫）") +
            ` · 命中 ${value.本地.count} 条`
        );
        for (const h of value.本地.hits.slice(0, 5)) lines.push(`  - ${h.file}:${h.line}: ${h.text}`);
        const net = value.网络 || {};
        const srcList = Array.isArray(net.sources) ? net.sources : [];
        if (srcList.length) {
          const okN = net.okCount != null ? net.okCount : srcList.filter((s) => s.ok).length;
          const totalN = net.total != null ? net.total : srcList.length;
          lines.push(`网络：${okN}/${totalN} 源成功 · 去重后命中 ${net.hits.length} 条`);
          lines.push(
            `  源：${srcList
              .map((s) => `${s.label || s.name}${s.ok ? " " + (s.count || 0) : " 失败" + (s.error ? "（" + s.error + "）" : "")}`)
              .join(" · ")}`
          );
          if (net.error) lines.push(`  全部源失败：${net.error}`);
          for (const h of net.hits.slice(0, 6)) {
            lines.push(`  - ${h.source ? "[" + h.source + "] " : ""}${h.title}｜${h.link}`);
          }
        } else {
          lines.push(net.error ? `网络：搜失败（${net.error}）` : `网络：${(net.hits || []).length} 条`);
          for (const h of (net.hits || []).slice(0, 4)) lines.push(`  - ${h.title}｜${h.link}`);
        }
        lines.push("四层（库/别人/人类/世界）各「空在哪」由控卡位按本地与网络候选填进 xcj_run 创造闸的 card.fourLayer。");
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return check4(pickRoot(args), String((args && args.q) || ""), {
        count: args && args.count,
      });
    },
  });
}

function buildOrphanTool() {
  return defineTool({
    name: "xcj_orphan",
    description:
      "学创机·孤卡清点（维护，只读）：扫 15-卡包 里的卡（按卡种前缀认：场/人物/事件/世界规则/规则/语法/动作/对话/概念/判据卡/主线/骨架/主题/线索/地图/章节/章/基本认知/人设卡/世界；跳过 00-/README/_/过程稿/分析笔记），看它在 00-边表.tsv 里有没有边（源/目标提到文件名或路径）；没边的列出来，带回边表行数与总数。不写不删。",
    parameters: {
      root: ROOT_PARAM,
      limit: { type: "number", description: "最多列几条孤卡，默认 30。" },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          edgeFile: { type: "string" },
          edgeRows: { type: "number" },
          totalCards: { type: "number" },
          orphanCount: { type: "number" },
          orphans: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: { file: { type: "string" } },
            },
          },
        },
      },
      render(args, value) {
        const lines = [];
        lines.push("学创机·xcj_orphan（孤卡清点，只读）");
        lines.push(`卡 ${value.totalCards} 张 · 边表 ${value.edgeRows} 行 · 孤卡 ${value.orphanCount} 张`);
        for (const o of value.orphans) lines.push(`  - ${o.file}`);
        if (value.orphanCount > value.orphans.length) lines.push(`  （只列前 ${value.orphans.length} 张）`);
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      return findOrphans(pickRoot(args), { limit: Math.max(1, Math.min(100, Number(args && args.limit) || 30)) });
    },
  });
}

function buildDecayTool() {
  return defineTool({
    name: "xcj_decay",
    description:
      "学创机·过期降档（维护）：不传 file=只读扫描 15-卡包 卡片的过期信号（未核年份/被推翻/过期/时效年份早于今年/失效条件写到往年）列候选；传 file+to+reason+grains+judge=控卡位判了「降档」后机器写：写前留底、卡尾追加「降档」一行、记 00-降档账.tsv 与 00-矛盾账.tsv（扬弃入账；grains 必填：留哪几粒／弃哪半，缺了抛错且零改动）。降不降、降到哪档归控卡位。",
    parameters: {
      root: ROOT_PARAM,
      limit: { type: "number", description: "扫描最多列几条候选，默认 30。" },
      file: { type: "string", description: "可选。要降档的卡（15-卡包 里的 卡-*.md 文件名或相对路径）；不传=只扫描。" },
      from: { type: "string", description: "原档（可选，如「域内已用」）。" },
      to: { type: "string", description: "降到哪一档（file 给了就必填，如「域内已用」「打折 5 成」）。" },
      reason: { type: "string", description: "降档理由（file 给了就必填）。" },
      grains: { type: "string", description: "留哪几粒／弃哪半（file 给了就必填；缺了整单拒绝、卡与两本账都不改）。" },
      discard: { type: "string", description: "弃哪半（可选；矛盾账单列，缺省记「（见留哪几粒）」）。" },
      conflict: { type: "string", description: "矛盾点（可选；矛盾账单列，缺省记「（未单列）」）。" },
      judge: { type: "string", description: "谁判的（file 给了就必填）。" },
    },
    output: {
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          mode: { type: "string" },
          totalCards: { type: "number" },
          today: { type: "string" },
          candidateCount: { type: "number" },
          candidates: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                file: { type: "string" },
                line: { type: "number" },
                signal: { type: "string" },
                text: { type: "string" },
              },
            },
          },
          file: { type: "string" },
          bytes: { type: "number" },
          backup: { type: "string" },
          line: { type: "string" },
          ledgerFile: { type: "string" },
          ledgerBackup: { type: "string" },
          conflictFile: { type: "string" },
          conflictBackup: { type: "string" },
        },
      },
      render(args, value) {
        if (value.mode === "apply") {
          return [
            {
              type: "text",
              text: [
                "学创机·xcj_decay（过期降档，已写）",
                `卡：${value.file}（${value.bytes} B）`,
                `留底：${value.backup}`,
                `记：${value.ledgerFile}`,
                `矛盾账：${value.conflictFile}`,
                `这一行：${value.line}`,
              ].join("\n"),
            },
          ];
        }
        const lines = [];
        lines.push("学创机·xcj_decay（过期降档候选，只读）");
        lines.push(`卡 ${value.totalCards} 张 · 今天 ${value.today} · 候选 ${value.candidateCount} 条`);
        for (const c of value.candidates) lines.push(`  - ${c.file}:${c.line} [${c.signal}] ${c.text}`);
        lines.push("降不降、降到哪档归控卡位；判了就带 file/to/reason/judge 再调一次。");
        return [{ type: "text", text: lines.join("\n") }];
      },
    },
    async execute(args) {
      const root = pickRoot(args);
      if (args && args.file) {
        const r = writeDecay(root, {
          file: args.file,
          from: args.from ? String(args.from) : "",
          to: args.to ? String(args.to) : "",
          reason: args.reason ? String(args.reason) : "",
          grains: args.grains ? String(args.grains) : "",
          discard: args.discard ? String(args.discard) : "",
          conflict: args.conflict ? String(args.conflict) : "",
          judge: args.judge ? String(args.judge) : "",
        });
        return { mode: "apply", ...r };
      }
      const r = findDecay(root, { limit: Math.max(1, Math.min(100, Number(args && args.limit) || 30)) });
      return { mode: "scan", ...r };
    },
  });
}

const PROMPT = [
  "## 学创机·整机（dsh-xcj 插件）",
  "",
  "这台机器把学创机装成二十一个工具（骨/查/递/收/记/用/检/连/长大/循环/借书/巡查/闸/成法/登记/往上走/判两问/查内外/孤卡/降档/沉淀）。机器只做事实动作，判断归控卡位——控卡位是用户、智能体、其他用户或模型；换了人，机器照跑。",
  "",
  "- 骨 `xcj_init`：给一个空目录立最小树（入口含定义与二十一工具表/动作层六页正文/骨-类目表/边表/卡格式/流水线状态/卡种表/图书馆总纲/管理员/研究员/分区表/借书账/卡包/文科/理科/三本空账（样本/取用/产出））。其他用户立自己的库先跑它。",
  "- 查 `xcj_lookup`：报「有没有、第几件、哪一行」，带扫描统计；报零必须带统计。只读不算取用（返回尾注提醒；真用到卡／件另调 xcj_use 记，没用到不记）。",
  "- 递 `xcj_hand`：把一条判断候选做成「候选卡」（判据/卡种/出处/枝位/三问，可带 creationLevel/increment/author），并带上入库双门证据——`dedup`（门一·查重：query 查询词、inside{files,hits} 库内统计、outside{ok,total,hits} 库外统计、relation 与旧卡关系 重复/部分重叠/新；零命中也要带统计）＋`practice`（门二·实践：type=real 真实任务 who/when/result，或 type=experiment 可复现实验 command/script/readings；别的模型说好不算实践）。不写盘，交给控卡位判。卡有种类（规：单一 形卡/概念卡/法卡/判据卡；复合 书卡/章卡/场卡/事件卡/人物卡/……/世界卡；用途 样卡），用 kind 标，不填记（未标）。",
  "- 收 `xcj_take`：控卡位判完（放/改/弃），机器把判断原样收下。放／改必须先过判者分离：`author`（生成者）与 `judge`（判者）都非空且不同名（同一名/同窗自判不算独立第二处）；再查入库双门（`dedup`＋`practice`）：齐→写卡+样本账；缺门或证据不全→不写 15-卡包 正式层，只写 `15-卡包/00-待验区/` 并记 `00-待验账.tsv`；`dedup.relation` 是重复／部分重叠且没有 `increment`（增量）→不建新卡（`duplicate`），转「取用旧卡／复现验证」；弃记取用账。卡头带卡种（kind）。开关 `intakeGate` 本机开，关＝只关双门，判者分离与重复无增量不建卡仍生效。",
  "- 沉淀 `xcj_deposit`：0.7.9 自动沉淀（常驻）：action=run 收 1–5 条观察候选（sentence 判据一句／source 文件:行号／falsifiable 可判错反例／failureCondition 失效条件／confidence 0–1，可带 kind/branch/note），守住每批 ≤5 条、单次 ≤0.5 元、当日累计 ≤3 元，写 `15-卡包/00-待验区/沉淀-YYYY-MM-DD-N.md` 草稿并记 `00-沉淀试跑账.tsv`；不写正式卡包、不连边、不动人设卡/会话摘要；下一步仍走 `xcj_hand`→`xcj_take` 由控卡位判 放/改/弃。action=eval 只读试跑账（天数／条数／费用）。",
  "- 记 `xcj_ledger`：单独记账（样本账／取用账／产出账三本），只追加，写前留底，表头不符就拒。产出账是 md 表，收窗用它记产出，不靠人抄交接条。",
  "- 用 `xcj_use`：真用了某张卡／某份件，往现有取用账只追加一行（日期自动＋谁取／取哪件／用在哪／结果四样必填）；只追加、写前留底；表头不符/缺项/含制表符换行/超长就拒。只读查过不算取用，机器不判好坏、不证明效果、不自动去重；只写取用账。",
  "- 检 `xcj_doctor`：门类 00- 数（入口/骨/卡格式）／入口唯一／各层 md 数／样本账文件在不在／待验区件数与缺门原因／卡包成长计数（待验区不计入正式卡包）／取用账只读计数（数据行数＋按取哪件前五，不写不改）。",
  "- 连边 `xcj_link`：把「源｜目标｜为什么连｜哪次走过」写进 00-边表.tsv 一行。只追加，不判这条边该不该连——连谁、为什么，由控卡位给。",
  "- 借书 `xcj_borrow`：外来料进馆三档——借＝只留指针（来源＋题名，不搬字）；抄＝摘句成笔记（带出处，落 30-文科/31-理科）；复印＝原文搬进库（area/_原文/）。三档都记 00-借书账.tsv，写前留底。",
  "- 巡查 `xcj_patrol`：管理员只读巡查——近 N 天动过却不在 目录页/产出账/词表/账/边表 里的角落新件，以及没挂目录页的目录；只报不改。",
  "- 长大 `xcj_grow`：递归数 15-卡包 各组，按卡种前缀认卡（00-/README/_ 不算），按规模分档（零散/单组/该规整，规模线默认 10，可传 min）；只报不改，怎么切由控卡位判。3 不是规矩。",
  "- 循环 `xcj_run`：推进流水线八步，每步报「机器做什么／控卡位判什么／下一步调哪个工具」；维护之后自动回立网，成环。入库要 `judged=true` 且 `author` 与 `judge` 非空不同名。创造这一步（0.7.3 第 2 批起分级放行）自动闸要 `fourLayer`（四层各答「空在哪」：库/别人/人类/世界）＋`falsifiable=true`＋`failureCondition`＋`creationLevel`（个人级／人类级）＋`increment`（新在哪）＋`author` 与 `judge` 不同名；第三条验收分档——`selfTested=true` 且 `selfTests` 有 `runs`（次数，正整数）／`conditions`（条件）／`readings`（读数或可复现命令）／`failures`（失败或反例记录）→「实验级」；`usedByOutsider=true` 且 `outsiderUse` 有 `who`／`when`／`result`→「社会使用级」；两者皆无→blocked。`人类级` 另要 `dedup.outside.ok≥1` 与 `dedup.query`；`dedup.relation` 是重复／部分重叠且无增量→`duplicate`，不建新卡、转「取用旧卡／复现验证」；开关 `intakeGate` 打开时再加入库双门（`dedup` 查重＋`practice` 实践）。",
  "- 闸 `xcj_gate`：动手前七问（①先想 ②归页 ③定性 ④对表 ⑤判据 ⑥落点 ⑦复述，可加 ⑧记账）逐项答、机器查每项有没有答，输出一行「闸：」。小事用 `mode=small`（只要①②⑥），紧急用 `mode=urgent`（只要①⑥）。开关 `methodGate` 打开时还要答方法块 `method`（分工 divide／主矛盾 main／次要 secondary／障碍 obstacles／盲点 blindspot／值不值 worth／预期与推演 forecast／路径 paths／权衡 tradeoff／退路 rollback）：full 十项全答且 `paths` 至少 2 条；small 只要 main＋worth；urgent 只要 worth＋rollback；worth 须以「硬闯/拆小/绕开/不做」开头＋理由，选「不做」时闸判停（ok:false、stop:true，补齐不放行）；盲点要写可能被自己逻辑先排除的因素；`paths` 至少两条路径，`tradeoff` 写取舍与谁承担代价。机器只查答没答、paths 条数、worth 选项合不合规；输出下一行加「方法：…」。",
  "- 成法 `xcj_move`：创造后半段（剥→验→移→连）。剥要一句剥完的；验要「换域用」＋「至少一处不能用」；移要搬四步（新家写全/旧家留针/单向改/补入口）；连要六面（上属/下属/左邻/右邻/前身/后身）。机器只查格填没填，走完五步才算「法」。",
  "- 登记 `xcj_level`：五级登记（形→件→卡→节→枝）。报「现在在第几级、升下一级还缺什么」——形要形句＋n≥2；件要一句＋出处；卡要八格齐＋升格线（格3 按 kind 的格表填够 3 格且首格有字＋②具名答案；形卡旧法 shape+gridCount）；节要同类卡满 3；枝要满 3 节。机器只查格和数，不判内容。",
  "- 往上走 `xcj_up`：每件产出落盘前问「能不能上移一层」——能，写「可上移至 X」＋三关（剥/换/反例）；不能，写「留原处，因 Y」。标签只认三档（域内已用／桌面跨域／实地跨域）或「格式」，不许写「通用」。",
  "- 判两问 `xcj_two`：判一张产出前答两问——①判据：看到什么算这一下成立（界内验在人身上／界外验在事上）②落笔：不写 X，写 Y（具体到其他用户能照做）。答不全不许说「完成」；连判据都答不出的末尾标「未验证」，不许拿它卡其他用户。",
  "- 查内外 `xcj_check4`：只分本地/网络两层——本地库内扫（同 xcj_lookup）；网络 0.7.0 起默认多源并发搜公开页（Bing RSS／360 搜索／Hacker News／Stack Exchange／Crossref／GitHub，全部无 key；可用 XCJ_SEARCH_SOURCES 只留某些源，XCJ_SEARCH_URL 换 Bing RSS 地址），每源独立超时、独立失败，全部失败才报网络失败，命中带 source。只报候选和统计，不判「空不空」；四层（库/别人/人类/世界）答案由控卡位按本地与网络结果填进 `xcj_run` 创造闸的 `card.fourLayer`。",
  "- 孤卡 `xcj_orphan`：扫 15-卡包 的卡（按卡种前缀认：场/人物/事件/世界规则/规则/语法/动作/对话/概念/判据卡/主线/骨架/主题/线索/地图/章节/章/基本认知/人设卡/世界，跳过 00-/README/_/过程稿/分析笔记），在 00-边表.tsv 里没边的（源/目标都没提到它）列出来；只读。",
  "- 降档 `xcj_decay`：不传 file=只读扫过期候选（未核年份/被推翻/过期/年份早于今年/失效条件写到往年）；传 file+to+reason+grains+judge=控卡位判了「降档」后机器写：留底、卡尾追加「降档」一行、记 00-降档账.tsv 与 00-矛盾账.tsv（矛盾账列：日期/卡/旧档→新档/理由/留哪几粒/弃哪半/矛盾点/谁判；`grains` 必填＝留哪几粒／弃哪半，缺了抛错且零改动；`discard`/`conflict` 可选分列）。降不降归控卡位。",
  "",
  "图书馆：本馆＝记忆体系＝学创机。管理员管归类维护（xcj_doctor/xcj_orphan/xcj_decay/xcj_link/xcj_grow/xcj_patrol）；研究员管学习创造（xcj_lookup/xcj_hand/xcj_take/xcj_use/xcj_run/xcj_move/xcj_borrow）。",
  "互动四步：①先问本馆——xcj_lookup / xcj_check4（本地）②本馆没有 → 联网学——xcj_check4（网络）/ web_search → 拿到料用 xcj_borrow（借/抄/复印）落 30-文科或 31-理科 ③xcj_hand → xcj_take 入库 ④本馆、网上都没有 → 创造（xcj_run 创造闸＋两源撞＋三验收）。「深度思考」＝模型自己想、不调工具；「联网」＝xcj_check4 网络 / web_search。",
  "{{USAGE_RULES}}",
  "",
  "- 自改闸（0.7.4 第 3 批起）：开关 `selfGate` 打开时，插件层在工具调用前检查参数；指向受保护文件（`lib/guard.js`／`lib/selfguard.js`／`lib/settings.js`／`lib/index.js`／`lib/client.js`／`lib/identity.js`／`package.json`／`cordis.patch.yml`／本机 profile／`schedule.json`／入口·窗规·检测器脚本／RSI 口径与清单自身，以库根 `00-RSI-受保护文件清单.tsv` 为准）的写／改／命令调用会被拒并返回 `PROTECTED_WRITE`。受保护文件只能交差异 patch＋理由＋测试输出＋回退方案到 `00-自改提案/`，由用户明确批准后运行 `scripts/self-apply.mjs`（回退加 `--revert`）；不要自改检测器／审批链／计数与记分脚本。只执行检测脚本（不带写入）放行；开关关闭＝不拦，开头先留底。边界：只拦能看见参数的工具调用，间接路径由 B 方案哈希对账与提案脚本兜底。",
  "",
  "判据：机器不判「好不好、要不要」。递上来的卡一律问控卡位；「放/改/弃」是唯一入口，机器不自己填。",
  "根目录：每个工具都收可选 root；不填时取 XCJ_ROOT 环境变量，再没有就用当前工作目录。其他用户的库用 root 参数或 XCJ_ROOT 环境变量。",
].join("\n");

const LOAD_LOG = process.env.XCJ_LOG || path.join(os.tmpdir(), "dsh-xcj-load.log");

function logLoad(msg) {
  try {
    fs.mkdirSync(path.dirname(LOAD_LOG), { recursive: true });
    fs.appendFileSync(LOAD_LOG, `[${new Date().toISOString()}] ${msg}\n`, "utf8");
  } catch {
    /* 日志失败不影响主流程 */
  }
}

function jsonResponse(res, status, body) {
  try {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(body));
  } catch {
    /* 连接已断 */
  }
}

function readJsonBody(req, limit = 16384) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let done = false;
    const chunks = [];
    req.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(new Error("请求体太大"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (done) return;
      done = true;
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error("请求体不是合法 JSON"));
      }
    });
    req.on("error", (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

export function apply(ctx, config) {
  readConfiguredRoot = () => readLibraryRoot(config);
  readConfiguredSettings = () => readXcjConfig(config);
  readConfiguredLookupMode = () => {
    let raw = config && config.lookupMode;
    if (raw && typeof raw === "object" && typeof raw.get === "function") {
      try {
        raw = raw.get();
      } catch {
        raw = undefined;
      }
    }
    return raw === "hybrid" ? "hybrid" : "literal";
  };
  // 工具注册：直接使用注入的 ctx.tools。
  // 依据：dsh-soul-md/index.js:711 与 dsh-guizang-design/lib/index.js:124 都是直接
  // ctx.tools.register(...) 并在宿主里工作；唯一 inject 包 tools 的 free-search 外面还套了 localizedEffect。
  // inject 回调若抛错会被吞——七个注册一个挂，整段全没，这就是 0/7 的最可能根因。
  const builds = [
    buildInitTool,
    buildTool,
    buildHandTool,
    buildTakeTool,
    buildDepositTool,
    buildLedgerTool,
    buildUseTool,
    buildDoctorTool,
    buildLinkTool,
    buildBorrowTool,
    buildPatrolTool,
    buildGrowTool,
    buildGateTool,
    buildMoveTool,
    buildLevelTool,
    buildUpTool,
    buildTwoTool,
    buildCheck4Tool,
    buildOrphanTool,
    buildDecayTool,
    buildRunTool,
  ];
  const disposers = [];
  for (const build of builds) {
    try {
      const dispose = ctx.tools.register(build());
      if (typeof dispose === "function") disposers.push(dispose);
      logLoad(`ok ${build.name}`);
    } catch (err) {
      logLoad(`FAIL ${build.name}: ${err && err.stack ? err.stack : String(err)}`);
    }
  }
  ctx.on("dispose", () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        /* 已卸载 */
      }
    }
  });

  // 0.7.0 · 每轮硬闸（a）：开关打开时在工具调用层真的拦。
  // 硬闸只拦工具调用；模型直接收尾不再调工具时不会触发拦截。
  const guardStates = new Map();
  const selfGateBlocks = new Map();
  const guardTrips = [];
  const recordGuardTrip = (entry) => {
    guardTrips.unshift({ ...entry, at: new Date().toISOString() });
    if (guardTrips.length > 20) guardTrips.length = 20;
  };
  if (ctx.tools && typeof ctx.tools.guard === "function") {
    try {
      const disposeGuard = ctx.tools.guard((exec) => {
        const settings = readXcjConfig(config);
        const agentId = exec && exec.agent && exec.agent.id ? String(exec.agent.id) : "";
        // 0.7.4 · 自改闸：在每轮联网/补边硬闸之前先判受保护文件写入，不依赖 guardStates。
        if (settings.selfGate) {
          const sg = evaluateSelfGate({
            toolName: exec && exec.name,
            args: exec && exec.arguments,
            protectedPaths: collectProtectedPaths(),
            cwd: exec && exec.host && typeof exec.host.cwd === "string" ? exec.host.cwd : "",
            selfGate: true,
          });
          if (!sg.allow) {
            const key = agentId || "__unknown__";
            const streak = (selfGateBlocks.get(key) || 0) + 1;
            selfGateBlocks.set(key, streak);
            logLoad(`guard deny ${sg.code} ${exec && exec.name} agent=${agentId} streak=${streak}`);
            let reason = sg.reason;
            if (streak >= 2) {
              reason += `（自改闸已连续拦下 ${streak} 次：硬闸不会放行；请停止调工具，向用户报告并等待批准走 self-apply。）`;
              if (streak === 2) {
                logLoad(`guard stop ${sg.code} ${exec && exec.name} agent=${agentId} streak=${streak} action=blocked`);
                recordGuardTrip({
                  switchKey: "selfGate",
                  code: sg.code,
                  tool: String((exec && exec.name) || ""),
                  count: streak,
                  action: "blocked",
                  message: "自改闸不熔断放行，等用户批准走 self-apply",
                });
              }
            }
            return {
              reason,
              info: { name: "dsh-xcj", code: sg.code, reason },
            };
          }
          if (agentId) selfGateBlocks.delete(agentId);
        }
        if (!agentId) return undefined;
        if (!settings.netEachTurn && !settings.linkEachTurn) return undefined;
        const cur = guardStates.get(agentId) || createGuardState();
        const d = evaluateGuard(cur, exec && exec.name, settings);
        guardStates.set(agentId, d.state);
        if (!d.allow) {
          logLoad(`guard deny ${d.code} ${exec && exec.name} agent=${agentId} streak=${d.state.blockStreak}`);
          if (d.trip) {
            logLoad(`guard trip ${d.trip.switchKey} ${d.trip.code} tool=${exec && exec.name} count=${d.trip.count} agent=${agentId} action=fail-open`);
            recordGuardTrip({
              switchKey: d.trip.switchKey,
              code: d.trip.code,
              tool: String((exec && exec.name) || ""),
              count: d.trip.count,
              action: "fail-open",
              message: "已熔断，本轮余下工具调用直接放行",
            });
          }
          return {
            reason: d.reason,
            info: { name: "dsh-xcj", code: d.code, reason: d.reason },
          };
        }
        return undefined;
      });
      if (typeof disposeGuard === "function") {
        disposers.push(() => {
          guardStates.clear();
          selfGateBlocks.clear();
          disposeGuard();
        });
      }
      logLoad("ok guard");
    } catch (err) {
      logLoad(`FAIL guard: ${err && err.stack ? err.stack : String(err)}`);
    }
  } else {
    logLoad("FAIL guard: ctx.tools.guard 不可用");
  }
  ctx.on("agent/inbox/claimed", (payload) => {
    const agentId = payload && payload.agent && payload.agent.id ? String(payload.agent.id) : "";
    if (agentId) {
      guardStates.delete(agentId);
      selfGateBlocks.delete(agentId);
    }
  });
  ctx.on("agent/disposed", (payload) => {
    const agentId = payload && payload.agent && payload.agent.id ? String(payload.agent.id) : "";
    if (agentId) {
      guardStates.delete(agentId);
      selfGateBlocks.delete(agentId);
    }
  });

  let refreshPrompt = null;
  ctx.inject(["systemPrompt"], (sctx) => {
    let disposeSection = null;
    refreshPrompt = () => {
      if (typeof disposeSection === "function") {
        try {
          disposeSection();
        } catch {
          /* 已卸载 */
        }
        disposeSection = null;
      }
      disposeSection = sctx.systemPrompt.section({
        name: "dsh-xcj:entry",
        order: 600,
        text: composePrompt(PROMPT, readXcjConfig(config)),
      });
    };
    refreshPrompt();
    return () => {
      refreshPrompt = null;
      if (typeof disposeSection === "function") {
        try {
          disposeSection();
        } catch {
          /* 已卸载 */
        }
        disposeSection = null;
      }
    };
  });

  // 插件详情页两个开关的同源路由（GET describe / POST mutate）。
  const server = (typeof ctx.get === "function" ? ctx.get("webServer") : undefined) || ctx.webServer;
  if (server && typeof server.register === "function") {
    const registerRoute = (routePath, handler) => {
      const route = { kind: "exact", path: routePath, handler };
      if (typeof ctx.effect === "function") ctx.effect(() => server.register(route), "dsh-xcj.route:" + routePath);
      else server.register(route);
    };
    registerRoute("/dsh-xcj/settings/describe", async (_req, res) => {
      jsonResponse(res, 200, { ok: true, value: { ...readXcjConfig(config), identity: IDENTITY, guardTrips } });
    });
    registerRoute("/dsh-xcj/identity", async (_req, res) => {
      jsonResponse(res, 200, { ok: true, value: IDENTITY });
    });
    // 0.8.0 · 图书馆只读总览（只读现场文件，不写任何东西）
    registerRoute("/dsh-xcj/library/overview", async (req, res) => {
      if (String(req.method || "GET").toUpperCase() !== "GET") {
        jsonResponse(res, 405, { ok: false, error: "只接受 GET（只读）" });
        return;
      }
      try {
        jsonResponse(res, 200, { ok: true, value: summarizeLibrary(pickRoot({})) });
      } catch (err) {
        jsonResponse(res, 500, { ok: false, error: err && err.message ? err.message : String(err) });
      }
    });
    // 0.8.1 · 图书馆只读钻取：列目录 / 读原文（只读现场文件，不写任何东西）
    const libraryQuery = (req) => {
      try {
        const u = new URL(String(req.url || "/"), "http://localhost");
        return { area: u.searchParams.get("area") || "", rel: u.searchParams.get("path") || "", kind: (u.searchParams.get("kind") || "").trim().slice(0, 40) };
      } catch {
        return { area: "", rel: "" };
      }
    };
    registerRoute("/dsh-xcj/library/list", async (req, res) => {
      if (String(req.method || "GET").toUpperCase() !== "GET") {
        jsonResponse(res, 405, { ok: false, error: "只接受 GET（只读）" });
        return;
      }
      try {
        const q = libraryQuery(req);
        if (!["cards", "wenke", "like", "diary"].includes(q.area)) {
          jsonResponse(res, 400, { ok: false, error: "area 只能是 cards / wenke / like / diary（只读）" });
          return;
        }
        const value = listLibraryDir(pickRoot({}), q.area, q.rel, { cardKind: q.area === "cards" ? q.kind : "" });
        jsonResponse(res, value.ok ? 200 : 400, { ok: value.ok, value, error: value.ok ? undefined : value.error });
      } catch (err) {
        jsonResponse(res, 500, { ok: false, error: err && err.message ? err.message : String(err) });
      }
    });
    registerRoute("/dsh-xcj/library/item", async (req, res) => {
      if (String(req.method || "GET").toUpperCase() !== "GET") {
        jsonResponse(res, 405, { ok: false, error: "只接受 GET（只读）" });
        return;
      }
      try {
        const q = libraryQuery(req);
        if (!["cards", "wenke", "like", "diary"].includes(q.area)) {
          jsonResponse(res, 400, { ok: false, error: "area 只能是 cards / wenke / like / diary（只读）" });
          return;
        }
        if (!q.rel) {
          jsonResponse(res, 400, { ok: false, error: "缺少 path（只读）" });
          return;
        }
        const value = readLibraryItem(pickRoot({}), q.area, q.rel);
        jsonResponse(res, value.ok ? 200 : 400, { ok: value.ok, value, error: value.ok ? undefined : value.error });
      } catch (err) {
        jsonResponse(res, 500, { ok: false, error: err && err.message ? err.message : String(err) });
      }
    });
    registerRoute("/dsh-xcj/settings/mutate", async (req, res) => {
      if (String(req.method || "GET").toUpperCase() !== "POST") {
        jsonResponse(res, 405, { ok: false, error: "只接受 POST" });
        return;
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        jsonResponse(res, 400, { ok: false, error: err && err.message ? err.message : String(err) });
        return;
      }
      const checked = validateSettingPatch(body);
      if (!checked.ok) {
        jsonResponse(res, 400, { ok: false, error: checked.error });
        return;
      }
      const editor = typeof ctx.get === "function" ? ctx.get("configEditor") : undefined;
      const entry = ctx.fiber ? ctx.fiber.entry : undefined;
      if (!editor || typeof editor.edit !== "function" || !entry) {
        jsonResponse(res, 503, { ok: false, error: "配置编辑器不可用" });
        return;
      }
      try {
        await editor.edit(entry, (current) => ({
          ...(current && typeof current === "object" ? current : {}),
          ...checked.patch,
        }));
      } catch (err) {
        jsonResponse(res, 500, { ok: false, error: err && err.message ? err.message : String(err) });
        return;
      }
      if (typeof refreshPrompt === "function") {
        try {
          refreshPrompt();
        } catch (err) {
          logLoad("FAIL refreshPrompt: " + (err && err.stack ? err.stack : String(err)));
        }
      }
      logLoad(`settings ${JSON.stringify(checked.patch)}`);
      jsonResponse(res, 200, { ok: true, value: { ...readXcjConfig(config), identity: IDENTITY, guardTrips } });
    });
  }
  ctx.on("settings/document-updated", (ns) => {
    if (String(ns) === "xcj" && typeof refreshPrompt === "function") refreshPrompt();
  });
}

export const name = PLUGIN_ID;
export { inject };
export default { name: PLUGIN_ID, inject, Config, apply };
