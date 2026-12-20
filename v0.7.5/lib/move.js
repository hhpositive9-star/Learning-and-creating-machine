// dsh-xcj · 成法（创造后半段）—— 剥 → 验 → 移 → 连
// 正本：00-动作层\04-创造.md:25-35（五步：造→剥→验→移→连）
//       15-卡包\00-可搬\00-判通用-剥换验三关.md:21-68（剥、换、反例、验年份）
// 机器只查格子填没填——立不立得住、换不换得通、六面全不全，归控卡位。
// 档位照 04-创造 的判据：停在第一步是点子，停在第三步是候选，走完五步才是法。

export const FACES = ["上属", "下属", "左邻", "右邻", "前身", "后身"];
export const MOVE4 = ["新家写全", "旧家留针", "单向改", "补入口"];

function has(v) {
  return v !== undefined && v !== null && String(v).trim().length > 0;
}

function obj(v) {
  return v && typeof v === "object" ? v : {};
}

export function moveCheck(input = {}) {
  const missing = [];
  if (!has(input.sentence)) missing.push("造·判据句");

  const peelDone = has(input.peel);
  if (!peelDone) missing.push("剥·剥完的一句（去掉书名/人名/编号）");

  const verifyDone = has(input.otherDomain) && has(input.cantUse);
  if (!has(input.otherDomain)) missing.push("验·换一个域原样用");
  if (!has(input.cantUse)) missing.push("验·至少一处「这里不能用」");

  const move = obj(input.move);
  let moveDone = true;
  for (const k of MOVE4) {
    if (!has(move[k])) moveDone = false;
    if (!has(move[k])) missing.push(`移·${k}`);
  }

  const faces = obj(input.faces);
  let facesDone = true;
  for (const k of FACES) {
    if (!has(faces[k])) facesDone = false;
    if (!has(faces[k])) missing.push(`连·${k}`);
  }

  let stage = "未造";
  if (has(input.sentence)) stage = "点子";
  if (peelDone && verifyDone) stage = "候选";
  if (peelDone && verifyDone && moveDone && facesDone) stage = "法";

  const mark = (ok) => (ok ? "✓" : "✗");
  const line = `成法：剥${mark(peelDone)} 验${mark(verifyDone)} 移${mark(moveDone)} 连${mark(facesDone)} → ${stage}`;

  return {
    ok: stage === "法",
    stage,
    missing,
    line,
  };
}
