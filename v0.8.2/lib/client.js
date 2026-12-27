// dsh-xcj 0.7.10 · 插件详情页的六个开关 + 作者身份验证（Client UI）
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
    const LIB_API = "dsh-xcj/library";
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

    async function callLibraryOverview() {
      const res = await fetch(new URL(LIB_API + "/overview", document.baseURI).toString(), { method: "GET" });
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
      {
        key: "rerankTop5",
        title: "前五重排",
        desc: "提示词层（默认关）：hybrid 先取前 5 条；原查询 0 条直接报 0、不调模型；只在这 5 条内重排、不增不减；超时／超预算／离线退回 hybrid 原序并记一行账。不是插件层硬闸。",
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

    function fmtLibBytes(n) {
      const v = Number(n) || 0;
      if (v < 1024) return v + " B";
      if (v < 1024 * 1024) return (v / 1024).toFixed(1) + " KB";
      return (v / 1024 / 1024).toFixed(1) + " MB";
    }

    function fmtLibTime(iso) {
      if (!iso) return "—";
      return String(iso).slice(0, 16).replace("T", " ");
    }

    // 0.8.0 · 图书馆只读总览：总览／卡片书架／笔记／日记 四个切换按钮。
    // 只读约束：只做 GET，没有任何写/改/删按钮；刷新只是重新读取现场文件。
    function LibraryPanel() {
      const [state, setState] = React.useState({ loading: true, error: "", data: null, tab: "overview", tick: 0 });
      React.useEffect(() => {
        let alive = true;
        setState((s) => ({ ...s, loading: true, error: "" }));
        callLibraryOverview()
          .then((data) => {
            if (!alive) return;
            setState((s) => ({ ...s, loading: false, error: "", data }));
          })
          .catch((err) => {
            if (!alive) return;
            setState((s) => ({ ...s, loading: false, error: "读取失败：" + String((err && err.message) || err) }));
          });
        return () => {
          alive = false;
        };
      }, [state.tick]);

      const box = {
        marginTop: "12px",
        paddingTop: "10px",
        borderTop: "1px dashed var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.3))",
      };
      const head = {
        display: "flex",
        alignItems: "baseline",
        justifyContent: "space-between",
        gap: "12px",
        marginBottom: "4px",
      };
      const TABS = [
        { key: "overview", label: "总览" },
        { key: "cards", label: "卡片书架" },
        { key: "notes", label: "笔记" },
        { key: "diaries", label: "日记" },
      ];
      const tabStyle = (active) => ({
        padding: "5px 12px",
        borderRadius: "8px",
        border: "1px solid " + (active ? "var(--dsw-alias-brand-primary, #3b82f6)" : "var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.3))"),
        background: active ? "rgba(59, 130, 246, 0.14)" : "transparent",
        color: "inherit",
        cursor: "pointer",
        fontSize: "12px",
        fontWeight: active ? 600 : 400,
      });
      const small = { fontSize: "12px", opacity: 0.72 };
      const listBox = {
        marginTop: "6px",
        maxHeight: "260px",
        overflow: "auto",
        borderTop: "1px solid var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.18))",
      };
      const listRow = {
        display: "flex",
        justifyContent: "space-between",
        gap: "12px",
        padding: "4px 0",
        borderBottom: "1px solid var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.12))",
        fontSize: "12px",
      };

      const data = state.data;
      let body = null;
      if (!data) {
        body = h("div", { style: { ...small, marginTop: "8px" } }, state.loading ? "正在读现场文件…" : "暂无数据");
      } else if (data.exists !== true) {
        body = h("div", { style: { ...small, marginTop: "8px" } }, "未找到库根目录：" + String(data.root || "") + "（请在插件配置 root 或 XCJ_ROOT 指到学创机目录）");
      } else if (state.tab === "overview") {
        const stats = [
          ["书架", `${data.shelfCount || 0} 区 · ${data.groupCount || 0} 组`],
          ["卡片", `${data.cardCount || 0} 张`],
          ["文科", `${data.wenkeCount || 0} 篇`],
          ["理科", `${data.likeCount || 0} 篇`],
          ["日记", `${data.diaryCount || 0} 篇`],
          ["借书", `${data.borrowCount || 0} 条`],
        ];
        body = h(
          "div",
          { style: { marginTop: "8px" } },
          h(
            "div",
            { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: "6px" } },
            ...stats.map(([label, value]) =>
              h(
                "div",
                {
                  key: label,
                  "data-lib-stat": label,
                  style: {
                    padding: "7px 10px",
                    borderRadius: "8px",
                    border: "1px solid var(--dsw-alias-border-l2, rgba(128, 140, 160, 0.2))",
                    background: "var(--dsw-alias-bg-layer-2, rgba(128, 140, 160, 0.05))",
                  },
                },
                h("div", { style: small }, label),
                h("div", { style: { fontSize: "15px", fontWeight: 600, marginTop: "2px" } }, value)
              )
            )
          ),
          h(
            "div",
            { style: { ...small, marginTop: "8px" } },
            "日记目录：" + (data.diaryDir || "未找到") + " · 刷新只重读文件，不写盘"
          ),
          data.recent && data.recent.length
            ? h(
                "div",
                { style: { marginTop: "8px" } },
                h("div", { style: { fontSize: "12px", fontWeight: 600, marginBottom: "2px" } }, "最近动过什么"),
                h("div", { style: { ...listBox, maxHeight: "160px" } },
                  ...data.recent.map((r) =>
                    h(
                      "div",
                      { key: r.rel, style: listRow },
                      h("span", { style: { wordBreak: "break-all" } }, r.rel),
                      h("span", { style: { opacity: 0.65, whiteSpace: "nowrap" } }, fmtLibTime(r.mtime) + " · " + fmtLibBytes(r.bytes))
                    )
                  )
                )
              )
            : null
        );
      } else if (state.tab === "cards") {
        const groups = Array.isArray(data.groups) ? data.groups : [];
        const kinds = Array.isArray(data.kindCounts) ? data.kindCounts : [];
        body = h(
          "div",
          { style: { marginTop: "4px" } },
          h("div", { style: small }, `卡片 ${data.cardCount || 0} 张 · ${data.groupCount || 0} 组 · ${data.shelfCount || 0} 区`),
          kinds.length
            ? h(
                "div",
                { style: { display: "flex", flexWrap: "wrap", gap: "4px 8px", marginTop: "5px", fontSize: "11px", opacity: 0.78 } },
                ...kinds.map((k) => h("span", { key: k.kind }, `${k.kind} ${k.count}`))
              )
            : null,
          groups.length
            ? h("div", { style: listBox },
                ...groups.map((g) =>
                  h(
                    "div",
                    { key: g.path, style: listRow },
                    h("span", { style: { wordBreak: "break-all" } }, g.path),
                    h("span", { style: { opacity: 0.75, whiteSpace: "nowrap" } }, g.count + " 张")
                  )
                )
              )
            : h("div", { style: { ...small, marginTop: "8px" } }, "还没有卡片")
        );
      } else if (state.tab === "notes") {
        const notes = Array.isArray(data.notes) ? data.notes : [];
        body = h(
          "div",
          { style: { marginTop: "4px" } },
          h("div", { style: small }, `文科 ${data.wenkeCount || 0} 篇 · 理科 ${data.likeCount || 0} 篇 · 这里列出最近 ${notes.length} 篇`),
          notes.length
            ? h("div", { style: listBox },
                ...notes.map((n) =>
                  h(
                    "div",
                    { key: n.area + ":" + n.rel, style: listRow },
                    h(
                      "span",
                      { style: { wordBreak: "break-all" } },
                      h("span", { style: { opacity: 0.6, marginRight: "6px" } }, "[" + n.area + "]"),
                      n.rel
                    ),
                    h("span", { style: { opacity: 0.65, whiteSpace: "nowrap" } }, fmtLibTime(n.mtime) + " · " + fmtLibBytes(n.bytes))
                  )
                )
              )
            : h("div", { style: { ...small, marginTop: "8px" } }, "还没有笔记")
        );
      } else {
        const diaries = Array.isArray(data.diaries) ? data.diaries : [];
        body = h(
          "div",
          { style: { marginTop: "4px" } },
          h("div", { style: small }, `日记 ${data.diaryCount || 0} 篇 · 目录：${data.diaryDir || "未找到"} · 这里列出最近 ${diaries.length} 篇`),
          diaries.length
            ? h("div", { style: listBox },
                ...diaries.map((d) =>
                  h(
                    "div",
                    { key: d.name, style: listRow },
                    h("span", null, d.date),
                    h("span", { style: { opacity: 0.65, whiteSpace: "nowrap" } }, d.name + " · " + fmtLibBytes(d.bytes))
                  )
                )
              )
            : h("div", { style: { ...small, marginTop: "8px" } }, "还没有日记")
        );
      }

      return h(
        "div",
        { style: box, "data-xcj-library": "1" },
        h(
          "div",
          { style: head },
          h("strong", null, "图书馆（只读）"),
          h("span", { style: { fontSize: "12px", opacity: 0.65 } }, state.loading ? "读取中…" : "只读 · 现场从文件计数")
        ),
        h(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px", alignItems: "center" } },
          ...TABS.map((t) =>
            h(
              "button",
              {
                key: t.key,
                type: "button",
                "data-view": t.key,
                "aria-pressed": state.tab === t.key,
                onClick: () => setState((s) => ({ ...s, tab: t.key })),
                style: tabStyle(state.tab === t.key),
              },
              t.label
            )
          ),
          h(
            "button",
            {
              type: "button",
              onClick: () => setState((s) => ({ ...s, tick: s.tick + 1 })),
              disabled: state.loading,
              title: "重新读取现场文件（只读）",
              style: { ...tabStyle(false), marginLeft: "auto", opacity: state.loading ? 0.5 : 1 },
            },
            "刷新"
          )
        ),
        state.error
          ? h("div", { style: { marginTop: "6px", fontSize: "12px", color: "var(--dsw-alias-state-error, #d9534f)" } }, state.error)
          : null,
        body,
        h(
          "div",
          { style: { marginTop: "6px", fontSize: "12px", opacity: 0.65 } },
          "只读：本面板只读文件计数与列表，不提供写入、修改、删除按钮；改库请回会话里说。"
        )
      );
    }

    function Panel() {
      const [state, setState] = React.useState({
        loading: true,
        values: { netEachTurn: false, linkEachTurn: false, intakeGate: false, methodGate: false, selfGate: false, rerankTop5: false },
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
                rerankTop5: value.rerankTop5 === true,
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
              rerankTop5: value.rerankTop5 === true,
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
        h(LibraryPanel),
        h(
          "div",
          { style: foot },
          "打开时＝提示词规则（前两个＋自改闸另带插件层硬闸）；关＝不注入也不拦。0.7.6 起：每轮先联网／同轮补边在同一轮连续被拦到第 2 次即熔断（第 2 次仍拒绝、本轮余下调用放行，并记在「最近硬闸熔断」）；自改闸不熔断放行，连拦只提示停下报你批准。硬闸拦不住模型直接收尾不再调工具的情况。默认关闭，每个 profile 各自设置，重启后保留。"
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
