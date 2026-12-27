// dsh-xcj · 往上走没有令 + 标签三档
// 正本：00-入口-学习与创造机.md:88（每件产出落盘前问：它能不能上移一层？能，写一行「可上移至 X」；不能，写「留原处，因 Y」）
//       00-上移-第一次跨域-20261208.md:42（标签三档：域内已用／桌面跨域／实地跨域）
//       升层看结构：剥名立得住、换域三例、反例守得住；
//         实做是加分不是门槛；不许用「通用」两字混过去；格式不判三档，写「格式」）
// 机器只查「这一问答没答、三关填没填、标签是不是那三档」——立不立得住归控卡位。

export const LABELS = ["域内已用", "桌面跨域", "实地跨域", "格式"];
const ANSWERS = ["可上移", "留原处"];

function has(v) {
  return v !== undefined && v !== null && String(v).trim().length > 0;
}

export function upCheck(input = {}) {
  const answer = String(input.answer || "").trim();
  const target = has(input.target);
  const reason = has(input.reason);
  const label = String(input.label || "").trim();
  const peel = has(input.peel);
  const cross = has(input.cross);
  const counter = has(input.counter);

  const missing = [];
  if (!ANSWERS.includes(answer)) {
    missing.push("回答（可上移／留原处）");
  }
  if (answer === "可上移") {
    if (!target) missing.push("可上移至 X");
    if (!peel) missing.push("剥：剥名还立得住");
    if (!cross) missing.push("换：换域通");
    if (!counter) missing.push("反例：说得出至少一处「不能用」");
    if (!LABELS.includes(label)) missing.push("标签三档（域内已用／桌面跨域／实地跨域；格式类写「格式」，不许写「通用」）");
  }
  if (answer === "留原处") {
    if (!reason) missing.push("留原处，因 Y");
  }
  if (label && !LABELS.includes(label)) missing.push("标签：不许写「通用」或别的名，只认三档＋格式");

  const ok = ANSWERS.includes(answer) && missing.length === 0;
  const line =
    answer === "可上移"
      ? `往上走：可上移至 ${input.target} · 标签 ${label} · 剥${peel ? "✓" : "✗"} 换${cross ? "✓" : "✗"} 反例${counter ? "✓" : "✗"}`
      : answer === "留原处"
        ? `往上走：留原处，因 ${input.reason}`
        : "往上走：（还没答这一问）";

  return { ok, answer, label: label || "", missing, line };
}
