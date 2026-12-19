// dsh-xcj · 五级登记（形→件→卡→节→枝）
// 正本：00-入口-学习与创造机.md:53-66（五级登记）
//       15-卡包\00-入库单-七格-20261209.md:13-27（八格）、:52-63（升格线）
//       15-卡包\00-可搬\00-形索引.md:13-34（形五格、n≥2 才进索引）
// 机器只查「格填没填、数够没够」——内容好不好归控卡位。

import { KIND_GRIDS, normalizeKind, kindGroup } from "./kinds.js";

export const FACES = ["上属", "下属", "左邻", "右邻", "前身", "后身"];
const BAD_ANSWER = /^(等|待定|以后|待定中|TBD|undecided)$/i;

function has(v) {
  return v !== undefined && v !== null && String(v).trim().length > 0;
}

function obj(v) {
  return v && typeof v === "object" ? v : {};
}

export function levelCheck(input = {}) {
  const kind = normalizeKind(input.kind);
  const gridDef = KIND_GRIDS[kind] || null;
  const sentence = has(input.sentence);
  const source = has(input.source);
  const shape = has(input.shape);
  const gridCount = Number.isFinite(Number(input.gridCount)) ? Number(input.gridCount) : 0;
  const grid = obj(input.grid);
  let gridOk;
  let gridMissingLabel;
  if (Object.keys(grid).length > 0 || kind !== "形卡") {
    const filled = Array.isArray(gridDef) ? gridDef.filter((k) => has(grid[k])) : [];
    gridOk = kind !== "样卡" && Array.isArray(gridDef) && filled.length >= 3 && has(grid[gridDef[0]]);
    gridMissingLabel = !Array.isArray(gridDef)
      ? `格3 卡种「${kind}」格表未立（先在 00-卡种表 补格）`
      : kind === "形卡"
        ? "格3 五格（形有字＋填够 3 格）"
        : `格3 格表（${kind}：${gridDef.join("/")}；首格有字＋填够 3 格）`;
  } else {
    gridOk = shape && gridCount >= 3;
    gridMissingLabel = "格3 五格（形有字＋填够 3 格）";
  }
  const namedAnswer = has(input.namedAnswer) && !BAD_ANSWER.test(String(input.namedAnswer).trim());
  const faces = obj(input.faces);
  const facesMissing = FACES.filter((k) => !has(faces[k]));
  const branch = has(input.branch);
  const edge = has(input.edge);
  const verify = has(input.verify);
  const who = has(input.who);
  const n = Number(input.n) || 0;
  const cards = Number(input.cards) || 0;
  const sections = Number(input.sections) || 0;

  const eightMissing = [];
  if (!sentence) eightMissing.push("格1 一句");
  if (!source) eightMissing.push("格2 出处");
  if (!gridOk) eightMissing.push(gridMissingLabel);
  if (!namedAnswer) eightMissing.push("升格线·②具名答案（不许写等/待定/以后）");
  if (!branch) eightMissing.push("格4 枝位");
  if (facesMissing.length) eightMissing.push(`格5 六面（缺：${facesMissing.join("/")}）`);
  if (!edge) eightMissing.push("格6 边");
  if (!verify) eightMissing.push("格7 验三条");
  if (!who) eightMissing.push("格8 谁量");

  let level = "未级";
  if (shape && n >= 2) level = "形";
  if (sentence && source) level = "件";
  if (eightMissing.length === 0) level = "卡";
  if (level === "卡" && cards >= 3) level = "节";
  if (level === "节" && sections >= 3) level = "枝";

  const missing = [];
  if (level === "未级") {
    if (!shape) missing.push("形·形句");
    if (n < 2) missing.push(`形·n≥2（现 ${n}：同形＋异形条数）`);
  }
  if (level === "形") {
    if (!sentence) missing.push("件·一句");
    if (!source) missing.push("件·出处");
  }
  if (level === "件") missing.push(...eightMissing);
  if (level === "卡") missing.push(`节·同类卡满 3（现 ${cards} 张）`);
  if (level === "节") missing.push(`枝·满 3 节（现 ${sections} 节）`);

  const mark = (ok) => (ok ? "✓" : "✗");
  const line =
    `五级（${kind}·${kindGroup(kind)}）：${level} · ` +
    `形${mark(shape && n >= 2)} 件${mark(sentence && source)} 卡${mark(eightMissing.length === 0)} 节${mark(cards >= 3)} 枝${mark(sections >= 3)}`;

  return { ok: level === "卡" || level === "节" || level === "枝", level, missing, line };
}
