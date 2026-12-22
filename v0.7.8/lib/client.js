// dsh-xcj 0.7.4 · 插件详情页的五个开关 + 作者身份验证（Client UI）
// 用户：想出的昵称全存在 · 哔哩哔哩 UID 2111268152 · https://space.bilibili.com/2111268152
// 身份戳：XCJ-AUTHOR-2026-12-17 · 水印：© 2026 想出的昵称全存在 · B站 UID 2111268152
// 只调用宿主同源路由 /dsh-xcj/settings/describe 与 /dsh-xcj/settings/mutate；
// 0.7.0 起开关同时控制注入提示词与插件层硬闸（拦工具调用）。
window.__ModuleLoader__.load({
  id: "dsh-xcj",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const API = "dsh-xcj/settings";
    const AUTHOR_NAME = "想出的昵称全存在";
    const AUTHOR_UID = "2111268152";
    const AUTHOR_URL = "https://space.bilibili.com/2111268152";
    const FALLBACK_IDENTITY = {
      plugin: "dsh-xcj",
      version: "",
      author: { platform: "哔哩哔哩", name: AUTHOR_NAME, uid: AUTHOR_UID, url: AUTHOR_URL },
      stamp: "XCJ-AUTHOR-2026-12-17 · " + AUTHOR_NAME + " · 哔哩哔哩 UID " + AUTHOR_UID,
      watermark: "© 2026 " + AUTHOR_NAME + " · B站 UID " + AUTHOR_UID + " · dsh-xcj",
      hash: null,
      tools: [],
    };

    function url(name) {
      return new URL(API + "/" + name, document.baseURI).toString();
    }

    async function callJson(name, init) {
      const res = await fetch(url(name), init);
      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (!res.ok || !data || data.ok !== true) {
        const msg = data && data.error ? data.error : "HTTP " + res.status;
        throw new Error(msg);
      }
      return data.value || {};
    }

    const ROWS = [
      {
        key: "netEachTurn",
        title: "每轮先联网",
        desc: "每个有工具调用的轮，第一下工具必须先联网（xcj_check4 网络 / web_search 等）；没先联网时其它工具调用会被插件拦下。纯聊天轮不记。",
      },
      {
        key: "linkEachTurn",
        title: "同轮补边",
        desc: "这一轮用了 xcj_* 工具（xcj_link 自身不算）后，下一个非 xcj_link 工具调用会被拦下，必须先用 xcj_link 补一条边才能继续。",
      },
      {
        key: "intakeGate",
        title: "入库双门",
        desc: "xcj_take 判「放／改」与 xcj_run 的创造闸先查两门：门一·查重（查询词、库内外统计、与旧卡关系）＋门二·实践（真实任务谁/哪次/结果 或 可复现实验 命令/脚本/读数）；缺门或证据不全只写 15-卡包/00-待验区/，不进 15-卡包正式层。关＝不拦。",
      },
      {
        key: "methodGate",
        title: "方法闸",
        desc: "xcj_gate 过闸时先答方法块：人机分工／主矛盾／次要矛盾／障碍／盲点／值不值／预期／退路；full 八项，small 只要主矛盾＋值不值，urgent 只要值不值＋退路；值不值须以硬闯/拆小/绕开/不做开头并写理由。机器只查答没答、选项合不合规，不判对不对；关＝旧行为。",
      },
      {
        key: "selfGate",
        title: "自改闸",
        desc: "工具调用前拦指向受保护文件（硬闸代码、设置面板、身份文件、package.json、profile、定时窗清单、检测器等）的写／改／命令参数，返回 PROTECTED_WRITE；受保护文件只能交 00-自改提案/ 的 patch＋理由＋测试输出＋回退方案，由用户明确批准后跑 scripts/self-apply.mjs 应用。边界：只拦看得见参数的工具调用；关＝不拦。",
      },
    ];

    function Switch(props) {
      const track = {
        position: "relative",
        flex: "0 0 auto",
        width: "42px",
        height: "24px",
        borderRadius: "999px",
        border: "none",
        padding: "2px",
        cursor: props.disabled ? "default" : "pointer",
        background: props.checked
          ? "var(--dsw-alias-brand-primary, #3b82f6)"
          : "var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.35))",
        transition: "background 150ms ease",
        opacity: props.disabled ? 0.55 : 1,
      };
      const knob = {
        display: "block",
        width: "20px",
        height: "20px",
        borderRadius: "50%",
        background: "#fff",
        boxShadow: "0 1px 3px rgba(0, 0, 0, 0.25)",
        transform: props.checked ? "translateX(18px)" : "translateX(0)",
        transition: "transform 150ms ease",
      };
      return h(
        "button",
        {
          type: "button",
          role: "switch",
          "aria-checked": props.checked,
          "aria-label": props.label,
          title: props.label,
          disabled: props.disabled,
          onClick: props.onToggle,
          style: track,
        },
        h("span", { style: knob })
      );
    }

    function IdentityCard(props) {
      const id = props && props.identity && props.identity.author ? props.identity : FALLBACK_IDENTITY;
      const a = id.author || FALLBACK_IDENTITY.author;
      const hashText = id.hash && id.hash.value ? id.hash.value : "等待服务端下发…";
      const card = {
        marginTop: "12px",
        paddingTop: "10px",
        borderTop: "1px dashed var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.3))",
      };
      const wmBox = {
        position: "relative",
        marginTop: "8px",
        padding: "8px 10px",
        border: "1px dashed rgba(37, 99, 235, 0.35)",
        borderRadius: "8px",
        overflow: "hidden",
        background: "rgba(37, 99, 235, 0.04)",
      };
      const wmLayer = {
        position: "absolute",
        top: "-14px",
        left: "-30px",
        right: "-30px",
        transform: "rotate(-8deg)",
        pointerEvents: "none",
        opacity: 0.09,
        fontSize: "11px",
        lineHeight: "18px",
        whiteSpace: "nowrap",
        fontWeight: 700,
        color: "#2563eb",
      };
      const watermarkText = (id.watermark || FALLBACK_IDENTITY.watermark) + "　";
      const mono = {
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
        wordBreak: "break-all",
      };
      return h(
        "div",
        { style: card, "data-xcj-identity": "1" },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", marginBottom: "6px" } },
          h("strong", null, "作者身份验证"),
          h(
            "span",
            { style: { fontSize: "12px", opacity: 0.7 } },
            "身份戳：" + (id.stamp || FALLBACK_IDENTITY.stamp)
          )
        ),
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "4px 16px", fontSize: "12px" } },
          h(
            "span",
            null,
            "B站名：",
            h(
              "a",
              {
                href: a.url || AUTHOR_URL,
                target: "_blank",
                rel: "noreferrer noopener",
                style: { color: "inherit", fontWeight: 600, textDecoration: "underline" },
                title: "哔哩哔哩主页",
              },
              a.name || AUTHOR_NAME
            )
          ),
          h("span", { style: mono }, "数字码（UID）：" + (a.uid || AUTHOR_UID)),
          h(
            "span",
            { style: { opacity: 0.75 } },
            "平台：" + (a.platform || "哔哩哔哩") + " · 主页：" + (a.url || AUTHOR_URL)
          )
        ),
        h(
          "div",
          { style: wmBox },
          h(
            "div",
            { style: wmLayer, "aria-hidden": "true" },
            ...Array.from({ length: 5 }, (_, i) =>
              h("div", { key: i }, watermarkText.repeat(5))
            )
          ),
          h(
            "div",
            { style: { position: "relative", fontSize: "12px" } },
            h("span", { style: { opacity: 0.65 } }, "水印："),
            h("span", { style: mono }, id.watermark || FALLBACK_IDENTITY.watermark)
          ),
          h(
            "div",
            { style: { position: "relative", marginTop: "4px", fontSize: "11px" } },
            h("span", { style: { opacity: 0.65 } }, "SHA-256："),
            h("code", { style: { ...mono, fontSize: "11px" }, title: "身份记录 SHA-256（字段→canonical JSON→哈希）" }, hashText)
          )
        ),
        h(
          "details",
          { style: { marginTop: "6px", fontSize: "11px" }, "data-xcj-tools": "1" },
          h(
            "summary",
            { style: { cursor: "pointer", opacity: 0.8 } },
            "工具哈希（" + ((id.tools && id.tools.length) || 0) + " 个 · 实现模块文件 SHA-256）"
          ),
          h(
            "div",
            { style: { marginTop: "4px", display: "grid", gap: "3px" } },
            ...(id.tools || []).map((t) =>
              h(
                "div",
                { key: t.name, style: { display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "baseline" } },
                h("code", { style: { ...mono, fontWeight: 600 } }, t.name),
                h("span", { style: { opacity: 0.65 } }, t.module),
                h("code", { style: { ...mono, fontSize: "10px" } }, t.sha256)
              )
            )
          )
        ),
        h(
          "div",
          { style: { marginTop: "6px", fontSize: "11px", opacity: 0.65 } },
          "学创机（XCJ）· Learning and Creating machine v" +
            (id.version || "—") +
            " · B站 · " +
            (a.name || AUTHOR_NAME) +
            " · UID " +
            (a.uid || AUTHOR_UID) +
            "。哈希逐字段重算可得，见 README「作者身份与校验」。"
        )
      );
    }

    function Panel() {
      const [state, setState] = React.useState({
        loading: true,
        values: { netEachTurn: false, linkEachTurn: false, intakeGate: false, methodGate: false, selfGate: false },
        identity: null,
        guardTrips: [],
        saving: "",
        error: "",
        saved: "",
      });

      React.useEffect(() => {
        let alive = true;
        callJson("describe")
          .then((value) => {
            if (!alive) return;
            setState((s) => ({
              ...s,
              loading: false,
              values: {
                netEachTurn: value.netEachTurn === true,
                linkEachTurn: value.linkEachTurn === true,
                intakeGate: value.intakeGate === true,
                methodGate: value.methodGate === true,
                selfGate: value.selfGate === true,
              },
              identity: value.identity || null,
              guardTrips: Array.isArray(value.guardTrips) ? value.guardTrips : [],
            }));
          })
          .catch((err) => {
            if (!alive) return;
            setState((s) => ({
              ...s,
              loading: false,
              error: "读取失败：" + String((err && err.message) || err),
            }));
          });
        return () => {
          alive = false;
        };
      }, []);

      const toggle = (key) => async () => {
        if (state.loading || state.saving) return;
        const next = !state.values[key];
        setState((s) => ({
          ...s,
          values: { ...s.values, [key]: next },
          saving: key,
          error: "",
          saved: "",
        }));
        try {
          const value = await callJson("mutate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ [key]: next }),
          });
          setState((s) => ({
            ...s,
            saving: "",
            saved: key,
            values: {
              netEachTurn: value.netEachTurn === true,
              linkEachTurn: value.linkEachTurn === true,
              intakeGate: value.intakeGate === true,
              methodGate: value.methodGate === true,
              selfGate: value.selfGate === true,
            },
            identity: value.identity || s.identity,
            guardTrips: Array.isArray(value.guardTrips) ? value.guardTrips : s.guardTrips,
          }));
        } catch (err) {
          setState((s) => ({
            ...s,
            saving: "",
            values: { ...s.values, [key]: !next },
            error: "保存失败：" + String((err && err.message) || err),
          }));
        }
      };

      const box = {
        margin: "10px 0 4px",
        padding: "14px 16px",
        border: "1px solid var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.22))",
        borderRadius: "12px",
        background: "var(--dsw-alias-bg-layer-1, transparent)",
        color: "inherit",
        fontSize: "13px",
        lineHeight: 1.5,
      };
      const head = {
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: "12px",
        marginBottom: "4px",
      };
      const row = {
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "16px",
        padding: "10px 0",
        borderTop: "1px solid var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.16))",
      };
      const foot = {
        marginTop: "6px",
        fontSize: "12px",
        opacity: 0.68,
      };
      const tripBox = {
        marginTop: "8px",
        padding: "8px 10px",
        border: "1px solid var(--dsw-alias-state-warning, rgba(217, 119, 6, 0.35))",
        borderRadius: "8px",
        background: "rgba(217, 119, 6, 0.06)",
        fontSize: "12px",
      };
      const SWITCH_LABEL = { netEachTurn: "每轮先联网", linkEachTurn: "同轮补边", selfGate: "自改闸" };

      return h(
        "div",
        { style: box },
        h(
          "div",
          { style: head },
          h("strong", null, "学创机 · 规则开关"),
          h("span", { style: { fontSize: "12px", opacity: 0.6 } }, state.loading ? "读取中…" : state.saving ? "保存中…" : "当前 profile 生效")
        ),
        ...ROWS.map((r) =>
          h(
            "div",
            { key: r.key, style: row },
            h(
              "div",
              { style: { flex: "1 1 auto" } },
              h("div", { style: { fontWeight: 600 } }, r.title),
              h("div", { style: { fontSize: "12px", opacity: 0.72 } }, r.desc)
            ),
            h(Switch, {
              checked: state.values[r.key] === true,
              disabled: state.loading || Boolean(state.saving),
              label: r.title,
              onToggle: toggle(r.key),
            })
          )
        ),
        state.error
          ? h("div", { style: { marginTop: "6px", fontSize: "12px", color: "var(--dsw-alias-state-error, #d9534f)" } }, state.error)
          : null,
        state.saved
          ? h("div", { style: { marginTop: "6px", fontSize: "12px", opacity: 0.72 } }, "已保存，下一次工具调用起生效")
          : null,
        state.guardTrips && state.guardTrips.length
          ? h(
              "div",
              { style: tripBox },
              h("div", { style: { fontWeight: 600, marginBottom: "4px" } }, "最近硬闸熔断（只在本进程内存记最近 20 条）"),
              ...state.guardTrips.slice(0, 3).map((t, i) =>
                h(
                  "div",
                  { key: i, style: { marginTop: "2px" } },
                  `${SWITCH_LABEL[t.switchKey] || t.switchKey || "硬闸"} · 第 ${t.count || 0} 次拦截 · ` +
                    (t.action === "fail-open" ? "已熔断，本轮余下调用放行" : "未放行，等用户批准走 self-apply") +
                    ` · 工具 ${t.tool || "—"} · ${t.at || ""}`
                )
              )
            )
          : null,
        h(IdentityCard, { identity: state.identity }),
        h(
          "div",
          { style: foot },
          "打开时＝提示词规则＋插件层硬闸（拦工具调用）；关＝不注入也不拦。0.7.6 起：每轮先联网／同轮补边在同一轮连续被拦到第 2 次即熔断（第 2 次仍拒绝、本轮余下调用放行，并记在「最近硬闸熔断」）；自改闸不熔断放行，连拦只提示停下报你批准。硬闸拦不住模型直接收尾不再调工具的情况。默认关闭，每个 profile 各自设置，重启后保留。"
        )
      );
    }

    return {
      inject: ["slots"],
      apply(ctx) {
        const slots = (typeof ctx.get === "function" ? ctx.get("slots") : undefined) || ctx.slots;
        if (!slots || typeof slots.inject !== "function" || typeof slots.register !== "function") return;
        slots.inject("plugins.bundle.config", () =>
          slots.register(
            {
              name: "plugins.bundle.config",
              key: "dsh-xcj",
            },
            Panel
          )
        );
      },
    };
  },
});
