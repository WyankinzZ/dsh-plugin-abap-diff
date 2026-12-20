// dsh-plugin-abap-diff client bundle
window.__ModuleLoader__.load({
  id: "dsh-plugin-abap-diff",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(index_exports);

// src/client/AbapDiffWorkbench.tsx
var import_react7 = require("react");

// src/shared/sap-error-hints.ts
var ERROR_RULES = [
  {
    category: "readonly-lock",
    pattern: /READONLY_LOCKED|只读保护锁定|readOnlyLock|禁止.*写|只读模式/i,
    title: "\u53EA\u8BFB\u4FDD\u62A4\u62E6\u622A",
    advice: "\u53EF\u5728\u8BBE\u7F6E\u4E2D\u5173\u95ED\u8BE5\u7CFB\u7EDF\u7684\u53EA\u8BFB\u9501\u5B9A"
  },
  {
    category: "lock-conflict",
    pattern: /locked by|being edited|foreign lock|enqueue|MC_ENQUEUE|锁定|正在编辑/i,
    title: "SM12 \u9501\u51B2\u7A81",
    advice: "\u5BF9\u8C61\u6B63\u88AB\u5360\u7528\uFF0C\u8BF7\u7B49\u5F85\u91CA\u653E\u6216\u5728 SM12 \u68C0\u67E5"
  },
  {
    category: "transport",
    pattern: /transport|TRKORR|local object|\$TMP|devclass|request required|传输请求|需指定.*TR/i,
    title: "\u7F3A\u5C11\u4F20\u8F93\u8BF7\u6C42",
    advice: "\u975E $TMP \u5BF9\u8C61\u9700\u6307\u5B9A Workbench TR"
  },
  {
    category: "authorization",
    pattern: /\b403\b|not authorized|no authorization|authority|S_DEVELOP|S_RFC|SU53|权限不足|无权/i,
    title: "\u6743\u9650\u4E0D\u8DB3 (SU53)",
    advice: "\u5728 SAP GUI \u6267\u884C SU53 \u68C0\u67E5\u7F3A\u5931\u6743\u9650"
  },
  {
    category: "auth-token",
    pattern: /\b401\b|CSRF|logon failed|authentication|unauthorized|token.*invalid|会话过期/i,
    title: "\u8BA4\u8BC1 / Token \u5931\u6548",
    advice: "\u6838\u5BF9 ADT \u51ED\u636E\u6216\u91CD\u8FDE MCP Server"
  },
  {
    category: "not-found",
    pattern: /\b404\b|does not exist|not found|不存在|未找到/i,
    title: "\u5BF9\u8C61\u4E0D\u5B58\u5728 (404)",
    advice: "\u6838\u5BF9\u5BF9\u8C61\u540D\u3001\u51FD\u6570\u7EC4\u6216 Include \u8DEF\u5F84"
  },
  {
    category: "etag-conflict",
    pattern: /\b412\b|etag|precondition failed|version conflict|modified concurrently|并发修改/i,
    title: "ETag \u5E76\u53D1\u51B2\u7A81 (412)",
    advice: "\u91CD\u65B0\u8BFB\u53D6\u6700\u65B0\u6E90\u7801\u540E\u518D\u5199\u5165"
  },
  {
    category: "syntax-activate",
    pattern: /syntax error|activation failed|not activated|无法激活|语法错误|激活失败/i,
    title: "\u8BED\u6CD5 / \u6FC0\u6D3B\u5931\u8D25",
    advice: "\u8FD0\u884C\u8BED\u6CD5\u68C0\u67E5\u5B9A\u4F4D\u62A5\u9519\u884C\u6216\u672A\u6FC0\u6D3B\u4F9D\u8D56"
  },
  {
    category: "short-dump",
    pattern: /short dump|\bST22\b|CX_SY_|uncaught exception|ASSERTION_FAILED|运行时异常/i,
    title: "\u8FD0\u884C\u65F6 Dump (ST22)",
    advice: "\u5728\u300C\u901F\u67E5 \xB7 ST22\u300D\u67E5\u770B\u8C03\u7528\u6808"
  },
  {
    category: "network-timeout",
    pattern: /ETIMEDOUT|ECONNREFUSED|ENOTFOUND|ECONNRESET|timeout|超时|\b50[234]\b/i,
    title: "\u7F51\u7EDC\u5F02\u5E38 / \u8D85\u65F6",
    advice: "\u68C0\u67E5\u5185\u7F51/VPN \u4E0E ICM \u7AEF\u53E3\uFF0C\u6216\u5355\u5BF9\u8C61\u91CD\u8BD5"
  }
];
function explainSapError(errorText) {
  if (!errorText || !errorText.trim()) return null;
  for (const rule of ERROR_RULES) {
    if (rule.pattern.test(errorText)) {
      return {
        category: rule.category,
        title: rule.title,
        advice: rule.advice
      };
    }
  }
  return null;
}

// src/shared/session-filter.ts
function hasSessionChanges(session) {
  return session.filesCount > 0 || session.additions > 0 || session.deletions > 0;
}
function filterVisibleSessions(sessions, onlyWithChanges) {
  if (!onlyWithChanges) return sessions;
  return sessions.filter((session) => session.status === "recording" || hasSessionChanges(session));
}
function countEmptyClosedSessions(sessions) {
  return sessions.filter((session) => session.status === "closed" && !hasSessionChanges(session)).length;
}
function resolveSelectedSessionId(visibleSessions, currentSelectedId, activeSessionId) {
  if (currentSelectedId && visibleSessions.some((session) => session.id === currentSelectedId)) {
    return currentSelectedId;
  }
  if (activeSessionId && visibleSessions.some((session) => session.id === activeSessionId)) {
    return activeSessionId;
  }
  return visibleSessions[0]?.id ?? null;
}

// src/client/api.ts
var API_BASE = "/dsh-abap-diff";
async function fetchJson(url, init) {
  const res = await fetch(url, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...init?.body ? { "content-type": "application/json" } : {},
      ...init?.headers ?? {}
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}
var abapDiffApi = {
  getState: () => fetchJson(`${API_BASE}/state`),
  listSessions: () => fetchJson(`${API_BASE}/sessions`),
  getSession: (id) => fetchJson(`${API_BASE}/sessions/${encodeURIComponent(id)}`),
  getDiff: (id, filePath, turn = "all", dshSessionId) => fetchJson(
    `${API_BASE}/sessions/${encodeURIComponent(id)}/diff?file=${encodeURIComponent(filePath)}&turn=${encodeURIComponent(turn)}${dshSessionId ? `&dshSession=${encodeURIComponent(dshSessionId)}` : ""}`
  ),
  reconcileSession: (id, opts = {}) => fetchJson(
    `${API_BASE}/sessions/${encodeURIComponent(id)}/reconcile`,
    {
      method: "POST",
      body: JSON.stringify(opts)
    }
  ),
  getLiveDrift: (id, filePath) => fetchJson(
    `${API_BASE}/sessions/${encodeURIComponent(id)}/live-drift?file=${encodeURIComponent(filePath)}`
  ),
  getFileHistory: (filePath, limit = 50) => fetchJson(
    `${API_BASE}/history?file=${encodeURIComponent(filePath)}&limit=${limit}`
  ),
  getHistoryDiff: (filePath, fromCommit, toCommit) => fetchJson(
    `${API_BASE}/history/diff?file=${encodeURIComponent(filePath)}&from=${encodeURIComponent(fromCommit)}&to=${encodeURIComponent(toCommit)}`
  ),
  runQualityCheck: (id, opts = {}) => fetchJson(
    `${API_BASE}/sessions/${encodeURIComponent(id)}/quality-check`,
    {
      method: "POST",
      body: JSON.stringify(opts)
    }
  ),
  getObjectImpact: (query) => {
    const params = new URLSearchParams({
      server: query.serverName,
      objectType: query.objectType,
      objectName: query.objectName
    });
    if (query.objectUrl) params.set("objectUrl", query.objectUrl);
    if (query.parent) params.set("parent", query.parent);
    return fetchJson(
      `${API_BASE}/sap/impact?${params.toString()}`
    );
  },
  searchSapObjects: (serverName, query, limit = 30, objectType) => fetchJson(
    `${API_BASE}/sap/search?server=${encodeURIComponent(serverName)}&q=${encodeURIComponent(query)}&limit=${limit}${objectType ? `&type=${encodeURIComponent(objectType)}` : ""}`
  ),
  getSapPackageInventory: (serverName, packageName) => fetchJson(
    `${API_BASE}/sap/package?server=${encodeURIComponent(serverName)}&package=${encodeURIComponent(packageName)}`
  ),
  getSapFunctionGroupMembers: (serverName, functionGroup) => fetchJson(
    `${API_BASE}/sap/fugr?server=${encodeURIComponent(serverName)}&name=${encodeURIComponent(functionGroup)}`
  ),
  readSapObjectSource: (query) => {
    const params = new URLSearchParams({
      server: query.serverName,
      objectType: query.objectType,
      objectName: query.objectName
    });
    if (query.includeType) params.set("includeType", query.includeType);
    if (query.parent) params.set("parent", query.parent);
    if (query.objectUrl) params.set("objectUrl", query.objectUrl);
    if (typeof query.previewRows === "number" && query.previewRows > 0) {
      params.set("previewRows", String(query.previewRows));
    }
    return fetchJson(`${API_BASE}/sap/source?${params.toString()}`);
  },
  listSapTransports: (serverName, user) => fetchJson(
    `${API_BASE}/sap/transports?server=${encodeURIComponent(serverName)}${user ? `&user=${encodeURIComponent(user)}` : ""}`
  ),
  getSapTransportDetail: (serverName, trkorr) => fetchJson(
    `${API_BASE}/sap/transport-detail?server=${encodeURIComponent(serverName)}&tr=${encodeURIComponent(trkorr)}`
  ),
  listSapDumps: (serverName, opts = {}) => {
    const params = new URLSearchParams({ server: serverName });
    if (opts.user) params.set("user", opts.user);
    if (opts.program) params.set("program", opts.program);
    if (opts.limit) params.set("limit", String(opts.limit));
    return fetchJson(`${API_BASE}/sap/dumps?${params.toString()}`);
  },
  getSapDumpDetail: (serverName, dumpId) => fetchJson(
    `${API_BASE}/sap/dumps/${encodeURIComponent(dumpId)}?server=${encodeURIComponent(serverName)}`
  ),
  listSapInactiveObjects: (serverName) => fetchJson(
    `${API_BASE}/sap/inactive?server=${encodeURIComponent(serverName)}`
  ),
  probeServers: (serverName) => fetchJson(
    `${API_BASE}/servers/probe`,
    {
      method: "POST",
      body: JSON.stringify(serverName ? { serverName } : {})
    }
  ),
  exportSession: (id, format, turn = "all", dshSessionId) => fetchJson(
    `${API_BASE}/sessions/${encodeURIComponent(id)}/export?format=${format}&turn=${encodeURIComponent(turn)}${dshSessionId ? `&dshSession=${encodeURIComponent(dshSessionId)}` : ""}`
  ),
  listMcpEvents: (query = {}) => {
    const params = new URLSearchParams();
    if (query.dshSession) params.set("dshSession", query.dshSession);
    if (query.server) params.set("server", query.server);
    if (query.category) params.set("category", query.category);
    if (query.status) params.set("status", query.status);
    if (query.trackingSession) params.set("trackingSession", query.trackingSession);
    if (query.q) params.set("q", query.q);
    if (query.limit) params.set("limit", String(query.limit));
    const qs = params.toString();
    return fetchJson(
      `${API_BASE}/mcp-events${qs ? `?${qs}` : ""}`
    );
  },
  clearMcpEvents: () => fetchJson(`${API_BASE}/mcp-events/clear`, {
    method: "POST",
    body: "{}"
  }),
  getStorageStats: () => fetchJson(`${API_BASE}/storage`),
  runRepoGc: () => fetchJson(
    `${API_BASE}/storage/gc`,
    { method: "POST", body: "{}" }
  ),
  getSettings: () => fetchJson(`${API_BASE}/settings`),
  updateSettings: (patch) => fetchJson(`${API_BASE}/settings`, {
    method: "POST",
    body: JSON.stringify(patch)
  }),
  startSession: (title) => fetchJson(`${API_BASE}/sessions/start`, {
    method: "POST",
    body: JSON.stringify(title ? { title } : {})
  }),
  stopSession: () => fetchJson(`${API_BASE}/sessions/stop`, {
    method: "POST",
    body: "{}"
  }),
  deleteSession: (id) => fetchJson(`${API_BASE}/sessions/${encodeURIComponent(id)}`, {
    method: "DELETE"
  }),
  purgeEmptySessions: () => fetchJson(`${API_BASE}/sessions/purge-empty`, {
    method: "POST",
    body: "{}"
  })
};
var currentState = null;
var currentError = null;
var listeners = /* @__PURE__ */ new Set();
var timer = null;
var eventSource = null;
var sseConnected = false;
var inFlight = false;
function notify() {
  for (const fn of listeners) fn();
}
async function refreshTrackerState() {
  if (inFlight) return currentState;
  inFlight = true;
  try {
    const next = await abapDiffApi.getState();
    currentState = next;
    currentError = null;
    notify();
    return next;
  } catch (err) {
    currentError = err instanceof Error ? err.message : String(err);
    notify();
    return currentState;
  } finally {
    inFlight = false;
  }
}
function connectEventStream() {
  if (typeof EventSource === "undefined" || eventSource) return;
  try {
    const es = new EventSource(`${API_BASE}/events`, { withCredentials: true });
    es.addEventListener("open", () => {
      sseConnected = true;
    });
    es.addEventListener("update", (ev) => {
      sseConnected = true;
      try {
        const next = JSON.parse(String(ev.data));
        if (next && typeof next.version === "number") {
          currentState = next;
          currentError = null;
          notify();
          return;
        }
      } catch {
      }
      void refreshTrackerState();
    });
    es.addEventListener("error", () => {
      sseConnected = false;
    });
    eventSource = es;
  } catch {
    sseConnected = false;
  }
}
function disconnectEventStream() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  sseConnected = false;
}
function scheduleNextPoll() {
  if (timer !== null) clearTimeout(timer);
  if (listeners.size === 0) {
    timer = null;
    return;
  }
  const interval = sseConnected ? 15e3 : currentState?.recording || (currentState?.runningMcpCount ?? 0) > 0 ? 1500 : 4e3;
  timer = setTimeout(async () => {
    if (typeof document === "undefined" || !document.hidden) {
      await refreshTrackerState();
    }
    scheduleNextPoll();
  }, interval);
}
function subscribeTrackerState(fn) {
  listeners.add(fn);
  if (listeners.size === 1) {
    connectEventStream();
    void refreshTrackerState().then(() => scheduleNextPoll());
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0) {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      disconnectEventStream();
    }
  };
}
function getTrackerSnapshot() {
  return { state: currentState, error: currentError };
}
var pendingConversationFocus = null;
var focusListeners = /* @__PURE__ */ new Set();
function setPendingConversationFocus(dshSessionId) {
  pendingConversationFocus = dshSessionId ?? null;
  if (pendingConversationFocus) {
    for (const fn of focusListeners) fn();
  }
}
function consumePendingConversationFocus() {
  const next = pendingConversationFocus;
  pendingConversationFocus = null;
  return next;
}
function subscribeConversationFocus(fn) {
  focusListeners.add(fn);
  return () => {
    focusListeners.delete(fn);
  };
}

// src/client/CustomSelect.tsx
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
function CustomSelect({
  options,
  value,
  onChange,
  placeholder = "\u8BF7\u9009\u62E9",
  title,
  align = "left",
  fullWidth = false,
  maxTriggerWidth,
  menuMinWidth = 220
}) {
  const [open, setOpen] = (0, import_react.useState)(false);
  const [hoverIdx, setHoverIdx] = (0, import_react.useState)(-1);
  const rootRef = (0, import_react.useRef)(null);
  const selected = (0, import_react.useMemo)(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );
  (0, import_react.useEffect)(() => {
    if (!open) return;
    const handlePointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setHoverIdx((prev) => options.length === 0 ? -1 : (prev + 1) % options.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHoverIdx(
          (prev) => options.length === 0 ? -1 : (prev - 1 + options.length) % options.length
        );
      } else if (e.key === "Enter" && hoverIdx >= 0 && options[hoverIdx]) {
        e.preventDefault();
        onChange(options[hoverIdx].value);
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, options, hoverIdx, onChange]);
  const toggleOpen = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) {
        const idx = options.findIndex((o) => o.value === value);
        setHoverIdx(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "div",
    {
      ref: rootRef,
      className: `abap-cselect ${fullWidth ? "full" : ""} ${open ? "open" : ""}`,
      style: maxTriggerWidth ? { maxWidth: maxTriggerWidth } : void 0,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
          "button",
          {
            type: "button",
            className: "abap-cselect-trigger",
            onClick: toggleOpen,
            title: title ?? selected?.label ?? placeholder,
            "aria-haspopup": "listbox",
            "aria-expanded": open,
            children: [
              selected?.dotColor && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "span",
                {
                  className: "abap-diff-dot",
                  style: { background: selected.dotColor, color: selected.dotColor }
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "abap-cselect-label", children: selected?.label ?? placeholder }),
              selected?.badge && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "abap-cselect-badge", children: selected.badge }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                "svg",
                {
                  className: `abap-cselect-chevron ${open ? "open" : ""}`,
                  width: "12",
                  height: "12",
                  viewBox: "0 0 16 16",
                  fill: "none",
                  stroke: "currentColor",
                  strokeWidth: "1.8",
                  "aria-hidden": "true",
                  children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M4 6l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" })
                }
              )
            ]
          }
        ),
        open && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "div",
          {
            className: `abap-cselect-menu align-${align}`,
            style: { minWidth: fullWidth ? "100%" : menuMinWidth },
            role: "listbox",
            children: options.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "abap-cselect-empty", children: "\u6682\u65E0\u53EF\u9009\u9879" }) : options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHovered = idx === hoverIdx;
              return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
                "button",
                {
                  type: "button",
                  role: "option",
                  "aria-selected": isSelected,
                  className: `abap-cselect-item ${isSelected ? "selected" : ""} ${isHovered ? "hovered" : ""}`,
                  onMouseEnter: () => setHoverIdx(idx),
                  onClick: () => {
                    onChange(opt.value);
                    setOpen(false);
                  },
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "abap-cselect-item-check", "aria-hidden": "true", children: isSelected ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "2", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M3.5 8.5l3 3 6-6.5", strokeLinecap: "round", strokeLinejoin: "round" }) }) : null }),
                    opt.dotColor && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
                      "span",
                      {
                        className: "abap-diff-dot",
                        style: { background: opt.dotColor, color: opt.dotColor }
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "abap-cselect-item-body", children: [
                      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "abap-cselect-item-label", children: opt.label }),
                      opt.description && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "abap-cselect-item-desc", children: opt.description })
                    ] }),
                    opt.badge && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "abap-cselect-badge", children: opt.badge })
                  ]
                },
                opt.value
              );
            })
          }
        )
      ]
    }
  );
}

// src/client/DiffViewer.tsx
var import_react4 = __toESM(require("react"), 1);

// src/client/CodeOutlineBar.tsx
var import_react2 = require("react");
var import_jsx_runtime2 = require("react/jsx-runtime");
var KIND_LETTER = {
  class: "C",
  interface: "I",
  section: "S",
  method: "M",
  form: "F",
  function: "\u0192",
  event: "E",
  cds: "V",
  module: "P"
};
function formatShortOutlineLabel(item, duplicateClassIndex, duplicateClassTotal) {
  const raw = item.label.trim();
  if (item.kind === "section") {
    if (/^PUBLIC/i.test(raw)) return "public";
    if (/^PROTECTED/i.test(raw)) return "protected";
    if (/^PRIVATE/i.test(raw)) return "private";
    return raw.toLowerCase();
  }
  const stripped = raw.replace(/^(?:CLASS|METHOD|FORM|FUNCTION|INTERFACE|MODULE|BEHAVIOR|DEFINE|MAPPING)\s+/i, "").trim();
  if (item.kind === "class" && duplicateClassTotal >= 2) {
    return `${stripped} ${duplicateClassIndex === 0 ? "(def)" : "(impl)"}`;
  }
  return stripped || raw;
}
function CodeOutlineBar({
  items,
  isDiffMode,
  highlightedLineNo,
  onJumpToLine
}) {
  const [collapsed, setCollapsed] = (0, import_react2.useState)(false);
  const [onlyChanged, setOnlyChanged] = (0, import_react2.useState)(true);
  const [pickerOpen, setPickerOpen] = (0, import_react2.useState)(false);
  const [pickerQuery, setPickerQuery] = (0, import_react2.useState)("");
  const barRef = (0, import_react2.useRef)(null);
  const pickerInputRef = (0, import_react2.useRef)(null);
  const hasAnyChanged = (0, import_react2.useMemo)(
    () => items.some((it) => it.additions > 0 || it.deletions > 0),
    [items]
  );
  const visibleItems = (0, import_react2.useMemo)(() => {
    if (!isDiffMode || !onlyChanged || !hasAnyChanged) return items;
    return items.filter((it) => it.additions > 0 || it.deletions > 0);
  }, [items, isDiffMode, onlyChanged, hasAnyChanged]);
  const classCounts = (0, import_react2.useMemo)(() => {
    const counts = /* @__PURE__ */ new Map();
    for (const it of visibleItems) {
      if (it.kind === "class") {
        const key = it.label.toLowerCase();
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
    return counts;
  }, [visibleItems]);
  const formattedEntries = (0, import_react2.useMemo)(() => {
    const seenClass = /* @__PURE__ */ new Map();
    return visibleItems.map((it) => {
      const classKey = it.label.toLowerCase();
      const dupIdx = it.kind === "class" ? seenClass.get(classKey) ?? 0 : 0;
      if (it.kind === "class") seenClass.set(classKey, dupIdx + 1);
      const shortLabel = formatShortOutlineLabel(
        it,
        dupIdx,
        it.kind === "class" ? classCounts.get(classKey) ?? 1 : 1
      );
      return { item: it, shortLabel };
    });
  }, [visibleItems, classCounts]);
  const filteredPickerEntries = (0, import_react2.useMemo)(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return formattedEntries;
    return formattedEntries.filter(
      ({ item, shortLabel }) => shortLabel.toLowerCase().includes(q) || item.label.toLowerCase().includes(q) || String(item.lineNo).includes(q)
    );
  }, [formattedEntries, pickerQuery]);
  (0, import_react2.useEffect)(() => {
    if (!pickerOpen) return;
    const onPointerDown = (e) => {
      if (!barRef.current?.contains(e.target)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setPickerOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pickerOpen]);
  if (items.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { ref: barRef, className: "abap-outline-bar", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-outline-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
        "button",
        {
          type: "button",
          className: "abap-outline-toggle",
          onClick: () => setCollapsed((v) => !v),
          title: collapsed ? "\u5C55\u5F00\u4EE3\u7801\u5927\u7EB2" : "\u6536\u8D77\u4EE3\u7801\u5927\u7EB2",
          children: [
            collapsed ? "\u25B8" : "\u25BE",
            " \u5927\u7EB2 ",
            items.length
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "button",
        {
          type: "button",
          className: `abap-outline-filter ${pickerOpen ? "active" : ""}`,
          onClick: () => {
            setPickerOpen((v) => {
              const next = !v;
              if (next) {
                setPickerQuery("");
                setTimeout(() => pickerInputRef.current?.focus(), 20);
              }
              return next;
            });
          },
          title: "\u6253\u5F00\u641C\u7D22\u5B9A\u4F4D\u6D6E\u5C42\uFF0C\u4E00\u952E\u8DF3\u5230\u4EFB\u610F\u65B9\u6CD5 / FORM / \u533A\u6BB5",
          children: "\u5B9A\u4F4D \u25BE"
        }
      ),
      !collapsed && isDiffMode && hasAnyChanged && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
        "button",
        {
          type: "button",
          className: `abap-outline-filter ${onlyChanged ? "active" : ""}`,
          onClick: () => setOnlyChanged((v) => !v),
          title: onlyChanged ? "\u5F53\u524D\u4EC5\u663E\u793A\u53D8\u52A8\u5757\uFF0C\u70B9\u51FB\u663E\u793A\u5168\u90E8" : "\u70B9\u51FB\u4EC5\u663E\u793A\u53D8\u52A8\u5757",
          children: onlyChanged ? "\u4EC5\u53D8\u52A8" : "\u5168\u90E8"
        }
      )
    ] }),
    !collapsed && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "abap-outline-chips", children: formattedEntries.map(({ item: it, shortLabel }) => {
      const changed = it.additions > 0 || it.deletions > 0;
      const active = highlightedLineNo === it.lineNo;
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
        "button",
        {
          type: "button",
          className: `abap-outline-chip ${changed ? "changed" : ""} ${active ? "active" : ""}`,
          onClick: () => onJumpToLine(it.lineNo),
          title: `${it.label} \xB7 \u7B2C ${it.lineNo} \u884C${changed ? ` (+${it.additions}/-${it.deletions})` : ""}`,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: `abap-outline-kind k-${it.kind}`, children: KIND_LETTER[it.kind] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: shortLabel }),
            changed && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-outline-stat", children: [
              it.additions > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-stat-add", children: [
                "+",
                it.additions
              ] }),
              it.deletions > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-stat-del", children: [
                "-",
                it.deletions
              ] })
            ] })
          ]
        },
        it.id
      );
    }) }),
    pickerOpen && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-outline-popover", children: [
      /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { padding: 6, borderBottom: "1px solid var(--abap-border)", display: "flex", gap: 6, alignItems: "center" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          "input",
          {
            ref: pickerInputRef,
            type: "text",
            className: "abap-diff-search",
            style: { flex: 1, paddingLeft: 8 },
            placeholder: "\u8F93\u5165\u65B9\u6CD5 / FORM / \u533A\u6BB5\u540D\u6216\u884C\u53F7\u5FEB\u901F\u5B9A\u4F4D\u2026",
            value: pickerQuery,
            onChange: (e) => setPickerQuery(e.target.value),
            onKeyDown: (e) => {
              if (e.key === "Enter" && filteredPickerEntries.length > 0) {
                e.preventDefault();
                onJumpToLine(filteredPickerEntries[0].item.lineNo);
                setPickerOpen(false);
              }
            }
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { style: { fontSize: 11, color: "var(--abap-text-3)", whiteSpace: "nowrap" }, children: [
          filteredPickerEntries.length,
          "/",
          formattedEntries.length
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "abap-outline-popover-list", children: filteredPickerEntries.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { style: { padding: 12, fontSize: 11.5, color: "var(--abap-text-3)", textAlign: "center" }, children: "\u65E0\u5339\u914D\u5927\u7EB2\u7B26\u53F7" }) : filteredPickerEntries.map(({ item: it, shortLabel }) => {
        const changed = it.additions > 0 || it.deletions > 0;
        const active = highlightedLineNo === it.lineNo;
        return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
          "button",
          {
            type: "button",
            className: `abap-outline-popover-item ${active ? "active" : ""}`,
            onClick: () => {
              onJumpToLine(it.lineNo);
              setPickerOpen(false);
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: `abap-outline-kind k-${it.kind}`, children: KIND_LETTER[it.kind] }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { style: { flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "var(--abap-mono)", fontSize: 11.5 }, children: shortLabel }),
              changed && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-outline-stat", children: [
                it.additions > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-stat-add", children: [
                  "+",
                  it.additions
                ] }),
                it.deletions > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-stat-del", children: [
                  "-",
                  it.deletions
                ] })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { style: { fontSize: 10.5, color: "var(--abap-text-3)", fontFamily: "var(--abap-mono)" }, children: [
                "L",
                it.lineNo
              ] })
            ]
          },
          `pop:${it.id}`
        );
      }) })
    ] })
  ] });
}

// node_modules/diff/lib/index.mjs
function Diff() {
}
Diff.prototype = {
  diff: function diff(oldString, newString) {
    var _options$timeout;
    var options = arguments.length > 2 && arguments[2] !== void 0 ? arguments[2] : {};
    var callback = options.callback;
    if (typeof options === "function") {
      callback = options;
      options = {};
    }
    var self = this;
    function done(value) {
      value = self.postProcess(value, options);
      if (callback) {
        setTimeout(function() {
          callback(value);
        }, 0);
        return true;
      } else {
        return value;
      }
    }
    oldString = this.castInput(oldString, options);
    newString = this.castInput(newString, options);
    oldString = this.removeEmpty(this.tokenize(oldString, options));
    newString = this.removeEmpty(this.tokenize(newString, options));
    var newLen = newString.length, oldLen = oldString.length;
    var editLength = 1;
    var maxEditLength = newLen + oldLen;
    if (options.maxEditLength != null) {
      maxEditLength = Math.min(maxEditLength, options.maxEditLength);
    }
    var maxExecutionTime = (_options$timeout = options.timeout) !== null && _options$timeout !== void 0 ? _options$timeout : Infinity;
    var abortAfterTimestamp = Date.now() + maxExecutionTime;
    var bestPath = [{
      oldPos: -1,
      lastComponent: void 0
    }];
    var newPos = this.extractCommon(bestPath[0], newString, oldString, 0, options);
    if (bestPath[0].oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
      return done(buildValues(self, bestPath[0].lastComponent, newString, oldString, self.useLongestToken));
    }
    var minDiagonalToConsider = -Infinity, maxDiagonalToConsider = Infinity;
    function execEditLength() {
      for (var diagonalPath = Math.max(minDiagonalToConsider, -editLength); diagonalPath <= Math.min(maxDiagonalToConsider, editLength); diagonalPath += 2) {
        var basePath = void 0;
        var removePath = bestPath[diagonalPath - 1], addPath = bestPath[diagonalPath + 1];
        if (removePath) {
          bestPath[diagonalPath - 1] = void 0;
        }
        var canAdd = false;
        if (addPath) {
          var addPathNewPos = addPath.oldPos - diagonalPath;
          canAdd = addPath && 0 <= addPathNewPos && addPathNewPos < newLen;
        }
        var canRemove = removePath && removePath.oldPos + 1 < oldLen;
        if (!canAdd && !canRemove) {
          bestPath[diagonalPath] = void 0;
          continue;
        }
        if (!canRemove || canAdd && removePath.oldPos < addPath.oldPos) {
          basePath = self.addToPath(addPath, true, false, 0, options);
        } else {
          basePath = self.addToPath(removePath, false, true, 1, options);
        }
        newPos = self.extractCommon(basePath, newString, oldString, diagonalPath, options);
        if (basePath.oldPos + 1 >= oldLen && newPos + 1 >= newLen) {
          return done(buildValues(self, basePath.lastComponent, newString, oldString, self.useLongestToken));
        } else {
          bestPath[diagonalPath] = basePath;
          if (basePath.oldPos + 1 >= oldLen) {
            maxDiagonalToConsider = Math.min(maxDiagonalToConsider, diagonalPath - 1);
          }
          if (newPos + 1 >= newLen) {
            minDiagonalToConsider = Math.max(minDiagonalToConsider, diagonalPath + 1);
          }
        }
      }
      editLength++;
    }
    if (callback) {
      (function exec() {
        setTimeout(function() {
          if (editLength > maxEditLength || Date.now() > abortAfterTimestamp) {
            return callback();
          }
          if (!execEditLength()) {
            exec();
          }
        }, 0);
      })();
    } else {
      while (editLength <= maxEditLength && Date.now() <= abortAfterTimestamp) {
        var ret = execEditLength();
        if (ret) {
          return ret;
        }
      }
    }
  },
  addToPath: function addToPath(path, added, removed, oldPosInc, options) {
    var last = path.lastComponent;
    if (last && !options.oneChangePerToken && last.added === added && last.removed === removed) {
      return {
        oldPos: path.oldPos + oldPosInc,
        lastComponent: {
          count: last.count + 1,
          added,
          removed,
          previousComponent: last.previousComponent
        }
      };
    } else {
      return {
        oldPos: path.oldPos + oldPosInc,
        lastComponent: {
          count: 1,
          added,
          removed,
          previousComponent: last
        }
      };
    }
  },
  extractCommon: function extractCommon(basePath, newString, oldString, diagonalPath, options) {
    var newLen = newString.length, oldLen = oldString.length, oldPos = basePath.oldPos, newPos = oldPos - diagonalPath, commonCount = 0;
    while (newPos + 1 < newLen && oldPos + 1 < oldLen && this.equals(oldString[oldPos + 1], newString[newPos + 1], options)) {
      newPos++;
      oldPos++;
      commonCount++;
      if (options.oneChangePerToken) {
        basePath.lastComponent = {
          count: 1,
          previousComponent: basePath.lastComponent,
          added: false,
          removed: false
        };
      }
    }
    if (commonCount && !options.oneChangePerToken) {
      basePath.lastComponent = {
        count: commonCount,
        previousComponent: basePath.lastComponent,
        added: false,
        removed: false
      };
    }
    basePath.oldPos = oldPos;
    return newPos;
  },
  equals: function equals(left, right, options) {
    if (options.comparator) {
      return options.comparator(left, right);
    } else {
      return left === right || options.ignoreCase && left.toLowerCase() === right.toLowerCase();
    }
  },
  removeEmpty: function removeEmpty(array) {
    var ret = [];
    for (var i = 0; i < array.length; i++) {
      if (array[i]) {
        ret.push(array[i]);
      }
    }
    return ret;
  },
  castInput: function castInput(value) {
    return value;
  },
  tokenize: function tokenize(value) {
    return Array.from(value);
  },
  join: function join(chars) {
    return chars.join("");
  },
  postProcess: function postProcess(changeObjects) {
    return changeObjects;
  }
};
function buildValues(diff2, lastComponent, newString, oldString, useLongestToken) {
  var components = [];
  var nextComponent;
  while (lastComponent) {
    components.push(lastComponent);
    nextComponent = lastComponent.previousComponent;
    delete lastComponent.previousComponent;
    lastComponent = nextComponent;
  }
  components.reverse();
  var componentPos = 0, componentLen = components.length, newPos = 0, oldPos = 0;
  for (; componentPos < componentLen; componentPos++) {
    var component = components[componentPos];
    if (!component.removed) {
      if (!component.added && useLongestToken) {
        var value = newString.slice(newPos, newPos + component.count);
        value = value.map(function(value2, i) {
          var oldValue = oldString[oldPos + i];
          return oldValue.length > value2.length ? oldValue : value2;
        });
        component.value = diff2.join(value);
      } else {
        component.value = diff2.join(newString.slice(newPos, newPos + component.count));
      }
      newPos += component.count;
      if (!component.added) {
        oldPos += component.count;
      }
    } else {
      component.value = diff2.join(oldString.slice(oldPos, oldPos + component.count));
      oldPos += component.count;
    }
  }
  return components;
}
var characterDiff = new Diff();
function longestCommonPrefix(str1, str2) {
  var i;
  for (i = 0; i < str1.length && i < str2.length; i++) {
    if (str1[i] != str2[i]) {
      return str1.slice(0, i);
    }
  }
  return str1.slice(0, i);
}
function longestCommonSuffix(str1, str2) {
  var i;
  if (!str1 || !str2 || str1[str1.length - 1] != str2[str2.length - 1]) {
    return "";
  }
  for (i = 0; i < str1.length && i < str2.length; i++) {
    if (str1[str1.length - (i + 1)] != str2[str2.length - (i + 1)]) {
      return str1.slice(-i);
    }
  }
  return str1.slice(-i);
}
function replacePrefix(string, oldPrefix, newPrefix) {
  if (string.slice(0, oldPrefix.length) != oldPrefix) {
    throw Error("string ".concat(JSON.stringify(string), " doesn't start with prefix ").concat(JSON.stringify(oldPrefix), "; this is a bug"));
  }
  return newPrefix + string.slice(oldPrefix.length);
}
function replaceSuffix(string, oldSuffix, newSuffix) {
  if (!oldSuffix) {
    return string + newSuffix;
  }
  if (string.slice(-oldSuffix.length) != oldSuffix) {
    throw Error("string ".concat(JSON.stringify(string), " doesn't end with suffix ").concat(JSON.stringify(oldSuffix), "; this is a bug"));
  }
  return string.slice(0, -oldSuffix.length) + newSuffix;
}
function removePrefix(string, oldPrefix) {
  return replacePrefix(string, oldPrefix, "");
}
function removeSuffix(string, oldSuffix) {
  return replaceSuffix(string, oldSuffix, "");
}
function maximumOverlap(string1, string2) {
  return string2.slice(0, overlapCount(string1, string2));
}
function overlapCount(a, b) {
  var startA = 0;
  if (a.length > b.length) {
    startA = a.length - b.length;
  }
  var endB = b.length;
  if (a.length < b.length) {
    endB = a.length;
  }
  var map = Array(endB);
  var k = 0;
  map[0] = 0;
  for (var j = 1; j < endB; j++) {
    if (b[j] == b[k]) {
      map[j] = map[k];
    } else {
      map[j] = k;
    }
    while (k > 0 && b[j] != b[k]) {
      k = map[k];
    }
    if (b[j] == b[k]) {
      k++;
    }
  }
  k = 0;
  for (var i = startA; i < a.length; i++) {
    while (k > 0 && a[i] != b[k]) {
      k = map[k];
    }
    if (a[i] == b[k]) {
      k++;
    }
  }
  return k;
}
var extendedWordChars = "a-zA-Z0-9_\\u{C0}-\\u{FF}\\u{D8}-\\u{F6}\\u{F8}-\\u{2C6}\\u{2C8}-\\u{2D7}\\u{2DE}-\\u{2FF}\\u{1E00}-\\u{1EFF}";
var tokenizeIncludingWhitespace = new RegExp("[".concat(extendedWordChars, "]+|\\s+|[^").concat(extendedWordChars, "]"), "ug");
var wordDiff = new Diff();
wordDiff.equals = function(left, right, options) {
  if (options.ignoreCase) {
    left = left.toLowerCase();
    right = right.toLowerCase();
  }
  return left.trim() === right.trim();
};
wordDiff.tokenize = function(value) {
  var options = arguments.length > 1 && arguments[1] !== void 0 ? arguments[1] : {};
  var parts;
  if (options.intlSegmenter) {
    if (options.intlSegmenter.resolvedOptions().granularity != "word") {
      throw new Error('The segmenter passed must have a granularity of "word"');
    }
    parts = Array.from(options.intlSegmenter.segment(value), function(segment) {
      return segment.segment;
    });
  } else {
    parts = value.match(tokenizeIncludingWhitespace) || [];
  }
  var tokens = [];
  var prevPart = null;
  parts.forEach(function(part) {
    if (/\s/.test(part)) {
      if (prevPart == null) {
        tokens.push(part);
      } else {
        tokens.push(tokens.pop() + part);
      }
    } else if (/\s/.test(prevPart)) {
      if (tokens[tokens.length - 1] == prevPart) {
        tokens.push(tokens.pop() + part);
      } else {
        tokens.push(prevPart + part);
      }
    } else {
      tokens.push(part);
    }
    prevPart = part;
  });
  return tokens;
};
wordDiff.join = function(tokens) {
  return tokens.map(function(token, i) {
    if (i == 0) {
      return token;
    } else {
      return token.replace(/^\s+/, "");
    }
  }).join("");
};
wordDiff.postProcess = function(changes, options) {
  if (!changes || options.oneChangePerToken) {
    return changes;
  }
  var lastKeep = null;
  var insertion = null;
  var deletion = null;
  changes.forEach(function(change) {
    if (change.added) {
      insertion = change;
    } else if (change.removed) {
      deletion = change;
    } else {
      if (insertion || deletion) {
        dedupeWhitespaceInChangeObjects(lastKeep, deletion, insertion, change);
      }
      lastKeep = change;
      insertion = null;
      deletion = null;
    }
  });
  if (insertion || deletion) {
    dedupeWhitespaceInChangeObjects(lastKeep, deletion, insertion, null);
  }
  return changes;
};
function dedupeWhitespaceInChangeObjects(startKeep, deletion, insertion, endKeep) {
  if (deletion && insertion) {
    var oldWsPrefix = deletion.value.match(/^\s*/)[0];
    var oldWsSuffix = deletion.value.match(/\s*$/)[0];
    var newWsPrefix = insertion.value.match(/^\s*/)[0];
    var newWsSuffix = insertion.value.match(/\s*$/)[0];
    if (startKeep) {
      var commonWsPrefix = longestCommonPrefix(oldWsPrefix, newWsPrefix);
      startKeep.value = replaceSuffix(startKeep.value, newWsPrefix, commonWsPrefix);
      deletion.value = removePrefix(deletion.value, commonWsPrefix);
      insertion.value = removePrefix(insertion.value, commonWsPrefix);
    }
    if (endKeep) {
      var commonWsSuffix = longestCommonSuffix(oldWsSuffix, newWsSuffix);
      endKeep.value = replacePrefix(endKeep.value, newWsSuffix, commonWsSuffix);
      deletion.value = removeSuffix(deletion.value, commonWsSuffix);
      insertion.value = removeSuffix(insertion.value, commonWsSuffix);
    }
  } else if (insertion) {
    if (startKeep) {
      insertion.value = insertion.value.replace(/^\s*/, "");
    }
    if (endKeep) {
      endKeep.value = endKeep.value.replace(/^\s*/, "");
    }
  } else if (startKeep && endKeep) {
    var newWsFull = endKeep.value.match(/^\s*/)[0], delWsStart = deletion.value.match(/^\s*/)[0], delWsEnd = deletion.value.match(/\s*$/)[0];
    var newWsStart = longestCommonPrefix(newWsFull, delWsStart);
    deletion.value = removePrefix(deletion.value, newWsStart);
    var newWsEnd = longestCommonSuffix(removePrefix(newWsFull, newWsStart), delWsEnd);
    deletion.value = removeSuffix(deletion.value, newWsEnd);
    endKeep.value = replacePrefix(endKeep.value, newWsFull, newWsEnd);
    startKeep.value = replaceSuffix(startKeep.value, newWsFull, newWsFull.slice(0, newWsFull.length - newWsEnd.length));
  } else if (endKeep) {
    var endKeepWsPrefix = endKeep.value.match(/^\s*/)[0];
    var deletionWsSuffix = deletion.value.match(/\s*$/)[0];
    var overlap = maximumOverlap(deletionWsSuffix, endKeepWsPrefix);
    deletion.value = removeSuffix(deletion.value, overlap);
  } else if (startKeep) {
    var startKeepWsSuffix = startKeep.value.match(/\s*$/)[0];
    var deletionWsPrefix = deletion.value.match(/^\s*/)[0];
    var _overlap = maximumOverlap(startKeepWsSuffix, deletionWsPrefix);
    deletion.value = removePrefix(deletion.value, _overlap);
  }
}
var wordWithSpaceDiff = new Diff();
wordWithSpaceDiff.tokenize = function(value) {
  var regex = new RegExp("(\\r?\\n)|[".concat(extendedWordChars, "]+|[^\\S\\n\\r]+|[^").concat(extendedWordChars, "]"), "ug");
  return value.match(regex) || [];
};
function diffWordsWithSpace(oldStr, newStr, options) {
  return wordWithSpaceDiff.diff(oldStr, newStr, options);
}
var lineDiff = new Diff();
lineDiff.tokenize = function(value, options) {
  if (options.stripTrailingCr) {
    value = value.replace(/\r\n/g, "\n");
  }
  var retLines = [], linesAndNewlines = value.split(/(\n|\r\n)/);
  if (!linesAndNewlines[linesAndNewlines.length - 1]) {
    linesAndNewlines.pop();
  }
  for (var i = 0; i < linesAndNewlines.length; i++) {
    var line = linesAndNewlines[i];
    if (i % 2 && !options.newlineIsToken) {
      retLines[retLines.length - 1] += line;
    } else {
      retLines.push(line);
    }
  }
  return retLines;
};
lineDiff.equals = function(left, right, options) {
  if (options.ignoreWhitespace) {
    if (!options.newlineIsToken || !left.includes("\n")) {
      left = left.trim();
    }
    if (!options.newlineIsToken || !right.includes("\n")) {
      right = right.trim();
    }
  } else if (options.ignoreNewlineAtEof && !options.newlineIsToken) {
    if (left.endsWith("\n")) {
      left = left.slice(0, -1);
    }
    if (right.endsWith("\n")) {
      right = right.slice(0, -1);
    }
  }
  return Diff.prototype.equals.call(this, left, right, options);
};
function diffLines(oldStr, newStr, callback) {
  return lineDiff.diff(oldStr, newStr, callback);
}
var sentenceDiff = new Diff();
sentenceDiff.tokenize = function(value) {
  return value.split(/(\S.+?[.!?])(?=\s+|$)/);
};
var cssDiff = new Diff();
cssDiff.tokenize = function(value) {
  return value.split(/([{}:;,]|\s+)/);
};
function _typeof(o) {
  "@babel/helpers - typeof";
  return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o2) {
    return typeof o2;
  } : function(o2) {
    return o2 && "function" == typeof Symbol && o2.constructor === Symbol && o2 !== Symbol.prototype ? "symbol" : typeof o2;
  }, _typeof(o);
}
var jsonDiff = new Diff();
jsonDiff.useLongestToken = true;
jsonDiff.tokenize = lineDiff.tokenize;
jsonDiff.castInput = function(value, options) {
  var undefinedReplacement = options.undefinedReplacement, _options$stringifyRep = options.stringifyReplacer, stringifyReplacer = _options$stringifyRep === void 0 ? function(k, v) {
    return typeof v === "undefined" ? undefinedReplacement : v;
  } : _options$stringifyRep;
  return typeof value === "string" ? value : JSON.stringify(canonicalize(value, null, null, stringifyReplacer), stringifyReplacer, "  ");
};
jsonDiff.equals = function(left, right, options) {
  return Diff.prototype.equals.call(jsonDiff, left.replace(/,([\r\n])/g, "$1"), right.replace(/,([\r\n])/g, "$1"), options);
};
function canonicalize(obj, stack, replacementStack, replacer, key) {
  stack = stack || [];
  replacementStack = replacementStack || [];
  if (replacer) {
    obj = replacer(key, obj);
  }
  var i;
  for (i = 0; i < stack.length; i += 1) {
    if (stack[i] === obj) {
      return replacementStack[i];
    }
  }
  var canonicalizedObj;
  if ("[object Array]" === Object.prototype.toString.call(obj)) {
    stack.push(obj);
    canonicalizedObj = new Array(obj.length);
    replacementStack.push(canonicalizedObj);
    for (i = 0; i < obj.length; i += 1) {
      canonicalizedObj[i] = canonicalize(obj[i], stack, replacementStack, replacer, key);
    }
    stack.pop();
    replacementStack.pop();
    return canonicalizedObj;
  }
  if (obj && obj.toJSON) {
    obj = obj.toJSON();
  }
  if (_typeof(obj) === "object" && obj !== null) {
    stack.push(obj);
    canonicalizedObj = {};
    replacementStack.push(canonicalizedObj);
    var sortedKeys = [], _key;
    for (_key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, _key)) {
        sortedKeys.push(_key);
      }
    }
    sortedKeys.sort();
    for (i = 0; i < sortedKeys.length; i += 1) {
      _key = sortedKeys[i];
      canonicalizedObj[_key] = canonicalize(obj[_key], stack, replacementStack, replacer, _key);
    }
    stack.pop();
    replacementStack.pop();
  } else {
    canonicalizedObj = obj;
  }
  return canonicalizedObj;
}
var arrayDiff = new Diff();
arrayDiff.tokenize = function(value) {
  return value.slice();
};
arrayDiff.join = arrayDiff.removeEmpty = function(value) {
  return value;
};

// src/client/diff-engine.ts
function detectDiffLanguage(filePath) {
  if (!filePath) return "abap";
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".json")) return "json";
  if (/\.(?:ddls|bdef|srvd|srvb|ddlx|dcls)\.abap$/i.test(lower)) return "cds";
  return "abap";
}
function splitLinesPreserve(text) {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}
function buildRawDiffLines(beforeText, afterText) {
  const parts = diffLines(beforeText.replace(/\r\n/g, "\n"), afterText.replace(/\r\n/g, "\n"));
  const result = [];
  let oldLine = 1;
  let newLine = 1;
  for (const part of parts) {
    const lines = splitLinesPreserve(part.value);
    for (const line of lines) {
      if (part.added) {
        result.push({ kind: "add", oldLineNo: null, newLineNo: newLine++, text: line });
      } else if (part.removed) {
        result.push({ kind: "del", oldLineNo: oldLine++, newLineNo: null, text: line });
      } else {
        result.push({ kind: "context", oldLineNo: oldLine++, newLineNo: newLine++, text: line });
      }
    }
  }
  return result;
}
function computeVisibleMask(lines, contextLines, showAll, expandedGapIds) {
  if (showAll || lines.length === 0) return lines.map(() => true);
  const visible = new Array(lines.length).fill(false);
  let hasChanges = false;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].kind !== "context") {
      hasChanges = true;
      const start = Math.max(0, i - contextLines);
      const end = Math.min(lines.length - 1, i + contextLines);
      for (let j = start; j <= end; j++) visible[j] = true;
    }
  }
  if (!hasChanges) {
    return lines.map((_, idx) => idx < 50);
  }
  if (expandedGapIds && expandedGapIds.size > 0) {
    let i = 0;
    while (i < lines.length) {
      if (visible[i]) {
        i++;
        continue;
      }
      const start = i;
      while (i < lines.length && !visible[i]) i++;
      const gapId = `gap-${start}-${i}`;
      if (expandedGapIds.has(gapId)) {
        for (let j = start; j < i; j++) visible[j] = true;
      }
    }
  }
  return visible;
}
var CONTEXT_RE = /^\s*(?:METHOD\s+([A-Za-z0-9_~/-]+)|FORM\s+([A-Za-z0-9_/-]+)|FUNCTION\s+([A-Za-z0-9_/-]+)|CLASS\s+([A-Za-z0-9_/-]+)\s+(?:IMPLEMENTATION|DEFINITION)|INTERFACE\s+([A-Za-z0-9_/-]+)|(?:PUBLIC|PROTECTED|PRIVATE)\s+SECTION|DEFINE\s+BEHAVIOR\s+FOR\s+([A-Za-z0-9_/-]+)|(?:ACTION|DETERMINATION|VALIDATION)\s+([A-Za-z0-9_/-]+)|MAPPING\s+FOR\s+([A-Za-z0-9_/-]+)|(?:DEFINE|EXTEND)\s+(?:ROOT\s+)?(?:VIEW(?:\s+ENTITY)?|TABLE\s+FUNCTION|STRUCTURE|TABLE)\s+([A-Za-z0-9_/-]+)|START-OF-SELECTION|END-OF-SELECTION|INITIALIZATION|AT\s+SELECTION-SCREEN|MODULE\s+([A-Za-z0-9_/-]+))/i;
var OUTLINE_SKIP_RE = /^\s*(?:ENDMETHOD|ENDFORM|ENDFUNCTION|ENDCLASS|ENDINTERFACE|ENDMODULE|CLASS\s+[A-Za-z0-9_/-]+\s+(?:DEFINITION\s+)?(?:DEFERRED|LOAD))\b/i;
function matchOutlineHeading(rawLine) {
  const trimmed = rawLine.trim();
  if (!trimmed || trimmed.startsWith("*") || trimmed.startsWith('"') || trimmed.startsWith("//")) {
    return null;
  }
  if (OUTLINE_SKIP_RE.test(trimmed)) return null;
  const m = CONTEXT_RE.exec(trimmed);
  if (!m) return null;
  const upper = trimmed.toUpperCase();
  if (m[1]) return { kind: "method", label: `METHOD ${m[1]}` };
  if (m[2]) return { kind: "form", label: `FORM ${m[2]}` };
  if (m[3]) return { kind: "function", label: `FUNCTION ${m[3]}` };
  if (m[4]) return { kind: "class", label: `CLASS ${m[4]}` };
  if (m[5]) return { kind: "interface", label: `INTERFACE ${m[5]}` };
  if (/^(PUBLIC|PROTECTED|PRIVATE)\s+SECTION\b/i.test(upper)) {
    return {
      kind: "section",
      label: upper.startsWith("PUBLIC") ? "PUBLIC SECTION" : upper.startsWith("PROTECTED") ? "PROTECTED SECTION" : "PRIVATE SECTION"
    };
  }
  if (m[6]) return { kind: "cds", label: `BEHAVIOR ${m[6]}` };
  if (m[7]) {
    const bdefKind = upper.startsWith("ACTION") ? "ACTION" : upper.startsWith("DETERMINATION") ? "DETERMINATION" : "VALIDATION";
    return { kind: "cds", label: `${bdefKind} ${m[7]}` };
  }
  if (m[8]) return { kind: "cds", label: `MAPPING ${m[8]}` };
  if (m[9]) return { kind: "cds", label: `DEFINE ${m[9]}` };
  if (m[10]) return { kind: "module", label: `MODULE ${m[10]}` };
  if (upper.startsWith("START-OF-SELECTION")) return { kind: "event", label: "START-OF-SELECTION" };
  if (upper.startsWith("END-OF-SELECTION")) return { kind: "event", label: "END-OF-SELECTION" };
  if (upper.startsWith("INITIALIZATION")) return { kind: "event", label: "INITIALIZATION" };
  if (upper.startsWith("AT SELECTION-SCREEN")) return { kind: "event", label: "AT SELECTION-SCREEN" };
  return null;
}
function extractCodeOutline(afterText, rawDiffLines) {
  const lines = splitLinesPreserve(afterText);
  if (lines.length === 0) return [];
  const items = [];
  for (let idx = 0; idx < lines.length; idx++) {
    const matched = matchOutlineHeading(lines[idx]);
    if (!matched) continue;
    const lineNo = idx + 1;
    items.push({
      id: `outline-${lineNo}-${matched.kind}`,
      label: matched.label,
      kind: matched.kind,
      lineNo,
      additions: 0,
      deletions: 0
    });
  }
  if (items.length === 0 || !rawDiffLines || rawDiffLines.length === 0) {
    return items;
  }
  const findOwnerIndex = (anchorNewLine) => {
    let owner = -1;
    for (let i = 0; i < items.length; i++) {
      if (items[i].lineNo <= anchorNewLine) owner = i;
      else break;
    }
    return owner >= 0 ? owner : 0;
  };
  let lastNewLine = 0;
  for (const row of rawDiffLines) {
    if (row.newLineNo !== null) {
      lastNewLine = row.newLineNo;
    }
    if (row.kind === "add" && row.newLineNo !== null) {
      const owner = findOwnerIndex(row.newLineNo);
      items[owner].additions++;
    } else if (row.kind === "del") {
      const anchor = Math.max(1, lastNewLine + 1);
      const owner = findOwnerIndex(anchor);
      items[owner].deletions++;
    }
  }
  return items;
}
function detectAbapContextLabel(lines, fromIndex) {
  const limit = Math.min(lines.length - 1, Math.max(0, fromIndex));
  for (let i = limit; i >= 0; i--) {
    const raw = lines[i].text.trim();
    if (!raw || raw.startsWith("*") || raw.startsWith('"') || raw.startsWith("//")) continue;
    const m = CONTEXT_RE.exec(raw);
    if (!m) continue;
    const upper = raw.toUpperCase();
    if (m[1]) return `METHOD ${m[1]}`;
    if (m[2]) return `FORM ${m[2]}`;
    if (m[3]) return `FUNCTION ${m[3]}`;
    if (m[4]) return `CLASS ${m[4]}`;
    if (m[5]) return `INTERFACE ${m[5]}`;
    if (/^(PUBLIC|PROTECTED|PRIVATE)\s+SECTION/i.test(upper)) {
      return upper.startsWith("PUBLIC") ? "PUBLIC SECTION" : upper.startsWith("PROTECTED") ? "PROTECTED SECTION" : "PRIVATE SECTION";
    }
    if (m[6]) return `BEHAVIOR ${m[6]}`;
    if (m[7]) {
      const bdefKind = upper.startsWith("ACTION") ? "ACTION" : upper.startsWith("DETERMINATION") ? "DETERMINATION" : "VALIDATION";
      return `${bdefKind} ${m[7]}`;
    }
    if (m[8]) return `MAPPING ${m[8]}`;
    if (m[9]) return `DEFINE ${m[9]}`;
    if (m[10]) return `MODULE ${m[10]}`;
    if (upper.startsWith("START-OF-SELECTION")) return "START-OF-SELECTION";
    if (upper.startsWith("END-OF-SELECTION")) return "END-OF-SELECTION";
    if (upper.startsWith("INITIALIZATION")) return "INITIALIZATION";
    if (upper.startsWith("AT SELECTION-SCREEN")) return "AT SELECTION-SCREEN";
  }
  return void 0;
}
function computeIntralineSpans(oldLine, newLine) {
  if (!oldLine || !newLine) return null;
  if (oldLine === newLine) return null;
  if (oldLine.length > 800 || newLine.length > 800) return null;
  const parts = diffWordsWithSpace(oldLine, newLine);
  let unchangedChars = 0;
  const left = [];
  const right = [];
  for (const part of parts) {
    if (part.removed) {
      left.push({ text: part.value, changed: true });
    } else if (part.added) {
      right.push({ text: part.value, changed: true });
    } else {
      unchangedChars += part.value.length;
      left.push({ text: part.value, changed: false });
      right.push({ text: part.value, changed: false });
    }
  }
  const minLen = Math.min(oldLine.length, newLine.length);
  if (minLen > 0 && unchangedChars / minLen < 0.25) {
    return null;
  }
  return { left, right };
}
function lineSimilarity(a, b) {
  const ta = a.trim().toLowerCase();
  const tb = b.trim().toLowerCase();
  if (!ta || !tb) return 0;
  if (ta === tb) return 1;
  const tokA = ta.match(/[a-z0-9_]+|[^\s]/g) ?? [];
  const tokB = tb.match(/[a-z0-9_]+|[^\s]/g) ?? [];
  if (tokA.length === 0 || tokB.length === 0) return 0;
  const countsB = /* @__PURE__ */ new Map();
  for (const t of tokB) countsB.set(t, (countsB.get(t) ?? 0) + 1);
  let shared = 0;
  for (const t of tokA) {
    const c = countsB.get(t) ?? 0;
    if (c > 0) {
      shared++;
      countsB.set(t, c - 1);
    }
  }
  return 2 * shared / (tokA.length + tokB.length);
}
function alignBlockPairs(dels, adds) {
  if (dels.length === 0 || adds.length === 0) return [];
  if (dels.length === adds.length) {
    return dels.map((_, idx) => [idx, idx]);
  }
  if (dels.length > 20 || adds.length > 20) {
    const n = Math.min(dels.length, adds.length);
    return Array.from({ length: n }, (_, idx) => [idx, idx]);
  }
  const pairs = [];
  let nextAddStart = 0;
  for (let d = 0; d < dels.length && nextAddStart < adds.length; d++) {
    let bestAdd = -1;
    let bestScore = 0.38;
    for (let a = nextAddStart; a < adds.length; a++) {
      const score = lineSimilarity(dels[d].text, adds[a].text);
      if (score > bestScore) {
        bestScore = score;
        bestAdd = a;
      }
    }
    if (bestAdd !== -1) {
      pairs.push([d, bestAdd]);
      nextAddStart = bestAdd + 1;
    }
  }
  return pairs;
}
function buildUnifiedRowsFromRaw(raw, options = {}) {
  const mask = computeVisibleMask(
    raw,
    options.contextLines ?? 3,
    options.showAll ?? false,
    options.expandedGapIds
  );
  const rows = [];
  let i = 0;
  let hunkCounter = 0;
  let inChange = false;
  while (i < raw.length) {
    if (!mask[i]) {
      inChange = false;
      const start = i;
      while (i < raw.length && !mask[i]) i++;
      const contextLabel = detectAbapContextLabel(raw, i < raw.length ? i : start);
      rows.push({
        kind: "gap",
        oldLineNo: null,
        newLineNo: null,
        text: `\u5DF2\u6298\u53E0 ${i - start} \u884C\u672A\u4FEE\u6539\u4EE3\u7801`,
        hiddenCount: i - start,
        gapId: `gap-${start}-${i}`,
        contextLabel
      });
      continue;
    }
    if (raw[i].kind === "context") {
      inChange = false;
      rows.push(raw[i]);
      i++;
      continue;
    }
    const hunkNum = !inChange ? ++hunkCounter : void 0;
    inChange = true;
    const dels = [];
    const adds = [];
    while (i < raw.length && mask[i] && raw[i].kind === "del") {
      dels.push(raw[i]);
      i++;
    }
    while (i < raw.length && mask[i] && raw[i].kind === "add") {
      adds.push(raw[i]);
      i++;
    }
    const delHighlights = new Array(dels.length);
    const addHighlights = new Array(adds.length);
    for (const [dIdx, aIdx] of alignBlockPairs(dels, adds)) {
      const spans = computeIntralineSpans(dels[dIdx].text, adds[aIdx].text);
      if (spans) {
        delHighlights[dIdx] = spans.left;
        addHighlights[aIdx] = spans.right;
      }
    }
    let emittedHunk = false;
    for (let k = 0; k < dels.length; k++) {
      rows.push({
        ...dels[k],
        highlights: delHighlights[k],
        ...hunkNum && !emittedHunk ? { hunkStart: hunkNum } : {}
      });
      emittedHunk = true;
    }
    for (let k = 0; k < adds.length; k++) {
      rows.push({
        ...adds[k],
        highlights: addHighlights[k],
        ...hunkNum && !emittedHunk ? { hunkStart: hunkNum } : {}
      });
      emittedHunk = true;
    }
  }
  return rows;
}
function buildSplitRowsFromRaw(raw, options = {}) {
  const mask = computeVisibleMask(
    raw,
    options.contextLines ?? 3,
    options.showAll ?? false,
    options.expandedGapIds
  );
  const rows = [];
  let i = 0;
  let hunkCounter = 0;
  let inChange = false;
  while (i < raw.length) {
    if (!mask[i]) {
      inChange = false;
      const start = i;
      while (i < raw.length && !mask[i]) i++;
      const contextLabel = detectAbapContextLabel(raw, i < raw.length ? i : start);
      rows.push({
        kind: "gap",
        leftLineNo: null,
        leftText: `\u5DF2\u6298\u53E0 ${i - start} \u884C\u672A\u4FEE\u6539\u4EE3\u7801`,
        leftKind: "context",
        rightLineNo: null,
        rightText: "",
        rightKind: "context",
        hiddenCount: i - start,
        gapId: `gap-${start}-${i}`,
        contextLabel
      });
      continue;
    }
    if (raw[i].kind === "context") {
      inChange = false;
      rows.push({
        kind: "row",
        leftLineNo: raw[i].oldLineNo,
        leftText: raw[i].text,
        leftKind: "context",
        rightLineNo: raw[i].newLineNo,
        rightText: raw[i].text,
        rightKind: "context"
      });
      i++;
      continue;
    }
    const hunkNum = !inChange ? ++hunkCounter : void 0;
    inChange = true;
    const dels = [];
    const adds = [];
    while (i < raw.length && mask[i] && raw[i].kind === "del") {
      dels.push(raw[i]);
      i++;
    }
    while (i < raw.length && mask[i] && raw[i].kind === "add") {
      adds.push(raw[i]);
      i++;
    }
    const pairs = alignBlockPairs(dels, adds);
    let dCursor = 0;
    let aCursor = 0;
    let emittedHunk = false;
    const pushPairRow = (d, a) => {
      const spans = d && a ? computeIntralineSpans(d.text, a.text) : null;
      rows.push({
        kind: "row",
        leftLineNo: d ? d.oldLineNo : null,
        leftText: d ? d.text : "",
        leftKind: d ? "del" : "empty",
        leftHighlights: spans?.left,
        rightLineNo: a ? a.newLineNo : null,
        rightText: a ? a.text : "",
        rightKind: a ? "add" : "empty",
        rightHighlights: spans?.right,
        ...!emittedHunk && hunkNum ? { hunkStart: hunkNum } : {}
      });
      emittedHunk = true;
    };
    for (const [dIdx, aIdx] of pairs) {
      while (dCursor < dIdx && aCursor < aIdx) {
        pushPairRow(dels[dCursor++], adds[aCursor++]);
      }
      while (dCursor < dIdx) {
        pushPairRow(dels[dCursor++], void 0);
      }
      while (aCursor < aIdx) {
        pushPairRow(void 0, adds[aCursor++]);
      }
      pushPairRow(dels[dIdx], adds[aIdx]);
      dCursor = dIdx + 1;
      aCursor = aIdx + 1;
    }
    while (dCursor < dels.length || aCursor < adds.length) {
      pushPairRow(dels[dCursor++], adds[aCursor++]);
    }
  }
  return rows;
}
var ABAP_KEYWORDS = /* @__PURE__ */ new Set([
  "REPORT",
  "PROGRAM",
  "INCLUDE",
  "FUNCTION",
  "ENDFUNCTION",
  "CLASS",
  "ENDCLASS",
  "INTERFACE",
  "ENDINTERFACE",
  "METHOD",
  "ENDMETHOD",
  "FORM",
  "ENDFORM",
  "MODULE",
  "ENDMODULE",
  "DEFINITION",
  "IMPLEMENTATION",
  "PUBLIC",
  "PROTECTED",
  "PRIVATE",
  "SECTION",
  "CREATE",
  "INHERITING",
  "FROM",
  "FOR",
  "TESTING",
  "RISK",
  "LEVEL",
  "DURATION",
  "METHODS",
  "CLASS-METHODS",
  "DATA",
  "CLASS-DATA",
  "CONSTANTS",
  "TYPES",
  "BEGIN",
  "END",
  "OF",
  "FIELD-SYMBOLS",
  "FIELD-SYMBOL",
  "STATICS",
  "PARAMETERS",
  "SELECT-OPTIONS",
  "TABLES",
  "IMPORTING",
  "EXPORTING",
  "CHANGING",
  "RETURNING",
  "RAISING",
  "EXCEPTIONS",
  "TYPE",
  "LIKE",
  "REF",
  "TO",
  "TABLE",
  "STANDARD",
  "SORTED",
  "HASHED",
  "WITH",
  "KEY",
  "VALUE",
  "CORRESPONDING",
  "CONV",
  "CAST",
  "EXACT",
  "NEW",
  "COND",
  "SWITCH",
  "LET",
  "IN",
  "FINAL",
  "REDUCE",
  "FILTER",
  "BASE",
  "OPTIONAL",
  "DEFAULT",
  "INIT",
  "NEXT",
  "THEN",
  "UNTIL",
  "LINES",
  "LINE_EXISTS",
  "LINE_INDEX",
  "THROW",
  "RESUMABLE",
  "IF",
  "ELSEIF",
  "ELSE",
  "ENDIF",
  "CASE",
  "WHEN",
  "OTHERS",
  "ENDCASE",
  "DO",
  "ENDDO",
  "WHILE",
  "ENDWHILE",
  "LOOP",
  "AT",
  "INTO",
  "ASSIGNING",
  "REFERENCE",
  "ENDLOOP",
  "SELECT",
  "SINGLE",
  "UP",
  "ROWS",
  "WHERE",
  "ORDER",
  "BY",
  "GROUP",
  "HAVING",
  "JOIN",
  "INNER",
  "LEFT",
  "ON",
  "ENDSELECT",
  "DISTINCT",
  "UNION",
  "ALL",
  "ENTRIES",
  "TRANSPORTING",
  "NO",
  "FIELDS",
  "BINARY",
  "SEARCH",
  "INSERT",
  "UPDATE",
  "MODIFY",
  "DELETE",
  "APPEND",
  "CLEAR",
  "REFRESH",
  "FREE",
  "SORT",
  "READ",
  "TRY",
  "CATCH",
  "CLEANUP",
  "ENDTRY",
  "RAISE",
  "EXCEPTION",
  "MESSAGE",
  "SHORTDUMP",
  "CALL",
  "PERFORM",
  "SUBMIT",
  "RETURN",
  "EXIT",
  "CONTINUE",
  "CHECK",
  "ASSERT",
  "AND",
  "OR",
  "NOT",
  "IS",
  "INITIAL",
  "BOUND",
  "ASSIGNED",
  "EQ",
  "NE",
  "LT",
  "LE",
  "GT",
  "GE",
  "ABAP_TRUE",
  "ABAP_FALSE",
  "SY-SUBRC",
  "SY-TABIX",
  "ME",
  "SUPER",
  "START-OF-SELECTION",
  "END-OF-SELECTION",
  "INITIALIZATION",
  // RAP / EML & CDS DDL / BDEF
  "ENTITIES",
  "ENTITY",
  "COMMIT",
  "REPORTED",
  "FAILED",
  "MAPPED",
  "LOCAL",
  "MODE",
  "PRIVILEGED",
  "EXECUTE",
  "ACTION",
  "ASSOCIATION",
  "COMPOSITION",
  "PARENT",
  "ROOT",
  "LINK",
  "RESULT",
  "DEFINE",
  "VIEW",
  "PROJECTION",
  "EXTEND",
  "ANNOTATE",
  "METADATA",
  "PROVIDER",
  "CONTRACT",
  "AS",
  "MANAGED",
  "UNMANAGED",
  "UNIQUE",
  "BEHAVIOR",
  "LOCK",
  "MASTER",
  "AUTHORIZATION",
  "ETAG",
  "DETERMINATION",
  "VALIDATION",
  "SAVE",
  "DRAFT",
  "USE",
  "MAPPING",
  "ALIAS",
  "KEY"
]);
function tokenizeAbapLine(line) {
  if (!line) return [];
  if (line.startsWith("*")) {
    return [{ kind: "comment", text: line }];
  }
  const tokens = [];
  const regex = /("(?:.*)$)|('(?:''|[^'])*')|(`(?:``|[^`])*`)|(\|(?:\\.|[^|])*\|)|(\b[A-Za-z_][A-Za-z0-9_-]*\b)|(\b\d+\b)/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: "plain", text: line.slice(lastIdx, match.index) });
    }
    if (match[1] !== void 0) {
      tokens.push({ kind: "comment", text: match[1] });
    } else if (match[2] !== void 0 || match[3] !== void 0 || match[4] !== void 0) {
      tokens.push({ kind: "string", text: match[0] });
    } else if (match[5] !== void 0) {
      const upper = match[5].toUpperCase();
      tokens.push({
        kind: ABAP_KEYWORDS.has(upper) ? "keyword" : "plain",
        text: match[5]
      });
    } else if (match[6] !== void 0) {
      tokens.push({ kind: "number", text: match[6] });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < line.length) {
    tokens.push({ kind: "plain", text: line.slice(lastIdx) });
  }
  return tokens;
}
function tokenizeCdsLine(line) {
  if (!line) return [];
  const tokens = [];
  const regex = /(\/\/.*$)|(\/\*[\s\S]*?\*\/)|(@[A-Za-z_][A-Za-z0-9_.]*)|('(?:''|[^'])*')|(\b[A-Za-z_][A-Za-z0-9_-]*\b)|(\b\d+\b)/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: "plain", text: line.slice(lastIdx, match.index) });
    }
    if (match[1] !== void 0 || match[2] !== void 0) {
      tokens.push({ kind: "comment", text: match[0] });
    } else if (match[3] !== void 0) {
      tokens.push({ kind: "annotation", text: match[3] });
    } else if (match[4] !== void 0) {
      tokens.push({ kind: "string", text: match[4] });
    } else if (match[5] !== void 0) {
      const upper = match[5].toUpperCase();
      tokens.push({
        kind: ABAP_KEYWORDS.has(upper) ? "keyword" : "plain",
        text: match[5]
      });
    } else if (match[6] !== void 0) {
      tokens.push({ kind: "number", text: match[6] });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < line.length) {
    tokens.push({ kind: "plain", text: line.slice(lastIdx) });
  }
  return tokens;
}
function tokenizeJsonLine(line) {
  if (!line) return [];
  const tokens = [];
  const regex = /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*")|(\b(?:true|false|null)\b)|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;
  let lastIdx = 0;
  let match;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: "plain", text: line.slice(lastIdx, match.index) });
    }
    if (match[1] !== void 0) {
      tokens.push({ kind: "annotation", text: match[1] });
    } else if (match[2] !== void 0) {
      tokens.push({ kind: "string", text: match[2] });
    } else if (match[3] !== void 0) {
      tokens.push({ kind: "keyword", text: match[3] });
    } else if (match[4] !== void 0) {
      tokens.push({ kind: "number", text: match[4] });
    }
    lastIdx = regex.lastIndex;
  }
  if (lastIdx < line.length) {
    tokens.push({ kind: "plain", text: line.slice(lastIdx) });
  }
  return tokens;
}
function tokenizeCodeLine(line, language = "abap") {
  if (language === "json") return tokenizeJsonLine(line);
  if (language === "cds") return tokenizeCdsLine(line);
  return tokenizeAbapLine(line);
}
function mergeTokensWithHighlights(line, highlights, language = "abap") {
  const tokens = tokenizeCodeLine(line, language);
  if (tokens.length === 0) return [];
  if (!highlights || highlights.length === 0) {
    return tokens.map((t) => ({ kind: t.kind, changed: false, text: t.text }));
  }
  const result = [];
  let tokIdx = 0;
  let tokOffset = 0;
  let spanIdx = 0;
  let spanOffset = 0;
  while (tokIdx < tokens.length && spanIdx < highlights.length) {
    const tok = tokens[tokIdx];
    const span = highlights[spanIdx];
    const tokRemain = tok.text.length - tokOffset;
    const spanRemain = span.text.length - spanOffset;
    const take = Math.min(tokRemain, spanRemain);
    if (take > 0) {
      result.push({
        kind: tok.kind,
        changed: span.changed,
        text: tok.text.slice(tokOffset, tokOffset + take)
      });
    }
    tokOffset += take;
    spanOffset += take;
    if (tokOffset >= tok.text.length) {
      tokIdx++;
      tokOffset = 0;
    }
    if (spanOffset >= span.text.length) {
      spanIdx++;
      spanOffset = 0;
    }
  }
  while (tokIdx < tokens.length) {
    const tok = tokens[tokIdx];
    if (tokOffset < tok.text.length) {
      result.push({ kind: tok.kind, changed: false, text: tok.text.slice(tokOffset) });
    }
    tokIdx++;
    tokOffset = 0;
  }
  return result;
}

// src/client/ObjectHistoryDrawer.tsx
var import_react3 = require("react");
var import_jsx_runtime3 = require("react/jsx-runtime");
var SOURCE_LABEL = {
  baseline: "\u57FA\u7EBF",
  external: "\u5916\u90E8",
  ai: "AI",
  other: "\u63D0\u4EA4"
};
function formatDateTime(iso) {
  try {
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getMonth() + 1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return iso;
  }
}
function ObjectHistoryDrawer({
  filePath,
  activePair,
  onSelectDiffPair,
  onClearHistoryDiff,
  onClose
}) {
  const [commits, setCommits] = (0, import_react3.useState)([]);
  const [loading, setLoading] = (0, import_react3.useState)(false);
  const [error, setError] = (0, import_react3.useState)(null);
  const [pickA, setPickA] = (0, import_react3.useState)("");
  const [pickB, setPickB] = (0, import_react3.useState)("");
  (0, import_react3.useEffect)(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void abapDiffApi.getFileHistory(filePath, 50).then((res) => {
      if (cancelled) return;
      setCommits(res.commits);
      if (res.commits.length >= 2) {
        setPickA(res.commits[1].commitHash);
        setPickB(res.commits[0].commitHash);
      } else {
        setPickA("");
        setPickB("");
      }
    }).catch((err) => {
      if (cancelled) return;
      setError(err instanceof Error ? err.message : String(err));
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [filePath]);
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-history-drawer", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-history-head", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("strong", { children: [
          "\u63D0\u4EA4\u5386\u53F2 (",
          commits.length,
          ")"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "span",
          {
            style: {
              fontSize: 11,
              color: "var(--abap-text-3)",
              fontFamily: "var(--abap-mono)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap"
            },
            children: filePath
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }, children: [
        pickA && pickB && pickA !== pickB && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
          "button",
          {
            type: "button",
            className: "abap-diff-btn sm primary",
            onClick: () => onSelectDiffPair(
              pickA,
              pickB,
              `${pickA.slice(0, 7)} \u2194 ${pickB.slice(0, 7)}`
            ),
            children: [
              "\u5BF9\u6BD4 ",
              pickA.slice(0, 7),
              "..",
              pickB.slice(0, 7)
            ]
          }
        ),
        activePair && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "abap-diff-btn sm", onClick: onClearHistoryDiff, children: "\u8FD4\u56DE\u5F53\u524D" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("button", { type: "button", className: "abap-diff-btn sm ghost", onClick: onClose, children: "\u5173\u95ED" })
      ] })
    ] }),
    loading ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 11.5, padding: "6px 2px", color: "var(--abap-text-3)" }, children: "\u52A0\u8F7D\u4E2D\u2026" }) : error ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 11.5, padding: "6px 2px", color: "var(--abap-err)" }, children: error }) : commits.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 11.5, padding: "6px 2px", color: "var(--abap-text-3)" }, children: "\u6682\u65E0\u63D0\u4EA4\u5386\u53F2" }) : /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "abap-history-list", children: commits.map((c, idx) => {
      const prevCommit = commits[idx + 1]?.commitHash;
      const isSelected = activePair?.to === c.commitHash && (!prevCommit || activePair?.from === prevCommit);
      return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
        "div",
        {
          className: `abap-history-row ${isSelected ? "active" : ""}`,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: `abap-history-badge kind-${c.sourceKind}`, children: c.toolName || SOURCE_LABEL[c.sourceKind] }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("code", { className: "abap-history-hash", children: c.shortHash }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-history-date", children: formatDateTime(c.date) }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-history-msg", title: c.message, children: c.message }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-history-actions", children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${pickA === c.commitHash ? "active" : "ghost"}`,
                  onClick: () => setPickA(c.commitHash),
                  title: "\u8BBE\u4E3A\u65E7\u7248\u672C A",
                  children: "A"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${pickB === c.commitHash ? "active" : "ghost"}`,
                  onClick: () => setPickB(c.commitHash),
                  title: "\u8BBE\u4E3A\u65B0\u7248\u672C B",
                  children: "B"
                }
              ),
              prevCommit && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  onClick: () => onSelectDiffPair(
                    prevCommit,
                    c.commitHash,
                    `${c.shortHash} (${c.toolName || SOURCE_LABEL[c.sourceKind]})`
                  ),
                  children: "\u67E5\u770B"
                }
              )
            ] })
          ]
        },
        c.commitHash
      );
    }) })
  ] });
}

// src/client/prompt-templates.ts
var DEFAULT_TR_KEY = "abap-diff:default-transport";
function readDefaultTransportPref() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(DEFAULT_TR_KEY) ?? "";
    }
  } catch {
  }
  return "";
}
function writeDefaultTransportPref(tr) {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const cleaned = tr.trim().toUpperCase();
      if (cleaned) window.localStorage.setItem(DEFAULT_TR_KEY, cleaned);
      else window.localStorage.removeItem(DEFAULT_TR_KEY);
    }
  } catch {
  }
}
function formatObjLine(r) {
  const inc = r.includeType ? ` (${r.includeType})` : "";
  const tr = r.transport ? ` \xB7 TR: ${r.transport}` : "";
  return `- [${r.serverName}] ${r.objectType} ${r.objectName}${inc}${tr}`;
}
function buildBatchActivatePrompt(files, defaultTr = readDefaultTransportPref()) {
  const inactive = files.filter((f) => f.active === false);
  const targets = inactive.length > 0 ? inactive : files;
  return [
    `\u8BF7\u5E2E\u6211\u5728 SAP \u7CFB\u7EDF\u4E2D\u6309\u4F9D\u8D56\u987A\u5E8F\u6279\u91CF\u6FC0\u6D3B\u4EE5\u4E0B ABAP \u5BF9\u8C61\uFF0C\u5E76\u786E\u8BA4\u6FC0\u6D3B\u540E\u65E0\u8BED\u6CD5\u9519\u8BEF\u6216\u9057\u6F0F\u4F9D\u8D56\uFF1A`,
    ...defaultTr ? [`- \u4F18\u5148\u5173\u8054\u4F20\u8F93\u8BF7\u6C42\uFF08TR\uFF09\uFF1A\`${defaultTr}\``] : [],
    "",
    ...targets.map(formatObjLine)
  ].join("\n");
}
function buildFixQualityPrompt(files) {
  const issues = files.filter((f) => {
    const q = f.quality;
    if (!q) return false;
    return [q.syntax, q.atc, q.unitTest].some(
      (b) => b && (b.status === "fail" || b.status === "error" || b.status === "warn")
    );
  });
  const targets = issues.length > 0 ? issues : files;
  return [
    `\u8BF7\u5E2E\u6211\u9010\u4E00\u4FEE\u590D\u4EE5\u4E0B ABAP \u5BF9\u8C61\u7684\u8BED\u6CD5 / ATC / \u5355\u5143\u6D4B\u8BD5\u95EE\u9898\uFF0C\u4FEE\u590D\u540E\u91CD\u65B0\u8FD0\u884C\u5BF9\u5E94\u68C0\u67E5\u9A8C\u8BC1\u5168\u90E8\u901A\u8FC7\uFF1A`,
    "",
    ...targets.map((r) => {
      const notes = [];
      if (r.quality?.syntax && r.quality.syntax.status !== "pass") {
        notes.push(`\u8BED\u6CD5: ${r.quality.syntax.summary}`);
      }
      if (r.quality?.atc && r.quality.atc.status !== "pass") {
        notes.push(`ATC: ${r.quality.atc.summary}`);
      }
      if (r.quality?.unitTest && r.quality.unitTest.status !== "pass") {
        notes.push(`\u5355\u6D4B: ${r.quality.unitTest.summary}`);
      }
      return `${formatObjLine(r)}${notes.length > 0 ? ` \u2014 \u95EE\u9898: ${notes.join(" | ")}` : ""}`;
    })
  ].join("\n");
}
function buildAddUnitTestsPrompt(files, extra) {
  const testable = files.filter(
    (f) => ["CLAS", "PROG", "FUGR", "FUNC"].includes(f.objectType.toUpperCase())
  );
  const targets = testable.length > 0 ? testable : files;
  return [
    `\u8BF7\u4E3A\u4EE5\u4E0B\u4FEE\u6539\u8FC7\u7684 ABAP \u5BF9\u8C61\u8865\u5145\u6216\u5B8C\u5584 ABAP Unit \u5355\u5143\u6D4B\u8BD5\uFF08\u8986\u76D6\u6838\u5FC3\u6B63\u5E38\u5206\u652F\u4E0E\u8FB9\u754C\u5F02\u5E38\u5206\u652F\uFF09\uFF0C\u5199\u5B8C\u540E\u8FD0\u884C RunUnitTests \u9A8C\u8BC1\u901A\u8FC7\uFF1A`,
    ...targets.map(formatObjLine),
    ...extra?.methodNames && extra.methodNames.length > 0 ? ["", `\u672C\u6B21\u91CD\u70B9\u6539\u52A8\u7ED3\u6784\uFF1A${extra.methodNames.join("\u3001")}`] : [],
    ...extra?.unifiedPatch?.trim() ? ["", "```diff", extra.unifiedPatch.trim().slice(0, 4e3), "```"] : []
  ].join("\n");
}
function buildTsChecklistPrompt(sessionTitle, files, defaultTr = readDefaultTransportPref()) {
  return [
    `\u8BF7\u6839\u636E\u4EE5\u4E0B ABAP \u53D8\u66F4\u6E05\u5355\uFF0C\u5E2E\u6211\u6574\u7406\u4E00\u4EFD\u53EF\u76F4\u63A5\u7C98\u8D34\u5230\u6280\u672F\u8BBE\u8BA1\u8BF4\u660E\u4E66\uFF08TS\uFF09\u6216\u63D0\u6D4B\u5355\u7684\u300C\u5F00\u53D1\u5BF9\u8C61\u6E05\u5355 & \u81EA\u6D4B\u8981\u70B9\u300D\uFF1A`,
    `- \u9700\u6C42/\u4F1A\u8BDD\uFF1A${sessionTitle}`,
    ...defaultTr ? [`- \u4F20\u8F93\u8BF7\u6C42\uFF08TR\uFF09\uFF1A\`${defaultTr}\``] : [],
    "",
    "| \u7CFB\u7EDF | \u5BF9\u8C61\u7C7B\u578B | \u5BF9\u8C61\u540D | \u53D8\u66F4\u7C7B\u578B | TR | \u6FC0\u6D3B | \u589E\u5220\u884C |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...files.map(
      (r) => `| ${r.serverName} | ${r.objectType} | ${r.objectName}${r.includeType ? `.${r.includeType}` : ""} | ${r.changeKind} | ${r.transport || defaultTr || "-"} | ${r.active === true ? "\u5DF2\u6FC0\u6D3B" : r.active === false ? "\u672A\u6FC0\u6D3B" : "-"} | +${r.additions}/-${r.deletions} |`
    )
  ].join("\n");
}

// src/client/DiffViewer.tsx
var import_jsx_runtime4 = require("react/jsx-runtime");
var VIEW_MODE_KEY = "abap-diff:view-mode";
var WRAP_LINES_KEY = "abap-diff:wrap-lines";
var INITIAL_RENDER_LIMIT = 400;
var RENDER_CHUNK_STEP = 400;
function readViewModePref() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const saved = window.localStorage.getItem(VIEW_MODE_KEY);
      if (saved === "unified" || saved === "source" || saved === "split") return saved;
    }
  } catch {
  }
  return "split";
}
function readWrapLinesPref() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(WRAP_LINES_KEY) !== "false";
    }
  } catch {
  }
  return true;
}
function renderWithSearchHits(text, queryLower) {
  if (!queryLower) return text;
  const lower = text.toLowerCase();
  const parts = [];
  let pos = 0;
  let idx = lower.indexOf(queryLower, pos);
  if (idx === -1) return text;
  while (idx !== -1) {
    if (idx > pos) parts.push(text.slice(pos, idx));
    parts.push(
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("mark", { className: "abap-diff-find-hit", children: text.slice(idx, idx + queryLower.length) }, `${idx}-${pos}`)
    );
    pos = idx + queryLower.length;
    idx = lower.indexOf(queryLower, pos);
  }
  if (pos < text.length) parts.push(text.slice(pos));
  return parts;
}
function AbapHighlightedText({
  text,
  highlights,
  sideKind,
  searchQueryLower,
  language
}) {
  const segments = (0, import_react4.useMemo)(
    () => mergeTokensWithHighlights(text, highlights, language),
    [text, highlights, language]
  );
  if (segments.length === 0) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(import_jsx_runtime4.Fragment, { children: "\xA0" });
  const inlineCls = sideKind === "add" ? "abap-diff-inline-add" : sideKind === "del" ? "abap-diff-inline-del" : "";
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(import_jsx_runtime4.Fragment, { children: segments.map((seg, idx) => {
    const clsParts = [];
    if (seg.kind !== "plain") clsParts.push(`abap-tok-${seg.kind}`);
    if (seg.changed && inlineCls) clsParts.push(inlineCls);
    const content = searchQueryLower ? renderWithSearchHits(seg.text, searchQueryLower) : seg.text;
    if (clsParts.length === 0) {
      return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(import_react4.default.Fragment, { children: content }, idx);
    }
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: clsParts.join(" "), children: content }, idx);
  }) });
}
function DiffViewer({
  sessionId,
  record,
  diff: diff2,
  loading,
  error,
  onReconcileFile,
  onQualityCheckFile,
  onInspectMcpEvent,
  onOpenInExplorer
}) {
  const [viewMode, setViewMode] = (0, import_react4.useState)(readViewModePref);
  const [wrapLines, setWrapLines] = (0, import_react4.useState)(readWrapLinesPref);
  const [showAll, setShowAll] = (0, import_react4.useState)(false);
  const [expandedGapIds, setExpandedGapIds] = (0, import_react4.useState)(() => /* @__PURE__ */ new Set());
  const [renderLimit, setRenderLimit] = (0, import_react4.useState)(INITIAL_RENDER_LIMIT);
  const [activeHunk, setActiveHunk] = (0, import_react4.useState)(0);
  const [copiedLabel, setCopiedLabel] = (0, import_react4.useState)(null);
  const [findOpen, setFindOpen] = (0, import_react4.useState)(false);
  const [findQuery, setFindQuery] = (0, import_react4.useState)("");
  const [activeFindIdx, setActiveFindIdx] = (0, import_react4.useState)(0);
  const [liveDriftMode, setLiveDriftMode] = (0, import_react4.useState)(false);
  const [liveDriftDiff, setLiveDriftDiff] = (0, import_react4.useState)(null);
  const [liveDriftLoading, setLiveDriftLoading] = (0, import_react4.useState)(false);
  const [liveDriftError, setLiveDriftError] = (0, import_react4.useState)(null);
  const [reconcilingFile, setReconcilingFile] = (0, import_react4.useState)(false);
  const [checkingQuality, setCheckingQuality] = (0, import_react4.useState)(false);
  const [copyMenuOpen, setCopyMenuOpen] = (0, import_react4.useState)(false);
  const [historyOpen, setHistoryOpen] = (0, import_react4.useState)(false);
  const [historyPair, setHistoryPair] = (0, import_react4.useState)(null);
  const [historyDiff, setHistoryDiff] = (0, import_react4.useState)(null);
  const [historyLoading, setHistoryLoading] = (0, import_react4.useState)(false);
  const [historyError, setHistoryError] = (0, import_react4.useState)(null);
  const [impactOpen, setImpactOpen] = (0, import_react4.useState)(false);
  const [impactLoading, setImpactLoading] = (0, import_react4.useState)(false);
  const [impactError, setImpactError] = (0, import_react4.useState)(null);
  const [impactData, setImpactData] = (0, import_react4.useState)(null);
  const [highlightedLineNo, setHighlightedLineNo] = (0, import_react4.useState)(null);
  const scrollRef = (0, import_react4.useRef)(null);
  const findInputRef = (0, import_react4.useRef)(null);
  const copyMenuRef = (0, import_react4.useRef)(null);
  const impactMenuRef = (0, import_react4.useRef)(null);
  const pendingScrollHunkRef = (0, import_react4.useRef)(null);
  const pendingScrollLineRef = (0, import_react4.useRef)(null);
  const language = (0, import_react4.useMemo)(() => detectDiffLanguage(record.filePath), [record.filePath]);
  (0, import_react4.useEffect)(() => {
    if (!copyMenuOpen && !impactOpen) return;
    const onPointerDown = (e) => {
      if (copyMenuOpen && copyMenuRef.current && !copyMenuRef.current.contains(e.target)) {
        setCopyMenuOpen(false);
      }
      if (impactOpen && impactMenuRef.current && !impactMenuRef.current.contains(e.target)) {
        setImpactOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [copyMenuOpen, impactOpen]);
  const activeDiff = liveDriftMode ? liveDriftDiff : historyPair ? historyDiff : diff2;
  const activeLoading = liveDriftMode ? liveDriftLoading : historyPair ? historyLoading : loading;
  const activeError = liveDriftMode ? liveDriftError : historyPair ? historyError : error;
  const diffIdentity = `${record.filePath}:${liveDriftMode ? "live" : historyPair ? `hist-${historyPair.from}-${historyPair.to}` : "session"}:${activeDiff?.baseCommit ?? ""}:${activeDiff?.headCommit ?? ""}`;
  (0, import_react4.useEffect)(() => {
    setExpandedGapIds(/* @__PURE__ */ new Set());
    setRenderLimit(INITIAL_RENDER_LIMIT);
    setActiveHunk(0);
    setActiveFindIdx(0);
    setHighlightedLineNo(null);
    pendingScrollHunkRef.current = null;
    pendingScrollLineRef.current = null;
  }, [diffIdentity]);
  (0, import_react4.useEffect)(() => {
    setLiveDriftMode(false);
    setLiveDriftDiff(null);
    setLiveDriftError(null);
    setHistoryOpen(false);
    setHistoryPair(null);
    setHistoryDiff(null);
    setHistoryError(null);
    setImpactOpen(false);
    setImpactData(null);
    setImpactError(null);
  }, [sessionId, record.filePath]);
  const handleSelectHistoryPair = async (fromCommit, toCommit, label) => {
    setLiveDriftMode(false);
    setHistoryPair({ from: fromCommit, to: toCommit, label });
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await abapDiffApi.getHistoryDiff(record.filePath, fromCommit, toCommit);
      setHistoryDiff(res.diff);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : String(err));
    } finally {
      setHistoryLoading(false);
    }
  };
  const handleClearHistoryDiff = () => {
    setHistoryPair(null);
    setHistoryDiff(null);
    setHistoryError(null);
  };
  const handleToggleImpact = async () => {
    if (impactOpen) {
      setImpactOpen(false);
      return;
    }
    setImpactOpen(true);
    if (impactData || impactLoading) return;
    setImpactLoading(true);
    setImpactError(null);
    try {
      const parentMatch = /^[^/]+\/FUGR\/([^/]+)\/[^/]+\.func\.abap$/i.exec(record.filePath);
      const res = await abapDiffApi.getObjectImpact({
        serverName: record.serverName,
        objectType: record.objectType,
        objectName: record.objectName,
        objectUrl: record.objectUrl,
        parent: parentMatch ? decodeURIComponent(parentMatch[1]) : void 0
      });
      setImpactData(res);
    } catch (err) {
      setImpactError(err instanceof Error ? err.message : String(err));
    } finally {
      setImpactLoading(false);
    }
  };
  const handleQualitySingle = async () => {
    if (!onQualityCheckFile || checkingQuality) return;
    setCheckingQuality(true);
    try {
      await onQualityCheckFile(record.filePath);
    } finally {
      setCheckingQuality(false);
    }
  };
  const toggleLiveDrift = async () => {
    if (liveDriftMode) {
      setLiveDriftMode(false);
      return;
    }
    if (!sessionId) return;
    setLiveDriftMode(true);
    setLiveDriftLoading(true);
    setLiveDriftError(null);
    try {
      const res = await abapDiffApi.getLiveDrift(sessionId, record.filePath);
      setLiveDriftDiff(res.diff);
    } catch (err) {
      setLiveDriftError(err instanceof Error ? err.message : String(err));
    } finally {
      setLiveDriftLoading(false);
    }
  };
  const handleReconcileSingle = async () => {
    if (!onReconcileFile || reconcilingFile) return;
    setReconcilingFile(true);
    try {
      await onReconcileFile(record.filePath);
      if (liveDriftMode && sessionId) {
        const res = await abapDiffApi.getLiveDrift(sessionId, record.filePath);
        setLiveDriftDiff(res.diff);
      }
    } finally {
      setReconcilingFile(false);
    }
  };
  const changeViewMode = (mode) => {
    setViewMode(mode);
    setActiveFindIdx(0);
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(VIEW_MODE_KEY, mode);
      }
    } catch {
    }
  };
  const toggleWrapLines = () => {
    setWrapLines((prev) => {
      const next = !prev;
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.setItem(WRAP_LINES_KEY, next ? "true" : "false");
        }
      } catch {
      }
      return next;
    });
  };
  const rawLines = (0, import_react4.useMemo)(() => {
    if (!activeDiff) return [];
    return buildRawDiffLines(activeDiff.beforeText, activeDiff.afterText);
  }, [activeDiff]);
  const isDeletedSourceFallback = Boolean(activeDiff?.changeKind === "D" && !liveDriftMode);
  const pureSourceText = (0, import_react4.useMemo)(() => {
    if (!activeDiff) return "";
    return isDeletedSourceFallback ? activeDiff.beforeText : activeDiff.afterText;
  }, [activeDiff, isDeletedSourceFallback]);
  const sourceLines = (0, import_react4.useMemo)(() => {
    if (!pureSourceText) return [];
    const normalized = pureSourceText.replace(/\r\n/g, "\n");
    const arr = normalized.split("\n");
    if (arr.length > 0 && arr[arr.length - 1] === "") arr.pop();
    return arr;
  }, [pureSourceText]);
  const outlineItems = (0, import_react4.useMemo)(() => {
    if (!pureSourceText) return [];
    return extractCodeOutline(
      pureSourceText,
      viewMode === "source" || isDeletedSourceFallback ? void 0 : rawLines
    );
  }, [pureSourceText, viewMode, isDeletedSourceFallback, rawLines]);
  const splitRows = (0, import_react4.useMemo)(() => {
    if (!activeDiff || viewMode !== "split") return [];
    return buildSplitRowsFromRaw(rawLines, {
      contextLines: 3,
      showAll,
      expandedGapIds
    });
  }, [activeDiff, viewMode, rawLines, showAll, expandedGapIds]);
  const unifiedRows = (0, import_react4.useMemo)(() => {
    if (!activeDiff || viewMode !== "unified") return [];
    return buildUnifiedRowsFromRaw(rawLines, {
      contextLines: 3,
      showAll,
      expandedGapIds
    });
  }, [activeDiff, viewMode, rawLines, showAll, expandedGapIds]);
  const activeRowsCount = viewMode === "source" ? sourceLines.length : viewMode === "split" ? splitRows.length : unifiedRows.length;
  const searchQueryLower = findOpen ? findQuery.trim().toLowerCase() : "";
  const effectiveLimit = searchQueryLower ? activeRowsCount : renderLimit;
  const visibleSplitRows = (0, import_react4.useMemo)(
    () => splitRows.slice(0, effectiveLimit),
    [splitRows, effectiveLimit]
  );
  const visibleUnifiedRows = (0, import_react4.useMemo)(
    () => unifiedRows.slice(0, effectiveLimit),
    [unifiedRows, effectiveLimit]
  );
  const visibleSourceLines = (0, import_react4.useMemo)(
    () => sourceLines.slice(0, effectiveLimit),
    [sourceLines, effectiveLimit]
  );
  const hiddenRowCount = Math.max(0, activeRowsCount - effectiveLimit);
  const totalHunks = (0, import_react4.useMemo)(() => {
    if (viewMode === "source") return 0;
    const rows = viewMode === "split" ? splitRows : unifiedRows;
    let maxHunk = 0;
    for (const row of rows) {
      if (row.hunkStart && row.hunkStart > maxHunk) maxHunk = row.hunkStart;
    }
    return maxHunk;
  }, [viewMode, splitRows, unifiedRows]);
  const expandGap = (gapId) => {
    if (!gapId) {
      setShowAll(true);
      return;
    }
    setExpandedGapIds((prev) => {
      const next = new Set(prev);
      next.add(gapId);
      return next;
    });
  };
  const jumpToLine = (lineNo) => {
    setHighlightedLineNo(lineNo);
    pendingScrollLineRef.current = lineNo;
    if (viewMode !== "source" && !showAll) {
      setShowAll(true);
    }
    if (viewMode === "source") {
      if (lineNo > effectiveLimit) setRenderLimit(lineNo + 120);
    } else if (viewMode === "split") {
      const idx = splitRows.findIndex(
        (r) => r.kind === "row" && (r.rightLineNo === lineNo || r.leftLineNo === lineNo)
      );
      if (idx >= effectiveLimit) setRenderLimit(idx + 120);
      else if (idx === -1 && lineNo > effectiveLimit) setRenderLimit(lineNo + 120);
    } else {
      const idx = unifiedRows.findIndex(
        (r) => r.kind !== "gap" && (r.newLineNo === lineNo || r.oldLineNo === lineNo)
      );
      if (idx >= effectiveLimit) setRenderLimit(idx + 120);
      else if (idx === -1 && lineNo > effectiveLimit) setRenderLimit(lineNo + 120);
    }
  };
  (0, import_react4.useEffect)(() => {
    const targetLine = pendingScrollLineRef.current;
    if (targetLine === null) return;
    const container = scrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-line-no="${targetLine}"]`);
    if (el && typeof el.scrollIntoView === "function") {
      pendingScrollLineRef.current = null;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      const timer2 = setTimeout(() => {
        setHighlightedLineNo((cur) => cur === targetLine ? null : cur);
      }, 1300);
      return () => clearTimeout(timer2);
    }
    if (viewMode === "split" && showAll) {
      const idx = splitRows.findIndex(
        (r) => r.kind === "row" && (r.rightLineNo === targetLine || r.leftLineNo === targetLine)
      );
      if (idx >= renderLimit) setRenderLimit(idx + 120);
    } else if (viewMode === "unified" && showAll) {
      const idx = unifiedRows.findIndex(
        (r) => r.kind !== "gap" && (r.newLineNo === targetLine || r.oldLineNo === targetLine)
      );
      if (idx >= renderLimit) setRenderLimit(idx + 120);
    } else if (viewMode === "source" && targetLine > renderLimit) {
      setRenderLimit(targetLine + 120);
    }
  }, [
    visibleSplitRows,
    visibleUnifiedRows,
    visibleSourceLines,
    splitRows,
    unifiedRows,
    viewMode,
    renderLimit,
    showAll,
    highlightedLineNo
  ]);
  const jumpToHunk = (direction) => {
    if (totalHunks === 0) return;
    const activeRows = viewMode === "split" ? splitRows : unifiedRows;
    const next = activeHunk === 0 ? direction > 0 ? 1 : totalHunks : (activeHunk - 1 + direction + totalHunks) % totalHunks + 1;
    setActiveHunk(next);
    pendingScrollHunkRef.current = next;
    const targetRowIdx = activeRows.findIndex((r) => r.hunkStart === next);
    if (targetRowIdx >= effectiveLimit) {
      setRenderLimit(targetRowIdx + 120);
      return;
    }
    const container = scrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-hunk="${next}"]`);
    if (el && typeof el.scrollIntoView === "function") {
      pendingScrollHunkRef.current = null;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  };
  (0, import_react4.useEffect)(() => {
    const targetHunk = pendingScrollHunkRef.current;
    if (targetHunk === null) return;
    const container = scrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-hunk="${targetHunk}"]`);
    if (el && typeof el.scrollIntoView === "function") {
      pendingScrollHunkRef.current = null;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [visibleSplitRows, visibleUnifiedRows, activeHunk]);
  const findHitsCount = (0, import_react4.useMemo)(() => {
    if (!searchQueryLower) return 0;
    let count = 0;
    if (viewMode === "source") {
      for (const line of visibleSourceLines) {
        if (line.toLowerCase().includes(searchQueryLower)) count++;
      }
    } else if (viewMode === "split") {
      for (const r of visibleSplitRows) {
        if (r.kind === "gap") continue;
        if (r.leftText.toLowerCase().includes(searchQueryLower)) count++;
        if (r.rightText.toLowerCase().includes(searchQueryLower)) count++;
      }
    } else {
      for (const r of visibleUnifiedRows) {
        if (r.kind === "gap") continue;
        if (r.text.toLowerCase().includes(searchQueryLower)) count++;
      }
    }
    return count;
  }, [searchQueryLower, viewMode, visibleSplitRows, visibleUnifiedRows, visibleSourceLines]);
  (0, import_react4.useEffect)(() => {
    const container = scrollRef.current;
    if (!container) return;
    const marks = container.querySelectorAll("mark.abap-diff-find-hit");
    marks.forEach((m, i) => {
      if (i === activeFindIdx) m.classList.add("active");
      else m.classList.remove("active");
    });
  }, [activeFindIdx, searchQueryLower, visibleSplitRows, visibleUnifiedRows, visibleSourceLines]);
  const jumpToFindHit = (direction) => {
    const container = scrollRef.current;
    if (!container) return;
    const marks = container.querySelectorAll("mark.abap-diff-find-hit");
    if (marks.length === 0) return;
    const nextIdx = (activeFindIdx + direction + marks.length) % marks.length;
    setActiveFindIdx(nextIdx);
    const el = marks[nextIdx];
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const copyText = (text, label) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedLabel(label);
      setTimeout(() => setCopiedLabel(null), 1500);
    });
  };
  const buildReviewPrompt = () => {
    if (!activeDiff) return "";
    const activeLabel = record.active === true ? "\u5DF2\u6FC0\u6D3B" : record.active === false ? "\u672A\u6FC0\u6D3B" : "\u672A\u77E5";
    return [
      `\u8BF7\u5E2E\u6211 Code Review \u4EE5\u4E0B SAP ABAP \u5BF9\u8C61\u53D8\u66F4\uFF0C\u68C0\u67E5\u8BED\u6CD5\u89C4\u8303\u3001\u6F5C\u5728 Bug\u3001\u6027\u80FD\u4E0E\u6F0F\u6FC0\u6D3B\u98CE\u9669\uFF1A`,
      `- \u7CFB\u7EDF\uFF1A${record.serverName}`,
      `- \u5BF9\u8C61\uFF1A${record.objectType} ${record.objectName}${record.includeType ? ` (${record.includeType})` : ""}`,
      `- \u53D8\u66F4\u7C7B\u578B\uFF1A${record.changeKind} (+${activeDiff.additions} / -${activeDiff.deletions})`,
      `- \u6FC0\u6D3B\u72B6\u6001\uFF1A${activeLabel}${record.transport ? ` \xB7 TR: ${record.transport}` : ""}`,
      ``,
      "```diff",
      activeDiff.unifiedPatch.trim(),
      "```"
    ].join("\n");
  };
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    "div",
    {
      className: "abap-diff-viewer",
      tabIndex: -1,
      onKeyDown: (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
          e.preventDefault();
          setFindOpen(true);
          setTimeout(() => findInputRef.current?.focus(), 20);
        }
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-viewer-header", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `abap-diff-kind-tag abap-diff-kind-${record.changeKind}`, children: record.changeKind }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-viewer-title", children: [
              record.objectType,
              " ",
              record.objectName,
              record.includeType ? ` (${record.includeType})` : ""
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-meta-pill", children: record.serverName }),
            record.active === true && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-meta-pill active-ok", children: "\u5DF2\u6FC0\u6D3B" }),
            record.active === false && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-meta-pill active-warn", children: "\u672A\u6FC0\u6D3B" }),
            record.transport && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-meta-pill", children: record.transport }),
            record.externalPreEdit && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
              "span",
              {
                className: "abap-diff-meta-pill external",
                title: "\u4FEE\u6539\u524D\u68C0\u6D4B\u5230 SAP \u670D\u52A1\u5668\u4E0A\u6709\u672A\u540C\u6B65\u7684\u4EBA\u5DE5\u6539\u52A8\uFF0C\u5DF2\u81EA\u52A8\u5206\u79BB\u57FA\u7EBF",
                children: "\u542B\u5916\u90E8\u57FA\u7EBF"
              }
            ),
            record.syncStatus?.drifted === true && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
              "span",
              {
                className: "abap-diff-meta-pill drift",
                title: `\u4E0A\u6B21\u6821\u9A8C: ${record.syncStatus.checkedAt}\uFF0CSAP \u7EBF\u4E0A\u6E90\u7801\u4E0E AI \u7EC8\u7248\u5B58\u5728\u5DEE\u5F02`,
                children: [
                  "\u7EBF\u4E0A\u5DF2\u53D8 (+",
                  record.syncStatus.driftAdditions ?? 0,
                  "/-",
                  record.syncStatus.driftDeletions ?? 0,
                  ")"
                ]
              }
            ),
            record.syncStatus?.drifted === false && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
              "span",
              {
                className: "abap-diff-meta-pill active-ok",
                title: `\u4E0A\u6B21\u6821\u9A8C: ${record.syncStatus.checkedAt}\uFF0C\u4E0E SAP \u7EBF\u4E0A\u7248\u672C\u4E00\u81F4`,
                children: "\u4E0E\u7EBF\u4E0A\u4E00\u81F4"
              }
            ),
            [
              ["syntax", "\u8BED\u6CD5"],
              ["atc", "ATC"],
              ["unitTest", "\u5355\u6D4B"]
            ].map(([kind, label]) => {
              const badge = record.quality?.[kind];
              if (!badge) return null;
              const icon = badge.status === "pass" ? "\u2713" : badge.status === "warn" ? "\u26A0" : "\u2717";
              const clickable = Boolean(badge.mcpEventId && onInspectMcpEvent);
              return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                "button",
                {
                  type: "button",
                  disabled: !clickable,
                  className: `abap-quality-pill status-${badge.status} ${badge.stale ? "stale" : ""}`,
                  onClick: () => {
                    if (badge.mcpEventId && onInspectMcpEvent) {
                      onInspectMcpEvent(badge.mcpEventId);
                    }
                  },
                  title: badge.stale ? `${label}: ${badge.summary}\uFF08\u68C0\u67E5\u540E\u4EE3\u7801\u5DF2\u518D\u6B21\u4FEE\u6539\uFF0C\u7ED3\u679C\u53EF\u80FD\u5DF2\u8FC7\u671F\uFF09${clickable ? " \u2014 \u70B9\u51FB\u67E5\u770B MCP \u8BE6\u60C5" : ""}` : `${label}: ${badge.summary} (${badge.checkedAt})${clickable ? " \u2014 \u70B9\u51FB\u67E5\u770B MCP \u8BE6\u60C5" : ""}`,
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                      label,
                      " ",
                      icon,
                      " ",
                      badge.summary
                    ] }),
                    badge.stale && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-quality-stale-tag", children: "\u5DF2\u6539" })
                  ]
                },
                kind
              );
            }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stats", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stat-add", children: [
                "+",
                activeDiff?.additions ?? record.additions
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stat-del", children: [
                "-",
                activeDiff?.deletions ?? record.deletions
              ] })
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-toolbar-right", children: [
            sessionId && record.changeKind !== "D" && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-pill-group", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-group-btn ${liveDriftMode ? "active" : ""}`,
                  onClick: () => void toggleLiveDrift(),
                  title: "\u53EA\u8BFB\u62C9\u53D6 SAP \u7EBF\u4E0A\u5B9E\u65F6\u6E90\u7801\uFF0C\u5BF9\u6BD4 AI \u7EC8\u7248 vs SAP \u5F53\u524D\u7EBF\u4E0A\u7248\u672C",
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("svg", { width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "8", cy: "8", r: "5.5" }),
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M5.5 8h5M8 5.5v5", strokeLinecap: "round" })
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: liveDriftMode ? "\u8FD4\u56DE\u6539\u52A8" : "\u7EBF\u4E0A\u5BF9\u6BD4" })
                  ]
                }
              ),
              onReconcileFile && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  disabled: reconcilingFile,
                  className: "abap-diff-group-btn icon-only",
                  onClick: () => void handleReconcileSingle(),
                  title: "\u5237\u65B0\u6B64\u5BF9\u8C61\u7684 SAP \u7EBF\u4E0A\u6FC0\u6D3B\u72B6\u6001\u4E0E\u5DEE\u5F02",
                  children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                    "svg",
                    {
                      width: "12",
                      height: "12",
                      viewBox: "0 0 16 16",
                      fill: "none",
                      stroke: "currentColor",
                      strokeWidth: "1.7",
                      className: reconcilingFile ? "abap-spin" : void 0,
                      "aria-hidden": "true",
                      children: [
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.4-3.7", strokeLinecap: "round" }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M13.5 2.5v3h-3", strokeLinecap: "round", strokeLinejoin: "round" })
                      ]
                    }
                  )
                }
              )
            ] }),
            totalHunks > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-hunk-nav", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-hunk-btn",
                  onClick: () => jumpToHunk(-1),
                  title: "\u4E0A\u4E00\u5904\u53D8\u66F4",
                  children: "\u2191"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-hunk-counter", children: activeHunk > 0 ? `${activeHunk}/${totalHunks}` : `${totalHunks} \u5904` }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-hunk-btn",
                  onClick: () => jumpToHunk(1),
                  title: "\u4E0B\u4E00\u5904\u53D8\u66F4",
                  children: "\u2193"
                }
              )
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-segmented", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-seg-btn ${viewMode === "split" ? "active" : ""}`,
                  onClick: () => changeViewMode("split"),
                  title: "\u5DE6\u53F3\u5206\u680F\u5BF9\u6BD4",
                  children: "\u5206\u680F"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-seg-btn ${viewMode === "unified" ? "active" : ""}`,
                  onClick: () => changeViewMode("unified"),
                  title: "\u884C\u5185\u5408\u5E76\u5BF9\u6BD4",
                  children: "\u884C\u5185"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-seg-btn ${viewMode === "source" ? "active" : ""}`,
                  onClick: () => changeViewMode("source"),
                  title: "\u7EAF\u51C0\u67E5\u770B\u6700\u65B0\u6E90\u7801",
                  children: "\u6E90\u7801"
                }
              )
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-pill-group", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-group-btn ${historyOpen ? "active" : ""}`,
                  onClick: () => setHistoryOpen((v) => !v),
                  title: "\u67E5\u770B\u8BE5\u5BF9\u8C61\u7684\u8DE8\u4F1A\u8BDD\u7248\u672C\u53D8\u66F4\u7F16\u5E74\u53F2\u4E0E\u5386\u53F2\u5BF9\u6BD4",
                  children: "\u5386\u53F2"
                }
              ),
              sessionId && record.changeKind !== "D" && onQualityCheckFile && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  disabled: checkingQuality,
                  className: "abap-diff-group-btn",
                  onClick: () => void handleQualitySingle(),
                  title: "\u539F\u5730\u53EA\u8BFB\u91CD\u8DD1 Syntax / ATC / ABAP Unit \u68C0\u67E5",
                  children: checkingQuality ? "\u91CD\u68C0\u4E2D\u2026" : "\u91CD\u68C0"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { ref: impactMenuRef, className: "abap-diff-menu-wrap", children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                  "button",
                  {
                    type: "button",
                    className: `abap-diff-group-btn ${impactOpen ? "active" : ""}`,
                    onClick: () => void handleToggleImpact(),
                    title: "\u53EA\u8BFB\u67E5\u8BE2 SAP Where-Used / CDS \u4F9D\u8D56\u5F71\u54CD\u9762",
                    children: "\u5F71\u54CD\u9762"
                  }
                ),
                impactOpen && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-menu-popover", style: { minWidth: 270, maxWidth: 360, padding: 8 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 11.5, fontWeight: 700, marginBottom: 6, display: "flex", justifyContent: "space-between" }, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                      "\u5F71\u54CD\u9762\u4E0E\u4F9D\u8D56 (",
                      impactData?.references.length ?? 0,
                      ")"
                    ] }),
                    impactData?.toolUsed && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { opacity: 0.6, fontWeight: 400 }, children: impactData.toolUsed })
                  ] }),
                  impactLoading ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { fontSize: 12, opacity: 0.72, padding: "6px 2px" }, children: "\u6B63\u5728\u67E5\u8BE2 SAP \u5F15\u7528\u5173\u7CFB\u2026" }) : impactError ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { fontSize: 12, color: "#ef4444", padding: "4px 2px" }, children: impactError }) : !impactData || impactData.references.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { fontSize: 12, opacity: 0.72, padding: "4px 2px" }, children: impactData?.rawText?.trim() ? impactData.rawText.slice(0, 240) : "\u672A\u68C0\u7D22\u5230\u5916\u90E8\u5F15\u7528\u5BF9\u8C61\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { maxHeight: 240, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }, children: impactData.references.map((r, i) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                    "button",
                    {
                      type: "button",
                      className: "abap-diff-menu-item",
                      onClick: () => {
                        onOpenInExplorer?.(r);
                        setImpactOpen(false);
                      },
                      title: "\u5728\u300CSAP \u901F\u67E5\u300D\u4E2D\u6253\u5F00\u67E5\u770B\u6E90\u7801",
                      children: [
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { fontFamily: "ui-monospace, monospace", fontWeight: 600 }, children: [
                          r.objectType,
                          " ",
                          r.objectName
                        ] }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-menu-hint", children: r.description ? r.description.slice(0, 22) : r.packageName || "\u67E5\u770B" })
                      ]
                    },
                    `${r.objectType}:${r.objectName}:${i}`
                  )) })
                ] })
              ] })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-pill-group", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-group-btn ${!wrapLines ? "active" : ""}`,
                  onClick: toggleWrapLines,
                  title: wrapLines ? "\u5F53\u524D\u81EA\u52A8\u6298\u884C\uFF0C\u70B9\u51FB\u5207\u6362\u6A2A\u5411\u6EDA\u52A8" : "\u5F53\u524D\u6A2A\u5411\u6EDA\u52A8\uFF0C\u70B9\u51FB\u5207\u6362\u81EA\u52A8\u6298\u884C",
                  children: wrapLines ? "\u6298\u884C" : "\u4E0D\u6298\u884C"
                }
              ),
              viewMode !== "source" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-group-btn ${showAll ? "active" : ""}`,
                  onClick: () => {
                    setShowAll((v) => !v);
                    setExpandedGapIds(/* @__PURE__ */ new Set());
                    setRenderLimit(INITIAL_RENDER_LIMIT);
                  },
                  title: showAll ? "\u5207\u6362\u56DE\u4EC5\u663E\u793A\u53D8\u66F4\u9644\u8FD1\u4E0A\u4E0B\u6587" : "\u5C55\u5F00\u5168\u90E8\u672A\u4FEE\u6539\u4E0A\u4E0B\u6587\u4EE3\u7801",
                  children: showAll ? "\u4EC5\u53D8\u66F4" : "\u5168\u89C8"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-group-btn ${findOpen ? "active" : ""}`,
                  onClick: () => {
                    setFindOpen((v) => {
                      const next = !v;
                      if (next) setTimeout(() => findInputRef.current?.focus(), 20);
                      return next;
                    });
                  },
                  title: "\u5728\u5F53\u524D\u4EE3\u7801\u4E2D\u67E5\u627E (Ctrl+F)",
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("svg", { width: "11.5", height: "11.5", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.7", "aria-hidden": "true", children: [
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u67E5\u627E" })
                  ]
                }
              )
            ] }),
            (activeDiff?.beforeText || activeDiff?.afterText || activeDiff?.unifiedPatch) && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { ref: copyMenuRef, className: "abap-diff-menu-wrap", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${copiedLabel && copiedLabel !== "review" ? "copied" : ""}`,
                  onClick: () => setCopyMenuOpen((v) => !v),
                  title: "\u590D\u5236\u65E7\u6E90\u7801\u3001\u65B0\u6E90\u7801\u3001Patch \u6216\u8D28\u91CF\u4FEE\u590D\u6307\u4EE4",
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: copiedLabel === "before" ? "\u2713 \u65E7\u6E90\u7801" : copiedLabel === "after" ? "\u2713 \u65B0\u6E90\u7801" : copiedLabel === "patch" ? "\u2713 Patch" : copiedLabel === "unit" ? "\u2713 \u5355\u6D4B\u6307\u4EE4" : copiedLabel === "fix" ? "\u2713 \u4FEE\u590D\u6307\u4EE4" : "\u590D\u5236" }),
                    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("svg", { width: "10", height: "10", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M4 6l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" }) })
                  ]
                }
              ),
              copyMenuOpen && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-menu-popover", children: [
                activeDiff?.beforeText && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-menu-item",
                    onClick: () => {
                      copyText(activeDiff.beforeText, "before");
                      setCopyMenuOpen(false);
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u590D\u5236\u65E7\u6E90\u7801" }),
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-menu-hint", children: "Baseline" })
                    ]
                  }
                ),
                activeDiff?.afterText && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-menu-item",
                    onClick: () => {
                      copyText(activeDiff.afterText, "after");
                      setCopyMenuOpen(false);
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u590D\u5236\u65B0\u6E90\u7801" }),
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-menu-hint", children: "Latest" })
                    ]
                  }
                ),
                activeDiff?.unifiedPatch && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-menu-item",
                    onClick: () => {
                      copyText(activeDiff.unifiedPatch, "patch");
                      setCopyMenuOpen(false);
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u590D\u5236\u53D8\u66F4\u8865\u4E01" }),
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-menu-hint", children: ".patch" })
                    ]
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-menu-item",
                    onClick: () => {
                      const changedMethods = outlineItems.filter((it) => it.additions > 0 || it.deletions > 0).map((it) => it.label);
                      copyText(
                        buildAddUnitTestsPrompt([record], {
                          methodNames: changedMethods,
                          unifiedPatch: activeDiff?.unifiedPatch
                        }),
                        "unit"
                      );
                      setCopyMenuOpen(false);
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u8865\u5199\u5355\u6D4B\u6307\u4EE4" }),
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-menu-hint", children: "Prompt" })
                    ]
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-menu-item",
                    onClick: () => {
                      copyText(buildFixQualityPrompt([record]), "fix");
                      setCopyMenuOpen(false);
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u4FEE\u590D\u8D28\u68C0\u6307\u4EE4" }),
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-menu-hint", children: "Prompt" })
                    ]
                  }
                )
              ] })
            ] }),
            activeDiff?.unifiedPatch && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
              "button",
              {
                type: "button",
                className: `abap-diff-btn sm ${copiedLabel === "review" ? "copied" : "accent"}`,
                onClick: () => copyText(buildReviewPrompt(), "review"),
                title: "\u590D\u5236\u5305\u542B\u4E0A\u4E0B\u6587\u4E0E Diff \u7684 AI Code Review \u63D0\u793A\u8BCD",
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("svg", { width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M8 2l1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4L8 2z", strokeLinejoin: "round" }) }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: copiedLabel === "review" ? "\u2713 \u5DF2\u590D\u5236" : "AI Review" })
                ]
              }
            )
          ] })
        ] }),
        historyOpen && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          ObjectHistoryDrawer,
          {
            filePath: record.filePath,
            activePair: historyPair ? { from: historyPair.from, to: historyPair.to } : null,
            onSelectDiffPair: (from, to, label) => void handleSelectHistoryPair(from, to, label),
            onClearHistoryDiff: handleClearHistoryDiff,
            onClose: () => setHistoryOpen(false)
          }
        ),
        historyPair && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "div",
          {
            className: "abap-diff-findbar",
            style: {
              justifyContent: "space-between"
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { color: "var(--abap-accent)", fontWeight: 500 }, children: [
                "\u5386\u53F2\u5BF9\u6BD4 \xB7 ",
                historyPair.label
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  onClick: handleClearHistoryDiff,
                  children: "\u8FD4\u56DE\u5F53\u524D"
                }
              )
            ]
          }
        ),
        outlineItems.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          CodeOutlineBar,
          {
            items: outlineItems,
            isDiffMode: viewMode !== "source",
            highlightedLineNo,
            onJumpToLine: jumpToLine
          }
        ),
        findOpen && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-findbar", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-search-wrap", style: { width: 240 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-search-icon", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
            ] }) }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
              "input",
              {
                ref: findInputRef,
                type: "text",
                className: "abap-diff-search",
                placeholder: "\u5728\u5F53\u524D\u4EE3\u7801\u5BF9\u6BD4\u4E2D\u67E5\u627E\u2026",
                value: findQuery,
                onChange: (e) => {
                  setFindQuery(e.target.value);
                  setActiveFindIdx(0);
                },
                onKeyDown: (e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    jumpToFindHit(e.shiftKey ? -1 : 1);
                  } else if (e.key === "Escape") {
                    setFindOpen(false);
                  }
                }
              }
            )
          ] }),
          searchQueryLower && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { fontSize: 11, opacity: 0.78 }, children: [
            "\u547D\u4E2D ",
            findHitsCount,
            " \u884C"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-btn sm",
              disabled: findHitsCount === 0,
              onClick: () => jumpToFindHit(-1),
              children: "\u4E0A\u4E00\u4E2A"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-btn sm",
              disabled: findHitsCount === 0,
              onClick: () => jumpToFindHit(1),
              children: "\u4E0B\u4E00\u4E2A"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-btn sm",
              onClick: () => setFindOpen(false),
              children: "\u5173\u95ED"
            }
          )
        ] }),
        liveDriftMode && activeDiff && !activeLoading && !activeError && activeDiff.additions === 0 && activeDiff.deletions === 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "div",
          {
            className: "abap-diff-findbar",
            style: {
              justifyContent: "space-between"
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { color: "var(--abap-ok)", fontWeight: 500 }, children: "\u4E0E SAP \u7EBF\u4E0A\u7248\u672C\u4E00\u81F4\uFF0C\u65E0\u5916\u90E8\u5DEE\u5F02" }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  onClick: () => setLiveDriftMode(false),
                  children: "\u8FD4\u56DE\u6539\u52A8"
                }
              )
            ]
          }
        ),
        viewMode === "source" && activeDiff && !activeLoading && !activeError && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "div",
          {
            className: "abap-diff-findbar",
            style: { justifyContent: "space-between" },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `abap-diff-meta-pill ${liveDriftMode ? "active-ok" : ""}`, children: liveDriftMode ? "SAP \u7EBF\u4E0A\u6700\u65B0" : "\u672C\u5730\u8FFD\u8E2A\u7248" }),
                isDeletedSourceFallback && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { fontSize: 11.5, color: "var(--abap-warn)", fontWeight: 500 }, children: "\u5BF9\u8C61\u5DF2\u5220\u9664\uFF0C\u5F53\u524D\u5C55\u793A\u5220\u9664\u524D\u6E90\u7801" })
              ] }),
              sessionId && record.changeKind !== "D" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${liveDriftMode ? "active" : ""}`,
                  onClick: () => void toggleLiveDrift(),
                  children: liveDriftMode ? "\u5207\u56DE\u672C\u5730\u7248" : "\u540C\u6B65 SAP \u6700\u65B0"
                }
              )
            ]
          }
        ),
        activeLoading && !activeDiff ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-empty", children: liveDriftMode ? "\u6B63\u5728\u53EA\u8BFB\u62C9\u53D6 SAP \u7EBF\u4E0A\u6E90\u7801\u2026" : "\u6B63\u5728\u8BFB\u53D6\u672C\u5730 Git Diff\u2026" }) : activeError ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-empty", style: { color: "#ef4444" }, children: liveDriftMode ? `\u8BFB\u53D6 SAP \u7EBF\u4E0A\u6E90\u7801\u5931\u8D25\uFF1A${activeError}` : `\u8BFB\u53D6 Diff \u5931\u8D25\uFF1A${activeError}` }) : !activeDiff ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-empty", children: "\u672A\u627E\u5230\u53D8\u66F4\u5185\u5BB9\u3002" }) : viewMode === "source" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "div",
          {
            ref: scrollRef,
            className: `abap-diff-code-scroll ${wrapLines ? "wrap-on" : "wrap-off"}`,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("table", { className: `abap-diff-table ${wrapLines ? "wrap-on" : "wrap-off"}`, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("colgroup", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", { style: { width: 54 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", {})
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("tr", { className: "abap-diff-colhead", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { style: { textAlign: "center" }, children: "\u884C\u53F7" }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: liveDriftMode ? `${record.objectType} ${record.objectName} \xB7 SAP \u5B9E\u65F6\u6700\u65B0\u6E90\u7801` : `${record.objectType} ${record.objectName} \xB7 \u7EAF\u51C0\u6E90\u7801\u89C6\u56FE` })
                ] }) }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("tbody", { children: visibleSourceLines.map((line, idx) => {
                  const lineNo = idx + 1;
                  const isFlashed = highlightedLineNo === lineNo;
                  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                    "tr",
                    {
                      "data-line-no": lineNo,
                      className: isFlashed ? "abap-diff-line-flash" : void 0,
                      children: [
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: "abap-diff-ln", children: lineNo }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: "abap-diff-code-cell", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                          AbapHighlightedText,
                          {
                            text: line,
                            sideKind: "context",
                            searchQueryLower,
                            language
                          }
                        ) })
                      ]
                    },
                    lineNo
                  );
                }) })
              ] }),
              hiddenRowCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-chunk-bar", children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                  "\u5DF2\u6E32\u67D3\u524D ",
                  effectiveLimit,
                  " \u884C\uFF0C\u8FD8\u6709 ",
                  hiddenRowCount,
                  " \u884C\u672A\u6E32\u67D3\uFF08\u5927\u6587\u4EF6\u6027\u80FD\u4F18\u5316\uFF09"
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setRenderLimit((n) => n + RENDER_CHUNK_STEP),
                    children: [
                      "\u518D\u52A0\u8F7D ",
                      Math.min(RENDER_CHUNK_STEP, hiddenRowCount),
                      " \u884C"
                    ]
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setRenderLimit(activeRowsCount),
                    children: "\u5168\u90E8\u6E32\u67D3"
                  }
                )
              ] })
            ]
          }
        ) : viewMode === "split" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "div",
          {
            ref: scrollRef,
            className: `abap-diff-code-scroll ${wrapLines ? "wrap-on" : "wrap-off"}`,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("table", { className: `abap-diff-table ${wrapLines ? "wrap-on" : "wrap-off"}`, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("colgroup", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", { style: { width: 52 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", { style: wrapLines ? { width: "calc(50% - 52px)" } : void 0 }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", { style: { width: 52 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", { style: wrapLines ? { width: "calc(50% - 52px)" } : void 0 })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("tr", { className: "abap-diff-colhead", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { style: { textAlign: "center" }, children: "\u65E7" }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { className: "abap-diff-split-divider", children: liveDriftMode ? "AI \u7EC8\u7248 \xB7 Shadow Git" : "\u53D8\u66F4\u524D \xB7 Baseline" }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { style: { textAlign: "center" }, children: "\u65B0" }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: liveDriftMode ? "SAP \u7EBF\u4E0A\u7248\u672C \xB7 Live" : "\u53D8\u66F4\u540E \xB7 Latest" })
                ] }) }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("tbody", { children: visibleSplitRows.map((row, idx) => {
                  if (row.kind === "gap") {
                    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("tr", { className: "abap-diff-gap-row", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { colSpan: 4, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                      "button",
                      {
                        type: "button",
                        className: "abap-diff-gap-pill",
                        onClick: () => expandGap(row.gapId),
                        children: [
                          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                            "\u22EF ",
                            row.leftText,
                            "\uFF08\u70B9\u51FB\u5C55\u5F00\uFF09"
                          ] }),
                          row.contextLabel && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { opacity: 0.85, fontFamily: "ui-monospace, monospace" }, children: [
                            "\xB7 ",
                            row.contextLabel
                          ] })
                        ]
                      }
                    ) }) }, row.gapId ?? idx);
                  }
                  const leftCls = row.leftKind === "del" ? "abap-diff-line-del" : row.leftKind === "empty" ? "abap-diff-line-empty" : "";
                  const rightCls = row.rightKind === "add" ? "abap-diff-line-add" : row.rightKind === "empty" ? "abap-diff-line-empty" : "";
                  const targetLn = row.rightLineNo ?? row.leftLineNo ?? void 0;
                  const isFlashed = Boolean(targetLn && highlightedLineNo === targetLn);
                  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                    "tr",
                    {
                      "data-hunk": row.hunkStart ?? void 0,
                      "data-line-no": targetLn,
                      className: isFlashed ? "abap-diff-line-flash" : void 0,
                      children: [
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: `abap-diff-ln ${leftCls}`, children: row.leftLineNo ?? "" }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: `abap-diff-code-cell abap-diff-split-divider ${leftCls}`, children: row.leftKind === "empty" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(import_jsx_runtime4.Fragment, { children: "\xA0" }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                          AbapHighlightedText,
                          {
                            text: row.leftText,
                            highlights: row.leftHighlights,
                            sideKind: row.leftKind === "del" ? "del" : "context",
                            searchQueryLower,
                            language
                          }
                        ) }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: `abap-diff-ln ${rightCls}`, children: row.rightLineNo ?? "" }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: `abap-diff-code-cell ${rightCls}`, children: row.rightKind === "empty" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(import_jsx_runtime4.Fragment, { children: "\xA0" }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                          AbapHighlightedText,
                          {
                            text: row.rightText,
                            highlights: row.rightHighlights,
                            sideKind: row.rightKind === "add" ? "add" : "context",
                            searchQueryLower,
                            language
                          }
                        ) })
                      ]
                    },
                    idx
                  );
                }) })
              ] }),
              hiddenRowCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-chunk-bar", children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                  "\u5DF2\u6E32\u67D3\u524D ",
                  effectiveLimit,
                  " \u884C\uFF0C\u8FD8\u6709 ",
                  hiddenRowCount,
                  " \u884C\u672A\u6E32\u67D3\uFF08\u5927\u6587\u4EF6\u6027\u80FD\u4F18\u5316\uFF09"
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setRenderLimit((n) => n + RENDER_CHUNK_STEP),
                    children: [
                      "\u518D\u52A0\u8F7D ",
                      Math.min(RENDER_CHUNK_STEP, hiddenRowCount),
                      " \u884C"
                    ]
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setRenderLimit(activeRowsCount),
                    children: "\u5168\u90E8\u6E32\u67D3"
                  }
                )
              ] })
            ]
          }
        ) : /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "div",
          {
            ref: scrollRef,
            className: `abap-diff-code-scroll ${wrapLines ? "wrap-on" : "wrap-off"}`,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("table", { className: `abap-diff-table ${wrapLines ? "wrap-on" : "wrap-off"}`, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("colgroup", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", { style: { width: 52 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", { style: { width: 52 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", { style: { width: 22 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("col", {})
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("tr", { className: "abap-diff-colhead", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { style: { textAlign: "center" }, children: "\u65E7" }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { style: { textAlign: "center" }, children: "\u65B0" }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", {}),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("th", { children: liveDriftMode ? "\u7EBF\u4E0A\u5BF9\u6BD4 \xB7 SAP Live" : "\u884C\u5185\u5BF9\u6BD4 \xB7 Unified Diff" })
                ] }) }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("tbody", { children: visibleUnifiedRows.map((row, idx) => {
                  if (row.kind === "gap") {
                    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("tr", { className: "abap-diff-gap-row", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { colSpan: 4, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                      "button",
                      {
                        type: "button",
                        className: "abap-diff-gap-pill",
                        onClick: () => expandGap(row.gapId),
                        children: [
                          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                            "\u22EF ",
                            row.text,
                            "\uFF08\u70B9\u51FB\u5C55\u5F00\uFF09"
                          ] }),
                          row.contextLabel && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { opacity: 0.85, fontFamily: "ui-monospace, monospace" }, children: [
                            "\xB7 ",
                            row.contextLabel
                          ] })
                        ]
                      }
                    ) }) }, row.gapId ?? idx);
                  }
                  const rowCls = row.kind === "add" ? "abap-diff-line-add" : row.kind === "del" ? "abap-diff-line-del" : "";
                  const sign = row.kind === "add" ? "+" : row.kind === "del" ? "-" : " ";
                  const targetLn = row.newLineNo ?? row.oldLineNo ?? void 0;
                  const isFlashed = Boolean(targetLn && highlightedLineNo === targetLn);
                  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                    "tr",
                    {
                      className: `${rowCls}${isFlashed ? " abap-diff-line-flash" : ""}`,
                      "data-hunk": row.hunkStart ?? void 0,
                      "data-line-no": targetLn,
                      children: [
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: `abap-diff-ln ${rowCls}`, children: row.oldLineNo ?? "" }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: `abap-diff-ln ${rowCls}`, children: row.newLineNo ?? "" }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: "abap-diff-sign", children: sign }),
                        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("td", { className: "abap-diff-code-cell", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                          AbapHighlightedText,
                          {
                            text: row.text,
                            highlights: row.highlights,
                            sideKind: row.kind,
                            searchQueryLower,
                            language
                          }
                        ) })
                      ]
                    },
                    idx
                  );
                }) })
              ] }),
              hiddenRowCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-chunk-bar", children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                  "\u5DF2\u6E32\u67D3\u524D ",
                  effectiveLimit,
                  " \u884C\uFF0C\u8FD8\u6709 ",
                  hiddenRowCount,
                  " \u884C\u672A\u6E32\u67D3\uFF08\u5927\u6587\u4EF6\u6027\u80FD\u4F18\u5316\uFF09"
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setRenderLimit((n) => n + RENDER_CHUNK_STEP),
                    children: [
                      "\u518D\u52A0\u8F7D ",
                      Math.min(RENDER_CHUNK_STEP, hiddenRowCount),
                      " \u884C"
                    ]
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setRenderLimit(activeRowsCount),
                    children: "\u5168\u90E8\u6E32\u67D3"
                  }
                )
              ] })
            ]
          }
        )
      ]
    }
  );
}

// src/client/McpMonitorPanel.tsx
var import_react5 = require("react");
var import_jsx_runtime5 = require("react/jsx-runtime");
var CATEGORY_LABEL = {
  read: "\u8BFB\u53D6",
  write: "\u4FEE\u6539",
  create: "\u65B0\u5EFA",
  delete: "\u5220\u9664",
  activate: "\u6FC0\u6D3B",
  search: "\u68C0\u7D22/\u5206\u6790",
  test: "\u68C0\u67E5/\u5355\u6D4B",
  transport: "\u4F20\u8F93 TR",
  debug: "\u8FD0\u884C/\u8C03\u8BD5",
  system: "\u7CFB\u7EDF/\u9501",
  other: "\u5176\u4ED6"
};
var SLOW_CALL_THRESHOLD_MS = 1e3;
function formatTime(iso) {
  try {
    const d = new Date(iso);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  } catch {
    return iso;
  }
}
function McpMonitorPanel({
  mcpVersion,
  maxMcpEvents = 300,
  monitorEnabled,
  selectedConversationId,
  focusEventId,
  onConsumeFocusEvent,
  onJumpToDiff
}) {
  const [events, setEvents] = (0, import_react5.useState)([]);
  const [loading, setLoading] = (0, import_react5.useState)(false);
  const [loadedOnce, setLoadedOnce] = (0, import_react5.useState)(false);
  const [layoutMode, setLayoutMode] = (0, import_react5.useState)("timeline");
  const [convFilter, setConvFilter] = (0, import_react5.useState)(selectedConversationId || "all");
  const [serverFilter, setServerFilter] = (0, import_react5.useState)("all");
  const [categoryFilter, setCategoryFilter] = (0, import_react5.useState)("all");
  const [statusFilter, setStatusFilter] = (0, import_react5.useState)("all");
  const [onlySlow, setOnlySlow] = (0, import_react5.useState)(false);
  const [compactMode, setCompactMode] = (0, import_react5.useState)(true);
  const [expandedBatches, setExpandedBatches] = (0, import_react5.useState)(() => /* @__PURE__ */ new Set());
  const [searchText, setSearchText] = (0, import_react5.useState)("");
  const [expandedId, setExpandedId] = (0, import_react5.useState)(null);
  const [confirmClear, setConfirmClear] = (0, import_react5.useState)(false);
  const [busy, setBusy] = (0, import_react5.useState)(false);
  (0, import_react5.useEffect)(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 3e3);
    return () => clearTimeout(t);
  }, [confirmClear]);
  const loadEvents = (0, import_react5.useCallback)(async () => {
    setLoading(true);
    try {
      const res = await abapDiffApi.listMcpEvents({ limit: maxMcpEvents });
      setEvents(res.events);
    } catch {
    } finally {
      setLoading(false);
      setLoadedOnce(true);
    }
  }, [maxMcpEvents]);
  (0, import_react5.useEffect)(() => {
    void loadEvents();
  }, [mcpVersion, loadEvents]);
  (0, import_react5.useEffect)(() => {
    if (!focusEventId) return;
    setLayoutMode("timeline");
    setConvFilter("all");
    setServerFilter("all");
    setCategoryFilter("all");
    setStatusFilter("all");
    setOnlySlow(false);
    setSearchText("");
    setExpandedId(focusEventId);
    const hasEvent = events.some((ev) => ev.id === focusEventId);
    if (!hasEvent) {
      if (loadedOnce && !loading) {
        onConsumeFocusEvent?.();
      }
      return;
    }
    const t = setTimeout(() => {
      if (typeof document !== "undefined") {
        const el = document.querySelector(`[data-mcp-event-id="${focusEventId}"]`);
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
      }
      onConsumeFocusEvent?.();
    }, 60);
    return () => clearTimeout(t);
  }, [focusEventId, events, loading, loadedOnce, onConsumeFocusEvent]);
  const servers = (0, import_react5.useMemo)(() => {
    const set = /* @__PURE__ */ new Set();
    for (const ev of events) set.add(ev.serverName);
    return [...set].sort();
  }, [events]);
  const conversationOptions = (0, import_react5.useMemo)(() => {
    const convMap = /* @__PURE__ */ new Map();
    for (const ev of events) {
      const cid = ev.dshSessionId || "__unscoped__";
      const cur = convMap.get(cid);
      if (cur) {
        cur.count++;
      } else {
        convMap.set(cid, {
          title: cid === "__unscoped__" ? "\u672A\u5173\u8054\u5BF9\u8BDD" : ev.promptSummary || cid.slice(0, 12),
          count: 1
        });
      }
    }
    return [
      { value: "all", label: "\u5168\u90E8\u5BF9\u8BDD", badge: String(convMap.size) },
      ...[...convMap.entries()].map(([cid, info]) => ({
        value: cid,
        label: info.title,
        badge: `${info.count} \u6761`
      }))
    ];
  }, [events]);
  const convScopedEvents = (0, import_react5.useMemo)(() => {
    if (convFilter === "all") return events;
    return events.filter((ev) => (ev.dshSessionId || "__unscoped__") === convFilter);
  }, [events, convFilter]);
  const hotspots = (0, import_react5.useMemo)(() => {
    const map = /* @__PURE__ */ new Map();
    for (const ev of convScopedEvents) {
      if (!ev.targetLabel) continue;
      const key = `${ev.serverName}:${ev.targetLabel}`;
      const cur = map.get(key) ?? { label: ev.targetLabel, writesOrTests: 0, errors: 0, total: 0 };
      cur.total++;
      if (!ev.readOnly || ev.category === "test") cur.writesOrTests++;
      if (ev.status === "error") cur.errors++;
      map.set(key, cur);
    }
    const flagged = [];
    for (const [key, item] of map.entries()) {
      if (item.errors >= 2 || item.writesOrTests >= 4) {
        flagged.push({
          key,
          label: item.label,
          totalCalls: item.total,
          errorCalls: item.errors
        });
      }
    }
    return flagged.sort((a, b) => b.errorCalls - a.errorCalls || b.totalCalls - a.totalCalls);
  }, [convScopedEvents]);
  const filteredEvents = (0, import_react5.useMemo)(() => {
    const q = searchText.trim().toLowerCase();
    return convScopedEvents.filter((ev) => {
      if (serverFilter !== "all" && ev.serverName !== serverFilter) return false;
      if (categoryFilter !== "all" && ev.category !== categoryFilter) return false;
      if (statusFilter !== "all" && ev.status !== statusFilter) return false;
      if (onlySlow && (ev.durationMs ?? 0) < SLOW_CALL_THRESHOLD_MS) return false;
      if (q) {
        const hay = [
          ev.serverName,
          ev.rawToolName,
          ev.purpose,
          ev.targetLabel ?? "",
          ev.promptSummary ?? "",
          ev.argsSummary,
          ev.resultSummary ?? "",
          ev.errorMessage ?? ""
        ].join("\n").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    convScopedEvents,
    serverFilter,
    categoryFilter,
    statusFilter,
    onlySlow,
    searchText
  ]);
  const stats = (0, import_react5.useMemo)(() => {
    let running = 0;
    let writes = 0;
    let errors = 0;
    let reads = 0;
    let slow = 0;
    for (const ev of filteredEvents) {
      if (ev.status === "running") running++;
      if (ev.status === "error") errors++;
      if ((ev.durationMs ?? 0) >= SLOW_CALL_THRESHOLD_MS) slow++;
      if (ev.readOnly) reads++;
      else writes++;
    }
    return { total: filteredEvents.length, running, writes, reads, errors, slow };
  }, [filteredEvents]);
  const waterfallGroups = (0, import_react5.useMemo)(() => {
    if (layoutMode !== "waterfall") return [];
    const map = /* @__PURE__ */ new Map();
    const chronological = [...filteredEvents].reverse();
    for (const ev of chronological) {
      const turnNum = ev.turnIndex;
      const key = turnNum ? `${ev.trackingSessionId ?? "live"}:T${turnNum}` : `prompt:${ev.dshSessionId ?? "unscoped"}:${ev.promptSummary ?? "\u65E0\u5173\u8054\u63D0\u95EE"}`;
      let grp = map.get(key);
      if (!grp) {
        grp = {
          key,
          title: ev.promptSummary || "\u672A\u5173\u8054\u7528\u6237\u63D0\u95EE",
          turnLabel: turnNum ? `T${turnNum}` : "\u5373\u65F6",
          totalDurationMs: 0,
          errorCount: 0,
          events: []
        };
        map.set(key, grp);
      }
      grp.events.push(ev);
      grp.totalDurationMs += ev.durationMs ?? 0;
      if (ev.status === "error") grp.errorCount++;
    }
    return [...map.values()].reverse();
  }, [filteredEvents, layoutMode]);
  const serverOptions = (0, import_react5.useMemo)(
    () => [
      { value: "all", label: `\u5168\u90E8\u7CFB\u7EDF`, badge: String(servers.length) },
      ...servers.map((srv) => ({ value: srv, label: srv }))
    ],
    [servers]
  );
  const categoryOptions = (0, import_react5.useMemo)(
    () => [
      { value: "all", label: "\u5168\u90E8\u64CD\u4F5C" },
      ...Object.entries(CATEGORY_LABEL).map(([key, label]) => ({ value: key, label }))
    ],
    []
  );
  const statusOptions = (0, import_react5.useMemo)(
    () => [
      { value: "all", label: "\u5168\u90E8\u72B6\u6001" },
      { value: "running", label: "\u6267\u884C\u4E2D", dotColor: "#3b82f6" },
      { value: "success", label: "\u6210\u529F", dotColor: "#22c55e" },
      { value: "error", label: "\u5931\u8D25", dotColor: "#ef4444" }
    ],
    []
  );
  const handleToggleMonitor = async () => {
    setBusy(true);
    try {
      await abapDiffApi.updateSettings({ monitorMcp: !monitorEnabled });
      await refreshTrackerState();
    } finally {
      setBusy(false);
    }
  };
  const handleClear = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setBusy(true);
    try {
      await abapDiffApi.clearMcpEvents();
      await refreshTrackerState();
      await loadEvents();
    } finally {
      setBusy(false);
    }
  };
  const renderEventCard = (ev, stepNumber) => {
    const expanded = expandedId === ev.id;
    const isSlow = (ev.durationMs ?? 0) >= SLOW_CALL_THRESHOLD_MS;
    return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
      "div",
      {
        "data-mcp-event-id": ev.id,
        className: `abap-mcp-item status-${ev.status}`,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
            "div",
            {
              className: "abap-mcp-item-main",
              onClick: () => setExpandedId(expanded ? null : ev.id),
              role: "button",
              tabIndex: 0,
              onKeyDown: (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setExpandedId(expanded ? null : ev.id);
                }
              },
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-item-top", children: [
                  stepNumber !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-step-num", children: [
                    "#",
                    stepNumber
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: `abap-mcp-status-pill ${ev.status}`, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: `abap-diff-dot ${ev.status === "running" ? "pulse" : ""}` }),
                    ev.status === "running" ? "\u6267\u884C\u4E2D" : ev.status === "success" ? "\u6210\u529F" : "\u5931\u8D25"
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: `abap-mcp-cat-pill cat-${ev.category}`, children: CATEGORY_LABEL[ev.category] ?? ev.category }),
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { className: "abap-mcp-purpose", children: ev.purpose }),
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-right-meta", children: [
                    ev.diffChanged && ev.linkedFilePath && onJumpToDiff && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
                      "button",
                      {
                        type: "button",
                        className: "abap-diff-btn sm active",
                        onClick: (e) => {
                          e.stopPropagation();
                          onJumpToDiff(ev.trackingSessionId, ev.linkedFilePath, ev.turnIndex);
                        },
                        children: "\u67E5\u770B\u4EE3\u7801 Diff \u2192"
                      }
                    ),
                    ev.durationMs !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
                      "span",
                      {
                        style: {
                          fontSize: 11,
                          fontFamily: "var(--abap-mono)",
                          color: isSlow ? "var(--abap-warn)" : "var(--abap-text-3)",
                          fontWeight: isSlow ? 600 : 400
                        },
                        children: [
                          ev.durationMs,
                          " ms"
                        ]
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { style: { fontSize: 11, color: "var(--abap-text-3)" }, children: formatTime(ev.startedAt) }),
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { style: { fontSize: 10, color: "var(--abap-text-3)" }, children: expanded ? "\u25BE" : "\u25B8" })
                  ] })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-item-sub", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-tool-badge", children: [
                    ev.serverName,
                    " \xB7 ",
                    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { children: ev.rawToolName })
                  ] }),
                  ev.targetLabel && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-diff-meta-pill", children: [
                    "\u76EE\u6807: ",
                    ev.targetLabel
                  ] }),
                  ev.transport && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-diff-meta-pill", children: [
                    "TR: ",
                    ev.transport
                  ] }),
                  layoutMode === "timeline" && ev.promptSummary && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-prompt-ref", title: ev.promptSummary, children: [
                    "\u89E6\u53D1\u63D0\u95EE: ",
                    ev.promptSummary
                  ] })
                ] })
              ]
            }
          ),
          expanded && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-item-detail", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-detail-title", children: [
                "\u8C03\u7528\u53C2\u6570\uFF08\u5DF2\u81EA\u52A8\u8131\u654F\u4E0E\u957F\u6E90\u7801\u6458\u8981\uFF09\xB7 ",
                /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("code", { children: ev.publicName })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("pre", { className: "abap-mcp-pre", children: ev.argsSummary })
            ] }),
            (ev.errorMessage || ev.resultSummary) && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "abap-mcp-detail-title", children: ev.errorMessage ? "\u9519\u8BEF\u4FE1\u606F" : "\u8FD4\u56DE\u6458\u8981" }),
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("pre", { className: `abap-mcp-pre ${ev.errorMessage ? "is-error" : ""}`, children: ev.errorMessage || ev.resultSummary }),
              ev.errorMessage && (() => {
                const hint = explainSapError(ev.errorMessage);
                if (!hint) return null;
                return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-sap-hint-inline", style: { marginTop: 6 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { children: hint.title }),
                  /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: hint.advice })
                ] });
              })()
            ] })
          ] })
        ]
      },
      ev.id
    );
  };
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-root", children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-metrics-bar", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-metrics-left", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-metric-item", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { children: stats.total }),
            " \u8C03\u7528"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-metric-item", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { style: { color: "var(--abap-accent)" }, children: stats.reads }),
            " \u53EA\u8BFB"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-metric-item", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { style: { color: "var(--abap-warn)" }, children: stats.writes }),
            " \u5199\u5165"
          ] }),
          stats.slow > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-metric-item", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { style: { color: "#9333ea" }, children: stats.slow }),
            " \u6162\u8C03\u7528"
          ] }),
          stats.errors > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-metric-item", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { style: { color: "var(--abap-err)" }, children: stats.errors }),
            " \u5931\u8D25"
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "inline-flex", gap: 5, alignItems: "center" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              disabled: busy,
              className: `abap-diff-btn sm ${monitorEnabled ? "ghost" : "primary"}`,
              onClick: () => void handleToggleMonitor(),
              children: monitorEnabled ? "\u6682\u505C\u76D1\u63A7" : "\u5F00\u542F\u76D1\u63A7"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              disabled: busy || events.length === 0,
              className: `abap-diff-btn sm ${confirmClear ? "danger" : "ghost"}`,
              onClick: () => void handleClear(),
              children: confirmClear ? "\u786E\u8BA4\u6E05\u7A7A?" : "\u6E05\u7A7A"
            }
          )
        ] })
      ] }),
      hotspots.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-hotspot-bar", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { style: { fontWeight: 500 }, children: "\u9AD8\u9891\u8BD5\u9519:" }),
        hotspots.slice(0, 4).map((h) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
          "button",
          {
            type: "button",
            className: "abap-mcp-hotspot-chip",
            onClick: () => setSearchText(h.label),
            title: "\u7B5B\u9009\u6B64\u5BF9\u8C61\u7684\u8C03\u7528\u94FE\u8DEF",
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: h.label }),
              /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { style: { opacity: 0.78 }, children: [
                h.totalCalls,
                "\u6B21",
                h.errorCalls > 0 ? ` \xB7 ${h.errorCalls}\u9519` : ""
              ] })
            ]
          },
          h.key
        ))
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-filters-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-diff-segmented", children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${layoutMode === "timeline" ? "active" : ""}`,
              onClick: () => setLayoutMode("timeline"),
              children: "\u65F6\u95F4\u7EBF"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${layoutMode === "waterfall" ? "active" : ""}`,
              onClick: () => setLayoutMode("waterfall"),
              children: "\u7011\u5E03\u6D41"
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-diff-search-wrap", style: { width: 200 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "abap-diff-search-icon", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "input",
            {
              type: "text",
              className: "abap-diff-search",
              placeholder: "\u641C\u7D22\u5DE5\u5177 / \u5BF9\u8C61\u2026",
              value: searchText,
              onChange: (e) => setSearchText(e.target.value)
            }
          ),
          searchText && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-search-clear",
              onClick: () => setSearchText(""),
              title: "\u6E05\u7A7A\u641C\u7D22",
              children: "\xD7"
            }
          )
        ] }),
        conversationOptions.length > 1 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          CustomSelect,
          {
            options: conversationOptions,
            value: convFilter,
            onChange: setConvFilter,
            maxTriggerWidth: 200,
            menuMinWidth: 260,
            title: "\u6309\u5BF9\u8BDD\u7B5B\u9009"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          CustomSelect,
          {
            options: serverOptions,
            value: serverFilter,
            onChange: setServerFilter,
            menuMinWidth: 180
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          CustomSelect,
          {
            options: categoryOptions,
            value: categoryFilter,
            onChange: setCategoryFilter,
            menuMinWidth: 145
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          CustomSelect,
          {
            options: statusOptions,
            value: statusFilter,
            onChange: setStatusFilter,
            menuMinWidth: 130
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          "button",
          {
            type: "button",
            className: `abap-diff-btn sm ${onlySlow ? "active" : ""}`,
            onClick: () => setOnlySlow((v) => !v),
            title: "\u4EC5\u663E\u793A\u8017\u65F6 >= 1000ms \u7684\u8C03\u7528",
            children: "\u6162\u8C03\u7528"
          }
        ),
        layoutMode === "waterfall" && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          "button",
          {
            type: "button",
            className: `abap-diff-btn sm ${compactMode ? "active" : ""}`,
            onClick: () => setCompactMode((v) => !v),
            title: "\u6298\u53E0\u8FDE\u7EED\u7684\u53EA\u8BFB\u8C03\u7528",
            children: "\u6298\u53E0\u53EA\u8BFB"
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "abap-mcp-list", children: !monitorEnabled && events.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-diff-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "abap-diff-empty-icon", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("svg", { width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("path", { d: "M12 20h9M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z", strokeLinecap: "round", strokeLinejoin: "round" }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { style: { fontSize: 14, fontWeight: 600 }, children: "MCP \u884C\u4E3A\u76D1\u63A7\u5F53\u524D\u5DF2\u6682\u505C" }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { children: "\u70B9\u51FB\u53F3\u4E0A\u89D2\u300C\u5F00\u542F\u76D1\u63A7\u300D\u540E\uFF0CAI \u8C03\u7528\u7684\u6BCF\u4E2A MCP \u5DE5\u5177\u3001\u610F\u56FE\u4E0E\u7ED3\u679C\u90FD\u4F1A\u5B9E\u65F6\u8BB0\u5F55\u5728\u6B64\u3002" })
    ] }) : loading && events.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "abap-diff-empty", children: "\u6B63\u5728\u52A0\u8F7D MCP \u8C03\u7528\u884C\u4E3A\u8BB0\u5F55\u2026" }) : filteredEvents.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-diff-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "abap-diff-empty-icon", children: /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("svg", { width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("circle", { cx: "11", cy: "11", r: "7" }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("path", { d: "M21 21l-4.35-4.35", strokeLinecap: "round" })
      ] }) }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { style: { fontSize: 14, fontWeight: 600 }, children: "\u6682\u65E0\u5339\u914D\u7684 MCP \u8C03\u7528\u8BB0\u5F55" }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { children: "\u5F53 AI \u8C03\u7528\u4EFB\u4F55 abap-adt \u6216\u5176\u4ED6 MCP \u5DE5\u5177\u65F6\uFF0C\u8FD9\u91CC\u4F1A\u5B9E\u65F6\u5C55\u793A\u8C03\u7528\u5DE5\u5177\u3001\u76EE\u7684\u3001\u76EE\u6807\u5BF9\u8C61\u4E0E\u53C2\u6570\u7ED3\u679C\u3002" })
    ] }) : layoutMode === "waterfall" ? waterfallGroups.map((grp) => /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-waterfall-group", children: [
      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-mcp-waterfall-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: "abap-diff-turn-badge", children: grp.turnLabel }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { className: "abap-mcp-waterfall-title", title: grp.title, children: grp.title })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { style: { display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-diff-meta-pill", children: [
            grp.events.length,
            " \u6B65"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-diff-meta-pill", children: [
            "\u7D2F\u8BA1 ",
            grp.totalDurationMs,
            " ms"
          ] }),
          grp.errorCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { className: "abap-mcp-status-pill error", children: [
            grp.errorCount,
            " \u5931\u8D25"
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("div", { className: "abap-mcp-waterfall-steps", children: (() => {
        const canFold = compactMode && !searchText.trim() && statusFilter === "all" && !onlySlow;
        if (!canFold) {
          return grp.events.map((ev, idx) => renderEventCard(ev, idx + 1));
        }
        const nodes = [];
        let i = 0;
        while (i < grp.events.length) {
          const cur = grp.events[i];
          if (cur.readOnly && cur.status === "success") {
            let j = i;
            while (j < grp.events.length && grp.events[j].readOnly && grp.events[j].status === "success") {
              j++;
            }
            const runLen = j - i;
            const batchKey = `${grp.key}:batch:${i}`;
            if (runLen >= 2 && !expandedBatches.has(batchKey)) {
              const batchEvents = grp.events.slice(i, j);
              const batchMs = batchEvents.reduce((s, e) => s + (e.durationMs ?? 0), 0);
              const tools = [...new Set(batchEvents.map((e) => e.rawToolName))];
              nodes.push(
                /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
                  "div",
                  {
                    className: "abap-mcp-compact-card",
                    onClick: () => setExpandedBatches((prev) => {
                      const next = new Set(prev);
                      next.add(batchKey);
                      return next;
                    }),
                    role: "button",
                    tabIndex: 0,
                    onKeyDown: (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExpandedBatches((prev) => {
                          const next = new Set(prev);
                          next.add(batchKey);
                          return next;
                        });
                      }
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { children: [
                        "\u6298\u53E0 ",
                        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("strong", { children: runLen }),
                        " \u6761\u53EA\u8BFB\u8C03\u7528\uFF08",
                        tools.slice(0, 3).join(", "),
                        tools.length > 3 ? " \u7B49" : "",
                        "\uFF09"
                      ] }),
                      /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("span", { style: { color: "var(--abap-text-3)", fontSize: 11 }, children: [
                        batchMs,
                        " ms \xB7 \u5C55\u5F00"
                      ] })
                    ]
                  },
                  batchKey
                )
              );
              i = j;
              continue;
            }
          }
          nodes.push(renderEventCard(cur, i + 1));
          i++;
        }
        return nodes;
      })() })
    ] }, grp.key)) : filteredEvents.map((ev) => renderEventCard(ev)) })
  ] });
}

// src/client/SapExplorerPanel.tsx
var import_react6 = __toESM(require("react"), 1);

// src/client/se80-helpers.ts
var INCLUDE_STMT_RE = /^\s*INCLUDE\s+([A-Z0-9_/$~-]+)\s*(?:\.|,)/gim;
var COMMENT_LINE_RE = /^\s*(?:\*|")/;
function extractIncludesFromSource(sourceText) {
  if (!sourceText) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const rawLine of sourceText.split(/\r?\n/)) {
    if (COMMENT_LINE_RE.test(rawLine)) continue;
    const codePart = rawLine.split('"')[0] ?? rawLine;
    INCLUDE_STMT_RE.lastIndex = 0;
    const m = INCLUDE_STMT_RE.exec(codePart);
    if (!m?.[1]) continue;
    const name2 = m[1].toUpperCase();
    if (seen.has(name2)) continue;
    seen.add(name2);
    out.push(name2);
  }
  return out;
}
function extractLineNavTargets(line) {
  if (!line || COMMENT_LINE_RE.test(line)) return [];
  const code = (line.split('"')[0] ?? line).trim();
  if (!code) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const push = (objectType, rawName) => {
    const objectName = rawName.trim().toUpperCase();
    if (!objectName) return;
    const key = `${objectType}:${objectName}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ objectType, objectName, label: `${objectType} ${objectName}` });
  };
  const incM = /^\s*INCLUDE\s+([A-Z0-9_/$~-]+)\b/i.exec(code);
  if (incM?.[1]) push("INCL", incM[1]);
  const fmRe = /\bCALL\s+FUNCTION\s+'([A-Z0-9_/$~-]+)'/gi;
  let fmM;
  while ((fmM = fmRe.exec(code)) !== null) {
    if (fmM[1]) push("FUNC", fmM[1]);
  }
  const subM = /^\s*SUBMIT\s+([A-Z0-9_/$~-]+)\b/i.exec(code);
  if (subM?.[1]) push("PROG", subM[1]);
  const classRe = /\b(?:TYPE\s+REF\s+TO|CREATE\s+OBJECT\s+\S+\s+TYPE|NEW)\s+([ZY][A-Z0-9_/$~]*|CL_[A-Z0-9_/$~]+|IF_[A-Z0-9_/$~]+)\b/gi;
  let clsM;
  while ((clsM = classRe.exec(code)) !== null) {
    if (clsM[1]) {
      const upper = clsM[1].toUpperCase();
      push(upper.startsWith("ZIF_") || upper.startsWith("YIF_") || upper.startsWith("IF_") ? "INTF" : "CLAS", upper);
    }
  }
  return out;
}
var SE80_BUCKETS = [
  { id: "DEVC", label: "\u5F00\u53D1\u5305 (DEVC)", types: /* @__PURE__ */ new Set(["DEVC"]) },
  { id: "PROG", label: "\u7A0B\u5E8F\u4E0E\u5305\u542B (PROG / INCL)", types: /* @__PURE__ */ new Set(["PROG", "INCL"]) },
  { id: "OO", label: "\u7C7B\u4E0E\u63A5\u53E3 (CLAS / INTF)", types: /* @__PURE__ */ new Set(["CLAS", "INTF"]) },
  { id: "FUGR", label: "\u51FD\u6570\u7EC4\u4E0E\u6A21\u5757 (FUGR / FUNC)", types: /* @__PURE__ */ new Set(["FUGR", "FUNC"]) },
  {
    id: "DDIC",
    label: "\u6570\u636E\u5B57\u5178\u4E0E CDS (TABL / STRU / DDLS)",
    types: /* @__PURE__ */ new Set(["TABL", "STRU", "DTEL", "DOMA", "DDLS", "VIEW", "TTYP", "BDEF", "SRVD", "SRVB"])
  },
  { id: "TRAN", label: "\u4E8B\u52A1\u7801\u4E0E\u6D88\u606F (TRAN / MSAG)", types: /* @__PURE__ */ new Set(["TRAN", "MSAG", "ENHO"]) }
];
function groupObjectsBySe80Category(objects) {
  const buckets = /* @__PURE__ */ new Map();
  for (const b of SE80_BUCKETS) buckets.set(b.id, []);
  const other = [];
  for (const item of objects) {
    const t = String(item.objectType || "").toUpperCase();
    const matched = SE80_BUCKETS.find((b) => b.types.has(t));
    if (matched) {
      buckets.get(matched.id).push(item);
    } else {
      other.push(item);
    }
  }
  const out = [];
  for (const b of SE80_BUCKETS) {
    const list = buckets.get(b.id);
    if (list.length > 0) {
      out.push({ id: b.id, label: b.label, items: list });
    }
  }
  if (other.length > 0) {
    out.push({ id: "OTHER", label: "\u5176\u4ED6\u5BF9\u8C61", items: other });
  }
  return out;
}
function parseSe11Fields(sourceText) {
  const trimmed = String(sourceText || "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? parsed.fields ?? parsed.Columns ?? parsed.columns : null;
      if (Array.isArray(list)) {
        const rows2 = [];
        for (const entry of list) {
          if (!entry || typeof entry !== "object") continue;
          const rec = entry;
          const fieldName = String(rec.name ?? rec.Name ?? rec.fieldName ?? rec.field ?? "").trim();
          if (!fieldName) continue;
          const dataType = String(rec.type ?? rec.Type ?? rec.dataType ?? rec.rollname ?? "").trim();
          const len = rec.length ?? rec.Length;
          rows2.push({
            fieldName,
            isKey: Boolean(rec.key ?? rec.isKey ?? rec.IsKey),
            dataType: len && dataType && !dataType.includes("(") ? `${dataType}(${len})` : dataType,
            notNull: Boolean(rec.notNull ?? rec.not_null ?? rec.key ?? rec.isKey ?? rec.IsKey),
            description: typeof (rec.description ?? rec.Description) === "string" ? String(rec.description ?? rec.Description) : void 0
          });
        }
        if (rows2.length > 0) return rows2;
      }
    } catch {
    }
  }
  const rows = [];
  let pendingDesc;
  let inBlock = false;
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const labelM = /@EndUserText\.label\s*:\s*'([^']*)'/i.exec(line);
    if (labelM && inBlock) {
      pendingDesc = labelM[1];
      continue;
    }
    if (line.includes("{")) {
      inBlock = true;
      continue;
    }
    if (!inBlock) continue;
    if (line.startsWith("}")) break;
    if (line.startsWith("@") || line.startsWith("//") || line.startsWith("/*")) continue;
    const incM = /^(?:key\s+)?include\s+([a-z0-9_/]+)\b/i.exec(line);
    if (incM) {
      rows.push({
        fieldName: `.INCLUDE ${incM[1].toUpperCase()}`,
        isKey: /^key\s+/i.test(line),
        dataType: "INCLUDE",
        notNull: false,
        ...pendingDesc ? { description: pendingDesc } : {}
      });
      pendingDesc = void 0;
      continue;
    }
    const fieldM = /^(key\s+)?([a-z0-9_/]+)\s*:\s*([^;]+?)(?:;|$)/i.exec(line);
    if (!fieldM) continue;
    const isKey = Boolean(fieldM[1]);
    const fieldName = fieldM[2];
    let rawType = fieldM[3].trim();
    const notNull = /\bnot\s+null\b/i.test(rawType);
    rawType = rawType.replace(/\bnot\s+null\b/gi, "").trim();
    rows.push({
      fieldName,
      isKey,
      dataType: rawType,
      notNull,
      ...pendingDesc ? { description: pendingDesc } : {}
    });
    pendingDesc = void 0;
  }
  return rows;
}

// src/client/SapExplorerPanel.tsx
var import_jsx_runtime6 = require("react/jsx-runtime");
var VIEWABLE_TR_TYPES = /* @__PURE__ */ new Set([
  "PROG",
  "INCL",
  "CLAS",
  "INTF",
  "FUGR",
  "FUNC",
  "TABL",
  "STRU",
  "DDLS",
  "VIEW"
]);
function getTrReleaseBadge(status, statusText, bucket) {
  const s = String(status ?? "").trim().toUpperCase();
  const st = String(statusText ?? "").trim().toLowerCase();
  const b = String(bucket ?? "").trim().toLowerCase();
  if (s === "R" || s === "O" || s === "N" || b === "released" || st.includes("released")) {
    return { label: "\u5DF2\u91CA\u653E", cls: "ok" };
  }
  if (s === "D" || s === "L" || b === "modifiable" || st.includes("modifiable")) {
    return { label: "\u672A\u91CA\u653E", cls: "warn" };
  }
  return { label: statusText || status || "\u672A\u77E5\u72B6\u6001", cls: "muted" };
}
var RECENT_STORAGE_KEY = "abap-diff:explorer-recent";
var MAX_RECENT_ITEMS = 20;
var MAX_OPEN_TABS = 12;
var INITIAL_SOURCE_LIMIT = 400;
var SOURCE_CHUNK_STEP = 400;
var CLAS_INCLUDES = [
  { id: "main", label: "main", title: "\u4E3B\u5B9E\u73B0" },
  { id: "definitions", label: "definitions", title: "\u672C\u5730\u5B9A\u4E49" },
  { id: "implementations", label: "implementations", title: "\u672C\u5730\u5B9E\u73B0" },
  { id: "testclasses", label: "testclasses", title: "\u5355\u5143\u6D4B\u8BD5" },
  { id: "macros", label: "macros", title: "\u5B8F\u5B9A\u4E49" }
];
var SE80_TYPE_OPTIONS = [
  { value: "ALL", label: "\u5168\u90E8\u5BF9\u8C61" },
  { value: "DEVC", label: "\u5F00\u53D1\u5305 (DEVC)" },
  { value: "PROG", label: "\u7A0B\u5E8F (PROG)" },
  { value: "INCL", label: "\u5305\u542B\u7A0B\u5E8F (INCL)" },
  { value: "CLAS", label: "\u7C7B (CLAS)" },
  { value: "INTF", label: "\u63A5\u53E3 (INTF)" },
  { value: "FUGR", label: "\u51FD\u6570\u7EC4 (FUGR)" },
  { value: "FUNC", label: "\u51FD\u6570\u6A21\u5757 (FUNC)" },
  { value: "TABL", label: "\u900F\u660E\u8868 (TABL)" },
  { value: "STRU", label: "\u7ED3\u6784 (STRU)" },
  { value: "DDLS", label: "CDS \u89C6\u56FE (DDLS)" },
  { value: "TRAN", label: "\u4E8B\u52A1\u7801 (TRAN)" }
];
function makeTargetKey(item) {
  return `${item.serverName}:${item.objectType}:${item.objectName}:${item.includeType ?? ""}:${item.parent ?? ""}`;
}
function readRecentItems() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.slice(0, MAX_RECENT_ITEMS);
      }
    }
  } catch {
  }
  return [];
}
function writeRecentItems(items) {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(items.slice(0, MAX_RECENT_ITEMS)));
    }
  } catch {
  }
}
function splitLinesSafe(text) {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}
function renderSearchHighlightedText(text, queryLower, language) {
  const tokens = tokenizeCodeLine(text, language);
  if (tokens.length === 0) return " ";
  return tokens.map((tok, idx) => {
    const cls = tok.kind === "plain" ? void 0 : `abap-tok-${tok.kind}`;
    if (!queryLower) {
      return cls ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: cls, children: tok.text }, idx) : tok.text;
    }
    const lower = tok.text.toLowerCase();
    const parts = [];
    let pos = 0;
    let hit = lower.indexOf(queryLower, pos);
    if (hit === -1) {
      return cls ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: cls, children: tok.text }, idx) : tok.text;
    }
    while (hit !== -1) {
      if (hit > pos) parts.push(tok.text.slice(pos, hit));
      parts.push(
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("mark", { className: "abap-diff-find-hit", children: tok.text.slice(hit, hit + queryLower.length) }, `${idx}-${hit}`)
      );
      pos = hit + queryLower.length;
      hit = lower.indexOf(queryLower, pos);
    }
    if (pos < tok.text.length) parts.push(tok.text.slice(pos));
    return cls ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: cls, children: parts }, idx) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(import_react6.default.Fragment, { children: parts }, idx);
  });
}
function SapExplorerPanel({
  servers,
  serverProfiles,
  serverInfos,
  touchedObjects = [],
  initialTarget,
  onConsumeInitialTarget,
  defaultTransport = "",
  onSetDefaultTransport,
  onCopyPrompt
}) {
  const [subView, setSubView] = (0, import_react6.useState)("objects");
  const [selectedServer, setSelectedServer] = (0, import_react6.useState)(servers[0] ?? "abap-adt");
  const [searchType, setSearchType] = (0, import_react6.useState)("ALL");
  const [searchQuery, setSearchQuery] = (0, import_react6.useState)("");
  const [searching, setSearching] = (0, import_react6.useState)(false);
  const [searchError, setSearchError] = (0, import_react6.useState)(null);
  const [searchHits, setSearchHits] = (0, import_react6.useState)([]);
  const [recentItems, setRecentItems] = (0, import_react6.useState)(() => readRecentItems());
  const [expandedNodes, setExpandedNodes] = (0, import_react6.useState)({});
  const [expandedPkgGroups, setExpandedPkgGroups] = (0, import_react6.useState)({});
  const [progIncludesCache, setProgIncludesCache] = (0, import_react6.useState)({});
  const [pkgCache, setPkgCache] = (0, import_react6.useState)({});
  const [fugrCache, setFugrCache] = (0, import_react6.useState)({});
  const [activePackageName, setActivePackageName] = (0, import_react6.useState)(null);
  const [activeTarget, setActiveTarget] = (0, import_react6.useState)(null);
  const [openTabs, setOpenTabs] = (0, import_react6.useState)([]);
  const [navHistory, setNavHistory] = (0, import_react6.useState)([]);
  const [navIndex, setNavIndex] = (0, import_react6.useState)(-1);
  const sourceCacheRef = (0, import_react6.useRef)(/* @__PURE__ */ new Map());
  const [sourceResp, setSourceResp] = (0, import_react6.useState)(null);
  const [sourceLoading, setSourceLoading] = (0, import_react6.useState)(false);
  const [sourceError, setSourceError] = (0, import_react6.useState)(null);
  const [tablePreviewOn, setTablePreviewOn] = (0, import_react6.useState)(false);
  const [se11Mode, setSe11Mode] = (0, import_react6.useState)("fields");
  const [wrapLines, setWrapLines] = (0, import_react6.useState)(true);
  const [renderLimit, setRenderLimit] = (0, import_react6.useState)(INITIAL_SOURCE_LIMIT);
  const [findOpen, setFindOpen] = (0, import_react6.useState)(false);
  const [findQuery, setFindQuery] = (0, import_react6.useState)("");
  const [findMatchIdx, setFindMatchIdx] = (0, import_react6.useState)(0);
  const [highlightedLineNo, setHighlightedLineNo] = (0, import_react6.useState)(null);
  const [impactOpen, setImpactOpen] = (0, import_react6.useState)(false);
  const [impactLoading, setImpactLoading] = (0, import_react6.useState)(false);
  const [impactError, setImpactError] = (0, import_react6.useState)(null);
  const [impactRefs, setImpactRefs] = (0, import_react6.useState)([]);
  const [impactToolUsed, setImpactToolUsed] = (0, import_react6.useState)("");
  const [tabContextMenu, setTabContextMenu] = (0, import_react6.useState)(null);
  const [trUserFilter, setTrUserFilter] = (0, import_react6.useState)("");
  const [trServer, setTrServer] = (0, import_react6.useState)(null);
  const [transports, setTransports] = (0, import_react6.useState)([]);
  const [trLoading, setTrLoading] = (0, import_react6.useState)(false);
  const [trError, setTrError] = (0, import_react6.useState)(null);
  const [expandedTrs, setExpandedTrs] = (0, import_react6.useState)({});
  const [trDetailCache, setTrDetailCache] = (0, import_react6.useState)({});
  const [dumpUserFilter, setDumpUserFilter] = (0, import_react6.useState)("");
  const [dumpProgramFilter, setDumpProgramFilter] = (0, import_react6.useState)("");
  const [dumpsServer, setDumpsServer] = (0, import_react6.useState)(null);
  const [dumps, setDumps] = (0, import_react6.useState)([]);
  const [dumpsLoading, setDumpsLoading] = (0, import_react6.useState)(false);
  const [dumpsError, setDumpsError] = (0, import_react6.useState)(null);
  const [selectedDumpId, setSelectedDumpId] = (0, import_react6.useState)(null);
  const [dumpDetail, setDumpDetail] = (0, import_react6.useState)(null);
  const [dumpDetailLoading, setDumpDetailLoading] = (0, import_react6.useState)(false);
  const [dumpDetailError, setDumpDetailError] = (0, import_react6.useState)(null);
  const [inactiveServer, setInactiveServer] = (0, import_react6.useState)(null);
  const [inactiveItems, setInactiveItems] = (0, import_react6.useState)([]);
  const [inactiveLoading, setInactiveLoading] = (0, import_react6.useState)(false);
  const [inactiveError, setInactiveError] = (0, import_react6.useState)(null);
  const sourceScrollRef = (0, import_react6.useRef)(null);
  const findInputRef = (0, import_react6.useRef)(null);
  const flashTimerRef = (0, import_react6.useRef)(null);
  const pendingScrollLineRef = (0, import_react6.useRef)(null);
  const searchReqSeqRef = (0, import_react6.useRef)(0);
  const trReqSeqRef = (0, import_react6.useRef)(0);
  const dumpsReqSeqRef = (0, import_react6.useRef)(0);
  const inactiveReqSeqRef = (0, import_react6.useRef)(0);
  (0, import_react6.useEffect)(() => {
    if (servers.length > 0 && !servers.includes(selectedServer)) {
      setSelectedServer(servers[0]);
    }
  }, [servers, selectedServer]);
  const serverOptions = (0, import_react6.useMemo)(() => {
    const list = servers.length > 0 ? servers : ["abap-adt"];
    return list.map((srv) => {
      const prof = serverProfiles?.[srv];
      const info = serverInfos?.[srv];
      const sidText = info?.sid ? `${info.sid}${info.client ? `/${info.client}` : ""}` : "";
      const envText = prof?.envTag ? `[${prof.envTag}] ` : "";
      const label = prof?.label || srv;
      return {
        value: srv,
        label: `${envText}${label}${sidText ? ` \xB7 ${sidText}` : ""}`
      };
    });
  }, [servers, serverProfiles, serverInfos]);
  const touchedShortcuts = (0, import_react6.useMemo)(() => {
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const r of touchedObjects) {
      let parent;
      if (r.objectUrl) {
        const fugrM = /\/functions\/groups\/([^/]+)\/fmodules\//i.exec(r.objectUrl);
        if (fugrM?.[1]) parent = decodeURIComponent(fugrM[1]).toUpperCase();
      }
      if (!parent && r.filePath) {
        const pathM = /^[^/]+\/FUGR\/([^/]+)\//i.exec(r.filePath);
        if (pathM?.[1]) parent = pathM[1].toUpperCase();
      }
      const key = `${r.serverName}:${r.objectType}:${r.objectName}:${r.includeType ?? ""}:${parent ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        serverName: r.serverName,
        objectType: r.objectType,
        objectName: r.objectName,
        includeType: r.includeType,
        ...parent ? { parent } : {},
        objectUrl: r.objectUrl,
        packageName: r.packageName
      });
    }
    return out;
  }, [touchedObjects]);
  const recordRecent = (0, import_react6.useCallback)((item) => {
    setRecentItems((prev) => {
      const key = makeTargetKey(item);
      const next = [
        item,
        ...prev.filter((x) => makeTargetKey(x) !== key)
      ].slice(0, MAX_RECENT_ITEMS);
      writeRecentItems(next);
      return next;
    });
  }, []);
  const ensurePackageLoaded = (0, import_react6.useCallback)(
    async (serverName, rawPkg) => {
      const pkg = rawPkg.trim().toUpperCase();
      if (!pkg) return;
      const cacheKey = `${serverName}:DEVC:${pkg}`;
      setActivePackageName(pkg);
      setExpandedNodes((prev) => ({ ...prev, [cacheKey]: true }));
      setPkgCache((prev) => {
        if (prev[cacheKey]?.data || prev[cacheKey]?.loading) return prev;
        return { ...prev, [cacheKey]: { loading: true } };
      });
      try {
        const data = await abapDiffApi.getSapPackageInventory(serverName, pkg);
        setPkgCache((prev) => ({ ...prev, [cacheKey]: { data, loading: false } }));
        setExpandedPkgGroups((prev) => {
          const next = { ...prev };
          for (const grp of groupObjectsBySe80Category(data.objects)) {
            const gk = `${cacheKey}:${grp.id}`;
            if (next[gk] === void 0) next[gk] = grp.items.length <= 20;
          }
          return next;
        });
      } catch (err) {
        setPkgCache((prev) => ({
          ...prev,
          [cacheKey]: {
            loading: false,
            error: err instanceof Error ? err.message : String(err)
          }
        }));
      }
    },
    []
  );
  const ensureProgExpanded = (0, import_react6.useCallback)(
    async (serverName, progName, cachedText) => {
      const upper = progName.trim().toUpperCase();
      const key = `${serverName}:PROG:${upper}`;
      if (cachedText) {
        const incs = extractIncludesFromSource(cachedText);
        setProgIncludesCache((prev) => ({ ...prev, [key]: { includes: incs, loading: false } }));
        return;
      }
      setProgIncludesCache((prev) => {
        if (prev[key]?.loading || prev[key]?.includes) return prev;
        return { ...prev, [key]: { includes: [], loading: true } };
      });
      try {
        const resp = await abapDiffApi.readSapObjectSource({
          serverName,
          objectType: "PROG",
          objectName: upper
        });
        sourceCacheRef.current.set(
          makeTargetKey({ serverName, objectType: "PROG", objectName: upper }),
          resp
        );
        const incs = extractIncludesFromSource(resp.sourceText);
        setProgIncludesCache((prev) => ({ ...prev, [key]: { includes: incs, loading: false } }));
      } catch (err) {
        setProgIncludesCache((prev) => ({
          ...prev,
          [key]: {
            includes: [],
            loading: false,
            error: err instanceof Error ? err.message : String(err)
          }
        }));
      }
    },
    []
  );
  const ensureFugrExpanded = (0, import_react6.useCallback)(async (serverName, fugrName) => {
    const upper = fugrName.trim().toUpperCase();
    const key = `${serverName}:FUGR:${upper}`;
    setFugrCache((prev) => {
      if (prev[key]?.loading || prev[key]?.data) return prev;
      return { ...prev, [key]: { loading: true } };
    });
    try {
      const data = await abapDiffApi.getSapFunctionGroupMembers(serverName, upper);
      setFugrCache((prev) => ({ ...prev, [key]: { data, loading: false } }));
    } catch (err) {
      setFugrCache((prev) => ({
        ...prev,
        [key]: { loading: false, error: err instanceof Error ? err.message : String(err) }
      }));
    }
  }, []);
  const loadObjectSource = (0, import_react6.useCallback)(
    async (target, opts = {}) => {
      const nextInclude = opts.includeType ?? target.includeType;
      const normalizedTarget = {
        ...target,
        objectType: String(target.objectType || "OBJ").toUpperCase(),
        objectName: String(target.objectName || "").toUpperCase(),
        includeType: nextInclude && nextInclude !== "main" ? nextInclude : void 0
      };
      const tKey = makeTargetKey(normalizedTarget);
      setSubView("objects");
      setSelectedServer(normalizedTarget.serverName);
      setActiveTarget(normalizedTarget);
      setRenderLimit(INITIAL_SOURCE_LIMIT);
      setHighlightedLineNo(opts.jumpLine ?? null);
      pendingScrollLineRef.current = opts.jumpLine ?? null;
      setImpactOpen(false);
      setImpactRefs([]);
      setImpactError(null);
      setOpenTabs((prev) => {
        if (prev.some((t) => makeTargetKey(t) === tKey)) {
          return prev.map((t) => makeTargetKey(t) === tKey ? { ...t, ...normalizedTarget } : t);
        }
        return [normalizedTarget, ...prev].slice(0, MAX_OPEN_TABS);
      });
      if (!opts.skipHistory) {
        setNavHistory((prev) => {
          const cur = navIndex >= 0 && navIndex < prev.length ? prev[navIndex] : null;
          if (cur && makeTargetKey(cur) === tKey) return prev;
          const next = [...prev.slice(0, navIndex + 1), normalizedTarget].slice(-40);
          setNavIndex(next.length - 1);
          return next;
        });
      }
      const cached = !opts.forceRefresh && !(opts.previewRows && opts.previewRows > 0) ? sourceCacheRef.current.get(tKey) : void 0;
      if (cached) {
        setSourceResp(cached);
        setSourceError(null);
        setSourceLoading(false);
        recordRecent(normalizedTarget);
        return;
      }
      setSourceLoading(true);
      setSourceError(null);
      try {
        const resp = await abapDiffApi.readSapObjectSource({
          serverName: normalizedTarget.serverName,
          objectType: normalizedTarget.objectType,
          objectName: normalizedTarget.objectName,
          includeType: normalizedTarget.includeType,
          parent: normalizedTarget.parent,
          objectUrl: normalizedTarget.objectUrl,
          previewRows: opts.previewRows ?? 0
        });
        sourceCacheRef.current.set(tKey, resp);
        setSourceResp(resp);
        recordRecent(normalizedTarget);
        if (normalizedTarget.objectType === "PROG" && !normalizedTarget.includeType) {
          void ensureProgExpanded(normalizedTarget.serverName, normalizedTarget.objectName, resp.sourceText);
        }
      } catch (err) {
        setSourceResp(null);
        setSourceError(err instanceof Error ? err.message : String(err));
      } finally {
        setSourceLoading(false);
      }
    },
    [ensureProgExpanded, navIndex, recordRecent]
  );
  (0, import_react6.useEffect)(() => {
    if (!initialTarget) return;
    const srv = initialTarget.serverName || selectedServer || servers[0] || "abap-adt";
    setTablePreviewOn(false);
    void loadObjectSource({
      serverName: srv,
      objectType: initialTarget.objectType,
      objectName: initialTarget.objectName,
      parent: initialTarget.parent,
      objectUrl: initialTarget.objectUrl,
      packageName: initialTarget.packageName
    });
    onConsumeInitialTarget?.();
  }, [initialTarget, loadObjectSource, onConsumeInitialTarget, selectedServer, servers]);
  (0, import_react6.useEffect)(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);
  const handleSearch = (0, import_react6.useCallback)(async () => {
    const q = searchQuery.trim();
    const targetServer = selectedServer;
    if (!q || !targetServer) return;
    const reqSeq = ++searchReqSeqRef.current;
    setSearching(true);
    setSearchError(null);
    try {
      if (searchType === "DEVC" && !q.includes("*") && !q.includes("?")) {
        void ensurePackageLoaded(targetServer, q);
      }
      const res = await abapDiffApi.searchSapObjects(
        targetServer,
        q,
        40,
        searchType === "ALL" ? void 0 : searchType
      );
      if (searchReqSeqRef.current !== reqSeq) return;
      setSearchHits(res.hits);
      if (searchType === "DEVC" && res.hits.length === 1 && res.hits[0].objectType === "DEVC") {
        void ensurePackageLoaded(targetServer, res.hits[0].objectName);
      }
    } catch (err) {
      if (searchReqSeqRef.current !== reqSeq) return;
      setSearchHits([]);
      setSearchError(err instanceof Error ? err.message : String(err));
    } finally {
      if (searchReqSeqRef.current === reqSeq) setSearching(false);
    }
  }, [ensurePackageLoaded, searchQuery, searchType, selectedServer]);
  const toggleTreeExpand = (0, import_react6.useCallback)(
    (item) => {
      const nodeKey = `${item.serverName}:${item.objectType}:${item.objectName}`;
      const nextOpen = !expandedNodes[nodeKey];
      setExpandedNodes((prev) => ({ ...prev, [nodeKey]: nextOpen }));
      if (nextOpen) {
        if (item.objectType === "DEVC") {
          void ensurePackageLoaded(item.serverName, item.objectName);
        } else if (item.objectType === "PROG") {
          const cached = sourceCacheRef.current.get(
            makeTargetKey({ serverName: item.serverName, objectType: "PROG", objectName: item.objectName })
          );
          void ensureProgExpanded(item.serverName, item.objectName, cached?.sourceText);
        } else if (item.objectType === "FUGR") {
          void ensureFugrExpanded(item.serverName, item.objectName);
        }
      }
    },
    [ensureFugrExpanded, ensurePackageLoaded, ensureProgExpanded, expandedNodes]
  );
  const loadWhereUsed = (0, import_react6.useCallback)(async () => {
    if (!activeTarget) return;
    setImpactOpen(true);
    setImpactLoading(true);
    setImpactError(null);
    try {
      const res = await abapDiffApi.getObjectImpact({
        serverName: activeTarget.serverName,
        objectType: activeTarget.includeType ? "INCL" : activeTarget.objectType,
        objectName: activeTarget.objectName,
        objectUrl: activeTarget.objectUrl,
        parent: activeTarget.parent
      });
      setImpactRefs(res.references);
      setImpactToolUsed(res.toolUsed);
    } catch (err) {
      setImpactRefs([]);
      setImpactError(err instanceof Error ? err.message : String(err));
    } finally {
      setImpactLoading(false);
    }
  }, [activeTarget]);
  const loadTransports = (0, import_react6.useCallback)(
    async (serverOverride) => {
      const targetServer = serverOverride ?? selectedServer;
      if (!targetServer) return;
      const reqSeq = ++trReqSeqRef.current;
      if (trServer !== targetServer) {
        setTransports([]);
        setTrServer(null);
      }
      setTrLoading(true);
      setTrError(null);
      try {
        const res = await abapDiffApi.listSapTransports(targetServer, trUserFilter.trim() || void 0);
        if (trReqSeqRef.current !== reqSeq) return;
        setTransports(res.transports);
        setTrServer(targetServer);
      } catch (err) {
        if (trReqSeqRef.current !== reqSeq) return;
        setTransports([]);
        setTrServer(targetServer);
        setTrError(err instanceof Error ? err.message : String(err));
      } finally {
        if (trReqSeqRef.current === reqSeq) setTrLoading(false);
      }
    },
    [selectedServer, trServer, trUserFilter]
  );
  const toggleTransportDetail = (0, import_react6.useCallback)(
    async (trkorr) => {
      const targetServer = trServer || selectedServer;
      if (!targetServer) return;
      const upper = trkorr.trim().toUpperCase();
      const cacheKey = `${targetServer}:${upper}`;
      const opening = !expandedTrs[cacheKey];
      setExpandedTrs((prev) => ({ ...prev, [cacheKey]: opening }));
      if (!opening) return;
      if (trDetailCache[cacheKey]?.data || trDetailCache[cacheKey]?.loading) return;
      setTrDetailCache((prev) => ({ ...prev, [cacheKey]: { loading: true } }));
      try {
        const data = await abapDiffApi.getSapTransportDetail(targetServer, upper);
        setTrDetailCache((prev) => ({ ...prev, [cacheKey]: { data, loading: false } }));
      } catch (err) {
        setTrDetailCache((prev) => ({
          ...prev,
          [cacheKey]: {
            loading: false,
            error: err instanceof Error ? err.message : String(err)
          }
        }));
      }
    },
    [expandedTrs, selectedServer, trDetailCache, trServer]
  );
  const loadDumps = (0, import_react6.useCallback)(
    async (serverOverride) => {
      const targetServer = serverOverride ?? selectedServer;
      if (!targetServer) return;
      const reqSeq = ++dumpsReqSeqRef.current;
      if (dumpsServer !== targetServer) {
        setDumps([]);
        setSelectedDumpId(null);
        setDumpDetail(null);
        setDumpsServer(null);
      }
      setDumpsLoading(true);
      setDumpsError(null);
      try {
        const res = await abapDiffApi.listSapDumps(targetServer, {
          user: dumpUserFilter.trim() || void 0,
          program: dumpProgramFilter.trim() || void 0,
          limit: 15
        });
        if (dumpsReqSeqRef.current !== reqSeq) return;
        setDumps(res.dumps);
        setDumpsServer(targetServer);
        if (res.dumps.length > 0 && !res.dumps.some((d) => d.dumpId === selectedDumpId)) {
          setSelectedDumpId(res.dumps[0].dumpId);
        }
      } catch (err) {
        if (dumpsReqSeqRef.current !== reqSeq) return;
        setDumps([]);
        setDumpsServer(targetServer);
        setDumpsError(err instanceof Error ? err.message : String(err));
      } finally {
        if (dumpsReqSeqRef.current === reqSeq) setDumpsLoading(false);
      }
    },
    [dumpProgramFilter, dumpUserFilter, dumpsServer, selectedDumpId, selectedServer]
  );
  (0, import_react6.useEffect)(() => {
    if (subView !== "dumps" || !selectedDumpId || !selectedServer) return;
    let cancelled = false;
    setDumpDetailLoading(true);
    setDumpDetailError(null);
    void abapDiffApi.getSapDumpDetail(selectedServer, selectedDumpId).then((detail) => {
      if (!cancelled) setDumpDetail(detail);
    }).catch((err) => {
      if (!cancelled) {
        setDumpDetail(null);
        setDumpDetailError(err instanceof Error ? err.message : String(err));
      }
    }).finally(() => {
      if (!cancelled) setDumpDetailLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [subView, selectedDumpId, selectedServer]);
  const loadInactive = (0, import_react6.useCallback)(
    async (serverOverride) => {
      const targetServer = serverOverride ?? selectedServer;
      if (!targetServer) return;
      const reqSeq = ++inactiveReqSeqRef.current;
      if (inactiveServer !== targetServer) {
        setInactiveItems([]);
        setInactiveServer(null);
      }
      setInactiveLoading(true);
      setInactiveError(null);
      try {
        const res = await abapDiffApi.listSapInactiveObjects(targetServer);
        if (inactiveReqSeqRef.current !== reqSeq) return;
        setInactiveItems(res.items);
        setInactiveServer(targetServer);
      } catch (err) {
        if (inactiveReqSeqRef.current !== reqSeq) return;
        setInactiveItems([]);
        setInactiveServer(targetServer);
        setInactiveError(err instanceof Error ? err.message : String(err));
      } finally {
        if (inactiveReqSeqRef.current === reqSeq) setInactiveLoading(false);
      }
    },
    [inactiveServer, selectedServer]
  );
  const handleSubViewChange = (next) => {
    setSubView(next);
    if (next === "transports" && trServer !== selectedServer) void loadTransports(selectedServer);
    if (next === "dumps" && dumpsServer !== selectedServer) void loadDumps(selectedServer);
    if (next === "inactive" && inactiveServer !== selectedServer) void loadInactive(selectedServer);
  };
  const sourceLines = (0, import_react6.useMemo)(() => splitLinesSafe(sourceResp?.sourceText ?? ""), [sourceResp?.sourceText]);
  const outlineItems = (0, import_react6.useMemo)(
    () => sourceResp?.sourceText ? extractCodeOutline(sourceResp.sourceText) : [],
    [sourceResp?.sourceText]
  );
  const se11Rows = (0, import_react6.useMemo)(
    () => activeTarget && (activeTarget.objectType === "TABL" || activeTarget.objectType === "STRU") && sourceResp?.sourceText ? parseSe11Fields(sourceResp.sourceText) : [],
    [activeTarget, sourceResp?.sourceText]
  );
  const searchQueryLower = findOpen ? findQuery.trim().toLowerCase() : "";
  const findMatchingLines = (0, import_react6.useMemo)(() => {
    if (!searchQueryLower) return [];
    const lines = [];
    for (let i = 0; i < sourceLines.length; i++) {
      if (sourceLines[i].toLowerCase().includes(searchQueryLower)) {
        lines.push(i + 1);
      }
    }
    return lines;
  }, [searchQueryLower, sourceLines]);
  (0, import_react6.useEffect)(() => {
    setFindMatchIdx(0);
  }, [searchQueryLower, sourceResp?.objectName, sourceResp?.includeType]);
  const effectiveLimit = searchQueryLower ? sourceLines.length : Math.min(renderLimit, sourceLines.length);
  const visibleSourceLines = sourceLines.slice(0, effectiveLimit);
  const hiddenLineCount = Math.max(0, sourceLines.length - effectiveLimit);
  (0, import_react6.useEffect)(() => {
    searchReqSeqRef.current += 1;
    trReqSeqRef.current += 1;
    dumpsReqSeqRef.current += 1;
    inactiveReqSeqRef.current += 1;
    setTransports([]);
    setTrError(null);
    setTrLoading(false);
    setTrServer(null);
    setDumps([]);
    setDumpsError(null);
    setDumpsLoading(false);
    setDumpsServer(null);
    setSelectedDumpId(null);
    setDumpDetail(null);
    setDumpDetailError(null);
    setInactiveItems([]);
    setInactiveError(null);
    setInactiveLoading(false);
    setInactiveServer(null);
    if (subView === "transports") void loadTransports(selectedServer);
    else if (subView === "dumps") void loadDumps(selectedServer);
    else if (subView === "inactive") void loadInactive(selectedServer);
  }, [selectedServer]);
  (0, import_react6.useEffect)(() => {
    if (subView !== "objects" || !sourceResp) return;
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
        setTimeout(() => findInputRef.current?.focus(), 20);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [subView, sourceResp]);
  (0, import_react6.useEffect)(() => {
    if (!tabContextMenu) return;
    const close = () => setTabContextMenu(null);
    const onKey = (e) => {
      if (e.key === "Escape") setTabContextMenu(null);
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [tabContextMenu]);
  const closeTabByKey = (0, import_react6.useCallback)(
    (tabKey) => {
      const remaining = openTabs.filter((x) => makeTargetKey(x) !== tabKey);
      setOpenTabs(remaining);
      if (activeTarget && makeTargetKey(activeTarget) === tabKey) {
        if (remaining.length > 0) {
          setTablePreviewOn(false);
          void loadObjectSource(remaining[0], { skipHistory: true });
        } else {
          setActiveTarget(null);
          setSourceResp(null);
          setSourceError(null);
        }
      }
    },
    [activeTarget, loadObjectSource, openTabs]
  );
  const closeOtherTabs = (0, import_react6.useCallback)(
    (keepKey) => {
      const kept = openTabs.find((x) => makeTargetKey(x) === keepKey);
      if (!kept) return;
      setOpenTabs([kept]);
      if (!activeTarget || makeTargetKey(activeTarget) !== keepKey) {
        setTablePreviewOn(false);
        void loadObjectSource(kept, { skipHistory: true });
      }
    },
    [activeTarget, loadObjectSource, openTabs]
  );
  const closeAllTabs = (0, import_react6.useCallback)(() => {
    setOpenTabs([]);
    setActiveTarget(null);
    setSourceResp(null);
    setSourceError(null);
    setImpactOpen(false);
  }, []);
  const jumpToLine = (0, import_react6.useCallback)(
    (lineNo) => {
      setHighlightedLineNo(lineNo);
      pendingScrollLineRef.current = lineNo;
      if (lineNo > effectiveLimit) {
        setRenderLimit(Math.max(lineNo + 120, renderLimit));
      }
    },
    [effectiveLimit, renderLimit]
  );
  const stepFindMatch = (0, import_react6.useCallback)(
    (delta) => {
      if (findMatchingLines.length === 0) return;
      const nextIdx = (findMatchIdx + delta + findMatchingLines.length) % findMatchingLines.length;
      setFindMatchIdx(nextIdx);
      jumpToLine(findMatchingLines[nextIdx]);
    },
    [findMatchIdx, findMatchingLines, jumpToLine]
  );
  (0, import_react6.useEffect)(() => {
    const targetLine = pendingScrollLineRef.current;
    if (targetLine === null) return;
    const container = sourceScrollRef.current;
    if (!container) return;
    const row = container.querySelector(`tr[data-line-no="${targetLine}"]`);
    if (row) {
      pendingScrollLineRef.current = null;
      row.scrollIntoView({ block: "center", behavior: "smooth" });
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        setHighlightedLineNo((cur) => cur === targetLine ? null : cur);
      }, 1300);
    } else if (targetLine > effectiveLimit) {
      setRenderLimit(Math.min(sourceLines.length, targetLine + 120));
    }
  }, [visibleSourceLines.length, highlightedLineNo, effectiveLimit, sourceLines.length]);
  const activeProfile = serverProfiles?.[selectedServer];
  const activeInfo = serverInfos?.[selectedServer];
  const groupedSearchHits = (0, import_react6.useMemo)(() => groupObjectsBySe80Category(searchHits), [searchHits]);
  const activePkgKey = activePackageName ? `${selectedServer}:DEVC:${activePackageName}` : null;
  const activePkgEntry = activePkgKey ? pkgCache[activePkgKey] : void 0;
  const activePkgGroups = (0, import_react6.useMemo)(
    () => activePkgEntry?.data ? groupObjectsBySe80Category(activePkgEntry.data.objects) : [],
    [activePkgEntry?.data]
  );
  const canBack = navIndex > 0;
  const canForward = navIndex >= 0 && navIndex < navHistory.length - 1;
  const renderTreeNode = (hit, keyPrefix, desc, depth = 0) => {
    const objType = String(hit.objectType || "OBJ").toUpperCase();
    const isExpandable = depth < 4 && (objType === "DEVC" || objType === "PROG" || objType === "CLAS" || objType === "FUGR");
    const expandKey = `${hit.serverName}:${objType}:${hit.objectName}`;
    const isExpanded = Boolean(expandedNodes[expandKey]);
    const isSelected = activeTarget?.serverName === hit.serverName && activeTarget?.objectType === objType && activeTarget?.objectName === hit.objectName && activeTarget?.includeType === hit.includeType;
    const devcEntry = objType === "DEVC" ? pkgCache[expandKey] : void 0;
    const devcGroups = devcEntry?.data ? groupObjectsBySe80Category(devcEntry.data.objects) : [];
    const progEntry = objType === "PROG" ? progIncludesCache[expandKey] : void 0;
    const fugrEntry = objType === "FUGR" ? fugrCache[expandKey] : void 0;
    const clasLoadedMethods = objType === "CLAS" && isSelected && !activeTarget?.includeType ? outlineItems.filter((o) => o.kind === "method" || o.kind === "section").slice(0, 40) : [];
    return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-se80-row", children: [
        isExpandable ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          "button",
          {
            type: "button",
            className: "abap-se80-expand",
            onClick: () => toggleTreeExpand({ serverName: hit.serverName, objectType: objType, objectName: hit.objectName }),
            title: isExpanded ? "\u6298\u53E0\u7ED3\u6784" : "\u5C55\u5F00\u5B50\u8282\u70B9 (SE80)",
            children: isExpanded ? "\u25BE" : "\u25B8"
          }
        ) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { width: 18, flexShrink: 0 } }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
          "button",
          {
            type: "button",
            className: `abap-diff-file-row explorer-item ${isSelected ? "selected" : ""}`,
            style: { flex: 1, minWidth: 0 },
            onClick: () => {
              setTablePreviewOn(false);
              if (objType === "DEVC") {
                void ensurePackageLoaded(hit.serverName, hit.objectName);
              } else {
                void loadObjectSource(hit);
              }
            },
            title: desc || `${objType} ${hit.objectName}`,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-file-main", children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: objType }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "abap-diff-file-name", children: [
                  hit.objectName,
                  hit.includeType ? `.${hit.includeType}` : ""
                ] })
              ] }),
              desc && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 10.5, opacity: 0.68, paddingLeft: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: desc })
            ]
          }
        )
      ] }),
      isExpanded && objType === "DEVC" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-se80-children", children: [
        devcEntry?.loading && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: "var(--abap-text-3)", padding: "2px 6px" }, children: "\u6B63\u5728\u52A0\u8F7D\u5305\u5BF9\u8C61\u6811\u2026" }),
        devcEntry?.error && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: "var(--abap-err)", padding: "2px 6px" }, children: devcEntry.error }),
        devcEntry?.data?.subpackages.map(
          (sub) => renderTreeNode(
            { serverName: hit.serverName, objectType: "DEVC", objectName: sub.name },
            `${keyPrefix}:sub:${hit.objectName}`,
            sub.description,
            depth + 1
          )
        ),
        devcGroups.map((grp) => {
          const gk = `inline:${expandKey}:${grp.id}`;
          const open = expandedPkgGroups[gk] ?? grp.items.length <= 15;
          return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
              "button",
              {
                type: "button",
                className: "abap-se80-child-btn",
                style: { fontWeight: 600 },
                onClick: () => setExpandedPkgGroups((prev) => ({ ...prev, [gk]: !open })),
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { width: 12 }, children: open ? "\u25BE" : "\u25B8" }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: grp.label }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { marginLeft: "auto", fontSize: 10.5, color: "var(--abap-text-3)" }, children: grp.items.length })
                ]
              }
            ),
            open && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-se80-children", children: grp.items.map(
              (it) => renderTreeNode(it, `${keyPrefix}:${hit.objectName}`, it.description, depth + 1)
            ) })
          ] }, grp.id);
        }),
        !devcEntry?.loading && devcEntry?.data && devcEntry.data.objects.length === 0 && devcEntry.data.subpackages.length === 0 && !devcEntry.error && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: "var(--abap-text-3)", padding: "2px 6px" }, children: "\u8BE5\u5F00\u53D1\u5305\u6682\u65E0\u5BF9\u8C61" })
      ] }),
      isExpanded && objType === "PROG" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-se80-children", children: [
        progEntry?.loading && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: "var(--abap-text-3)", padding: "2px 6px" }, children: "\u89E3\u6790 Include\u2026" }),
        progEntry?.error && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: "var(--abap-err)", padding: "2px 6px" }, children: progEntry.error }),
        !progEntry?.loading && progEntry && progEntry.includes.length === 0 && !progEntry.error && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: "var(--abap-text-3)", padding: "2px 6px" }, children: "\u65E0 INCLUDE \u5B50\u7A0B\u5E8F" }),
        progEntry?.includes.map((incName) => {
          const incSel = activeTarget?.objectName === incName && (activeTarget.objectType === "INCL" || activeTarget.objectType === "PROG");
          return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-se80-child-btn ${incSel ? "selected" : ""}`,
              onClick: () => {
                setTablePreviewOn(false);
                void loadObjectSource({
                  serverName: hit.serverName,
                  objectType: "INCL",
                  objectName: incName
                });
              },
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: "INCL" }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: incName })
              ]
            },
            incName
          );
        })
      ] }),
      isExpanded && objType === "CLAS" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-se80-children", children: [
        CLAS_INCLUDES.map((inc) => {
          const incSel = isSelected && (activeTarget?.includeType || "main") === inc.id;
          return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-se80-child-btn ${incSel ? "selected" : ""}`,
              onClick: () => {
                setTablePreviewOn(false);
                void loadObjectSource(
                  { ...hit, objectType: "CLAS" },
                  { includeType: inc.id }
                );
              },
              title: inc.title,
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: "INC" }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: inc.label }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 10.5, color: "var(--abap-text-3)" }, children: [
                  "\xB7 ",
                  inc.title
                ] })
              ]
            },
            inc.id
          );
        }),
        clasLoadedMethods.map((m) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
          "button",
          {
            type: "button",
            className: "abap-se80-child-btn",
            onClick: () => jumpToLine(m.lineNo),
            title: `\u8DF3\u8F6C\u81F3\u7B2C ${m.lineNo} \u884C`,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: m.kind === "method" ? "METH" : "SEC" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: m.label }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { marginLeft: "auto", fontSize: 10, color: "var(--abap-text-3)" }, children: [
                "L",
                m.lineNo
              ] })
            ]
          },
          `${m.kind}:${m.lineNo}:${m.label}`
        ))
      ] }),
      isExpanded && objType === "FUGR" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-se80-children", children: [
        fugrEntry?.loading && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: "var(--abap-text-3)", padding: "2px 6px" }, children: "\u8BFB\u53D6\u51FD\u6570\u6A21\u5757\u2026" }),
        fugrEntry?.error && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11, color: "var(--abap-err)", padding: "2px 6px" }, children: fugrEntry.error }),
        fugrEntry?.data?.includes.map((incName) => {
          const incSel = activeTarget?.objectName === incName && activeTarget?.objectType === "INCL";
          return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-se80-child-btn ${incSel ? "selected" : ""}`,
              onClick: () => {
                setTablePreviewOn(false);
                void loadObjectSource({
                  serverName: hit.serverName,
                  objectType: "INCL",
                  objectName: incName
                });
              },
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: "INCL" }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: incName })
              ]
            },
            `inc:${incName}`
          );
        }),
        fugrEntry?.data?.functions.map((fm) => {
          const fmSel = activeTarget?.objectType === "FUNC" && activeTarget?.objectName === fm.name;
          return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-se80-child-btn ${fmSel ? "selected" : ""}`,
              onClick: () => {
                setTablePreviewOn(false);
                void loadObjectSource({
                  serverName: hit.serverName,
                  objectType: "FUNC",
                  objectName: fm.name,
                  parent: hit.objectName
                });
              },
              title: fm.description || fm.name,
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: "FUNC" }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: fm.name })
              ]
            },
            `fm:${fm.name}`
          );
        })
      ] })
    ] }, `${keyPrefix}:${makeTargetKey(hit)}`);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-explorer-wrap", children: [
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-subbar", style: { gap: 8 }, children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
          CustomSelect,
          {
            options: serverOptions,
            value: selectedServer,
            onChange: (val) => {
              setSelectedServer(val);
              setTransports([]);
              setTrError(null);
              setDumps([]);
              setDumpsError(null);
              setSelectedDumpId(null);
              setDumpDetail(null);
              setDumpDetailError(null);
              setInactiveItems([]);
              setInactiveError(null);
              setSearchHits([]);
              setActivePackageName(null);
            },
            menuMinWidth: 220,
            title: "\u9009\u62E9 SAP \u7CFB\u7EDF"
          }
        ),
        activeProfile?.readOnlyLock && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-env-badge prd", title: "\u8BE5\u7CFB\u7EDF\u5DF2\u5F00\u542F\u53EA\u8BFB\u4FDD\u62A4\uFF0C\u7981\u6B62\u5199\u64CD\u4F5C", children: "\u53EA\u8BFB" }),
        activeInfo?.release && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 11, color: "var(--abap-text-3)" }, children: [
          "SAP ",
          activeInfo.release,
          activeInfo.user ? ` \xB7 ${activeInfo.user}` : ""
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: defaultTransport && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { className: "abap-tr-pill ok", title: "\u5F53\u524D\u9ED8\u8BA4\u4F20\u8F93\u8BF7\u6C42", children: [
        "TR ",
        defaultTransport
      ] }) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-sidebar", style: { width: subView === "objects" ? 320 : void 0 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-explorer-subnav", children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-explorer-tab ${subView === "objects" ? "active" : ""}`,
              onClick: () => handleSubViewChange("objects"),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: "SE80 \u5BF9\u8C61\u6D4F\u89C8" }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-count-pill", children: recentItems.length })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-explorer-tab ${subView === "transports" ? "active" : ""}`,
              onClick: () => handleSubViewChange("transports"),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: "\u6211\u7684 TR" }),
                transports.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-count-pill", children: transports.length })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-explorer-tab ${subView === "dumps" ? "active" : ""}`,
              onClick: () => handleSubViewChange("dumps"),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: "ST22 Dump" }),
                dumps.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-count-pill", children: dumps.length })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-explorer-tab ${subView === "inactive" ? "active" : ""}`,
              onClick: () => handleSubViewChange("inactive"),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: "\u672A\u6FC0\u6D3B\u5BF9\u8C61" }),
                inactiveItems.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-count-pill warn", children: inactiveItems.length })
              ]
            }
          )
        ] }),
        subView === "objects" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "form",
            {
              className: "abap-se80-search-box",
              onSubmit: (e) => {
                e.preventDefault();
                void handleSearch();
              },
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                  CustomSelect,
                  {
                    options: SE80_TYPE_OPTIONS,
                    value: searchType,
                    onChange: setSearchType,
                    menuMinWidth: 190,
                    title: "SE80 \u5BF9\u8C61\u7C7B\u522B"
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", gap: 5 }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-search-wrap", style: { flex: 1 }, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-search-icon", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
                      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
                      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
                    ] }) }),
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                      "input",
                      {
                        type: "text",
                        className: "abap-diff-search",
                        placeholder: searchType === "DEVC" ? "\u5305\u540D\uFF0C\u5982 ZC3PC_FICO" : "\u5BF9\u8C61\u540D\u6216\u901A\u914D\u7B26\uFF0C\u5982 ZFIC*",
                        value: searchQuery,
                        onChange: (e) => setSearchQuery(e.target.value)
                      }
                    )
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "submit", className: "abap-diff-btn sm primary", disabled: searching || !searchQuery.trim(), children: searching ? "\u2026" : "\u67E5\u627E" })
                ] })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-tree", children: [
            activePackageName && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-group-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-group-header", style: { justifyContent: "space-between" }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { children: [
                  "\u{1F4E6} \u5F00\u53D1\u5305 ",
                  activePackageName
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setActivePackageName(null),
                    title: "\u6536\u8D77\u5F53\u524D\u5305",
                    children: "\u5173\u95ED"
                  }
                )
              ] }),
              activePkgEntry?.loading && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11.5, color: "var(--abap-text-3)", padding: "6px 8px" }, children: "\u6B63\u5728\u52A0\u8F7D\u5305\u5BF9\u8C61\u6811\u2026" }),
              activePkgEntry?.error && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11.5, color: "var(--abap-err)", padding: "6px 8px" }, children: activePkgEntry.error }),
              activePkgEntry?.data && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
                activePkgEntry.data.subpackages.map((sub) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-se80-child-btn",
                    onClick: () => void ensurePackageLoaded(selectedServer, sub.name),
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: "DEVC" }),
                      /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: sub.name })
                    ]
                  },
                  `subpkg:${sub.name}`
                )),
                activePkgGroups.map((grp) => {
                  const gk = `${activePkgKey}:${grp.id}`;
                  const open = Boolean(expandedPkgGroups[gk]);
                  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { marginTop: 2 }, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                      "button",
                      {
                        type: "button",
                        className: "abap-se80-child-btn",
                        style: { fontWeight: 600 },
                        onClick: () => setExpandedPkgGroups((prev) => ({ ...prev, [gk]: !prev[gk] })),
                        children: [
                          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { width: 12 }, children: open ? "\u25BE" : "\u25B8" }),
                          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { children: grp.label }),
                          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { marginLeft: "auto", fontSize: 10.5, color: "var(--abap-text-3)" }, children: grp.items.length })
                        ]
                      }
                    ),
                    open && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-se80-children", children: grp.items.map((it) => renderTreeNode(it, `pkg:${activePackageName}`, it.description)) })
                  ] }, grp.id);
                }),
                activePkgEntry.data.objects.length === 0 && activePkgEntry.data.subpackages.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11.5, color: "var(--abap-text-3)", padding: "6px 8px" }, children: "\u8BE5\u5F00\u53D1\u5305\u6682\u65E0\u53EF\u5C55\u793A\u5BF9\u8C61" })
              ] })
            ] }),
            groupedSearchHits.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-group-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-group-header", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { children: [
                "\u641C\u7D22\u7ED3\u679C (",
                searchHits.length,
                ")"
              ] }) }),
              groupedSearchHits.map((grp) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { marginBottom: 4 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { fontSize: 10.5, fontWeight: 600, color: "var(--abap-text-3)", padding: "4px 6px 2px" }, children: [
                  grp.label,
                  " (",
                  grp.items.length,
                  ")"
                ] }),
                grp.items.map((hit) => renderTreeNode(hit, "search", hit.description || hit.packageName))
              ] }, grp.id))
            ] }),
            touchedShortcuts.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-group-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-group-header", children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { children: [
                "AI \u63A5\u89E6\u8FC7 (",
                touchedShortcuts.length,
                ")"
              ] }) }),
              touchedShortcuts.map((item) => renderTreeNode(item, "touched", item.packageName))
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-group-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-group-header", style: { justifyContent: "space-between" }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { children: [
                  "\u6700\u8FD1\u67E5\u770B (",
                  recentItems.length,
                  ")"
                ] }),
                recentItems.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => {
                      setRecentItems([]);
                      writeRecentItems([]);
                    },
                    children: "\u6E05\u7A7A"
                  }
                )
              ] }),
              recentItems.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11.5, color: "var(--abap-text-3)", padding: "6px 8px" }, children: "\u6682\u65E0\u67E5\u770B\u8BB0\u5F55" }) : recentItems.map((item) => renderTreeNode(item, "recent", item.packageName))
            ] })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-viewer", children: [
        subView === "objects" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
          openTabs.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-se80-tabs", children: openTabs.map((tab) => {
            const key = makeTargetKey(tab);
            const isAct = activeTarget && makeTargetKey(activeTarget) === key;
            return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
              "div",
              {
                className: `abap-se80-tab ${isAct ? "active" : ""}`,
                onClick: () => {
                  setTablePreviewOn(false);
                  void loadObjectSource(tab);
                },
                onContextMenu: (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setTabContextMenu({ x: e.clientX, y: e.clientY, tabKey: key });
                },
                title: `${tab.objectType} ${tab.objectName}${tab.includeType ? `.${tab.includeType}` : ""}\uFF08\u53F3\u952E\u53EF\u5173\u95ED\u5176\u4ED6/\u5168\u90E8\uFF09`,
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", style: { fontSize: 9.5, padding: "0 4px" }, children: tab.objectType }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", fontFamily: "var(--abap-mono)" }, children: [
                    tab.objectName,
                    tab.includeType ? `.${tab.includeType}` : ""
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                    "button",
                    {
                      type: "button",
                      className: "abap-se80-tab-close",
                      onClick: (e) => {
                        e.stopPropagation();
                        closeTabByKey(key);
                      },
                      title: "\u5173\u95ED\u6807\u7B7E",
                      children: "\xD7"
                    }
                  )
                ]
              },
              key
            );
          }) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-viewer-header", style: { flexWrap: "wrap", gap: 8 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  disabled: !canBack,
                  onClick: () => {
                    if (!canBack) return;
                    const nextIdx = navIndex - 1;
                    setNavIndex(nextIdx);
                    setTablePreviewOn(false);
                    void loadObjectSource(navHistory[nextIdx], { skipHistory: true });
                  },
                  title: "\u540E\u9000 (F3)",
                  children: "\u2190"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  disabled: !canForward,
                  onClick: () => {
                    if (!canForward) return;
                    const nextIdx = navIndex + 1;
                    setNavIndex(nextIdx);
                    setTablePreviewOn(false);
                    void loadObjectSource(navHistory[nextIdx], { skipHistory: true });
                  },
                  title: "\u524D\u8FDB",
                  children: "\u2192"
                }
              ),
              activeTarget ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: activeTarget.objectType }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { style: { fontSize: 12.5, fontFamily: "var(--abap-mono)" }, children: activeTarget.objectName }),
                activeTarget.includeType && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 11, color: "var(--abap-text-3)" }, children: [
                  ".",
                  activeTarget.includeType
                ] }),
                activeTarget.parent && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 11, color: "var(--abap-text-3)" }, children: [
                  "(",
                  activeTarget.parent,
                  ")"
                ] }),
                activeTarget.packageName && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => void ensurePackageLoaded(activeTarget.serverName, activeTarget.packageName),
                    title: "\u5728\u5DE6\u4FA7\u6253\u5F00\u6240\u5C5E\u5F00\u53D1\u5305\u5BF9\u8C61\u6811",
                    children: [
                      "\u{1F4E6} ",
                      activeTarget.packageName
                    ]
                  }
                )
              ] }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { fontSize: 12, color: "var(--abap-text-3)" }, children: "\u5728\u5DE6\u4FA7\u641C\u7D22\u5BF9\u8C61\u6216\u5305\u540D\u5373\u53EF\u5C55\u5F00 SE80 \u5BF9\u8C61\u6811\u5E76\u67E5\u770B\u6E90\u7801" })
            ] }),
            activeTarget && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
              (activeTarget.objectType === "TABL" || activeTarget.objectType === "STRU") && se11Rows.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-segmented", children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: `abap-diff-seg-btn ${se11Mode === "fields" ? "active" : ""}`,
                    onClick: () => setSe11Mode("fields"),
                    children: [
                      "SE11 \u5B57\u6BB5 (",
                      se11Rows.length,
                      ")"
                    ]
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                  "button",
                  {
                    type: "button",
                    className: `abap-diff-seg-btn ${se11Mode === "source" ? "active" : ""}`,
                    onClick: () => setSe11Mode("source"),
                    children: "DDL/\u6E90\u7801"
                  }
                )
              ] }),
              activeTarget.objectType === "TABL" && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${tablePreviewOn ? "active" : ""}`,
                  onClick: () => {
                    const next = !tablePreviewOn;
                    setTablePreviewOn(next);
                    void loadObjectSource(activeTarget, {
                      previewRows: next ? 20 : 0,
                      skipHistory: true
                    });
                  },
                  children: tablePreviewOn ? "\u9690\u85CF\u6570\u636E" : "\u6570\u636E\u9884\u89C8"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${impactOpen ? "active" : ""}`,
                  disabled: impactLoading,
                  onClick: () => {
                    if (impactOpen && !impactLoading) {
                      setImpactOpen(false);
                    } else {
                      void loadWhereUsed();
                    }
                  },
                  title: "\u67E5\u770B\u88AB\u54EA\u4E9B\u7A0B\u5E8F / \u7C7B / CDS \u5F15\u7528 (Where-Used)",
                  children: impactLoading ? "\u68C0\u7D22\u5F15\u7528\u2026" : "Where-Used"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  onClick: () => onCopyPrompt?.(`${activeTarget.objectType} ${activeTarget.objectName}`, "\u5BF9\u8C61\u540D"),
                  children: "\u590D\u5236\u540D\u79F0"
                }
              ),
              sourceResp?.sourceText && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  onClick: () => onCopyPrompt?.(
                    sourceResp.sourceText,
                    `${sourceResp.objectType} ${sourceResp.objectName} \u6E90\u7801`
                  ),
                  children: "\u590D\u5236\u6E90\u7801"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${wrapLines ? "active" : ""}`,
                  onClick: () => setWrapLines((w) => !w),
                  children: "\u6298\u884C"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${findOpen ? "active" : ""}`,
                  onClick: () => {
                    setFindOpen((f) => {
                      const next = !f;
                      if (next) setTimeout(() => findInputRef.current?.focus(), 20);
                      return next;
                    });
                  },
                  children: "\u67E5\u627E"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  disabled: sourceLoading,
                  onClick: () => void loadObjectSource(activeTarget, {
                    previewRows: tablePreviewOn ? 20 : 0,
                    forceRefresh: true,
                    skipHistory: true
                  }),
                  children: sourceLoading ? "\u8BFB\u53D6\u4E2D\u2026" : "\u5237\u65B0"
                }
              )
            ] })
          ] }),
          activeTarget?.objectType === "CLAS" && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-subbar", style: { gap: 6, padding: "5px 14px" }, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-segmented", children: CLAS_INCLUDES.map((inc) => {
            const current = activeTarget.includeType || "main";
            return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
              "button",
              {
                type: "button",
                title: inc.title,
                className: `abap-diff-seg-btn ${current === inc.id ? "active" : ""}`,
                onClick: () => void loadObjectSource(activeTarget, { includeType: inc.id }),
                children: inc.label
              },
              inc.id
            );
          }) }) }),
          findOpen && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-subbar", style: { gap: 6, padding: "6px 14px" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
              "input",
              {
                ref: findInputRef,
                type: "text",
                className: "abap-diff-search",
                style: { maxWidth: 260 },
                placeholder: "\u5728\u5F53\u524D\u6E90\u7801\u4E2D\u67E5\u627E\u5173\u952E\u5B57\u2026",
                value: findQuery,
                onChange: (e) => setFindQuery(e.target.value),
                onKeyDown: (e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    stepFindMatch(e.shiftKey ? -1 : 1);
                  }
                }
              }
            ),
            searchQueryLower && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { fontSize: 11, color: "var(--abap-text-3)", minWidth: 48 }, children: findMatchingLines.length > 0 ? `${findMatchIdx + 1} / ${findMatchingLines.length}` : "0 \u547D\u4E2D" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  disabled: findMatchingLines.length === 0,
                  onClick: () => stepFindMatch(-1),
                  children: "\u2191 \u4E0A\u4E00\u5904"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-btn sm",
                  disabled: findMatchingLines.length === 0,
                  onClick: () => stepFindMatch(1),
                  children: "\u2193 \u4E0B\u4E00\u5904"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "abap-diff-btn sm", onClick: () => setFindQuery(""), children: "\u6E05\u9664" })
            ] })
          ] }),
          searchError && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-error", style: { margin: "8px 14px" }, children: [
            "\u641C\u7D22\u5931\u8D25\uFF1A",
            searchError
          ] }),
          sourceError && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-error", style: { margin: "8px 14px" }, children: [
            "\u8BFB\u53D6\u6E90\u7801\u5931\u8D25\uFF1A",
            sourceError
          ] }),
          outlineItems.length > 0 && !(se11Rows.length > 0 && se11Mode === "fields") && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            CodeOutlineBar,
            {
              items: outlineItems,
              isDiffMode: false,
              highlightedLineNo,
              onJumpToLine: jumpToLine
            }
          ),
          sourceResp?.tablePreviewText && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { margin: "8px 14px 0", padding: 10, borderRadius: 8, border: "1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.2))", maxHeight: 220, overflow: "auto", fontSize: 11.5 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { fontWeight: 600, marginBottom: 6 }, children: [
              "\u8868\u6570\u636E\u9884\u89C8 \xB7 ",
              sourceResp.objectName,
              " (\u4E0A\u9650 20 \u884C)"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("pre", { style: { margin: 0, whiteSpace: "pre-wrap", fontFamily: "ui-monospace, monospace" }, children: sourceResp.tablePreviewText })
          ] }),
          sourceResp ? (activeTarget?.objectType === "TABL" || activeTarget?.objectType === "STRU") && se11Rows.length > 0 && se11Mode === "fields" ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { flex: 1, minHeight: 0, overflow: "auto", padding: "8px 14px" }, children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("table", { className: "abap-se11-table", children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("tr", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { style: { width: 48 }, children: "#" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { style: { width: 48 }, children: "Key" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: "\u5B57\u6BB5\u540D" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: "\u7C7B\u578B / \u6570\u636E\u5143\u7D20" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { style: { width: 70 }, children: "\u975E\u7A7A" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { children: "\u8BF4\u660E" })
            ] }) }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("tbody", { children: se11Rows.map((row, idx) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("tr", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { style: { color: "var(--abap-text-3)" }, children: idx + 1 }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: row.isKey ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-tr-pill ok", children: "KEY" }) : "" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { style: { fontWeight: row.isKey ? 600 : 400 }, children: row.fieldName }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: row.dataType }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { children: row.notNull ? "\u2713" : "" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { style: { fontFamily: "inherit", color: "var(--abap-text-2)" }, children: row.description ?? "" })
            ] }, `${idx}:${row.fieldName}`)) })
          ] }) }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
            "div",
            {
              ref: sourceScrollRef,
              className: `abap-diff-code-scroll ${wrapLines ? "wrap-on" : "wrap-off"}`,
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("table", { className: `abap-diff-table ${wrapLines ? "wrap-on" : "wrap-off"}`, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("colgroup", { children: [
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("col", { style: { width: 54 } }),
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("col", {})
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("tr", { className: "abap-diff-colhead", children: [
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("th", { style: { textAlign: "center" }, children: "\u884C\u53F7" }),
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("th", { children: [
                      sourceResp.objectType,
                      " ",
                      sourceResp.objectName,
                      sourceResp.includeType ? `.${sourceResp.includeType}` : "",
                      " \xB7 ",
                      sourceResp.serverName
                    ] })
                  ] }) }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("tbody", { children: visibleSourceLines.map((line, idx) => {
                    const lineNo = idx + 1;
                    const navTargets = sourceResp.language === "abap" ? extractLineNavTargets(line) : [];
                    return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                      "tr",
                      {
                        "data-line-no": lineNo,
                        className: highlightedLineNo === lineNo ? "abap-diff-line-flash" : void 0,
                        children: [
                          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("td", { className: "abap-diff-ln", children: lineNo }),
                          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("td", { className: "abap-diff-code-cell", children: [
                            renderSearchHighlightedText(line, searchQueryLower, sourceResp.language),
                            navTargets.map((nt) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                              "button",
                              {
                                type: "button",
                                className: "abap-se80-nav-pill",
                                onClick: () => {
                                  setTablePreviewOn(false);
                                  void loadObjectSource({
                                    serverName: sourceResp.serverName,
                                    objectType: nt.objectType,
                                    objectName: nt.objectName
                                  });
                                },
                                title: `SE80 \u524D\u5411\u5BFC\u822A\uFF1A\u6253\u5F00 ${nt.label}`,
                                children: [
                                  "\u2197 ",
                                  nt.label
                                ]
                              },
                              `${nt.objectType}:${nt.objectName}`
                            ))
                          ] })
                        ]
                      },
                      lineNo
                    );
                  }) })
                ] }),
                hiddenLineCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-chunk-bar", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { children: [
                    "\u5DF2\u6E32\u67D3\u524D ",
                    effectiveLimit,
                    " \u884C\uFF0C\u8FD8\u6709 ",
                    hiddenLineCount,
                    " \u884C\u672A\u6E32\u67D3"
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                    "button",
                    {
                      type: "button",
                      className: "abap-diff-btn sm",
                      onClick: () => setRenderLimit((n) => n + SOURCE_CHUNK_STEP),
                      children: [
                        "\u518D\u52A0\u8F7D ",
                        Math.min(SOURCE_CHUNK_STEP, hiddenLineCount),
                        " \u884C"
                      ]
                    }
                  ),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                    "button",
                    {
                      type: "button",
                      className: "abap-diff-btn sm",
                      onClick: () => setRenderLimit(sourceLines.length),
                      children: "\u5168\u90E8\u6E32\u67D3"
                    }
                  )
                ] })
              ]
            }
          ) : !sourceLoading && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-empty", children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 13.5, fontWeight: 600, color: "var(--abap-text)" }, children: "SE80 SAP \u5BF9\u8C61\u6D4F\u89C8\u5668" }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { maxWidth: 420, fontSize: 12, lineHeight: 1.6 }, children: [
              "\u5728\u5DE6\u4FA7\u6309\u7C7B\u522B\u641C\u7D22\uFF08\u5982\u9009\u62E9\u300C\u5F00\u53D1\u5305\u300D\u8F93\u5165 ",
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: "ZC3PC_FICO" }),
              "\uFF0C\u6216\u8F93\u5165 ",
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: "ZFIC*" }),
              " \u641C\u7A0B\u5E8F/\u7C7B\uFF09\uFF0C\u5C55\u5F00\u6811\u8282\u70B9\u5373\u53EF\u6D4F\u89C8 Include\u3001\u65B9\u6CD5\u4E0E\u51FD\u6570\u6A21\u5757\uFF1B\u6E90\u7801\u5185\u652F\u6301\u70B9\u51FB ",
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { children: "\u2197" }),
              " \u524D\u5411\u8DF3\u8F6C\u4E0E\u524D\u8FDB/\u540E\u9000\u3002"
            ] })
          ] }),
          impactOpen && activeTarget && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-se80-impact-drawer", children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-subbar", style: { justifyContent: "space-between", padding: "5px 12px" }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 11.5, fontWeight: 600 }, children: [
                "Where-Used \u5F15\u7528\u6E05\u5355 \xB7 ",
                activeTarget.objectType,
                " ",
                activeTarget.objectName,
                impactToolUsed ? ` (${impactToolUsed})` : ""
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "abap-diff-btn sm", onClick: () => setImpactOpen(false), children: "\u6536\u8D77" })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { flex: 1, overflow: "auto", padding: "6px 12px" }, children: [
              impactLoading && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: "var(--abap-text-3)" }, children: "\u67E5\u8BE2\u5F15\u7528\u5173\u7CFB\u4E2D\u2026" }),
              impactError && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-error", children: impactError }),
              !impactLoading && !impactError && impactRefs.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: "var(--abap-text-3)", padding: "6px 0" }, children: "\u672A\u627E\u5230\u5F15\u7528\u8BE5\u5BF9\u8C61\u7684\u7A0B\u5E8F\u6216\u7C7B\u3002" }),
              impactRefs.map((ref) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-se80-child-btn",
                  onClick: () => {
                    setTablePreviewOn(false);
                    void loadObjectSource({
                      serverName: activeTarget.serverName,
                      objectType: ref.objectType,
                      objectName: ref.objectName,
                      parent: ref.parent,
                      objectUrl: ref.objectUrl,
                      packageName: ref.packageName
                    });
                  },
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: ref.objectType }),
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { fontFamily: "var(--abap-mono)" }, children: ref.objectName }),
                    ref.packageName && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 10.5, color: "var(--abap-text-3)" }, children: [
                      "\xB7 ",
                      ref.packageName
                    ] }),
                    ref.description && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { fontSize: 11, color: "var(--abap-text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: ref.description })
                  ]
                },
                `${ref.objectType}:${ref.objectName}:${ref.parent ?? ""}`
              ))
            ] })
          ] })
        ] }),
        subView === "transports" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: 14, gap: 10, overflow: "auto" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
              "input",
              {
                type: "text",
                className: "abap-diff-search",
                style: { maxWidth: 180, paddingLeft: 9 },
                placeholder: "\u6309\u7528\u6237\u540D\u7B5B\u9009",
                value: trUserFilter,
                onChange: (e) => setTrUserFilter(e.target.value)
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "abap-diff-btn sm primary", disabled: trLoading, onClick: () => void loadTransports(), children: trLoading ? "\u67E5\u8BE2\u4E2D\u2026" : "\u5237\u65B0" }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 11, color: "var(--abap-text-3)", fontFamily: "var(--abap-mono)" }, children: [
              "\u5F53\u524D\u7CFB\u7EDF: ",
              selectedServer
            ] }),
            defaultTransport && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
              "button",
              {
                type: "button",
                className: "abap-diff-btn sm ghost",
                onClick: () => onSetDefaultTransport?.(""),
                children: [
                  "\u6E05\u9664\u9ED8\u8BA4 (",
                  defaultTransport,
                  ")"
                ]
              }
            )
          ] }),
          trError && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-error", children: trError }),
          trLoading && transports.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-empty", children: [
            "\u6B63\u5728\u4ECE ",
            selectedServer,
            " \u62C9\u53D6\u4F20\u8F93\u8BF7\u6C42\u2026"
          ] }) : transports.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-empty", children: "\u6682\u65E0\u4F20\u8F93\u8BF7\u6C42\uFF0C\u70B9\u51FB\u300C\u5237\u65B0\u300D\u62C9\u53D6\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: transports.map((tr) => {
            const isDefault = defaultTransport === tr.trkorr;
            const badge = getTrReleaseBadge(tr.status, tr.statusText, tr.bucket);
            const trKey = `${selectedServer}:${tr.trkorr.trim().toUpperCase()}`;
            const isExpanded = Boolean(expandedTrs[trKey]);
            const trDetail = trDetailCache[trKey];
            const allObjects = trDetail?.data ? [
              ...trDetail.data.objects.map((o) => ({ ...o, taskNo: "" })),
              ...trDetail.data.tasks.flatMap(
                (t) => t.objects.map((o) => ({ ...o, taskNo: t.trkorr }))
              )
            ] : [];
            return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
              "div",
              {
                className: `abap-explorer-card ${isDefault ? "active" : ""}`,
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                    "div",
                    {
                      style: { display: "flex", flexDirection: "column", gap: 3, flex: 1, minWidth: 220, cursor: "pointer" },
                      onClick: () => void toggleTransportDetail(tr.trkorr),
                      title: "\u70B9\u51FB\u5C55\u5F00\u67E5\u770B\u6B64 TR \u5305\u542B\u7684\u4EFB\u52A1\u4E0E\u5BF9\u8C61",
                      children: [
                        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
                          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { fontSize: 11, color: "var(--abap-text-3)", width: 12 }, children: isExpanded ? "\u25BE" : "\u25B8" }),
                          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { style: { fontFamily: "var(--abap-mono)", fontSize: 12.5 }, children: tr.trkorr }),
                          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: `abap-tr-pill ${badge.cls}`, children: badge.label }),
                          tr.type && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: tr.type }),
                          tr.owner && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { fontSize: 11, color: "var(--abap-text-3)" }, children: tr.owner }),
                          tr.targetSystem && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 11, color: "var(--abap-text-3)" }, children: [
                            "\u2192 ",
                            tr.targetSystem
                          ] }),
                          typeof tr.tasksCount === "number" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 11, color: "var(--abap-text-3)" }, children: [
                            tr.tasksCount,
                            " \u4EFB\u52A1"
                          ] })
                        ] }),
                        tr.description && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: "var(--abap-text-2)", paddingLeft: 18 }, children: tr.description })
                      ]
                    }
                  ),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 5 }, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                      "button",
                      {
                        type: "button",
                        className: `abap-diff-btn sm ${isExpanded ? "active" : ""}`,
                        onClick: () => void toggleTransportDetail(tr.trkorr),
                        children: isExpanded ? "\u6536\u8D77\u5185\u5BB9" : "\u5305\u542B\u5BF9\u8C61"
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                      "button",
                      {
                        type: "button",
                        className: `abap-diff-btn sm ${isDefault ? "active" : ""}`,
                        onClick: () => onSetDefaultTransport?.(tr.trkorr),
                        children: isDefault ? "\u5F53\u524D\u9ED8\u8BA4" : "\u8BBE\u4E3A\u9ED8\u8BA4"
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                      "button",
                      {
                        type: "button",
                        className: "abap-diff-btn sm",
                        onClick: () => onCopyPrompt?.(
                          `\u540E\u7EED\u5728 ${selectedServer} \u4FEE\u6539\u6216\u521B\u5EFA ABAP \u5BF9\u8C61\u65F6\uFF0C\u8BF7\u4F18\u5148\u4F7F\u7528\u4F20\u8F93\u8BF7\u6C42\uFF08TR\uFF09\uFF1A${tr.trkorr}${tr.description ? `\uFF08${tr.description}\uFF09` : ""}\u3002`,
                          `TR ${tr.trkorr} \u7EA6\u675F`
                        ),
                        children: "\u590D\u5236\u7EA6\u675F"
                      }
                    )
                  ] }),
                  isExpanded && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-tr-detail-box", children: [
                    (!trDetail || trDetail.loading) && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11.5, color: "var(--abap-text-3)" }, children: "\u6B63\u5728\u62C9\u53D6 TR \u4EFB\u52A1\u4E0E\u5BF9\u8C61\u660E\u7EC6\u2026" }),
                    trDetail?.error && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-error", children: trDetail.error }),
                    trDetail?.data && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
                      trDetail.data.tasks.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 4 }, children: [
                        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { fontSize: 11, fontWeight: 600, color: "var(--abap-text-2)" }, children: [
                          "\u5B50\u4EFB\u52A1 (",
                          trDetail.data.tasks.length,
                          ")"
                        ] }),
                        trDetail.data.tasks.map((t) => {
                          const tb = getTrReleaseBadge(t.status, t.statusText);
                          return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                            "div",
                            {
                              style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 },
                              children: [
                                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("code", { style: { fontFamily: "var(--abap-mono)" }, children: t.trkorr }),
                                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: `abap-tr-pill ${tb.cls}`, children: tb.label }),
                                t.owner && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { color: "var(--abap-text-3)" }, children: t.owner }),
                                t.description && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { color: "var(--abap-text-2)" }, children: t.description }),
                                /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { color: "var(--abap-text-3)", marginLeft: "auto" }, children: [
                                  t.objects.length,
                                  " \u5BF9\u8C61"
                                ] })
                              ]
                            },
                            t.trkorr
                          );
                        })
                      ] }),
                      /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", flexDirection: "column", gap: 3 }, children: [
                        /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { fontSize: 11, fontWeight: 600, color: "var(--abap-text-2)" }, children: [
                          "\u5305\u542B\u5BF9\u8C61 (",
                          allObjects.length,
                          ")"
                        ] }),
                        allObjects.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 11.5, color: "var(--abap-text-3)" }, children: "\u6B64 TR \u6682\u672A\u5305\u542B\u5BF9\u8C61\u6761\u76EE" }) : allObjects.map((obj, idx) => {
                          const canView = VIEWABLE_TR_TYPES.has(obj.objectType);
                          return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
                            "div",
                            {
                              style: { display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, padding: "2px 0" },
                              children: [
                                obj.pgmid && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { fontSize: 10, color: "var(--abap-text-3)", fontFamily: "var(--abap-mono)" }, children: obj.pgmid }),
                                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: obj.objectType }),
                                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { style: { fontFamily: "var(--abap-mono)" }, children: obj.objectName }),
                                obj.info && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 11, color: "var(--abap-text-3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, children: [
                                  "\xB7 ",
                                  obj.info
                                ] }),
                                canView && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                                  "button",
                                  {
                                    type: "button",
                                    className: "abap-diff-btn sm",
                                    style: { marginLeft: "auto" },
                                    onClick: () => {
                                      setTablePreviewOn(false);
                                      void loadObjectSource({
                                        serverName: selectedServer,
                                        objectType: obj.objectType,
                                        objectName: obj.objectName
                                      });
                                    },
                                    children: "\u67E5\u770B\u6E90\u7801"
                                  }
                                )
                              ]
                            },
                            `${idx}:${obj.taskNo}:${obj.objectType}:${obj.objectName}`
                          );
                        })
                      ] })
                    ] })
                  ] })
                ]
              },
              tr.trkorr
            );
          }) })
        ] }),
        subView === "dumps" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-subbar", style: { gap: 6 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
              "input",
              {
                type: "text",
                className: "abap-diff-search",
                style: { maxWidth: 150, paddingLeft: 9 },
                placeholder: "\u7528\u6237\u540D",
                value: dumpUserFilter,
                onChange: (e) => setDumpUserFilter(e.target.value)
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
              "input",
              {
                type: "text",
                className: "abap-diff-search",
                style: { maxWidth: 180, paddingLeft: 9 },
                placeholder: "\u7A0B\u5E8F / \u7C7B\u540D",
                value: dumpProgramFilter,
                onChange: (e) => setDumpProgramFilter(e.target.value)
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "abap-diff-btn sm primary", disabled: dumpsLoading, onClick: () => void loadDumps(), children: dumpsLoading ? "\u62C9\u53D6\u4E2D\u2026" : "\u5237\u65B0" })
          ] }),
          dumpsError && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-error", style: { margin: "8px 14px" }, children: dumpsError }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { flex: 1, minHeight: 0, display: "grid", gridTemplateColumns: "300px 1fr" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { borderRight: "1px solid var(--abap-border)", overflow: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 4 }, children: dumps.length === 0 && !dumpsLoading ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: "var(--abap-text-3)", padding: 12 }, children: "\u6682\u65E0 ST22 Dump" }) : dumps.map((d) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
              "button",
              {
                type: "button",
                className: `abap-diff-file-row explorer-item ${selectedDumpId === d.dumpId ? "selected" : ""}`,
                onClick: () => setSelectedDumpId(d.dumpId),
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-diff-file-main", children: [
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", style: { color: "var(--abap-err)" }, children: d.exceptionType || "DUMP" }),
                    /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-file-name", children: d.program || d.dumpId })
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 10.5, color: "var(--abap-text-3)", paddingLeft: 2 }, children: [d.user, d.date, d.time].filter(Boolean).join(" \xB7 ") || d.summary })
                ]
              },
              d.dumpId
            )) }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { overflow: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 10 }, children: dumpDetailLoading ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { fontSize: 12, color: "var(--abap-text-3)" }, children: "\u52A0\u8F7D\u4E2D\u2026" }) : dumpDetailError ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-error", children: dumpDetailError }) : dumpDetail ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(import_jsx_runtime6.Fragment, { children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { style: { fontSize: 12.5, fontFamily: "var(--abap-mono)" }, children: dumpDetail.dumpId }),
                /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm primary",
                    onClick: () => onCopyPrompt?.(
                      `\u8BF7\u5E2E\u6211\u5206\u6790\u4EE5\u4E0B SAP ST22 Short Dump\uFF08\u7CFB\u7EDF ${selectedServer}\uFF0CID: ${dumpDetail.dumpId}\uFF09\u7684\u6839\u672C\u539F\u56E0\u5E76\u7ED9\u51FA\u4FEE\u590D\u65B9\u6848\uFF1A

\`\`\`
${dumpDetail.rawText.slice(0, 4500)}
\`\`\``,
                      "Dump \u6392\u67E5 Prompt"
                    ),
                    children: "\u590D\u5236\u6392\u67E5 Prompt"
                  }
                )
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("pre", { className: "abap-mcp-pre", style: { maxHeight: "none", flex: 1 }, children: dumpDetail.rawText })
            ] }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-empty", children: "\u9009\u62E9\u5DE6\u4FA7 Dump \u67E5\u770B\u8C03\u7528\u6808" }) })
          ] })
        ] }),
        subView === "inactive" && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", padding: 14, gap: 10, overflow: "auto" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("button", { type: "button", className: "abap-diff-btn sm primary", disabled: inactiveLoading, onClick: () => void loadInactive(), children: inactiveLoading ? "\u62C9\u53D6\u4E2D\u2026" : "\u5237\u65B0" }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { style: { fontSize: 12, color: "var(--abap-text-2)" }, children: [
                inactiveItems.length,
                " \u4E2A\u672A\u6FC0\u6D3B"
              ] })
            ] }),
            inactiveItems.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
              "button",
              {
                type: "button",
                className: "abap-diff-btn sm",
                onClick: () => onCopyPrompt?.(
                  `\u8BF7\u5E2E\u6211\u5728 SAP \u7CFB\u7EDF ${selectedServer} \u4E2D\u6309\u4F9D\u8D56\u987A\u5E8F\u6FC0\u6D3B\u4EE5\u4E0B\u672A\u6FC0\u6D3B\u5BF9\u8C61\uFF0C\u5E76\u786E\u8BA4\u6FC0\u6D3B\u540E\u65E0\u8BED\u6CD5\u9519\u8BEF\uFF1A

${inactiveItems.map((it) => `- ${it.objectType} ${it.objectName}`).join("\n")}`,
                  "\u6279\u91CF\u6FC0\u6D3B\u6307\u4EE4"
                ),
                children: "\u590D\u5236\u6FC0\u6D3B\u6307\u4EE4"
              }
            )
          ] }),
          inactiveError && /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-error", children: inactiveError }),
          inactiveItems.length === 0 && !inactiveLoading ? /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { className: "abap-diff-empty", children: "\u6682\u65E0\u672A\u6FC0\u6D3B\u5BF9\u8C61" }) : /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 5 }, children: inactiveItems.map((it) => /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { className: "abap-explorer-card", children: [
            /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { className: "abap-diff-type-chip", children: it.objectType }),
              /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("strong", { style: { fontSize: 12, fontFamily: "var(--abap-mono)" }, children: it.objectName })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
              "button",
              {
                type: "button",
                className: "abap-diff-btn sm",
                onClick: () => {
                  setTablePreviewOn(false);
                  void loadObjectSource({
                    serverName: it.serverName,
                    objectType: it.objectType,
                    objectName: it.objectName,
                    parent: it.parent,
                    objectUrl: it.objectUrl
                  });
                },
                children: "\u67E5\u770B\u6E90\u7801"
              }
            )
          ] }, `${it.objectType}:${it.objectName}`)) })
        ] })
      ] })
    ] }),
    tabContextMenu && /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
      "div",
      {
        className: "abap-tab-ctx-menu",
        style: { left: tabContextMenu.x, top: tabContextMenu.y },
        onMouseDown: (e) => e.stopPropagation(),
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "button",
            {
              type: "button",
              className: "abap-tab-ctx-item",
              onClick: () => {
                closeTabByKey(tabContextMenu.tabKey);
                setTabContextMenu(null);
              },
              children: "\u5173\u95ED\u5F53\u524D"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "button",
            {
              type: "button",
              className: "abap-tab-ctx-item",
              disabled: openTabs.length <= 1,
              onClick: () => {
                closeOtherTabs(tabContextMenu.tabKey);
                setTabContextMenu(null);
              },
              children: "\u5173\u95ED\u5176\u4ED6"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(
            "button",
            {
              type: "button",
              className: "abap-tab-ctx-item",
              onClick: () => {
                closeAllTabs();
                setTabContextMenu(null);
              },
              children: "\u5168\u90E8\u5173\u95ED"
            }
          )
        ]
      }
    )
  ] });
}

// src/client/styles.ts
var STYLE_ID = "dsh-abap-diff-styles";
var CSS = `
.abap-diff-root {
  --abap-bg: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1, #ffffff));
  --abap-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --abap-surface-subtle: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.045));
  --abap-surface-hover: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.08));
  --abap-popover-bg: var(--dsw-alias-bg-elevated, var(--dsw-alias-bg-layer-1, #ffffff));
  --abap-border: var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  --abap-border-strong: var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.26));
  --abap-text: var(--dsw-alias-label-primary, inherit);
  --abap-text-2: var(--dsw-alias-label-secondary, #6b7280);
  --abap-text-3: var(--dsw-alias-label-tertiary, #8b949e);
  --abap-accent: #2563eb;
  --abap-accent-soft: rgba(37, 99, 235, 0.1);
  --abap-ok: #16a34a;
  --abap-warn: #d97706;
  --abap-err: #dc2626;
  --abap-mono: "JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-height: 0;
  background: var(--abap-bg);
  color: var(--abap-text);
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 12.5px;
  -webkit-font-smoothing: antialiased;
  -webkit-app-region: no-drag;
}

.abap-diff-root *,
.abap-diff-root *::before,
.abap-diff-root *::after {
  box-sizing: border-box;
}

.abap-diff-root ::-webkit-scrollbar {
  width: 5px;
  height: 5px;
}
.abap-diff-root ::-webkit-scrollbar-track {
  background: transparent;
}
.abap-diff-root ::-webkit-scrollbar-thumb {
  background: rgba(128, 128, 128, 0.24);
  border-radius: 999px;
}
.abap-diff-root ::-webkit-scrollbar-thumb:hover {
  background: rgba(128, 128, 128, 0.42);
}

/* \u2500\u2500 Top Primary Header \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-topbar {
  position: relative;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
  flex-wrap: wrap;
}

.abap-diff-topbar-left,
.abap-diff-topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}

.abap-diff-brand {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-right: 4px;
}

.abap-diff-brand-icon {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--abap-text);
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
}

.abap-diff-brand-title {
  font-size: 13px;
  font-weight: 600;
  letter-spacing: -0.015em;
}

.abap-diff-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  color: var(--abap-text-2);
  background: transparent;
}

.abap-diff-status-badge.recording {
  color: var(--abap-ok);
  background: rgba(22, 163, 74, 0.08);
}

.abap-diff-status-badge.auto {
  color: var(--abap-text-2);
}

.abap-diff-status-badge.idle {
  color: var(--abap-text-3);
}

.abap-diff-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.abap-diff-dot.pulse {
  animation: abapDiffPulse 1.8s ease-in-out infinite;
}

@keyframes abapDiffPulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.35; }
}

/* \u2500\u2500 Sub Toolbar \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-subbar {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-wrap: wrap;
}

.abap-diff-subbar-left,
.abap-diff-subbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

/* \u2500\u2500 Buttons, Inputs, Segmented Controls \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 27px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text);
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
  white-space: nowrap;
}

.abap-diff-btn.sm {
  height: 25px;
  padding: 0 8px;
  font-size: 11.5px;
  border-radius: 6px;
}

.abap-diff-btn.ghost {
  border-color: transparent;
  background: transparent;
  color: var(--abap-text-2);
}

.abap-diff-btn.ghost:hover:not(:disabled) {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
  border-color: transparent;
}

.abap-diff-btn:hover:not(:disabled) {
  background: var(--abap-surface-hover);
  border-color: var(--abap-border-strong);
}

.abap-diff-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-diff-btn.primary {
  background: var(--dsw-alias-button-primary-fill, #18181b);
  border-color: transparent;
  color: var(--dsw-alias-label-primary-foreground, #ffffff);
}

.abap-diff-btn.primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, #27272a);
}

.abap-diff-btn.danger {
  background: transparent;
  border-color: rgba(220, 38, 38, 0.35);
  color: var(--abap-err);
}

.abap-diff-btn.danger:hover:not(:disabled) {
  background: rgba(220, 38, 38, 0.08);
  border-color: rgba(220, 38, 38, 0.55);
}

.abap-diff-btn.active {
  background: var(--abap-accent-soft);
  border-color: rgba(37, 99, 235, 0.35);
  color: var(--abap-accent);
}

.abap-diff-btn.accent {
  background: var(--abap-surface);
  border-color: var(--abap-border-strong);
  color: var(--abap-text);
  font-weight: 500;
}

.abap-diff-btn.accent:hover:not(:disabled) {
  background: var(--abap-surface-hover);
}

.abap-diff-btn.copied {
  color: var(--abap-ok);
  border-color: rgba(22, 163, 74, 0.35);
  background: rgba(22, 163, 74, 0.07);
}

.abap-diff-select {
  height: 27px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-size: 12px;
  max-width: 260px;
  outline: none;
  cursor: pointer;
}

.abap-diff-select:focus {
  border-color: var(--abap-accent);
}

.abap-diff-segmented {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 2px;
  gap: 1px;
  border-radius: 6px;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
}

.abap-diff-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  background: transparent;
  color: var(--abap-text-2);
  padding: 0 8px;
  height: 100%;
  font-size: 11.5px;
  border-radius: 4px;
  cursor: pointer;
  font-weight: 500;
  transition: background 0.12s ease, color 0.12s ease;
  white-space: nowrap;
}

.abap-diff-seg-btn:hover:not(.active) {
  color: var(--abap-text);
}

.abap-diff-seg-btn.active {
  background: var(--abap-surface);
  color: var(--abap-text);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  font-weight: 600;
}

.abap-diff-count-pill {
  padding: 0 5px;
  height: 15px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  display: inline-flex;
  align-items: center;
  background: rgba(128, 128, 128, 0.12);
  color: var(--abap-text-2);
}

.abap-diff-count-pill.warn {
  background: rgba(217, 119, 6, 0.14);
  color: var(--abap-warn);
}

/* \u2500\u2500 Settings Drawer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-settings-drawer {
  padding: 12px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 10px;
}

.abap-diff-settings-card {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-diff-settings-card-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-3);
  letter-spacing: 0.02em;
}

.abap-diff-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  cursor: pointer;
  user-select: none;
}

.abap-diff-switch {
  position: relative;
  width: 30px;
  height: 17px;
  flex-shrink: 0;
}

.abap-diff-switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.abap-diff-switch-track {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.3);
  transition: background 0.14s ease;
}

.abap-diff-switch-track::after {
  content: '';
  position: absolute;
  left: 2px;
  top: 2px;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  transition: transform 0.14s ease;
}

.abap-diff-switch input:checked + .abap-diff-switch-track {
  background: var(--abap-accent);
}

.abap-diff-switch input:checked + .abap-diff-switch-track::after {
  transform: translateX(13px);
}

.abap-diff-settings-number {
  width: 64px;
  height: 24px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  font-size: 12px;
}

.abap-diff-settings-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--abap-ok);
  display: inline-block;
}

/* \u2500\u2500 Main Split Workspace \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.abap-diff-sidebar {
  position: relative;
  z-index: 20;
  width: 292px;
  min-width: 232px;
  max-width: 360px;
  border-right: 1px solid var(--abap-border);
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--abap-surface);
}

.abap-diff-sidebar-top {
  padding: 8px 10px;
  border-bottom: 1px solid var(--abap-border);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-diff-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.abap-diff-search-icon {
  position: absolute;
  left: 8px;
  color: var(--abap-text-3);
  pointer-events: none;
  display: inline-flex;
}

.abap-diff-search {
  width: 100%;
  height: 28px;
  padding: 0 24px 0 26px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  font-size: 12px;
  outline: none;
  transition: border-color 0.12s ease, background 0.12s ease;
}

.abap-diff-search:focus {
  border-color: var(--abap-border-strong);
  background: var(--abap-surface);
}

.abap-diff-search-clear {
  position: absolute;
  right: 5px;
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
}

.abap-diff-search-clear:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

/* Minimal Filter Chips (replaces chunky alert banners) */
.abap-diff-filter-chips {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}

.abap-diff-filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: 5px;
  border: 1px solid var(--abap-border);
  background: transparent;
  color: var(--abap-text-2);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
  font-variant-numeric: tabular-nums;
}

.abap-diff-filter-chip:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-diff-filter-chip.active {
  background: var(--abap-surface-hover);
  border-color: var(--abap-border-strong);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-diff-filter-chip.warn.active {
  background: rgba(217, 119, 6, 0.1);
  border-color: rgba(217, 119, 6, 0.35);
  color: var(--abap-warn);
}

.abap-diff-filter-chip.err.active {
  background: rgba(220, 38, 38, 0.09);
  border-color: rgba(220, 38, 38, 0.35);
  color: var(--abap-err);
}

.abap-diff-tree {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
}

.abap-diff-group-card {
  margin-bottom: 10px;
}

.abap-diff-group-header {
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-text-3);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.abap-diff-group-prompt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-diff-turn-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  height: 16px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
  color: var(--abap-text-2);
  margin-right: 6px;
  font-family: var(--abap-mono);
}

.abap-diff-file-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--abap-text);
  padding: 6px 8px;
  margin-bottom: 1px;
  cursor: pointer;
  font-size: 12px;
  transition: background 0.1s ease;
}

.abap-diff-file-row:hover {
  background: var(--abap-surface-hover);
}

.abap-diff-file-row.selected,
.abap-diff-file-row.active {
  background: var(--abap-surface-hover);
  border-color: var(--abap-border);
}

.abap-diff-file-row.selected::before,
.abap-diff-file-row.active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 2.5px;
  border-radius: 0 2px 2px 0;
  background: var(--abap-accent);
}

.abap-diff-file-row.explorer-item {
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
}

.abap-diff-type-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 5px;
  height: 16px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  border: 1px solid var(--abap-border);
  font-family: var(--abap-mono);
  flex-shrink: 0;
}

.abap-diff-error {
  padding: 7px 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  border-left: 2.5px solid var(--abap-err);
  background: var(--abap-surface-subtle);
  color: var(--abap-err);
  font-size: 12px;
  line-height: 1.45;
}

.abap-diff-kind-tag {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-family: var(--abap-mono);
}

.abap-diff-kind-A { background: rgba(22, 163, 74, 0.12); color: var(--abap-ok); }
.abap-diff-kind-M { background: rgba(217, 119, 6, 0.12); color: var(--abap-warn); }
.abap-diff-kind-D { background: rgba(220, 38, 38, 0.12); color: var(--abap-err); }

.abap-diff-file-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.abap-diff-file-row.explorer-item .abap-diff-file-main {
  flex-direction: row;
  align-items: center;
  gap: 6px;
}

.abap-diff-file-name {
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--abap-mono);
  font-size: 11.5px;
}

.abap-diff-file-sub {
  font-size: 10.5px;
  color: var(--abap-text-3);
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  flex-wrap: wrap;
}

.abap-diff-file-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 3px;
  flex-shrink: 0;
}

.abap-diff-stats {
  display: inline-flex;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  font-family: var(--abap-mono);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.abap-diff-stat-add { color: var(--abap-ok); }
.abap-diff-stat-del { color: var(--abap-err); }

.abap-diff-blocks {
  display: inline-flex;
  gap: 1.5px;
}
.abap-diff-block-unit {
  width: 5px;
  height: 5px;
  border-radius: 1px;
  background: rgba(128, 128, 128, 0.22);
}
.abap-diff-block-unit.add { background: var(--abap-ok); }
.abap-diff-block-unit.del { background: var(--abap-err); }

/* \u2500\u2500 Diff Viewer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-viewer {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--dsw-alias-markdown-code-block, var(--abap-bg));
}

.abap-diff-viewer-header {
  position: relative;
  z-index: 25;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
}

.abap-diff-viewer-title {
  font-size: 12.5px;
  font-weight: 600;
  font-family: var(--abap-mono);
}

.abap-diff-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
}

.abap-diff-meta-pill.active-ok {
  color: var(--abap-ok);
  border-color: rgba(22, 163, 74, 0.25);
  background: rgba(22, 163, 74, 0.07);
}

.abap-diff-meta-pill.active-warn {
  color: var(--abap-warn);
  border-color: rgba(217, 119, 6, 0.28);
  background: rgba(217, 119, 6, 0.08);
}

.abap-diff-meta-pill.external {
  color: #9333ea;
  border-color: rgba(147, 51, 234, 0.25);
  background: rgba(147, 51, 234, 0.07);
}

.abap-diff-meta-pill.drift {
  color: #ea580c;
  border-color: rgba(234, 88, 12, 0.28);
  background: rgba(234, 88, 12, 0.08);
}

.abap-diff-drift-tag {
  display: inline-flex;
  align-items: center;
  padding: 0 4px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 600;
  color: #ea580c;
  background: rgba(234, 88, 12, 0.1);
}

.abap-diff-file-quality-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 3px;
}

.abap-quality-mini {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 0 4px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 500;
  border: 1px solid transparent;
}

.abap-quality-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
}

.abap-quality-pill:disabled {
  cursor: default;
}

.abap-quality-mini.status-pass,
.abap-quality-pill.status-pass {
  color: var(--abap-ok);
  background: rgba(22, 163, 74, 0.08);
  border-color: rgba(22, 163, 74, 0.22);
}

.abap-quality-mini.status-warn,
.abap-quality-pill.status-warn {
  color: var(--abap-warn);
  background: rgba(217, 119, 6, 0.09);
  border-color: rgba(217, 119, 6, 0.24);
}

.abap-quality-mini.status-fail,
.abap-quality-mini.status-error,
.abap-quality-pill.status-fail,
.abap-quality-pill.status-error {
  color: var(--abap-err);
  background: rgba(220, 38, 38, 0.09);
  border-color: rgba(220, 38, 38, 0.24);
}

.abap-quality-mini.stale,
.abap-quality-pill.stale {
  opacity: 0.62;
  border-style: dashed;
}

.abap-quality-stale-tag {
  font-size: 9.5px;
  opacity: 0.8;
}

.abap-diff-hunk-nav {
  display: inline-flex;
  align-items: center;
  border-radius: 6px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  overflow: hidden;
  height: 25px;
}

.abap-diff-hunk-btn {
  border: none;
  background: transparent;
  color: var(--abap-text);
  cursor: pointer;
  padding: 0 7px;
  height: 100%;
  font-size: 11px;
  font-weight: 500;
}

.abap-diff-hunk-btn:hover {
  background: var(--abap-surface-hover);
}

.abap-diff-hunk-counter {
  font-size: 11px;
  padding: 0 6px;
  color: var(--abap-text-2);
  border-left: 1px solid var(--abap-border);
  border-right: 1px solid var(--abap-border);
  font-family: var(--abap-mono);
  font-variant-numeric: tabular-nums;
}

.abap-diff-code-scroll {
  flex: 1;
  overflow: auto;
  min-height: 0;
  font-family: var(--abap-mono);
  font-size: 12px;
  line-height: 1.6;
}

.abap-diff-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.abap-diff-table.wrap-off {
  table-layout: auto;
  min-width: 100%;
}

.abap-diff-table.wrap-off .abap-diff-code-cell {
  white-space: pre;
  word-break: normal;
}

.abap-diff-colhead th {
  position: sticky;
  top: 0;
  z-index: 2;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 500;
  text-align: left;
  color: var(--abap-text-3);
  background: var(--abap-surface-subtle);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--abap-border);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.abap-diff-ln {
  width: 46px;
  min-width: 46px;
  padding: 0 8px;
  text-align: right;
  user-select: none;
  color: var(--abap-text-3);
  background: transparent;
  border-right: 1px solid var(--abap-border);
  vertical-align: top;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.abap-diff-sign {
  width: 20px;
  min-width: 20px;
  text-align: center;
  user-select: none;
  vertical-align: top;
}

.abap-diff-code-cell {
  padding: 0 12px;
  white-space: pre-wrap;
  word-break: break-word;
  vertical-align: top;
}

.abap-diff-split-divider {
  border-right: 1px solid var(--abap-border);
}

.abap-diff-line-add {
  background: rgba(22, 163, 74, 0.1);
}
.abap-diff-line-add.abap-diff-ln {
  background: rgba(22, 163, 74, 0.14);
  color: var(--abap-ok);
}
.abap-diff-line-add .abap-diff-sign { color: var(--abap-ok); font-weight: 700; }

.abap-diff-line-del {
  background: rgba(220, 38, 38, 0.1);
}
.abap-diff-line-del.abap-diff-ln {
  background: rgba(220, 38, 38, 0.14);
  color: var(--abap-err);
}
.abap-diff-line-del .abap-diff-sign { color: var(--abap-err); font-weight: 700; }

.abap-diff-line-empty {
  background: repeating-linear-gradient(
    -45deg,
    rgba(128, 128, 128, 0.03),
    rgba(128, 128, 128, 0.03) 4px,
    rgba(128, 128, 128, 0.065) 4px,
    rgba(128, 128, 128, 0.065) 8px
  );
}

.abap-diff-inline-add {
  background: rgba(22, 163, 74, 0.28);
  border-radius: 2px;
  padding: 1px 0;
}

.abap-diff-inline-del {
  background: rgba(220, 38, 38, 0.28);
  border-radius: 2px;
  padding: 1px 0;
}

.abap-diff-gap-row td {
  background: var(--abap-surface-subtle);
  color: var(--abap-text-3);
  padding: 4px 12px;
  font-size: 11px;
  text-align: center;
  border-top: 1px dashed var(--abap-border);
  border-bottom: 1px dashed var(--abap-border);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.abap-diff-gap-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 1px 8px;
  border-radius: 4px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  color: var(--abap-text-2);
  cursor: pointer;
  font-size: 11px;
  font-weight: 500;
  transition: background 0.12s ease, color 0.12s ease;
}

.abap-diff-gap-pill:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

/* Balanced ABAP / CDS / JSON syntax highlighting */
.abap-tok-keyword { color: #2563eb; font-weight: 500; }
.abap-tok-comment { color: #8b949e; font-style: italic; }
.abap-tok-string { color: #059669; }
.abap-tok-number { color: #d97706; }
.abap-tok-annotation { color: #9333ea; font-weight: 500; }

/* \u2500\u2500 Empty State \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 28px;
  text-align: center;
  color: var(--abap-text-2);
}

.abap-diff-empty-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
  color: var(--abap-text-2);
}

/* \u2500\u2500 Header Pill \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-header-pill-wrap {
  display: inline-flex;
  align-items: center;
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  overflow: hidden;
  height: 26px;
}

.abap-header-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 100%;
  padding: 0 9px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s ease;
  font-variant-numeric: tabular-nums;
}

.abap-header-pill-btn + .abap-header-pill-btn {
  border-left: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
}

.abap-header-pill-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
}

.abap-header-pill-btn.recording {
  background: rgba(22, 163, 74, 0.1);
  color: #16a34a;
}

.abap-header-pill-btn.auto {
  color: var(--dsw-alias-label-primary, inherit);
}

/* \u2500\u2500 Footer Bar \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-footer-bar {
  padding: 4px 14px;
  font-size: 11px;
  color: var(--abap-text-3);
  border-top: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.abap-diff-conv-badge {
  display: inline-block;
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 500;
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
  flex-shrink: 0;
}

/* Minimal Failed Calls Strip (no nested red-in-yellow boxes) */
.abap-diff-failed-box {
  margin: 10px 4px 4px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  border-left: 2.5px solid var(--abap-err);
  background: var(--abap-surface-subtle);
}

.abap-diff-failed-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  color: var(--abap-err);
  margin-bottom: 6px;
}

.abap-diff-failed-item {
  padding-top: 6px;
  margin-top: 6px;
  border-top: 1px solid var(--abap-border);
  font-size: 11px;
  line-height: 1.45;
}

.abap-diff-failed-item:first-of-type {
  padding-top: 0;
  margin-top: 0;
  border-top: none;
}

.abap-diff-failed-head {
  display: flex;
  align-items: center;
  gap: 5px;
  font-family: var(--abap-mono);
  font-size: 10.5px;
  color: var(--abap-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-diff-failed-msg {
  margin-top: 2px;
  font-size: 11px;
  color: var(--abap-text-2);
  word-break: break-word;
}

.abap-sap-hint-inline {
  margin-top: 4px;
  font-size: 11px;
  line-height: 1.4;
  color: var(--abap-text-3);
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.abap-sap-hint-inline strong {
  color: var(--abap-warn);
  font-weight: 600;
  flex-shrink: 0;
}

/* \u2500\u2500 MCP Behavior Monitor \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-mcp-root {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--abap-bg);
}

.abap-mcp-header {
  padding: 8px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-mcp-metrics-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--abap-text-2);
}

.abap-mcp-metrics-left {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  font-variant-numeric: tabular-nums;
}

.abap-mcp-metric-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.abap-mcp-metric-item strong {
  font-family: var(--abap-mono);
  font-weight: 600;
  color: var(--abap-text);
}

.abap-mcp-filters-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.abap-mcp-list {
  flex: 1;
  overflow-y: auto;
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-mcp-item {
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  background: var(--abap-surface);
  overflow: hidden;
  transition: border-color 0.12s ease;
}

.abap-mcp-item:hover {
  border-color: var(--abap-border-strong);
}

.abap-mcp-item.status-error {
  border-left: 2.5px solid var(--abap-err);
}

.abap-mcp-item.status-running {
  border-left: 2.5px solid var(--abap-accent);
}

.abap-mcp-item-main {
  padding: 8px 12px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.abap-mcp-item-main:hover {
  background: var(--abap-surface-subtle);
}

.abap-mcp-item-top {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.abap-mcp-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 500;
}

.abap-mcp-status-pill.running { color: var(--abap-accent); }
.abap-mcp-status-pill.success { color: var(--abap-ok); }
.abap-mcp-status-pill.error { color: var(--abap-err); }

.abap-mcp-cat-pill {
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 500;
  background: var(--abap-surface-subtle);
  border: 1px solid var(--abap-border);
  color: var(--abap-text-2);
}

.abap-mcp-cat-pill.cat-write,
.abap-mcp-cat-pill.cat-create {
  color: var(--abap-warn);
  border-color: rgba(217, 119, 6, 0.25);
  background: rgba(217, 119, 6, 0.07);
}

.abap-mcp-cat-pill.cat-delete {
  color: var(--abap-err);
  border-color: rgba(220, 38, 38, 0.25);
  background: rgba(220, 38, 38, 0.07);
}

.abap-mcp-cat-pill.cat-activate {
  color: var(--abap-ok);
  border-color: rgba(22, 163, 74, 0.25);
  background: rgba(22, 163, 74, 0.07);
}

.abap-mcp-purpose {
  font-size: 12.5px;
  font-weight: 500;
}

.abap-mcp-right-meta {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}

.abap-mcp-item-sub {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--abap-text-3);
}

.abap-mcp-tool-badge {
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-text-2);
}

.abap-mcp-prompt-ref {
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-mcp-item-detail {
  padding: 10px 12px;
  border-top: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 10px;
}

.abap-mcp-detail-title {
  font-size: 11px;
  font-weight: 500;
  color: var(--abap-text-3);
  margin-bottom: 4px;
}

.abap-mcp-pre {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  font-family: var(--abap-mono);
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 220px;
  overflow: auto;
}

.abap-mcp-pre.is-error {
  border-color: rgba(220, 38, 38, 0.3);
  color: var(--abap-err);
}

/* \u2500\u2500 Custom Select Dropdown (crisp 8px popover, zero blue-in-blue) \u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-cselect {
  position: relative;
  display: inline-flex;
  min-width: 0;
  z-index: 45;
}

.abap-cselect.open {
  z-index: 140;
}

.abap-cselect.full {
  width: 100%;
  display: flex;
}

.abap-cselect-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 27px;
  padding: 0 8px 0 9px;
  border-radius: 6px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  color: var(--abap-text);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  min-width: 0;
  transition: border-color 0.12s ease, background 0.12s ease;
}

.abap-cselect-trigger:hover {
  background: var(--abap-surface-hover);
}

.abap-cselect.open .abap-cselect-trigger {
  border-color: var(--abap-accent);
}

.abap-cselect-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-cselect-badge {
  font-size: 10.5px;
  font-weight: 500;
  font-family: var(--abap-mono);
  font-variant-numeric: tabular-nums;
  color: var(--abap-text-3);
  white-space: nowrap;
  flex-shrink: 0;
}

.abap-cselect-chevron {
  color: var(--abap-text-3);
  flex-shrink: 0;
  transition: transform 0.14s ease;
}

.abap-cselect-chevron.open {
  transform: rotate(180deg);
}

.abap-cselect-menu {
  position: absolute;
  top: calc(100% + 4px);
  z-index: 200;
  max-width: min(400px, 90vw);
  max-height: 280px;
  overflow-y: auto;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.06);
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.abap-cselect-menu.align-left {
  left: 0;
}

.abap-cselect-menu.align-right {
  right: 0;
}

.abap-cselect-empty {
  padding: 10px;
  font-size: 11.5px;
  text-align: center;
  color: var(--abap-text-3);
}

.abap-cselect-item {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--abap-text);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.1s ease;
  min-width: 0;
}

.abap-cselect-item.hovered,
.abap-cselect-item:hover {
  background: var(--abap-surface-hover);
}

.abap-cselect-item.selected {
  background: var(--abap-surface-subtle);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-cselect-item-check {
  width: 13px;
  height: 13px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--abap-accent);
}

.abap-cselect-item-body {
  flex: 1;
  min-width: 0;
}

.abap-cselect-item-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-cselect-item-desc {
  font-size: 10.5px;
  color: var(--abap-text-3);
  margin-top: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* \u2500\u2500 DiffViewer Find Bar & Chunk Bar \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-findbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  flex-wrap: wrap;
  font-size: 12px;
}

.abap-diff-find-hit {
  background: rgba(245, 158, 11, 0.32);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.abap-diff-find-hit.active {
  background: rgba(245, 158, 11, 0.72);
  outline: 1px solid var(--abap-warn);
}

.abap-diff-chunk-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px 14px;
  font-size: 11.5px;
  color: var(--abap-text-2);
  border-top: 1px dashed var(--abap-border);
  background: var(--abap-surface-subtle);
}

/* \u2500\u2500 MCP Hotspot & Waterfall View \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-mcp-hotspot-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--abap-text-2);
}

.abap-mcp-hotspot-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border-radius: 4px;
  border: 1px solid rgba(217, 119, 6, 0.3);
  background: rgba(217, 119, 6, 0.07);
  color: var(--abap-warn);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}

.abap-mcp-hotspot-chip:hover {
  background: rgba(217, 119, 6, 0.14);
}

.abap-mcp-waterfall-group {
  border: 1px solid var(--abap-border);
  border-radius: 7px;
  background: var(--abap-surface);
  overflow: hidden;
}

.abap-mcp-waterfall-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
}

.abap-mcp-waterfall-title {
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-mcp-waterfall-steps {
  padding: 8px 10px 8px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-left: 1.5px solid var(--abap-border);
  margin-left: 12px;
}

.abap-mcp-step-num {
  font-family: var(--abap-mono);
  font-size: 10.5px;
  font-weight: 600;
  color: var(--abap-text-3);
}

/* \u2500\u2500 Compact Diff Viewer Toolbar & Dropdown \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-toolbar-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.abap-diff-pill-group {
  display: inline-flex;
  align-items: center;
  height: 25px;
  border-radius: 6px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  overflow: visible;
}

.abap-diff-group-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 100%;
  padding: 0 8px;
  border: none;
  border-right: 1px solid var(--abap-border);
  background: transparent;
  color: var(--abap-text);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s ease, color 0.12s ease;
}

.abap-diff-group-btn:first-child {
  border-top-left-radius: 5px;
  border-bottom-left-radius: 5px;
}

.abap-diff-group-btn:last-child {
  border-right: none;
  border-top-right-radius: 5px;
  border-bottom-right-radius: 5px;
}

.abap-diff-group-btn:hover:not(:disabled) {
  background: var(--abap-surface-hover);
}

.abap-diff-group-btn.active {
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
  font-weight: 600;
}

.abap-diff-group-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-diff-group-btn.icon-only {
  padding: 0 6px;
}

.abap-diff-menu-wrap {
  position: relative;
  display: inline-flex;
  height: 100%;
  align-items: center;
}

.abap-diff-pill-group > .abap-diff-menu-wrap:last-child > .abap-diff-group-btn {
  border-right: none;
  border-top-right-radius: 5px;
  border-bottom-right-radius: 5px;
}

.abap-diff-menu-popover {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  min-width: 172px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-popover-bg);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.06);
  z-index: 200;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.abap-diff-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  height: 28px;
  padding: 0 8px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--abap-text);
  font-size: 12px;
  font-weight: 400;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.1s ease;
}

.abap-diff-menu-item:hover {
  background: var(--abap-surface-hover);
}

.abap-diff-menu-hint {
  font-size: 10.5px;
  color: var(--abap-text-3);
  font-family: var(--abap-mono);
}

@keyframes abap-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.abap-spin {
  animation: abap-spin 0.9s linear infinite;
}

/* \u2500\u2500 Minimal Code Outline Bar (no ugly scrollbar, zero redundant prefixes) \u2500 */
.abap-outline-bar {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  min-height: 31px;
  padding: 4px 12px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface);
  overflow: visible;
}

.abap-outline-head {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding-top: 1px;
  padding-right: 6px;
  border-right: 1px solid var(--abap-border);
}

.abap-outline-toggle,
.abap-outline-filter {
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  font-size: 11px;
  font-weight: 500;
  border-radius: 4px;
  padding: 2px 5px;
  cursor: pointer;
  transition: background 0.1s ease, color 0.1s ease;
}

.abap-outline-toggle:hover,
.abap-outline-filter:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-outline-filter.active {
  color: var(--abap-accent);
  background: var(--abap-accent-soft);
}

.abap-outline-chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 3px;
  max-height: 54px;
  overflow-y: auto;
  flex: 1;
  min-width: 0;
}

.abap-outline-chips.expanded {
  max-height: 150px;
}

.abap-outline-popover {
  position: absolute;
  top: calc(100% + 4px);
  left: 12px;
  width: min(460px, calc(100vw - 48px));
  max-height: 340px;
  display: flex;
  flex-direction: column;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
  z-index: 40;
  overflow: hidden;
}

.abap-outline-popover-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-outline-popover-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  padding: 5px 8px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 12px;
  cursor: pointer;
}

.abap-outline-popover-item:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-outline-popover-item.active {
  background: var(--abap-accent-soft);
  border-color: rgba(37, 99, 235, 0.35);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-outline-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 7px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 11.5px;
  font-family: var(--abap-mono);
  white-space: nowrap;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.1s ease, color 0.1s ease;
}

.abap-outline-chip:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-outline-chip.changed {
  color: var(--abap-text);
}

.abap-outline-chip.active {
  background: var(--abap-surface-hover);
  border-color: var(--abap-border-strong);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-outline-kind {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 9.5px;
  font-weight: 700;
  flex-shrink: 0;
  background: var(--abap-surface-subtle);
  color: var(--abap-text-3);
}

.abap-outline-kind.k-class { color: #6366f1; background: rgba(99, 102, 241, 0.1); }
.abap-outline-kind.k-interface { color: #8b5cf6; background: rgba(139, 92, 246, 0.1); }
.abap-outline-kind.k-method { color: #2563eb; background: rgba(37, 99, 235, 0.1); }
.abap-outline-kind.k-form,
.abap-outline-kind.k-function { color: #059669; background: rgba(5, 150, 105, 0.1); }
.abap-outline-kind.k-section { color: var(--abap-text-3); }
.abap-outline-kind.k-cds { color: #0284c7; background: rgba(2, 132, 199, 0.1); }
.abap-outline-kind.k-event,
.abap-outline-kind.k-module { color: #d97706; background: rgba(217, 119, 6, 0.1); }

.abap-outline-stat {
  display: inline-flex;
  gap: 2px;
  font-size: 10px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

@keyframes abap-line-flash {
  0% { background: rgba(37, 99, 235, 0.24); }
  100% { background: transparent; }
}

.abap-diff-line-flash > td {
  animation: abap-line-flash 1.2s ease-out;
}

/* \u2500\u2500 History Drawer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-history-drawer {
  padding: 10px 14px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  max-height: 230px;
  overflow-y: auto;
}

.abap-history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
  font-size: 12px;
}

.abap-history-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.abap-history-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: var(--abap-surface);
  font-size: 11.5px;
}

.abap-history-row.active {
  border-color: var(--abap-border-strong);
  background: var(--abap-surface-hover);
}

.abap-history-badge {
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  flex-shrink: 0;
}

.abap-history-badge.kind-baseline { background: rgba(148, 163, 184, 0.15); color: #64748b; }
.abap-history-badge.kind-external { background: rgba(147, 51, 234, 0.12); color: #9333ea; }
.abap-history-badge.kind-ai { background: rgba(37, 99, 235, 0.1); color: #2563eb; }
.abap-history-badge.kind-other { background: var(--abap-surface-subtle); color: var(--abap-text-2); }

.abap-history-hash {
  font-family: var(--abap-mono);
  font-size: 11px;
  color: var(--abap-text-2);
}

.abap-history-date {
  font-size: 11px;
  color: var(--abap-text-3);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.abap-history-msg {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-history-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

/* \u2500\u2500 TR Gate & Environment Badges \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-tr-gate-row {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-left: auto;
}

.abap-tr-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 500;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  color: var(--abap-text-2);
}

.abap-tr-pill.ok { color: var(--abap-ok); background: rgba(22, 163, 74, 0.08); border-color: rgba(22, 163, 74, 0.22); }
.abap-tr-pill.warn { color: var(--abap-warn); background: rgba(217, 119, 6, 0.09); border-color: rgba(217, 119, 6, 0.25); }
.abap-tr-pill.fail { color: var(--abap-err); background: rgba(220, 38, 38, 0.09); border-color: rgba(220, 38, 38, 0.25); }
.abap-tr-pill.muted { color: var(--abap-text-3); }

.abap-env-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  font-family: var(--abap-mono);
}

.abap-env-badge.dev { color: var(--abap-ok); background: rgba(22, 163, 74, 0.1); }
.abap-env-badge.qas { color: var(--abap-warn); background: rgba(217, 119, 6, 0.12); }
.abap-env-badge.prd { color: var(--abap-err); background: rgba(220, 38, 38, 0.12); }
.abap-env-badge.sandbox { color: var(--abap-accent); background: var(--abap-accent-soft); }
.abap-env-badge.custom { color: #7c3aed; background: rgba(124, 58, 237, 0.1); }

/* \u2500\u2500 SAP Explorer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-explorer-wrap {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.abap-explorer-subnav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
}

.abap-explorer-tab {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 9px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s ease, color 0.1s ease;
}

.abap-explorer-tab:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-explorer-tab.active {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-mcp-compact-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border-radius: 6px;
  border: 1px dashed var(--abap-border-strong);
  background: var(--abap-surface-subtle);
  font-size: 11.5px;
  color: var(--abap-text-2);
  cursor: pointer;
}

.abap-mcp-compact-card:hover {
  border-color: var(--abap-accent);
  color: var(--abap-text);
}

.abap-explorer-card {
  padding: 9px 12px;
  border-radius: 7px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.abap-explorer-card.active {
  border-color: var(--abap-accent);
}

/* \u2500\u2500 SE80 Object Navigator Enhancements \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-se80-search-box {
  padding: 8px;
  border-top: 1px solid var(--abap-border);
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-se80-row {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.abap-se80-expand {
  width: 18px;
  height: 18px;
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  border-radius: 4px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  flex-shrink: 0;
  padding: 0;
}

.abap-se80-expand:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-se80-children {
  margin-left: 14px;
  padding-left: 8px;
  border-left: 1px dashed var(--abap-border-strong);
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 2px;
  margin-bottom: 4px;
}

.abap-se80-child-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  padding: 4px 7px;
  border-radius: 5px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 11.5px;
  cursor: pointer;
  overflow: hidden;
}

.abap-se80-child-btn:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-se80-child-btn.selected {
  background: var(--abap-accent-soft);
  border-color: rgba(37, 99, 235, 0.35);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-se80-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-bottom: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  overflow-x: auto;
  flex-shrink: 0;
}

.abap-se80-tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--abap-text-2);
  font-size: 11.5px;
  cursor: pointer;
  white-space: nowrap;
  max-width: 210px;
}

.abap-se80-tab:hover {
  background: var(--abap-surface-hover);
  color: var(--abap-text);
}

.abap-se80-tab.active {
  background: var(--abap-surface);
  border-color: var(--abap-border-strong);
  color: var(--abap-text);
  font-weight: 600;
}

.abap-se80-tab-close {
  border: none;
  background: transparent;
  color: var(--abap-text-3);
  cursor: pointer;
  font-size: 12px;
  line-height: 1;
  padding: 0 2px;
  border-radius: 3px;
}

.abap-se80-tab-close:hover {
  background: rgba(220, 38, 38, 0.14);
  color: var(--abap-err);
}

.abap-se80-nav-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 999px;
  border: 1px solid rgba(37, 99, 235, 0.28);
  background: var(--abap-accent-soft);
  color: var(--abap-accent);
  font-size: 10.5px;
  font-family: var(--abap-mono);
  cursor: pointer;
  vertical-align: middle;
}

.abap-se80-nav-pill:hover {
  border-color: var(--abap-accent);
  filter: brightness(0.95);
}

.abap-se11-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.abap-se11-table th {
  position: sticky;
  top: 0;
  z-index: 1;
  text-align: left;
  padding: 7px 10px;
  background: var(--abap-surface-subtle);
  border-bottom: 1px solid var(--abap-border-strong);
  color: var(--abap-text-2);
  font-weight: 600;
  font-size: 11px;
}

.abap-se11-table td {
  padding: 6px 10px;
  border-bottom: 1px solid var(--abap-border);
  font-family: var(--abap-mono);
  font-size: 11.5px;
}

.abap-se11-table tr:hover td {
  background: var(--abap-surface-subtle);
}

.abap-se80-impact-drawer {
  border-top: 1px solid var(--abap-border-strong);
  background: var(--abap-surface-subtle);
  max-height: 220px;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}

.abap-tab-ctx-menu {
  position: fixed;
  z-index: 60;
  min-width: 144px;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid var(--abap-border-strong);
  background: var(--abap-surface);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.24);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-tab-ctx-item {
  width: 100%;
  text-align: left;
  padding: 6px 10px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--abap-text);
  font-size: 12px;
  cursor: pointer;
}

.abap-tab-ctx-item:hover:not(:disabled) {
  background: var(--abap-surface-hover);
}

.abap-tab-ctx-item:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-tr-detail-box {
  margin-top: 6px;
  padding: 8px 10px;
  border-radius: 6px;
  border: 1px solid var(--abap-border);
  background: var(--abap-surface-subtle);
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
`;
function ensureAbapDiffStyles() {
  if (typeof document === "undefined") return;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  if (style.textContent !== CSS) {
    style.textContent = CSS;
  }
}

// src/client/AbapDiffWorkbench.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
var ONLY_CHANGED_STORAGE_KEY = "abap-diff:only-changed-sessions";
function readInitialOnlyChanged() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(ONLY_CHANGED_STORAGE_KEY) !== "false";
    }
  } catch {
  }
  return true;
}
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
function triggerBrowserDownload(filename, content, contentType) {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const blob = new Blob([content], { type: contentType });
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(href), 1e3);
}
function ToggleSwitch({
  checked,
  disabled,
  label,
  onChange
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("label", { className: "abap-diff-switch-row", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: label }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-switch", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        "input",
        {
          type: "checkbox",
          disabled,
          checked,
          onChange: (e) => onChange(e.target.checked)
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-switch-track" })
    ] })
  ] });
}
function DiffRatioBlocks({ additions, deletions }) {
  const total = additions + deletions;
  if (total === 0) return null;
  const slots = 5;
  const addCount = total > 0 ? Math.max(additions > 0 ? 1 : 0, Math.round(additions / total * slots)) : 0;
  const delCount = Math.min(slots - addCount, deletions > 0 ? Math.max(1, slots - addCount) : 0);
  const blocks = [];
  for (let i = 0; i < slots; i++) {
    if (i < addCount) blocks.push("add");
    else if (i < addCount + delCount) blocks.push("del");
    else blocks.push("neutral");
  }
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-blocks", "aria-hidden": "true", children: blocks.map((kind, idx) => /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
    "span",
    {
      className: `abap-diff-block-unit ${kind === "add" ? "add" : kind === "del" ? "del" : ""}`
    },
    idx
  )) });
}
function AbapDiffWorkbench() {
  ensureAbapDiffStyles();
  const [snapshot, setSnapshot] = (0, import_react7.useState)(getTrackerSnapshot);
  const [activeTab, setActiveTab] = (0, import_react7.useState)("diff");
  const [sessions, setSessions] = (0, import_react7.useState)([]);
  const [onlyChangedSessions, setOnlyChangedSessions] = (0, import_react7.useState)(readInitialOnlyChanged);
  const [onlyInactive, setOnlyInactive] = (0, import_react7.useState)(false);
  const [onlyQualityIssue, setOnlyQualityIssue] = (0, import_react7.useState)(false);
  const [focusMcpEventId, setFocusMcpEventId] = (0, import_react7.useState)(null);
  const [explorerTarget, setExplorerTarget] = (0, import_react7.useState)(null);
  const [defaultTransport, setDefaultTransport] = (0, import_react7.useState)(readDefaultTransportPref);
  const [selectedSessionId, setSelectedSessionId] = (0, import_react7.useState)(null);
  const [sessionDetail, setSessionDetail] = (0, import_react7.useState)(null);
  const [selectedConversationId, setSelectedConversationId] = (0, import_react7.useState)("all");
  const [groupMode, setGroupMode] = (0, import_react7.useState)("turns");
  const [filterText, setFilterText] = (0, import_react7.useState)("");
  const [selection, setSelection] = (0, import_react7.useState)(null);
  const [diffDetail, setDiffDetail] = (0, import_react7.useState)(null);
  const [diffLoading, setDiffLoading] = (0, import_react7.useState)(false);
  const [diffError, setDiffError] = (0, import_react7.useState)(null);
  const [busyAction, setBusyAction] = (0, import_react7.useState)(false);
  const [reconciling, setReconciling] = (0, import_react7.useState)(false);
  const [reconcileNotice, setReconcileNotice] = (0, import_react7.useState)(null);
  const [qualityBusy, setQualityBusy] = (0, import_react7.useState)(false);
  const [qualityMenuOpen, setQualityMenuOpen] = (0, import_react7.useState)(false);
  const [promptMenuOpen, setPromptMenuOpen] = (0, import_react7.useState)(false);
  const [exportMenuOpen, setExportMenuOpen] = (0, import_react7.useState)(false);
  const [confirmDeleteSession, setConfirmDeleteSession] = (0, import_react7.useState)(false);
  const [copiedRepo, setCopiedRepo] = (0, import_react7.useState)(false);
  const [exportNotice, setExportNotice] = (0, import_react7.useState)(null);
  const qualityMenuRef = (0, import_react7.useRef)(null);
  const promptMenuRef = (0, import_react7.useRef)(null);
  const exportMenuRef = (0, import_react7.useRef)(null);
  const [showSettings, setShowSettings] = (0, import_react7.useState)(false);
  const [maxSessionsInput, setMaxSessionsInput] = (0, import_react7.useState)("50");
  const [maxMcpEventsInput, setMaxMcpEventsInput] = (0, import_react7.useState)("300");
  const [probingServers, setProbingServers] = (0, import_react7.useState)(false);
  const [storageStats, setStorageStats] = (0, import_react7.useState)(null);
  const [settingsBusy, setSettingsBusy] = (0, import_react7.useState)(false);
  const [settingsNotice, setSettingsNotice] = (0, import_react7.useState)(null);
  const pendingFocusRef = (0, import_react7.useRef)(null);
  const pendingJumpRef = (0, import_react7.useRef)(null);
  (0, import_react7.useEffect)(() => {
    if (!confirmDeleteSession) return;
    const t = setTimeout(() => setConfirmDeleteSession(false), 3e3);
    return () => clearTimeout(t);
  }, [confirmDeleteSession]);
  (0, import_react7.useEffect)(() => {
    setConfirmDeleteSession(false);
  }, [selectedSessionId]);
  (0, import_react7.useEffect)(() => {
    setSnapshot(getTrackerSnapshot());
    return subscribeTrackerState(() => {
      setSnapshot(getTrackerSnapshot());
    });
  }, []);
  const state = snapshot.state;
  const version = state?.version ?? 0;
  const diffVersion = state?.diffVersion ?? version;
  const mcpVersion = state?.mcpVersion ?? version;
  (0, import_react7.useEffect)(() => {
    if (state?.settings) {
      setMaxSessionsInput(String(state.settings.maxSessions));
      setMaxMcpEventsInput(String(state.settings.maxMcpEvents ?? 300));
    }
  }, [state?.settings?.maxSessions, state?.settings?.maxMcpEvents]);
  const loadStorageStats = (0, import_react7.useCallback)(async () => {
    try {
      const res = await abapDiffApi.getStorageStats();
      setStorageStats(res.stats);
    } catch {
    }
  }, []);
  (0, import_react7.useEffect)(() => {
    if (showSettings) {
      void loadStorageStats();
    }
  }, [showSettings, diffVersion, loadStorageStats]);
  (0, import_react7.useEffect)(() => {
    const initial = consumePendingConversationFocus();
    if (initial) {
      pendingFocusRef.current = initial;
    }
    return subscribeConversationFocus(() => {
      const next = consumePendingConversationFocus();
      if (next) {
        pendingFocusRef.current = next;
        if (sessionDetail?.conversations?.some((c) => c.dshSessionId === next)) {
          setSelectedConversationId(next);
          pendingFocusRef.current = null;
        }
      }
    });
  }, [sessionDetail]);
  const visibleSessions = (0, import_react7.useMemo)(
    () => filterVisibleSessions(sessions, onlyChangedSessions),
    [sessions, onlyChangedSessions]
  );
  const emptyClosedCount = (0, import_react7.useMemo)(() => countEmptyClosedSessions(sessions), [sessions]);
  const reloadSessions = (0, import_react7.useCallback)(async () => {
    try {
      const res = await abapDiffApi.listSessions();
      setSessions(res.sessions);
    } catch {
    }
  }, []);
  (0, import_react7.useEffect)(() => {
    setSelectedSessionId(
      (prev) => resolveSelectedSessionId(visibleSessions, prev, state?.activeSessionId)
    );
  }, [visibleSessions, state?.activeSessionId]);
  (0, import_react7.useEffect)(() => {
    void reloadSessions();
  }, [diffVersion, reloadSessions]);
  (0, import_react7.useEffect)(() => {
    if (!selectedSessionId) {
      setSessionDetail(null);
      return;
    }
    let cancelled = false;
    void abapDiffApi.getSession(selectedSessionId).then((res) => {
      if (!cancelled) setSessionDetail(res.session);
    }).catch(() => {
      if (!cancelled) setSessionDetail(null);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedSessionId, diffVersion]);
  (0, import_react7.useEffect)(() => {
    if (!sessionDetail) {
      setSelectedConversationId("all");
      return;
    }
    const convs = sessionDetail.conversations ?? [];
    const pending = pendingFocusRef.current;
    if (pending) {
      if (convs.some((c) => c.dshSessionId === pending)) {
        setSelectedConversationId(pending);
      } else {
        setSelectedConversationId("all");
      }
      pendingFocusRef.current = null;
      return;
    }
    if (selectedConversationId !== "all" && !convs.some((c) => c.dshSessionId === selectedConversationId)) {
      setSelectedConversationId("all");
    }
  }, [sessionDetail, selectedConversationId]);
  const conversations = sessionDetail?.conversations ?? [];
  const conversationLabelMap = (0, import_react7.useMemo)(() => {
    const map = /* @__PURE__ */ new Map();
    for (const c of conversations) {
      map.set(c.dshSessionId, c.title);
    }
    return map;
  }, [conversations]);
  const activeConversation = (0, import_react7.useMemo)(() => {
    if (selectedConversationId === "all") return null;
    return conversations.find((c) => c.dshSessionId === selectedConversationId) ?? null;
  }, [conversations, selectedConversationId]);
  const effectiveSessionFiles = (0, import_react7.useMemo)(() => {
    if (!sessionDetail) return [];
    if (selectedConversationId === "all") return sessionDetail.files;
    return activeConversation?.files ?? [];
  }, [sessionDetail, selectedConversationId, activeConversation]);
  const inactiveCount = (0, import_react7.useMemo)(
    () => effectiveSessionFiles.filter((f) => f.active === false).length,
    [effectiveSessionFiles]
  );
  const qualityIssueCount = (0, import_react7.useMemo)(
    () => effectiveSessionFiles.filter((f) => {
      const badges = [f.quality?.syntax, f.quality?.atc, f.quality?.unitTest];
      return badges.some((b) => b && (b.status === "fail" || b.status === "error" || b.status === "warn" || b.stale));
    }).length,
    [effectiveSessionFiles]
  );
  (0, import_react7.useEffect)(() => {
    if (inactiveCount === 0 && onlyInactive) {
      setOnlyInactive(false);
    }
  }, [inactiveCount, onlyInactive]);
  (0, import_react7.useEffect)(() => {
    if (qualityIssueCount === 0 && onlyQualityIssue) {
      setOnlyQualityIssue(false);
    }
  }, [qualityIssueCount, onlyQualityIssue]);
  (0, import_react7.useEffect)(() => {
    if (!sessionDetail) {
      setSelection(null);
      return;
    }
    const pendingJump = pendingJumpRef.current;
    if (pendingJump && (!pendingJump.trackingSessionId || pendingJump.trackingSessionId === sessionDetail.id)) {
      pendingJumpRef.current = null;
      const turnStr = pendingJump.turnIndex ? String(pendingJump.turnIndex) : "all";
      const hasExactTurnFile = turnStr !== "all" && sessionDetail.turns.some(
        (t) => String(t.turnIndex) === turnStr && t.files.some((f) => f.filePath === pendingJump.filePath)
      );
      if (hasExactTurnFile) {
        setGroupMode("turns");
        setSelection({ filePath: pendingJump.filePath, turn: turnStr });
        return;
      }
      if (sessionDetail.files.some((f) => f.filePath === pendingJump.filePath)) {
        setGroupMode("server");
        setSelection({ filePath: pendingJump.filePath, turn: "all" });
        return;
      }
    }
    if (groupMode !== "turns") {
      const exists = selection && selection.turn === "all" && effectiveSessionFiles.some((f) => f.filePath === selection.filePath);
      if (!exists) {
        const first = effectiveSessionFiles[0];
        setSelection(first ? { filePath: first.filePath, turn: "all" } : null);
      }
    } else {
      const turnsDesc = [...sessionDetail.turns].filter(
        (t) => selectedConversationId === "all" ? true : (t.dshSessionId || "__unscoped__") === selectedConversationId
      ).reverse();
      const exists = selection && selection.turn !== "all" && turnsDesc.some(
        (t) => String(t.turnIndex) === selection.turn && t.files.some((f) => f.filePath === selection.filePath)
      );
      if (!exists) {
        for (const t of turnsDesc) {
          if (t.files.length > 0) {
            setSelection({ filePath: t.files[0].filePath, turn: String(t.turnIndex) });
            return;
          }
        }
        const first = effectiveSessionFiles[0];
        setSelection(first ? { filePath: first.filePath, turn: "all" } : null);
      }
    }
  }, [sessionDetail, groupMode, selectedConversationId, effectiveSessionFiles]);
  (0, import_react7.useEffect)(() => {
    if (!selectedSessionId || !selection) {
      setDiffDetail(null);
      setDiffError(null);
      return;
    }
    let cancelled = false;
    setDiffLoading(true);
    setDiffError(null);
    const convParam = selection.turn === "all" && selectedConversationId !== "all" ? selectedConversationId : void 0;
    void abapDiffApi.getDiff(selectedSessionId, selection.filePath, selection.turn, convParam).then((res) => {
      if (!cancelled) {
        setDiffDetail(res.diff);
        setDiffLoading(false);
      }
    }).catch((err) => {
      if (!cancelled) {
        setDiffError(err instanceof Error ? err.message : String(err));
        setDiffLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedSessionId, selection?.filePath, selection?.turn, selectedConversationId, diffVersion]);
  const handleToggleTracking = async () => {
    setBusyAction(true);
    try {
      if (state?.recording) {
        const res = await abapDiffApi.stopSession();
        if (res.session && (!onlyChangedSessions || res.session.files.length > 0)) {
          setSelectedSessionId(res.session.id);
        } else {
          setSelectedSessionId(null);
        }
      } else {
        const res = await abapDiffApi.startSession();
        setSelectedSessionId(res.session.id);
      }
      await refreshTrackerState();
      await reloadSessions();
    } finally {
      setBusyAction(false);
    }
  };
  const handleToggleOnlyChanged = (checked) => {
    setOnlyChangedSessions(checked);
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(ONLY_CHANGED_STORAGE_KEY, checked ? "true" : "false");
      }
    } catch {
    }
  };
  const handlePurgeEmptySessions = async () => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      const res = await abapDiffApi.purgeEmptySessions();
      await refreshTrackerState();
      await reloadSessions();
      await loadStorageStats();
      setSettingsNotice(res.removed > 0 ? `\u5DF2\u6E05\u7406 ${res.removed} \u6761\u7A7A\u8BB0\u5F55` : "\u6CA1\u6709\u53EF\u6E05\u7406\u7684\u7A7A\u8BB0\u5F55");
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : "\u6E05\u7406\u5931\u8D25");
    } finally {
      setSettingsBusy(false);
    }
  };
  const handleRunRepoGc = async () => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      const res = await abapDiffApi.runRepoGc();
      setStorageStats(res.stats);
      setSettingsNotice(
        `\u5DF2\u538B\u7F29\u4ED3\u5E93\uFF1A${formatBytes(res.beforeBytes)} \u2192 ${formatBytes(res.afterBytes)}`
      );
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : "Git GC \u5931\u8D25");
    } finally {
      setSettingsBusy(false);
    }
  };
  const handleDeleteSession = async () => {
    if (!sessionDetail || sessionDetail.status === "recording") return;
    if (!confirmDeleteSession) {
      setConfirmDeleteSession(true);
      return;
    }
    setConfirmDeleteSession(false);
    setBusyAction(true);
    try {
      await abapDiffApi.deleteSession(sessionDetail.id);
      setSelectedSessionId(null);
      await refreshTrackerState();
      await reloadSessions();
    } finally {
      setBusyAction(false);
    }
  };
  const handleReconcile = async (filePath) => {
    if (!sessionDetail || reconciling) return;
    setReconciling(true);
    setReconcileNotice(null);
    try {
      const res = await abapDiffApi.reconcileSession(sessionDetail.id, {
        checkInactive: true,
        checkDrift: true,
        ...filePath ? { filePath } : {}
      });
      setSessionDetail(res.session);
      const s = res.summary;
      const parts = [];
      if (s.activatedUpdated > 0) parts.push(`${s.activatedUpdated} \u5DF2\u6FC0\u6D3B`);
      if (s.deactivatedUpdated > 0) parts.push(`${s.deactivatedUpdated} \u4ECD\u672A\u6FC0\u6D3B`);
      if (s.driftedCount > 0) parts.push(`${s.driftedCount} \u5904\u6709\u7EBF\u4E0A\u6539\u52A8`);
      else if (s.driftChecked > 0) parts.push(`${s.driftChecked} \u6E90\u7801\u4E00\u81F4`);
      if (s.errors.length > 0) parts.push(`${s.errors.length} \u9879\u8BFB\u53D6\u5931\u8D25`);
      setReconcileNotice(`\u7EBF\u4E0A\u6821\u9A8C\uFF1A${parts.join("\uFF0C") || "\u65E0\u53D8\u66F4"}`);
      setTimeout(() => setReconcileNotice(null), 4500);
      await refreshTrackerState();
      await reloadSessions();
    } catch (err) {
      setReconcileNotice(`\u6821\u9A8C\u5931\u8D25\uFF1A${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setReconciling(false);
    }
  };
  const handleExport = async (format) => {
    if (!sessionDetail) return;
    setExportMenuOpen(false);
    setBusyAction(true);
    setExportNotice(null);
    try {
      const convParam = selectedConversationId !== "all" ? selectedConversationId : void 0;
      const res = await abapDiffApi.exportSession(sessionDetail.id, format, "all", convParam);
      triggerBrowserDownload(res.filename, res.content, res.contentType);
      setExportNotice(`\u5DF2\u5BFC\u51FA ${res.filename}`);
      setTimeout(() => setExportNotice(null), 2e3);
    } catch (err) {
      setExportNotice(err instanceof Error ? err.message : "\u5BFC\u51FA\u5931\u8D25");
    } finally {
      setBusyAction(false);
    }
  };
  (0, import_react7.useEffect)(() => {
    if (!qualityMenuOpen && !promptMenuOpen && !exportMenuOpen) return;
    const onDown = (e) => {
      if (qualityMenuOpen && qualityMenuRef.current && !qualityMenuRef.current.contains(e.target)) {
        setQualityMenuOpen(false);
      }
      if (promptMenuOpen && promptMenuRef.current && !promptMenuRef.current.contains(e.target)) {
        setPromptMenuOpen(false);
      }
      if (exportMenuOpen && exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [qualityMenuOpen, promptMenuOpen, exportMenuOpen]);
  const handleQualityCheck = async (kinds, filePath) => {
    if (!sessionDetail || qualityBusy) return;
    setQualityBusy(true);
    setQualityMenuOpen(false);
    setReconcileNotice(null);
    try {
      const res = await abapDiffApi.runQualityCheck(sessionDetail.id, {
        kinds,
        ...filePath ? { filePath } : {}
      });
      setSessionDetail(res.session);
      const s = res.summary;
      setReconcileNotice(
        `\u8D28\u68C0\u5B8C\u6210\uFF1A${s.checkedCount} \u9879\uFF08\u901A\u8FC7 ${s.passedCount}\uFF0C\u544A\u8B66 ${s.warnCount}\uFF0C\u5931\u8D25 ${s.failCount}${s.skippedCount ? `\uFF0C\u8DF3\u8FC7 ${s.skippedCount}` : ""}\uFF09`
      );
      setTimeout(() => setReconcileNotice(null), 5e3);
      await refreshTrackerState();
      await reloadSessions();
    } catch (err) {
      setReconcileNotice(`\u8D28\u68C0\u5931\u8D25\uFF1A${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setQualityBusy(false);
    }
  };
  const copyPromptTemplate = (label, text) => {
    setPromptMenuOpen(false);
    void navigator.clipboard?.writeText(text).then(() => {
      setExportNotice(`\u2713 \u5DF2\u590D\u5236\uFF1A${label}`);
      setTimeout(() => setExportNotice(null), 2200);
    });
  };
  const handleToggleAutoStart = async (checked) => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.updateSettings({ autoStart: checked });
      await refreshTrackerState();
      setSettingsNotice("\u5DF2\u4FDD\u5B58");
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : "\u4FDD\u5B58\u5931\u8D25");
    } finally {
      setSettingsBusy(false);
    }
  };
  const handleToggleMonitorMcp = async (checked) => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.updateSettings({ monitorMcp: checked });
      await refreshTrackerState();
      setSettingsNotice("\u5DF2\u4FDD\u5B58");
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : "\u4FDD\u5B58\u5931\u8D25");
    } finally {
      setSettingsBusy(false);
    }
  };
  const handleSaveServerProfile = async (serverName, patch) => {
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      const current = state?.settings?.serverProfiles ?? {};
      const nextProfiles = {
        ...current,
        [serverName]: {
          ...current[serverName] ?? {},
          ...patch
        }
      };
      await abapDiffApi.updateSettings({ serverProfiles: nextProfiles });
      await refreshTrackerState();
      setSettingsNotice("\u5DF2\u66F4\u65B0\u7CFB\u7EDF\u7B56\u7565");
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : "\u4FDD\u5B58\u5931\u8D25");
    } finally {
      setSettingsBusy(false);
    }
  };
  const handleProbeServers = async () => {
    setProbingServers(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.probeServers();
      await refreshTrackerState();
      setSettingsNotice("\u5DF2\u5B8C\u6210 SAP \u7CFB\u7EDF\u63A2\u6D4B");
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : "\u63A2\u6D4B\u5931\u8D25");
    } finally {
      setProbingServers(false);
    }
  };
  const handleSaveLimits = async () => {
    const parsedSessions = Number.parseInt(maxSessionsInput, 10);
    const parsedMcp = Number.parseInt(maxMcpEventsInput, 10);
    if (!Number.isFinite(parsedSessions) || parsedSessions < 0 || parsedSessions > 500) {
      setSettingsNotice("\u6700\u5927\u4F1A\u8BDD\u6570\u8BF7\u8F93\u5165 0~500 \u4E4B\u95F4\u7684\u6574\u6570");
      return;
    }
    if (!Number.isFinite(parsedMcp) || parsedMcp < 10 || parsedMcp > 2e3) {
      setSettingsNotice("MCP \u65E5\u5FD7\u4E0A\u9650\u8BF7\u8F93\u5165 10~2000 \u4E4B\u95F4\u7684\u6574\u6570");
      return;
    }
    setSettingsBusy(true);
    setSettingsNotice(null);
    try {
      await abapDiffApi.updateSettings({
        maxSessions: parsedSessions,
        maxMcpEvents: parsedMcp
      });
      await refreshTrackerState();
      await reloadSessions();
      await loadStorageStats();
      setSettingsNotice("\u5DF2\u4FDD\u5B58");
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : "\u4FDD\u5B58\u5931\u8D25");
    } finally {
      setSettingsBusy(false);
    }
  };
  const matchesFilter = (0, import_react7.useCallback)(
    (f) => {
      if (onlyInactive && f.active !== false) return false;
      const badges = [f.quality?.syntax, f.quality?.atc, f.quality?.unitTest];
      if (onlyQualityIssue && !badges.some((b) => b && (b.status === "fail" || b.status === "error" || b.status === "warn" || b.stale))) {
        return false;
      }
      const q = filterText.trim().toLowerCase();
      if (!q) return true;
      if (q === "drift" && f.syncStatus?.drifted === true) return true;
      if (q === "fail" && badges.some((b) => b && (b.status === "fail" || b.status === "error"))) return true;
      if (q === "stale" && badges.some((b) => b?.stale)) return true;
      return f.objectName.toLowerCase().includes(q) || f.objectType.toLowerCase().includes(q) || f.serverName.toLowerCase().includes(q) || f.filePath.toLowerCase().includes(q) || (f.transport?.toLowerCase().includes(q) ?? false);
    },
    [filterText, onlyInactive, onlyQualityIssue]
  );
  const selectedRecord = (0, import_react7.useMemo)(() => {
    if (!sessionDetail || !selection) return null;
    if (selection.turn !== "all") {
      const turn = sessionDetail.turns.find((t) => String(t.turnIndex) === selection.turn);
      const found = turn?.files.find((f) => f.filePath === selection.filePath);
      if (found) return found;
    }
    return effectiveSessionFiles.find((f) => f.filePath === selection.filePath) ?? null;
  }, [sessionDetail, selection, effectiveSessionFiles]);
  const groupedSessionFiles = (0, import_react7.useMemo)(() => {
    if (!sessionDetail || groupMode === "turns") return [];
    const map = /* @__PURE__ */ new Map();
    for (const f of effectiveSessionFiles) {
      if (!matchesFilter(f)) continue;
      const key = groupMode === "server" ? f.serverName : groupMode === "transport" ? f.transport || "\u672A\u6307\u5B9A TR / \u672C\u5730\u5BF9\u8C61 ($TMP)" : f.objectType;
      const list = map.get(key) ?? [];
      list.push(f);
      map.set(key, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [sessionDetail, groupMode, effectiveSessionFiles, matchesFilter]);
  const turnGroups = (0, import_react7.useMemo)(() => {
    if (!sessionDetail) return [];
    return [...sessionDetail.turns].filter(
      (t) => selectedConversationId === "all" ? true : (t.dshSessionId || "__unscoped__") === selectedConversationId
    ).reverse().map((t) => ({
      ...t,
      files: t.files.filter(matchesFilter)
    })).filter((t) => t.files.length > 0);
  }, [sessionDetail, selectedConversationId, matchesFilter]);
  const visibleFailedCalls = (0, import_react7.useMemo)(() => {
    if (!sessionDetail) return [];
    if (selectedConversationId === "all") return sessionDetail.failedCalls;
    return sessionDetail.failedCalls.filter(
      (fc) => (fc.dshSessionId || "__unscoped__") === selectedConversationId
    );
  }, [sessionDetail, selectedConversationId]);
  const handleJumpToDiff = (trackingSessionId, filePath, turnIndex) => {
    setFilterText("");
    setOnlyInactive(false);
    setOnlyQualityIssue(false);
    setSelectedConversationId("all");
    pendingJumpRef.current = { trackingSessionId, filePath, turnIndex };
    if (trackingSessionId && trackingSessionId !== selectedSessionId) {
      setSelectedSessionId(trackingSessionId);
    } else if (sessionDetail && (!trackingSessionId || trackingSessionId === sessionDetail.id)) {
      pendingJumpRef.current = null;
      const turnStr = turnIndex ? String(turnIndex) : "all";
      setGroupMode(turnIndex ? "turns" : "server");
      setSelection({ filePath, turn: turnStr });
    }
    setActiveTab("diff");
  };
  const handleInspectMcpEvent = (mcpEventId) => {
    setFocusMcpEventId(mcpEventId);
    setActiveTab("mcp");
  };
  const handleConsumeFocusEvent = (0, import_react7.useCallback)(() => {
    setFocusMcpEventId(null);
  }, []);
  const handleOpenInExplorer = (0, import_react7.useCallback)(
    (ref, serverName) => {
      setExplorerTarget({ ...ref, ...serverName ? { serverName } : {} });
      setActiveTab("explorer");
    },
    []
  );
  const handleConsumeExplorerTarget = (0, import_react7.useCallback)(() => {
    setExplorerTarget(null);
  }, []);
  const handleSetDefaultTransport = (0, import_react7.useCallback)((tr) => {
    writeDefaultTransportPref(tr);
    const cleaned = tr.trim().toUpperCase();
    setDefaultTransport(cleaned);
    setExportNotice(cleaned ? `\u2713 \u5DF2\u8BBE\u4E3A\u9ED8\u8BA4 TR\uFF1A${cleaned}` : "\u2713 \u5DF2\u6E05\u9664\u9ED8\u8BA4 TR");
    setTimeout(() => setExportNotice(null), 2200);
  }, []);
  const totalAdds = effectiveSessionFiles.reduce((s, f) => s + f.additions, 0);
  const totalDels = effectiveSessionFiles.reduce((s, f) => s + f.deletions, 0);
  const visibleTurnsCount = selectedConversationId === "all" ? sessionDetail?.turns.length ?? 0 : activeConversation?.turnsCount ?? 0;
  const sessionOptions = (0, import_react7.useMemo)(
    () => visibleSessions.map((s) => ({
      value: s.id,
      label: s.title,
      badge: `${s.filesCount} \xB7 +${s.additions}/-${s.deletions}`,
      dotColor: s.status === "recording" ? "#16a34a" : void 0
    })),
    [visibleSessions]
  );
  const conversationOptions = (0, import_react7.useMemo)(
    () => [
      {
        value: "all",
        label: "\u5168\u90E8\u5BF9\u8BDD",
        badge: `${conversations.length}`
      },
      ...conversations.map((c) => ({
        value: c.dshSessionId,
        label: c.title,
        badge: `${c.filesCount} \xB7 +${c.additions}/-${c.deletions}`
      }))
    ],
    [conversations]
  );
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-root", children: [
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-topbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-topbar-left", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-brand", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-brand-icon", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("svg", { width: "15", height: "15", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("circle", { cx: "4", cy: "4", r: "1.75" }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("circle", { cx: "4", cy: "12", r: "1.75" }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("circle", { cx: "12", cy: "6", r: "1.75" }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M4 5.75v4.5M12 7.75c0 2.5-2.5 2.75-8 2.75" })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-brand-title", children: "ABAP Diff" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
            "span",
            {
              className: `abap-diff-status-badge ${state?.recording ? "recording" : state?.settings?.autoStart ? "auto" : "idle"}`,
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: `abap-diff-dot ${state?.recording ? "pulse" : ""}` }),
                state?.recording ? "\u8FFD\u8E2A\u4E2D" : state?.settings?.autoStart ? "\u81EA\u52A8" : "\u672A\u542F\u52A8"
              ]
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-segmented", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${activeTab === "diff" ? "active" : ""}`,
              onClick: () => setActiveTab("diff"),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "Diff" }),
                effectiveSessionFiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-count-pill", children: effectiveSessionFiles.length })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${activeTab === "explorer" ? "active" : ""}`,
              onClick: () => setActiveTab("explorer"),
              children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u901F\u67E5" })
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${activeTab === "mcp" ? "active" : ""}`,
              onClick: () => setActiveTab("mcp"),
              children: [
                (state?.runningMcpCount ?? 0) > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-dot pulse", style: { color: "#2563eb" } }),
                /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "MCP" }),
                /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-count-pill", children: state?.mcpEventsCount ?? 0 })
              ]
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-topbar-right", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "button",
          {
            type: "button",
            disabled: busyAction,
            className: `abap-diff-btn ${state?.recording ? "danger" : "primary"}`,
            onClick: () => void handleToggleTracking(),
            children: state?.recording ? "\u505C\u6B62\u8FFD\u8E2A" : "\u542F\u52A8\u8FFD\u8E2A"
          }
        ),
        activeTab === "diff" && visibleSessions.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          CustomSelect,
          {
            options: sessionOptions,
            value: selectedSessionId ?? "",
            onChange: (val) => setSelectedSessionId(val || null),
            align: "right",
            maxTriggerWidth: 260,
            menuMinWidth: 300,
            title: onlyChangedSessions && emptyClosedCount > 0 ? `\u5207\u6362\u8FFD\u8E2A\u4F1A\u8BDD\uFF08\u5DF2\u9690\u85CF ${emptyClosedCount} \u6761\u7A7A\u8BB0\u5F55\uFF09` : "\u5207\u6362\u8FFD\u8E2A\u4F1A\u8BDD"
          }
        ) : activeTab === "diff" && emptyClosedCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--abap-text-3)" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
            "\u5DF2\u9690\u85CF ",
            emptyClosedCount,
            " \u6761\u7A7A\u8BB0\u5F55"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-btn sm",
              onClick: () => handleToggleOnlyChanged(false),
              children: "\u663E\u793A\u5168\u90E8"
            }
          )
        ] }) : null,
        activeTab !== "diff" && exportNotice && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 11.5, color: "var(--abap-ok)", fontWeight: 500 }, children: exportNotice }),
        activeTab === "diff" && sessionDetail && sessionDetail.status === "closed" && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "button",
          {
            type: "button",
            disabled: busyAction,
            className: `abap-diff-btn ${confirmDeleteSession ? "danger" : "ghost"}`,
            onClick: () => void handleDeleteSession(),
            title: "\u5220\u9664\u6B64\u5386\u53F2\u8BB0\u5F55",
            children: confirmDeleteSession ? "\u786E\u8BA4\u5220\u9664?" : "\u5220\u9664"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
          "button",
          {
            type: "button",
            className: `abap-diff-btn ${showSettings ? "active" : "ghost"}`,
            onClick: () => {
              setSettingsNotice(null);
              setShowSettings((v) => !v);
            },
            title: "\u63D2\u4EF6\u8BBE\u7F6E",
            children: [
              (state?.settings?.autoStart || state?.settings?.monitorMcp) && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-settings-dot" }),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u8BBE\u7F6E" })
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "button",
          {
            type: "button",
            className: "abap-diff-btn ghost",
            onClick: () => {
              void refreshTrackerState();
              void reloadSessions();
            },
            title: "\u5237\u65B0\u4F1A\u8BDD\u4E0E\u72B6\u6001",
            children: "\u5237\u65B0"
          }
        )
      ] })
    ] }),
    activeTab === "diff" && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-subbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-subbar-left", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-segmented", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${groupMode === "turns" ? "active" : ""}`,
              onClick: () => setGroupMode("turns"),
              children: "\u8F6E\u6B21"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${groupMode === "server" ? "active" : ""}`,
              onClick: () => setGroupMode("server"),
              children: "\u7CFB\u7EDF"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${groupMode === "transport" ? "active" : ""}`,
              onClick: () => setGroupMode("transport"),
              children: "TR"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${groupMode === "type" ? "active" : ""}`,
              onClick: () => setGroupMode("type"),
              children: "\u7C7B\u578B"
            }
          )
        ] }),
        sessionDetail && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { fontSize: 11.5, color: "var(--abap-text-2)", fontVariantNumeric: "tabular-nums" }, children: [
          visibleTurnsCount,
          " \u8F6E \xB7 ",
          effectiveSessionFiles.length,
          " \u5BF9\u8C61 \xB7",
          " ",
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-stats", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-stat-add", children: [
              "+",
              totalAdds
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-stat-del", children: [
              "-",
              totalDels
            ] })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-subbar-right", children: [
        reconcileNotice && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "span",
          {
            style: {
              fontSize: 11.5,
              color: reconcileNotice.startsWith("\u6821\u9A8C\u5931\u8D25") || reconcileNotice.startsWith("\u8D28\u68C0\u5931\u8D25") ? "var(--abap-err)" : "var(--abap-accent)",
              fontWeight: 500
            },
            children: reconcileNotice
          }
        ),
        exportNotice && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 11.5, color: "var(--abap-ok)", fontWeight: 500 }, children: exportNotice }),
        sessionDetail && effectiveSessionFiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(import_jsx_runtime7.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
            "button",
            {
              type: "button",
              disabled: reconciling,
              className: "abap-diff-btn sm",
              onClick: () => void handleReconcile(),
              title: "\u62C9\u53D6 SAP \u7EBF\u4E0A\u6FC0\u6D3B\u72B6\u6001\u4E0E\u6700\u65B0\u6E90\u7801\uFF0C\u68C0\u67E5\u5DEE\u5F02",
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                  "svg",
                  {
                    width: "11.5",
                    height: "11.5",
                    viewBox: "0 0 16 16",
                    fill: "none",
                    stroke: "currentColor",
                    strokeWidth: "1.7",
                    className: reconciling ? "abap-spin" : void 0,
                    "aria-hidden": "true",
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.4-3.7", strokeLinecap: "round" }),
                      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M13.5 2.5v3h-3", strokeLinecap: "round", strokeLinejoin: "round" })
                    ]
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: reconciling ? "\u540C\u6B65\u4E2D\u2026" : "\u540C\u6B65\u7EBF\u4E0A" })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { ref: qualityMenuRef, className: "abap-diff-menu-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "button",
              {
                type: "button",
                disabled: qualityBusy,
                className: "abap-diff-btn sm",
                onClick: () => setQualityMenuOpen((v) => !v),
                title: "\u8FD0\u884C Syntax / ATC / ABAP Unit \u68C0\u67E5",
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: qualityBusy ? "\u8D28\u68C0\u4E2D\u2026" : "\u8D28\u68C0" }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("svg", { width: "10", height: "10", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M4 6l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" }) })
                ]
              }
            ),
            qualityMenuOpen && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-menu-popover", children: [
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => void handleQualityCheck(["syntax", "atc", "unitTest"]),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u5168\u91CF\u8D28\u68C0" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: "All" })
                  ]
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => void handleQualityCheck(["syntax"]),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u8BED\u6CD5\u68C0\u67E5" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: "Syntax" })
                  ]
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => void handleQualityCheck(["atc"]),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "ATC \u68C0\u67E5" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: "ATC" })
                  ]
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => void handleQualityCheck(["unitTest"]),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "ABAP Unit" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: "Unit" })
                  ]
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { ref: promptMenuRef, className: "abap-diff-menu-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "button",
              {
                type: "button",
                className: "abap-diff-btn sm",
                onClick: () => setPromptMenuOpen((v) => !v),
                title: "\u590D\u5236\u5E38\u7528\u6307\u4EE4\u6A21\u677F\u53D1\u7ED9 AI",
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u6307\u4EE4" }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("svg", { width: "10", height: "10", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M4 6l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" }) })
                ]
              }
            ),
            promptMenuOpen && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-menu-popover", style: { minWidth: 190 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => copyPromptTemplate(
                    "\u6279\u91CF\u6FC0\u6D3B\u6307\u4EE4",
                    buildBatchActivatePrompt(effectiveSessionFiles, defaultTransport)
                  ),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u6FC0\u6D3B\u672A\u6FC0\u6D3B\u5BF9\u8C61" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: "Activate" })
                  ]
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => copyPromptTemplate(
                    "\u4FEE\u590D\u8D28\u68C0\u95EE\u9898",
                    buildFixQualityPrompt(effectiveSessionFiles)
                  ),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u4FEE\u590D\u8D28\u68C0\u95EE\u9898" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: "Fix" })
                  ]
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => copyPromptTemplate(
                    "\u8865\u5199\u5355\u5143\u6D4B\u8BD5",
                    buildAddUnitTestsPrompt(effectiveSessionFiles)
                  ),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u8865\u5199\u5355\u5143\u6D4B\u8BD5" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: "Unit" })
                  ]
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => copyPromptTemplate(
                    "TS \u53D8\u66F4\u6E05\u5355",
                    buildTsChecklistPrompt(sessionDetail.title, effectiveSessionFiles, defaultTransport)
                  ),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u751F\u6210 TS \u6E05\u5355" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: "TS" })
                  ]
                }
              )
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { ref: exportMenuRef, className: "abap-diff-menu-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "button",
              {
                type: "button",
                disabled: busyAction,
                className: "abap-diff-btn sm",
                onClick: () => setExportMenuOpen((v) => !v),
                title: "\u5BFC\u51FA\u53D8\u66F4\u62A5\u544A\u6216 Patch",
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u5BFC\u51FA" }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("svg", { width: "10", height: "10", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M4 6l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" }) })
                ]
              }
            ),
            exportMenuOpen && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-menu-popover", children: [
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => void handleExport("markdown"),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u53D8\u66F4\u62A5\u544A" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: ".md" })
                  ]
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-menu-item",
                  onClick: () => void handleExport("patch"),
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "Unified Patch" }),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-menu-hint", children: ".patch" })
                  ]
                }
              )
            ] })
          ] })
        ] })
      ] })
    ] }),
    showSettings && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-settings-drawer", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-settings-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-settings-card-title", children: "\u8FFD\u8E2A\u4E0E\u76D1\u63A7\u7B56\u7565" }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          ToggleSwitch,
          {
            checked: Boolean(state?.settings?.autoStart),
            disabled: settingsBusy,
            label: "\u5199\u5165 ABAP \u65F6\u81EA\u52A8\u5F00\u542F\u8FFD\u8E2A",
            onChange: (v) => void handleToggleAutoStart(v)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          ToggleSwitch,
          {
            checked: state?.settings?.monitorMcp !== false,
            disabled: settingsBusy,
            label: "\u5B9E\u65F6\u76D1\u63A7 AI \u7684 MCP \u8C03\u7528\u884C\u4E3A\u4E0E\u76EE\u7684",
            onChange: (v) => void handleToggleMonitorMcp(v)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          ToggleSwitch,
          {
            checked: onlyChangedSessions,
            label: "\u9690\u85CF 0 \u4FEE\u6539\u7684\u5386\u53F2\u7A7A\u4F1A\u8BDD",
            onChange: handleToggleOnlyChanged
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-settings-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-settings-card-title", children: "\u5386\u53F2\u4FDD\u7559\u4E0E\u6E05\u7406" }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u6700\u5927\u4F1A\u8BDD\u6570 (0 = \u4E0D\u9650)" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "input",
            {
              type: "number",
              min: 0,
              max: 500,
              className: "abap-diff-settings-number",
              value: maxSessionsInput,
              onChange: (e) => setMaxSessionsInput(e.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "MCP \u65E5\u5FD7\u4E0A\u9650 (10~2000)" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "input",
            {
              type: "number",
              min: 10,
              max: 2e3,
              className: "abap-diff-settings-number",
              value: maxMcpEventsInput,
              onChange: (e) => setMaxMcpEventsInput(e.target.value)
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 2 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              disabled: settingsBusy,
              className: "abap-diff-btn sm primary",
              onClick: () => void handleSaveLimits(),
              children: "\u4FDD\u5B58\u4E0A\u9650"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
            "button",
            {
              type: "button",
              disabled: settingsBusy || emptyClosedCount === 0,
              className: "abap-diff-btn sm",
              onClick: () => void handlePurgeEmptySessions(),
              children: [
                "\u6E05\u7406\u7A7A\u8BB0\u5F55 (",
                emptyClosedCount,
                ")"
              ]
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-settings-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-settings-card-title", children: "\u672C\u5730\u5F71\u5B50 Git \u4ED3\u5E93" }),
        storageStats ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { fontSize: 12, lineHeight: 1.6, opacity: 0.88 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { children: [
            "\u5360\u7528\u7A7A\u95F4\uFF1A",
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: formatBytes(storageStats.repoBytes) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { children: [
            "\u63D0\u4EA4\u6B21\u6570\uFF1A",
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: storageStats.commitsCount }),
            " \xB7 \u8DDF\u8E2A\u6587\u4EF6\uFF1A",
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: storageStats.objectsCount })
          ] })
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 12, opacity: 0.65 }, children: "\u6B63\u5728\u7EDF\u8BA1\u4ED3\u5E93\u5927\u5C0F\u2026" }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, marginTop: "auto" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              disabled: settingsBusy,
              className: "abap-diff-btn sm",
              onClick: () => void handleRunRepoGc(),
              title: "\u6267\u884C git gc --prune=now \u6E05\u7406\u65E0\u7528\u5BF9\u8C61\u5E76\u538B\u7F29\u4ED3\u5E93",
              children: "\u538B\u7F29\u4ED3\u5E93 (Git GC)"
            }
          ),
          settingsNotice && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "span",
            {
              style: {
                fontSize: 11,
                fontWeight: 500,
                color: settingsNotice.startsWith("\u5DF2") ? "#22c55e" : "#ef4444"
              },
              children: settingsNotice
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-settings-card", style: { gridColumn: "1 / -1" }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-settings-card-title", style: { marginBottom: 0 }, children: "SAP \u7CFB\u7EDF\u6807\u8BC6\u4E0E\u53EA\u8BFB\u4FDD\u62A4" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            "button",
            {
              type: "button",
              disabled: probingServers || settingsBusy,
              className: "abap-diff-btn sm",
              onClick: () => void handleProbeServers(),
              title: "\u62C9\u53D6\u5404\u7CFB\u7EDF SID \u4E0E Client",
              children: probingServers ? "\u63A2\u6D4B\u4E2D\u2026" : "\u63A2\u6D4B SID"
            }
          )
        ] }),
        (() => {
          const allServers = [.../* @__PURE__ */ new Set([
            ...state?.serversDetected ?? [],
            ...Object.keys(state?.settings?.serverProfiles ?? {})
          ])].sort();
          if (allServers.length === 0) {
            return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 11.5, color: "var(--abap-text-3)" }, children: "\u672A\u68C0\u6D4B\u5230 SAP MCP Server\u3002" });
          }
          return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { display: "flex", flexDirection: "column", gap: 6 }, children: allServers.map((srv) => {
            const prof = state?.settings?.serverProfiles?.[srv] ?? {};
            const info = state?.serverInfos?.[srv];
            return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                  padding: "6px 10px",
                  borderRadius: 6,
                  border: "1px solid var(--abap-border)"
                },
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { style: { fontSize: 12, fontFamily: "var(--abap-mono)" }, children: srv }),
                    prof.envTag && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: `abap-env-badge ${prof.envTag}`, children: prof.envTag.toUpperCase() }),
                    info?.sid && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-tr-pill muted", children: [
                      info.sid,
                      info.client ? `/${info.client}` : "",
                      info.user ? ` \xB7 ${info.user}` : ""
                    ] })
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
                      "select",
                      {
                        className: "abap-diff-settings-number",
                        style: { width: 92 },
                        disabled: settingsBusy,
                        value: prof.envTag ?? "",
                        onChange: (e) => void handleSaveServerProfile(srv, {
                          envTag: e.target.value || void 0
                        }),
                        children: [
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: "", children: "\u672A\u5206\u7C7B" }),
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: "dev", children: "DEV" }),
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: "qas", children: "QAS" }),
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: "prd", children: "PRD" }),
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: "sandbox", children: "SANDBOX" }),
                          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("option", { value: "custom", children: "\u81EA\u5B9A\u4E49" })
                        ]
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                      "input",
                      {
                        type: "text",
                        className: "abap-diff-search",
                        style: { width: 118, height: 24, padding: "0 8px" },
                        disabled: settingsBusy,
                        placeholder: "\u5907\u6CE8\u540D",
                        defaultValue: prof.label ?? "",
                        onBlur: (e) => {
                          const nextLabel = e.target.value.trim();
                          if (nextLabel !== (prof.label ?? "")) {
                            void handleSaveServerProfile(srv, {
                              label: nextLabel || void 0
                            });
                          }
                        }
                      }
                    ),
                    /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                      ToggleSwitch,
                      {
                        checked: Boolean(prof.readOnlyLock),
                        disabled: settingsBusy,
                        label: "\u53EA\u8BFB\u9501",
                        onChange: (checked) => void handleSaveServerProfile(srv, { readOnlyLock: checked })
                      }
                    )
                  ] })
                ]
              },
              srv
            );
          }) });
        })()
      ] })
    ] }),
    activeTab === "mcp" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      McpMonitorPanel,
      {
        mcpVersion,
        maxMcpEvents: state?.settings?.maxMcpEvents ?? 300,
        monitorEnabled: state?.settings?.monitorMcp !== false,
        selectedConversationId,
        focusEventId: focusMcpEventId,
        onConsumeFocusEvent: handleConsumeFocusEvent,
        onJumpToDiff: handleJumpToDiff
      }
    ) : activeTab === "explorer" ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
      SapExplorerPanel,
      {
        servers: state?.serversDetected ?? [],
        serverProfiles: state?.settings?.serverProfiles,
        serverInfos: state?.serverInfos,
        touchedObjects: effectiveSessionFiles,
        initialTarget: explorerTarget,
        onConsumeInitialTarget: handleConsumeExplorerTarget,
        defaultTransport,
        onSetDefaultTransport: handleSetDefaultTransport,
        onCopyPrompt: (text, label) => copyPromptTemplate(label, text)
      }
    ) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-sidebar", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-sidebar-top", children: [
          conversations.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
            CustomSelect,
            {
              options: conversationOptions,
              value: selectedConversationId,
              onChange: setSelectedConversationId,
              fullWidth: true,
              menuMinWidth: 340,
              title: "\u6309 DSH \u5BF9\u8BDD\u7B5B\u9009 ABAP \u53D8\u66F4"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-search-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-search-icon", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
            ] }) }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
              "input",
              {
                type: "text",
                className: "abap-diff-search",
                placeholder: "\u641C\u7D22\u5BF9\u8C61\u540D / \u7CFB\u7EDF / TR...",
                value: filterText,
                onChange: (e) => setFilterText(e.target.value)
              }
            ),
            filterText && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
              "button",
              {
                type: "button",
                className: "abap-diff-search-clear",
                onClick: () => setFilterText(""),
                title: "\u6E05\u7A7A\u641C\u7D22",
                children: "\xD7"
              }
            )
          ] }),
          (inactiveCount > 0 || qualityIssueCount > 0) && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-filter-chips", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "button",
              {
                type: "button",
                className: `abap-diff-filter-chip ${!onlyInactive && !onlyQualityIssue ? "active" : ""}`,
                onClick: () => {
                  setOnlyInactive(false);
                  setOnlyQualityIssue(false);
                },
                children: [
                  "\u5168\u90E8 ",
                  effectiveSessionFiles.length
                ]
              }
            ),
            inactiveCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "button",
              {
                type: "button",
                className: `abap-diff-filter-chip warn ${onlyInactive ? "active" : ""}`,
                onClick: () => setOnlyInactive((v) => !v),
                title: "\u4EC5\u663E\u793A\u672A\u6FC0\u6D3B\u7684 ABAP \u5BF9\u8C61",
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-dot", style: { color: "var(--abap-warn)" } }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
                    "\u672A\u6FC0\u6D3B ",
                    inactiveCount
                  ] })
                ]
              }
            ),
            qualityIssueCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "button",
              {
                type: "button",
                className: `abap-diff-filter-chip err ${onlyQualityIssue ? "active" : ""}`,
                onClick: () => setOnlyQualityIssue((v) => !v),
                title: "\u4EC5\u663E\u793A\u5B58\u5728\u8BED\u6CD5/ATC/\u5355\u6D4B\u98CE\u9669\u6216\u5F85\u91CD\u68C0\u7684\u5BF9\u8C61",
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-dot", style: { color: "var(--abap-err)" } }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
                    "\u5F85\u5904\u7406 ",
                    qualityIssueCount
                  ] })
                ]
              }
            )
          ] })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-tree", children: [
          !sessionDetail ? /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-empty", style: { padding: 20 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u6682\u65E0\u8FFD\u8E2A\u4F1A\u8BDD" }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { fontSize: 12 }, children: "\u70B9\u51FB\u53F3\u4E0A\u89D2\u300C\u542F\u52A8\u8FFD\u8E2A\u300D\u540E\u8BA9 AI \u4FEE\u6539 ABAP \u4EE3\u7801\u5373\u53EF\u5728\u6B64\u67E5\u770B Diff\u3002" })
          ] }) : groupMode === "turns" ? turnGroups.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-empty", style: { padding: 20 }, children: sessionDetail.status === "recording" ? "\u8FFD\u8E2A\u5DF2\u5F00\u542F\uFF0C\u7B49\u5F85 AI \u6267\u884C ABAP \u5199\u64CD\u4F5C\u2026" : "\u5F53\u524D\u7B5B\u9009\u4E0B\u6CA1\u6709\u5339\u914D\u7684 ABAP \u4EE3\u7801\u4FEE\u6539\u3002" }) : turnGroups.map((turn) => {
            const convKey = turn.dshSessionId || "__unscoped__";
            const convTitle = conversationLabelMap.get(convKey);
            return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-group-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-group-header", title: turn.promptSummary, children: [
                /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-group-prompt", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-turn-badge", children: [
                    "T",
                    turn.turnIndex
                  ] }),
                  turn.promptSummary
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 5 }, children: [
                  selectedConversationId === "all" && conversations.length > 1 && convTitle && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-conv-badge", title: convTitle, children: convTitle }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: turn.files.length })
                ] })
              ] }),
              turn.files.map((f) => {
                const isSel = selection?.filePath === f.filePath && selection?.turn === String(turn.turnIndex);
                return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                  FileRow,
                  {
                    record: f,
                    selected: isSel,
                    onSelect: () => setSelection({ filePath: f.filePath, turn: String(turn.turnIndex) })
                  },
                  `${turn.turnIndex}:${f.filePath}`
                );
              })
            ] }, turn.turnIndex);
          }) : groupedSessionFiles.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-empty", style: { padding: 20 }, children: sessionDetail.status === "recording" ? "\u8FFD\u8E2A\u5DF2\u5F00\u542F\uFF0C\u7B49\u5F85 AI \u6267\u884C ABAP \u5199\u64CD\u4F5C\u2026" : "\u5F53\u524D\u7B5B\u9009\u4E0B\u6CA1\u6709\u5339\u914D\u7684 ABAP \u4EE3\u7801\u4FEE\u6539\u3002" }) : groupedSessionFiles.map(([grp, files]) => {
            const isTrMode = groupMode === "transport";
            const inactiveN = files.filter((f) => f.active === false).length;
            const driftN = files.filter((f) => f.syncStatus?.drifted === true).length;
            const riskN = files.filter((f) => {
              const q = f.quality;
              if (!q) return false;
              return [q.syntax, q.atc, q.unitTest].some(
                (b) => b && (b.status === "fail" || b.status === "error" || b.status === "warn")
              );
            }).length;
            const staleN = files.filter((f) => {
              const q = f.quality;
              if (!q) return false;
              return Boolean(q.syntax?.stale || q.atc?.stale || q.unitTest?.stale);
            }).length;
            const anyChecked = files.some((f) => f.quality && (f.quality.syntax || f.quality.atc || f.quality.unitTest));
            const isLocalOrUnassigned = isTrMode && (grp === "$TMP" || grp.includes("\u672A\u6307\u5B9A"));
            return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-group-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-group-header", style: { flexWrap: "wrap", gap: 6 }, children: [
                /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap" }, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: grp }),
                  groupMode === "server" && (() => {
                    const prof = state?.settings?.serverProfiles?.[grp];
                    const info = state?.serverInfos?.[grp];
                    return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(import_jsx_runtime7.Fragment, { children: [
                      prof?.envTag && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: `abap-env-badge ${prof.envTag}`, children: prof.envTag.toUpperCase() }),
                      info?.sid && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-tr-pill muted", children: [
                        info.sid,
                        info.client ? `/${info.client}` : ""
                      ] }),
                      prof?.readOnlyLock && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-env-badge prd", children: "\u53EA\u8BFB" })
                    ] });
                  })()
                ] }),
                isTrMode && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-tr-gate-row", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: `abap-tr-pill ${inactiveN === 0 ? "ok" : "warn"}`, children: inactiveN === 0 ? "\u5DF2\u6FC0\u6D3B" : `${inactiveN} \u672A\u6FC0\u6D3B` }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                    "span",
                    {
                      className: `abap-tr-pill ${riskN > 0 ? "fail" : staleN > 0 ? "warn" : anyChecked ? "ok" : "muted"}`,
                      children: riskN > 0 ? `${riskN} \u98CE\u9669` : staleN > 0 ? `${staleN} \u5F85\u91CD\u68C0` : anyChecked ? "\u8D28\u68C0\u901A\u8FC7" : "\u5F85\u68C0"
                    }
                  ),
                  driftN > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-tr-pill warn", children: [
                    driftN,
                    " \u7EBF\u4E0A\u53D8\u66F4"
                  ] }),
                  isLocalOrUnassigned && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-tr-pill warn", title: "\u672C\u5730\u6216\u672A\u6307\u5B9A TR\uFF0C\u4E0A\u7EBF\u524D\u9700\u6302\u5165\u4F20\u8F93\u8BF7\u6C42", children: "\u672C\u5730 $TMP" })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: files.length })
              ] }),
              files.map((f) => {
                const isSel = selection?.filePath === f.filePath && selection?.turn === "all";
                return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
                  FileRow,
                  {
                    record: f,
                    selected: isSel,
                    onSelect: () => setSelection({ filePath: f.filePath, turn: "all" })
                  },
                  f.filePath
                );
              })
            ] }, grp);
          }),
          visibleFailedCalls.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-failed-box", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-failed-title", children: [
              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\u5199\u5165\u5931\u8D25" }),
              /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: visibleFailedCalls.length })
            ] }),
            visibleFailedCalls.slice(-5).map((fc, idx) => {
              const hint = explainSapError(fc.error);
              const shortKey = fc.objectKey.split("/").slice(-1)[0] || fc.objectKey;
              return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-failed-item", title: `${fc.toolName} ${fc.objectKey}
${fc.error}`, children: [
                /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-failed-head", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: shortKey }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { color: "var(--abap-text-3)" }, children: [
                    "\xB7 ",
                    fc.toolName
                  ] })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-failed-msg", children: fc.error }),
                hint && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-sap-hint-inline", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("strong", { children: hint.title }),
                  /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: hint.advice })
                ] })
              ] }, idx);
            })
          ] })
        ] })
      ] }),
      selectedRecord ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
        DiffViewer,
        {
          sessionId: selectedSessionId,
          record: selectedRecord,
          diff: diffDetail,
          loading: diffLoading,
          error: diffError,
          onReconcileFile: (fp) => handleReconcile(fp),
          onQualityCheckFile: (fp) => handleQualityCheck(["syntax", "atc", "unitTest"], fp),
          onInspectMcpEvent: handleInspectMcpEvent,
          onOpenInExplorer: (ref) => handleOpenInExplorer(ref, selectedRecord.serverName)
        }
      ) : /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-empty", children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-empty-icon", children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("svg", { width: "24", height: "24", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("circle", { cx: "4", cy: "4", r: "1.75" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("circle", { cx: "4", cy: "12", r: "1.75" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("circle", { cx: "12", cy: "6", r: "1.75" }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("path", { d: "M4 5.75v4.5M12 7.75c0 2.5-2.5 2.75-8 2.75" })
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { fontSize: 13.5, fontWeight: 600, color: "var(--abap-text)" }, children: state?.recording ? "\u8FFD\u8E2A\u8FD0\u884C\u4E2D" : state?.settings?.autoStart ? "\u81EA\u52A8\u8FFD\u8E2A\u5DF2\u5C31\u7EEA" : "\u672A\u542F\u52A8\u8FFD\u8E2A" }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { maxWidth: 380, lineHeight: 1.6, fontSize: 12 }, children: state?.recording ? "\u7B49\u5F85 AI \u4FEE\u6539\u6216\u6FC0\u6D3B ABAP \u5BF9\u8C61\uFF0C\u53D8\u66F4\u5C06\u81EA\u52A8\u751F\u6210 Diff\u3002" : state?.settings?.autoStart ? "\u68C0\u6D4B\u5230 ABAP MCP \u5199\u64CD\u4F5C\u65F6\u5C06\u81EA\u52A8\u5F00\u59CB\u8BB0\u5F55\u3002" : "\u70B9\u51FB\u53F3\u4E0A\u89D2\u300C\u542F\u52A8\u8FFD\u8E2A\u300D\u5F00\u59CB\u8BB0\u5F55\u4EE3\u7801\u53D8\u66F4\u3002" }),
        !state?.recording && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "button",
          {
            type: "button",
            className: "abap-diff-btn primary",
            onClick: () => void handleToggleTracking(),
            children: "\u542F\u52A8\u8FFD\u8E2A"
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-footer-bar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { style: { display: "flex", alignItems: "center", gap: 10, overflow: "hidden" }, children: /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { style: { whiteSpace: "nowrap" }, children: [
        "MCP:",
        " ",
        state?.serversDetected?.length ? state.serversDetected.join(", ") : "\u672A\u8FDE\u63A5"
      ] }) }),
      state?.repoPath && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 6, minWidth: 0 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "span",
          {
            style: {
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              maxWidth: 320,
              fontFamily: "var(--abap-mono)",
              fontSize: 10.5
            },
            title: state.repoPath,
            children: state.repoPath
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
          "button",
          {
            type: "button",
            className: "abap-diff-btn sm ghost",
            style: { height: 20, padding: "0 6px", fontSize: 10.5 },
            onClick: () => {
              void navigator.clipboard?.writeText(state.repoPath).then(() => {
                setCopiedRepo(true);
                setTimeout(() => setCopiedRepo(false), 1500);
              });
            },
            children: copiedRepo ? "\u5DF2\u590D\u5236" : "\u590D\u5236"
          }
        )
      ] })
    ] })
  ] });
}
function FileRow({
  record,
  selected,
  onSelect
}) {
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
    "button",
    {
      type: "button",
      className: `abap-diff-file-row ${selected ? "selected" : ""}`,
      onClick: onSelect,
      title: record.filePath,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: `abap-diff-kind-tag abap-diff-kind-${record.changeKind}`, children: record.changeKind }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-file-main", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-file-name", children: [
            record.objectName,
            record.includeType ? `.${record.includeType}` : ""
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-file-sub", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: record.objectType }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: "\xB7" }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { children: record.serverName }),
            record.transport && /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { children: [
              "\xB7 ",
              record.transport
            ] }),
            record.active === false && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { style: { color: "#f59e0b", fontWeight: 600 }, children: "\xB7 \u672A\u6FC0\u6D3B" }),
            record.syncStatus?.drifted === true && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("span", { className: "abap-diff-drift-tag", children: "\u7EBF\u4E0A\u53D8\u66F4" })
          ] }),
          record.quality && /* @__PURE__ */ (0, import_jsx_runtime7.jsx)("div", { className: "abap-diff-file-quality-row", children: [
            ["syntax", "\u8BED\u6CD5"],
            ["atc", "ATC"],
            ["unitTest", "\u5355\u6D4B"]
          ].map(([kind, label]) => {
            const badge = record.quality?.[kind];
            if (!badge) return null;
            const icon = badge.status === "pass" ? "\u2713" : badge.status === "warn" ? "\u26A0" : "\u2717";
            return /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)(
              "span",
              {
                className: `abap-quality-mini status-${badge.status} ${badge.stale ? "stale" : ""}`,
                title: badge.stale ? `${label}: ${badge.summary}\uFF08\u68C0\u67E5\u540E\u5DF2\u518D\u6B21\u4FEE\u6539\uFF09` : `${label}: ${badge.summary}`,
                children: [
                  label,
                  icon,
                  badge.stale ? "\xB7\u5DF2\u6539" : ""
                ]
              },
              kind
            );
          }) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("div", { className: "abap-diff-file-right", children: [
          /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-stats", children: [
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-stat-add", children: [
              "+",
              record.additions
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime7.jsxs)("span", { className: "abap-diff-stat-del", children: [
              "-",
              record.deletions
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(DiffRatioBlocks, { additions: record.additions, deletions: record.deletions })
        ] })
      ]
    }
  );
}

// src/client/HeaderPill.tsx
var import_react8 = require("react");
var import_jsx_runtime8 = require("react/jsx-runtime");
function HeaderPill({ dshSessionId: _dshSessionId, onOpenPanel }) {
  ensureAbapDiffStyles();
  const [snapshot, setSnapshot] = (0, import_react8.useState)(getTrackerSnapshot);
  const [busy, setBusy] = (0, import_react8.useState)(false);
  const [nowMs, setNowMs] = (0, import_react8.useState)(() => Date.now());
  (0, import_react8.useEffect)(() => {
    setSnapshot(getTrackerSnapshot());
    return subscribeTrackerState(() => {
      setSnapshot(getTrackerSnapshot());
    });
  }, []);
  const state = snapshot.state;
  const recording = Boolean(state?.recording);
  const autoStart = Boolean(state?.settings?.autoStart);
  const count = state?.activeSummary?.filesCount ?? 0;
  const inactiveCount = state?.activeSummary?.inactiveCount ?? 0;
  const activeRunning = state?.activeRunningMcp ?? [];
  const runningMcpCount = state?.runningMcpCount ?? activeRunning.length;
  (0, import_react8.useEffect)(() => {
    if (activeRunning.length === 0) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1e3);
    return () => clearInterval(id);
  }, [activeRunning.length]);
  const firstRun = activeRunning[0];
  const elapsedSec = firstRun ? Math.max(0, Math.floor((nowMs - Date.parse(firstRun.startedAt)) / 1e3)) : 0;
  const isLongWait = elapsedSec >= 15;
  const extraRunning = activeRunning.length > 1 ? activeRunning.length - 1 : 0;
  const hasReadOnlyLock = Object.values(state?.settings?.serverProfiles ?? {}).some(
    (p) => p.readOnlyLock
  );
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (recording) {
        await abapDiffApi.stopSession();
      } else {
        await abapDiffApi.startSession();
      }
      await refreshTrackerState();
    } finally {
      setBusy(false);
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("div", { className: "abap-header-pill-wrap", children: [
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(
      "button",
      {
        type: "button",
        disabled: busy,
        className: `abap-header-pill-btn ${recording ? "recording" : autoStart ? "auto" : ""}`,
        onClick: () => void toggle(),
        title: recording ? "\u70B9\u51FB\u505C\u6B62 ABAP \u53D8\u66F4\u8FFD\u8E2A" : autoStart ? "\u81EA\u52A8\u8FFD\u8E2A\u5F85\u547D\uFF08\u68C0\u6D4B\u5230\u5199\u64CD\u4F5C\u65F6\u81EA\u52A8\u5F00\u542F\uFF0C\u70B9\u51FB\u53EF\u7ACB\u5373\u542F\u52A8\uFF09" : "\u70B9\u51FB\u542F\u52A8 ABAP \u53D8\u66F4\u8FFD\u8E2A",
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
            "span",
            {
              className: `abap-diff-dot ${recording ? "pulse" : ""}`,
              style: !recording ? { color: autoStart ? "#2563eb" : "#9ca3af" } : void 0
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { children: recording ? `ABAP ${count}` : autoStart ? "ABAP \u81EA\u52A8" : "ABAP" })
        ]
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(
      "button",
      {
        type: "button",
        className: "abap-header-pill-btn",
        onClick: onOpenPanel,
        title: "\u6253\u5F00 ABAP Diff \u5DE5\u4F5C\u53F0",
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("svg", { width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("circle", { cx: "4", cy: "4", r: "1.7" }),
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("circle", { cx: "4", cy: "12", r: "1.7" }),
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("circle", { cx: "12", cy: "6", r: "1.7" }),
            /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("path", { d: "M4 5.7v4.6M12 7.7c0 2.4-2.4 2.6-8 2.6" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { children: "Diff" }),
          hasReadOnlyLock && /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(
            "svg",
            {
              width: "11",
              height: "11",
              viewBox: "0 0 16 16",
              fill: "none",
              stroke: "#dc2626",
              strokeWidth: "1.6",
              "aria-label": "\u5DF2\u5F00\u542F\u53EA\u8BFB\u4FDD\u62A4\u9501",
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("title", { children: "\u5DF2\u5F00\u542F SAP \u7CFB\u7EDF\u53EA\u8BFB\u4FDD\u62A4\u9501" }),
                /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("rect", { x: "3.5", y: "7", width: "9", height: "6.5", rx: "1.5" }),
                /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("path", { d: "M5.5 7V5a2.5 2.5 0 0 1 5 0v2" })
              ]
            }
          ),
          inactiveCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(
            "span",
            {
              style: { color: "#d97706", fontWeight: 600, fontSize: 11 },
              title: `${inactiveCount} \u4E2A\u672A\u6FC0\u6D3B\u5BF9\u8C61`,
              children: [
                inactiveCount,
                " \u672A\u6FC0\u6D3B"
              ]
            }
          ),
          firstRun ? /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)(
            "span",
            {
              style: {
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11,
                fontWeight: 500,
                color: isLongWait ? "#d97706" : "#2563eb",
                maxWidth: 150,
                overflow: "hidden",
                textOverflow: "ellipsis"
              },
              title: `${firstRun.serverName} \xB7 ${firstRun.rawToolName}${firstRun.targetLabel ? ` (${firstRun.targetLabel})` : ""} \xB7 ${elapsedSec}s`,
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { className: "abap-diff-dot pulse" }),
                /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("span", { style: { overflow: "hidden", textOverflow: "ellipsis" }, children: firstRun.rawToolName }),
                /* @__PURE__ */ (0, import_jsx_runtime8.jsxs)("span", { children: [
                  elapsedSec,
                  "s",
                  extraRunning > 0 ? `+${extraRunning}` : ""
                ] })
              ]
            }
          ) : runningMcpCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime8.jsx)(
            "span",
            {
              className: "abap-diff-dot pulse",
              style: { color: "#2563eb" },
              title: `${runningMcpCount} \u4E2A MCP \u8C03\u7528\u6267\u884C\u4E2D`
            }
          )
        ]
      }
    )
  ] });
}

// src/client/index.tsx
var import_jsx_runtime9 = require("react/jsx-runtime");
var name = "abap-diff";
var inject = ["slots"];
var PANEL_ID = "abap-diff";
function AbapDiffNavIcon({ size = 16 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 16 16",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.5",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("circle", { cx: "4", cy: "4", r: "1.75" }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("circle", { cx: "4", cy: "12", r: "1.75" }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("circle", { cx: "12", cy: "6", r: "1.75" }),
        /* @__PURE__ */ (0, import_jsx_runtime9.jsx)("path", { d: "M4 5.75v4.5M12 7.75c0 2.5-2.5 2.75-8 2.75" })
      ]
    }
  );
}
function apply(ctx) {
  const openWorkbench = (dshSessionId) => {
    try {
      if (dshSessionId) setPendingConversationFocus(dshSessionId);
      ctx.get?.("layout")?.selectPanel?.(PANEL_ID);
    } catch (err) {
      console.warn("[dsh-plugin-abap-diff] Failed to open panel:", err);
    }
  };
  ctx.effect(() => {
    return ctx.slots.inject(
      "main",
      () => ctx.slots.register(
        {
          name: "main",
          key: PANEL_ID
        },
        () => /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(AbapDiffWorkbench, {})
      )
    );
  }, "abap-diff: main panel");
  ctx.effect(() => {
    return ctx.slots.inject(
      "sidebar.panellist",
      () => ctx.slots.register(
        {
          name: "sidebar.panellist",
          id: PANEL_ID,
          order: 45,
          label: () => "ABAP Diff"
        },
        (props) => /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(AbapDiffNavIcon, { size: props?.size ?? 16 })
      )
    );
  }, "abap-diff: sidebar entry");
  ctx.effect(() => {
    return ctx.slots.inject(
      "conversation.session.header.utilities",
      () => ctx.slots.register(
        {
          name: "conversation.session.header.utilities",
          id: "abap-diff-header",
          order: -10
        },
        (props) => {
          const sid = typeof props?.sessionId === "string" ? props.sessionId : void 0;
          return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(HeaderPill, { dshSessionId: sid, onOpenPanel: () => openWorkbench(sid) });
        }
      )
    );
  }, "abap-diff: header utility");
}

    return module.exports;
  }
});
