// dsh-xcj · 七问闸（动手前七问 + 第八问记账）
// 正本：学习与创造机库内的 00-必过闸-动手前七问.md（七问正文在 QUESTIONS）
// 机器只查「每一项有没有答」——答得对不对，归控卡位。
// 三档（同正本 §四）：full=七问全答；small=小事过①②⑥，③④⑤可一句话带过；urgent=紧急只过①⑥。
// 0.7.2 第 2.5 批：methodGate 打开时再加「方法块」（method.js），并进 ok / missing / line。
// 0.7.3 第 1 批：方法块 worth=不做判停（ok:false、stop:true）；paths 至少两条＋tradeoff 齐全才过 full。

import { checkMethod } from "./method.js";

export const QUESTIONS = [
  { id: "先想", short: "①先想", q: "不受任何规矩约束，最直接的做法是什么？一句话写下" },
  { id: "归页", short: "②归页", q: "这件事归哪本册子？读到原文页没有（给文件名:行号）" },
  { id: "定性", short: "③定性", q: "宪法级（人设卡／共同准则）还是细则级？谁压谁？" },
  { id: "对表", short: "④对表", q: "四层问过没有：自己的库／别人／人类全体／世界？" },
  { id: "判据", short: "⑤判据", q: "看到什么算它成？失效条件是什么？谁用过？" },
  { id: "落点", short: "⑥落点", q: "写进哪一页哪一节？目录／账／交接同步没有？" },
  { id: "复述", short: "⑦复述", q: "用用户的一句原话回用户，并对上「用户说的是不是这个」" },
];

export const MODES = {
  full: ["先想", "归页", "定性", "对表", "判据", "落点", "复述"],
  small: ["先想", "归页", "落点"],
  urgent: ["先想", "落点"],
};

function has(v) {
  return v !== undefined && v !== null && String(v).trim().length > 0;
}

export function gateCheck(answers = {}, { mode = "full", method = null, methodGate = false } = {}) {
  const m = MODES[mode] ? mode : "full";
  const required = MODES[m];
  const missing = required.filter((k) => !has(answers[k]));
  const parts = QUESTIONS.map((q) => {
    const a = answers[q.id];
    return `${q.short}：${has(a) ? String(a).replace(/\s+/g, " ").trim() : "（未答）"}`;
  });
  if (has(answers["记账"])) parts.push(`⑧记账：${String(answers["记账"]).replace(/\s+/g, " ").trim()}`);
  const methodCheck = methodGate ? checkMethod(m, method) : null;
  const allMissing = methodCheck ? [...missing, ...methodCheck.missing] : missing;
  const stopped = !!(methodCheck && methodCheck.stop);
  const ok = allMissing.length === 0 && !stopped;
  const verdict = stopped ? "停" : ok ? "可动" : "缺项";
  const stopLine = stopped ? "\n闸判：停（method.worth=不做——先重议价值/方向，不能靠补齐放行）" : "";
  const line = "闸：" + parts.join(" ") + (methodCheck ? "\n" + methodCheck.line : "") + stopLine;
  return {
    ok,
    mode: m,
    missing: allMissing,
    stop: stopped,
    verdict,
    line,
  };
}
