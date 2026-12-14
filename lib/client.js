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
var import_react4 = require("react");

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
var import_react2 = __toESM(require("react"), 1);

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

// src/client/DiffViewer.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
var VIEW_MODE_KEY = "abap-diff:view-mode";
var WRAP_LINES_KEY = "abap-diff:wrap-lines";
var INITIAL_RENDER_LIMIT = 400;
var RENDER_CHUNK_STEP = 400;
function readViewModePref() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage.getItem(VIEW_MODE_KEY) === "unified" ? "unified" : "split";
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
      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("mark", { className: "abap-diff-find-hit", children: text.slice(idx, idx + queryLower.length) }, `${idx}-${pos}`)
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
  const segments = (0, import_react2.useMemo)(
    () => mergeTokensWithHighlights(text, highlights, language),
    [text, highlights, language]
  );
  if (segments.length === 0) return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_jsx_runtime2.Fragment, { children: "\xA0" });
  const inlineCls = sideKind === "add" ? "abap-diff-inline-add" : sideKind === "del" ? "abap-diff-inline-del" : "";
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_jsx_runtime2.Fragment, { children: segments.map((seg, idx) => {
    const clsParts = [];
    if (seg.kind !== "plain") clsParts.push(`abap-tok-${seg.kind}`);
    if (seg.changed && inlineCls) clsParts.push(inlineCls);
    const content = searchQueryLower ? renderWithSearchHits(seg.text, searchQueryLower) : seg.text;
    if (clsParts.length === 0) {
      return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_react2.default.Fragment, { children: content }, idx);
    }
    return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: clsParts.join(" "), children: content }, idx);
  }) });
}
function DiffViewer({
  sessionId,
  record,
  diff: diff2,
  loading,
  error,
  onReconcileFile,
  onInspectMcpEvent
}) {
  const [viewMode, setViewMode] = (0, import_react2.useState)(readViewModePref);
  const [wrapLines, setWrapLines] = (0, import_react2.useState)(readWrapLinesPref);
  const [showAll, setShowAll] = (0, import_react2.useState)(false);
  const [expandedGapIds, setExpandedGapIds] = (0, import_react2.useState)(() => /* @__PURE__ */ new Set());
  const [renderLimit, setRenderLimit] = (0, import_react2.useState)(INITIAL_RENDER_LIMIT);
  const [activeHunk, setActiveHunk] = (0, import_react2.useState)(0);
  const [copiedLabel, setCopiedLabel] = (0, import_react2.useState)(null);
  const [findOpen, setFindOpen] = (0, import_react2.useState)(false);
  const [findQuery, setFindQuery] = (0, import_react2.useState)("");
  const [activeFindIdx, setActiveFindIdx] = (0, import_react2.useState)(0);
  const [liveDriftMode, setLiveDriftMode] = (0, import_react2.useState)(false);
  const [liveDriftDiff, setLiveDriftDiff] = (0, import_react2.useState)(null);
  const [liveDriftLoading, setLiveDriftLoading] = (0, import_react2.useState)(false);
  const [liveDriftError, setLiveDriftError] = (0, import_react2.useState)(null);
  const [reconcilingFile, setReconcilingFile] = (0, import_react2.useState)(false);
  const [copyMenuOpen, setCopyMenuOpen] = (0, import_react2.useState)(false);
  const scrollRef = (0, import_react2.useRef)(null);
  const findInputRef = (0, import_react2.useRef)(null);
  const copyMenuRef = (0, import_react2.useRef)(null);
  const pendingScrollHunkRef = (0, import_react2.useRef)(null);
  const language = (0, import_react2.useMemo)(() => detectDiffLanguage(record.filePath), [record.filePath]);
  (0, import_react2.useEffect)(() => {
    if (!copyMenuOpen) return;
    const onPointerDown = (e) => {
      if (copyMenuRef.current && !copyMenuRef.current.contains(e.target)) {
        setCopyMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [copyMenuOpen]);
  const activeDiff = liveDriftMode ? liveDriftDiff : diff2;
  const activeLoading = liveDriftMode ? liveDriftLoading : loading;
  const activeError = liveDriftMode ? liveDriftError : error;
  const diffIdentity = `${record.filePath}:${liveDriftMode ? "live" : "session"}:${activeDiff?.baseCommit ?? ""}:${activeDiff?.headCommit ?? ""}`;
  (0, import_react2.useEffect)(() => {
    setExpandedGapIds(/* @__PURE__ */ new Set());
    setRenderLimit(INITIAL_RENDER_LIMIT);
    setActiveHunk(0);
    setActiveFindIdx(0);
    pendingScrollHunkRef.current = null;
  }, [diffIdentity]);
  (0, import_react2.useEffect)(() => {
    setLiveDriftMode(false);
    setLiveDriftDiff(null);
    setLiveDriftError(null);
  }, [sessionId, record.filePath]);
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
  const rawLines = (0, import_react2.useMemo)(() => {
    if (!activeDiff) return [];
    return buildRawDiffLines(activeDiff.beforeText, activeDiff.afterText);
  }, [activeDiff]);
  const splitRows = (0, import_react2.useMemo)(() => {
    if (!activeDiff || viewMode !== "split") return [];
    return buildSplitRowsFromRaw(rawLines, {
      contextLines: 3,
      showAll,
      expandedGapIds
    });
  }, [activeDiff, viewMode, rawLines, showAll, expandedGapIds]);
  const unifiedRows = (0, import_react2.useMemo)(() => {
    if (!activeDiff || viewMode !== "unified") return [];
    return buildUnifiedRowsFromRaw(rawLines, {
      contextLines: 3,
      showAll,
      expandedGapIds
    });
  }, [activeDiff, viewMode, rawLines, showAll, expandedGapIds]);
  const activeRows = viewMode === "split" ? splitRows : unifiedRows;
  const searchQueryLower = findOpen ? findQuery.trim().toLowerCase() : "";
  const effectiveLimit = searchQueryLower ? activeRows.length : renderLimit;
  const visibleSplitRows = (0, import_react2.useMemo)(
    () => splitRows.slice(0, effectiveLimit),
    [splitRows, effectiveLimit]
  );
  const visibleUnifiedRows = (0, import_react2.useMemo)(
    () => unifiedRows.slice(0, effectiveLimit),
    [unifiedRows, effectiveLimit]
  );
  const hiddenRowCount = Math.max(0, activeRows.length - effectiveLimit);
  const totalHunks = (0, import_react2.useMemo)(() => {
    let maxHunk = 0;
    for (const row of activeRows) {
      if (row.hunkStart && row.hunkStart > maxHunk) maxHunk = row.hunkStart;
    }
    return maxHunk;
  }, [activeRows]);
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
  const jumpToHunk = (direction) => {
    if (totalHunks === 0) return;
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
  (0, import_react2.useEffect)(() => {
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
  const findHitsCount = (0, import_react2.useMemo)(() => {
    if (!searchQueryLower) return 0;
    let count = 0;
    if (viewMode === "split") {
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
  }, [searchQueryLower, viewMode, visibleSplitRows, visibleUnifiedRows]);
  (0, import_react2.useEffect)(() => {
    const container = scrollRef.current;
    if (!container) return;
    const marks = container.querySelectorAll("mark.abap-diff-find-hit");
    marks.forEach((m, i) => {
      if (i === activeFindIdx) m.classList.add("active");
      else m.classList.remove("active");
    });
  }, [activeFindIdx, searchQueryLower, visibleSplitRows, visibleUnifiedRows]);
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
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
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
        /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-viewer-header", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: `abap-diff-kind-tag abap-diff-kind-${record.changeKind}`, children: record.changeKind }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-viewer-title", children: [
              record.objectType,
              " ",
              record.objectName,
              record.includeType ? ` (${record.includeType})` : ""
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-diff-meta-pill", children: record.serverName }),
            record.active === true && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-diff-meta-pill active-ok", children: "\u25CF \u5DF2\u6FC0\u6D3B" }),
            record.active === false && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-diff-meta-pill active-warn", children: "\u26A0 \u672A\u6FC0\u6D3B" }),
            record.transport && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-meta-pill", children: [
              "TR: ",
              record.transport
            ] }),
            record.externalPreEdit && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "span",
              {
                className: "abap-diff-meta-pill external",
                title: "\u4FEE\u6539\u524D\u68C0\u6D4B\u5230 SAP \u670D\u52A1\u5668\u4E0A\u6709\u672A\u540C\u6B65\u7684\u4EBA\u5DE5\u6539\u52A8\uFF0C\u5DF2\u81EA\u52A8\u5206\u79BB\u57FA\u7EBF",
                children: "\u542B\u5916\u90E8\u57FA\u7EBF"
              }
            ),
            record.syncStatus?.drifted === true && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
              "span",
              {
                className: "abap-diff-meta-pill drift",
                title: `\u4E0A\u6B21\u6821\u9A8C: ${record.syncStatus.checkedAt}\uFF0CSAP \u7EBF\u4E0A\u6E90\u7801\u4E0E AI \u7EC8\u7248\u5B58\u5728\u5DEE\u5F02`,
                children: [
                  "\u26A0 SAP \u7EBF\u4E0A\u5DF2\u53D8 (+",
                  record.syncStatus.driftAdditions ?? 0,
                  "/-",
                  record.syncStatus.driftDeletions ?? 0,
                  ")"
                ]
              }
            ),
            record.syncStatus?.drifted === false && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
              "span",
              {
                className: "abap-diff-meta-pill active-ok",
                title: `\u4E0A\u6B21\u6821\u9A8C: ${record.syncStatus.checkedAt}\uFF0C\u4E0E SAP \u7EBF\u4E0A\u7248\u672C\u5B8C\u5168\u4E00\u81F4`,
                children: "\u2713 \u4E0E\u7EBF\u4E0A\u4E00\u81F4"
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
              return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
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
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { children: [
                      label,
                      " ",
                      icon,
                      " ",
                      badge.summary
                    ] }),
                    badge.stale && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-quality-stale-tag", children: "\u5DF2\u6539" })
                  ]
                },
                kind
              );
            }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-stats", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-stat-add", children: [
                "+",
                activeDiff?.additions ?? record.additions
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { className: "abap-diff-stat-del", children: [
                "-",
                activeDiff?.deletions ?? record.deletions
              ] })
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-toolbar-right", children: [
            sessionId && record.changeKind !== "D" && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-pill-group", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-group-btn ${liveDriftMode ? "active" : ""}`,
                  onClick: () => void toggleLiveDrift(),
                  title: "\u53EA\u8BFB\u62C9\u53D6 SAP \u7EBF\u4E0A\u5B9E\u65F6\u6E90\u7801\uFF0C\u5BF9\u6BD4 AI \u7EC8\u7248 vs SAP \u5F53\u524D\u7EBF\u4E0A\u7248\u672C",
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "8", cy: "8", r: "5.5" }),
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M5.5 8h5M8 5.5v5", strokeLinecap: "round" })
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: liveDriftMode ? "\u8FD4\u56DE\u6539\u52A8" : "\u7EBF\u4E0A\u5BF9\u6BD4" })
                  ]
                }
              ),
              onReconcileFile && /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                "button",
                {
                  type: "button",
                  disabled: reconcilingFile,
                  className: "abap-diff-group-btn icon-only",
                  onClick: () => void handleReconcileSingle(),
                  title: "\u5237\u65B0\u6B64\u5BF9\u8C61\u7684 SAP \u7EBF\u4E0A\u6FC0\u6D3B\u72B6\u6001\u4E0E\u5DEE\u5F02",
                  children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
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
                        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.4-3.7", strokeLinecap: "round" }),
                        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M13.5 2.5v3h-3", strokeLinecap: "round", strokeLinejoin: "round" })
                      ]
                    }
                  )
                }
              )
            ] }),
            totalHunks > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-hunk-nav", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                "button",
                {
                  type: "button",
                  className: "abap-diff-hunk-btn",
                  onClick: () => jumpToHunk(-1),
                  title: "\u4E0A\u4E00\u5904\u53D8\u66F4",
                  children: "\u2191"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-diff-hunk-counter", children: activeHunk > 0 ? `${activeHunk}/${totalHunks}` : `${totalHunks} \u5904` }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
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
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-segmented", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-seg-btn ${viewMode === "split" ? "active" : ""}`,
                  onClick: () => changeViewMode("split"),
                  title: "\u5DE6\u53F3\u5206\u680F\u5BF9\u6BD4",
                  children: "\u5206\u680F"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-seg-btn ${viewMode === "unified" ? "active" : ""}`,
                  onClick: () => changeViewMode("unified"),
                  title: "\u884C\u5185\u5408\u5E76\u5BF9\u6BD4",
                  children: "\u884C\u5185"
                }
              )
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-pill-group", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-group-btn ${!wrapLines ? "active" : ""}`,
                  onClick: toggleWrapLines,
                  title: wrapLines ? "\u5F53\u524D\u81EA\u52A8\u6298\u884C\uFF0C\u70B9\u51FB\u5207\u6362\u6A2A\u5411\u6EDA\u52A8" : "\u5F53\u524D\u6A2A\u5411\u6EDA\u52A8\uFF0C\u70B9\u51FB\u5207\u6362\u81EA\u52A8\u6298\u884C",
                  children: wrapLines ? "\u6298\u884C" : "\u4E0D\u6298\u884C"
                }
              ),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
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
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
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
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { width: "11.5", height: "11.5", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.7", "aria-hidden": "true", children: [
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u67E5\u627E" })
                  ]
                }
              )
            ] }),
            (activeDiff?.beforeText || activeDiff?.afterText || activeDiff?.unifiedPatch) && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { ref: copyMenuRef, className: "abap-diff-menu-wrap", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                "button",
                {
                  type: "button",
                  className: `abap-diff-btn sm ${copiedLabel && copiedLabel !== "review" ? "copied" : ""}`,
                  onClick: () => setCopyMenuOpen((v) => !v),
                  title: "\u590D\u5236\u65E7\u6E90\u7801\u3001\u65B0\u6E90\u7801\u6216 Unified Patch",
                  children: [
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: copiedLabel === "before" ? "\u2713 \u65E7\u6E90\u7801" : copiedLabel === "after" ? "\u2713 \u65B0\u6E90\u7801" : copiedLabel === "patch" ? "\u2713 Patch" : "\u590D\u5236" }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("svg", { width: "10", height: "10", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M4 6l4 4 4-4", strokeLinecap: "round", strokeLinejoin: "round" }) })
                  ]
                }
              ),
              copyMenuOpen && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-menu-popover", children: [
                activeDiff?.beforeText && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-menu-item",
                    onClick: () => {
                      copyText(activeDiff.beforeText, "before");
                      setCopyMenuOpen(false);
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u590D\u5236\u65E7\u6E90\u7801" }),
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-diff-menu-hint", children: "Baseline" })
                    ]
                  }
                ),
                activeDiff?.afterText && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-menu-item",
                    onClick: () => {
                      copyText(activeDiff.afterText, "after");
                      setCopyMenuOpen(false);
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u590D\u5236\u65B0\u6E90\u7801" }),
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-diff-menu-hint", children: "Latest" })
                    ]
                  }
                ),
                activeDiff?.unifiedPatch && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-menu-item",
                    onClick: () => {
                      copyText(activeDiff.unifiedPatch, "patch");
                      setCopyMenuOpen(false);
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u590D\u5236\u53D8\u66F4\u8865\u4E01" }),
                      /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-diff-menu-hint", children: ".patch" })
                    ]
                  }
                )
              ] })
            ] }),
            activeDiff?.unifiedPatch && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
              "button",
              {
                type: "button",
                className: `abap-diff-btn sm ${copiedLabel === "review" ? "copied" : "accent"}`,
                onClick: () => copyText(buildReviewPrompt(), "review"),
                title: "\u590D\u5236\u5305\u542B\u4E0A\u4E0B\u6587\u4E0E Diff \u7684 AI Code Review \u63D0\u793A\u8BCD",
                children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("svg", { width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M8 2l1.4 3.6L13 7l-3.6 1.4L8 12l-1.4-3.6L3 7l3.6-1.4L8 2z", strokeLinejoin: "round" }) }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: copiedLabel === "review" ? "\u2713 \u5DF2\u590D\u5236" : "AI Review" })
                ]
              }
            )
          ] })
        ] }),
        findOpen && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-findbar", children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-search-wrap", style: { width: 240 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { className: "abap-diff-search-icon", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
            ] }) }),
            /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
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
          searchQueryLower && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { style: { fontSize: 11, opacity: 0.78 }, children: [
            "\u547D\u4E2D ",
            findHitsCount,
            " \u884C"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-btn sm",
              disabled: findHitsCount === 0,
              onClick: () => jumpToFindHit(-1),
              children: "\u4E0A\u4E00\u4E2A"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-btn sm",
              disabled: findHitsCount === 0,
              onClick: () => jumpToFindHit(1),
              children: "\u4E0B\u4E00\u4E2A"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-btn sm",
              onClick: () => setFindOpen(false),
              children: "\u5173\u95ED"
            }
          )
        ] }),
        liveDriftMode && activeDiff && !activeLoading && !activeError && activeDiff.additions === 0 && activeDiff.deletions === 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
          "div",
          {
            className: "abap-diff-findbar",
            style: {
              background: "rgba(16, 185, 129, 0.08)",
              borderColor: "rgba(16, 185, 129, 0.25)",
              color: "#047857",
              justifyContent: "space-between"
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: "\u2713 \u4E0E SAP \u7EBF\u4E0A\u6E90\u7801\u5B8C\u5168\u4E00\u81F4\uFF0C\u65E0\u5916\u90E8\u4FEE\u6539" }),
              /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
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
        activeLoading && !activeDiff ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "abap-diff-empty", children: liveDriftMode ? "\u6B63\u5728\u53EA\u8BFB\u62C9\u53D6 SAP \u7EBF\u4E0A\u6E90\u7801\u2026" : "\u6B63\u5728\u8BFB\u53D6\u672C\u5730 Git Diff\u2026" }) : activeError ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "abap-diff-empty", style: { color: "#ef4444" }, children: liveDriftMode ? `\u8BFB\u53D6 SAP \u7EBF\u4E0A\u6E90\u7801\u5931\u8D25\uFF1A${activeError}` : `\u8BFB\u53D6 Diff \u5931\u8D25\uFF1A${activeError}` }) : !activeDiff ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("div", { className: "abap-diff-empty", children: "\u672A\u627E\u5230\u53D8\u66F4\u5185\u5BB9\u3002" }) : viewMode === "split" ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
          "div",
          {
            ref: scrollRef,
            className: `abap-diff-code-scroll ${wrapLines ? "wrap-on" : "wrap-off"}`,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("table", { className: `abap-diff-table ${wrapLines ? "wrap-on" : "wrap-off"}`, children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("colgroup", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("col", { style: { width: 52 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("col", { style: wrapLines ? { width: "calc(50% - 52px)" } : void 0 }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("col", { style: { width: 52 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("col", { style: wrapLines ? { width: "calc(50% - 52px)" } : void 0 })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("tr", { className: "abap-diff-colhead", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { style: { textAlign: "center" }, children: "\u65E7" }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { className: "abap-diff-split-divider", children: liveDriftMode ? "AI \u7EC8\u7248 \xB7 Shadow Git" : "\u53D8\u66F4\u524D \xB7 Baseline" }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { style: { textAlign: "center" }, children: "\u65B0" }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { children: liveDriftMode ? "SAP \u7EBF\u4E0A\u7248\u672C \xB7 Live" : "\u53D8\u66F4\u540E \xB7 Latest" })
                ] }) }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tbody", { children: visibleSplitRows.map((row, idx) => {
                  if (row.kind === "gap") {
                    return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tr", { className: "abap-diff-gap-row", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { colSpan: 4, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                      "button",
                      {
                        type: "button",
                        className: "abap-diff-gap-pill",
                        onClick: () => expandGap(row.gapId),
                        children: [
                          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { children: [
                            "\u22EF ",
                            row.leftText,
                            "\uFF08\u70B9\u51FB\u5C55\u5F00\uFF09"
                          ] }),
                          row.contextLabel && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { style: { opacity: 0.85, fontFamily: "ui-monospace, monospace" }, children: [
                            "\xB7 ",
                            row.contextLabel
                          ] })
                        ]
                      }
                    ) }) }, row.gapId ?? idx);
                  }
                  const leftCls = row.leftKind === "del" ? "abap-diff-line-del" : row.leftKind === "empty" ? "abap-diff-line-empty" : "";
                  const rightCls = row.rightKind === "add" ? "abap-diff-line-add" : row.rightKind === "empty" ? "abap-diff-line-empty" : "";
                  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("tr", { "data-hunk": row.hunkStart ?? void 0, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { className: `abap-diff-ln ${leftCls}`, children: row.leftLineNo ?? "" }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { className: `abap-diff-code-cell abap-diff-split-divider ${leftCls}`, children: row.leftKind === "empty" ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_jsx_runtime2.Fragment, { children: "\xA0" }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                      AbapHighlightedText,
                      {
                        text: row.leftText,
                        highlights: row.leftHighlights,
                        sideKind: row.leftKind === "del" ? "del" : "context",
                        searchQueryLower,
                        language
                      }
                    ) }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { className: `abap-diff-ln ${rightCls}`, children: row.rightLineNo ?? "" }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { className: `abap-diff-code-cell ${rightCls}`, children: row.rightKind === "empty" ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_jsx_runtime2.Fragment, { children: "\xA0" }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                      AbapHighlightedText,
                      {
                        text: row.rightText,
                        highlights: row.rightHighlights,
                        sideKind: row.rightKind === "add" ? "add" : "context",
                        searchQueryLower,
                        language
                      }
                    ) })
                  ] }, idx);
                }) })
              ] }),
              hiddenRowCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-chunk-bar", children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { children: [
                  "\u5DF2\u6E32\u67D3\u524D ",
                  effectiveLimit,
                  " \u884C\uFF0C\u8FD8\u6709 ",
                  hiddenRowCount,
                  " \u884C\u672A\u6E32\u67D3\uFF08\u5927\u6587\u4EF6\u6027\u80FD\u4F18\u5316\uFF09"
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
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
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setRenderLimit(activeRows.length),
                    children: "\u5168\u90E8\u6E32\u67D3"
                  }
                )
              ] })
            ]
          }
        ) : /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
          "div",
          {
            ref: scrollRef,
            className: `abap-diff-code-scroll ${wrapLines ? "wrap-on" : "wrap-off"}`,
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("table", { className: `abap-diff-table ${wrapLines ? "wrap-on" : "wrap-off"}`, children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("colgroup", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("col", { style: { width: 52 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("col", { style: { width: 52 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("col", { style: { width: 22 } }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("col", {})
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("tr", { className: "abap-diff-colhead", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { style: { textAlign: "center" }, children: "\u65E7" }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { style: { textAlign: "center" }, children: "\u65B0" }),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", {}),
                  /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("th", { children: liveDriftMode ? "\u7EBF\u4E0A\u5BF9\u6BD4 \xB7 SAP Live" : "\u884C\u5185\u5BF9\u6BD4 \xB7 Unified Diff" })
                ] }) }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tbody", { children: visibleUnifiedRows.map((row, idx) => {
                  if (row.kind === "gap") {
                    return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("tr", { className: "abap-diff-gap-row", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { colSpan: 4, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
                      "button",
                      {
                        type: "button",
                        className: "abap-diff-gap-pill",
                        onClick: () => expandGap(row.gapId),
                        children: [
                          /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { children: [
                            "\u22EF ",
                            row.text,
                            "\uFF08\u70B9\u51FB\u5C55\u5F00\uFF09"
                          ] }),
                          row.contextLabel && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { style: { opacity: 0.85, fontFamily: "ui-monospace, monospace" }, children: [
                            "\xB7 ",
                            row.contextLabel
                          ] })
                        ]
                      }
                    ) }) }, row.gapId ?? idx);
                  }
                  const rowCls = row.kind === "add" ? "abap-diff-line-add" : row.kind === "del" ? "abap-diff-line-del" : "";
                  const sign = row.kind === "add" ? "+" : row.kind === "del" ? "-" : " ";
                  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("tr", { className: rowCls, "data-hunk": row.hunkStart ?? void 0, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { className: `abap-diff-ln ${rowCls}`, children: row.oldLineNo ?? "" }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { className: `abap-diff-ln ${rowCls}`, children: row.newLineNo ?? "" }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { className: "abap-diff-sign", children: sign }),
                    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("td", { className: "abap-diff-code-cell", children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                      AbapHighlightedText,
                      {
                        text: row.text,
                        highlights: row.highlights,
                        sideKind: row.kind,
                        searchQueryLower,
                        language
                      }
                    ) })
                  ] }, idx);
                }) })
              ] }),
              hiddenRowCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: "abap-diff-chunk-bar", children: [
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("span", { children: [
                  "\u5DF2\u6E32\u67D3\u524D ",
                  effectiveLimit,
                  " \u884C\uFF0C\u8FD8\u6709 ",
                  hiddenRowCount,
                  " \u884C\u672A\u6E32\u67D3\uFF08\u5927\u6587\u4EF6\u6027\u80FD\u4F18\u5316\uFF09"
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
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
                /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
                  "button",
                  {
                    type: "button",
                    className: "abap-diff-btn sm",
                    onClick: () => setRenderLimit(activeRows.length),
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
var import_react3 = require("react");
var import_jsx_runtime3 = require("react/jsx-runtime");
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
  const [events, setEvents] = (0, import_react3.useState)([]);
  const [loading, setLoading] = (0, import_react3.useState)(false);
  const [loadedOnce, setLoadedOnce] = (0, import_react3.useState)(false);
  const [layoutMode, setLayoutMode] = (0, import_react3.useState)("timeline");
  const [convFilter, setConvFilter] = (0, import_react3.useState)(selectedConversationId || "all");
  const [serverFilter, setServerFilter] = (0, import_react3.useState)("all");
  const [categoryFilter, setCategoryFilter] = (0, import_react3.useState)("all");
  const [statusFilter, setStatusFilter] = (0, import_react3.useState)("all");
  const [onlySlow, setOnlySlow] = (0, import_react3.useState)(false);
  const [searchText, setSearchText] = (0, import_react3.useState)("");
  const [expandedId, setExpandedId] = (0, import_react3.useState)(null);
  const [confirmClear, setConfirmClear] = (0, import_react3.useState)(false);
  const [busy, setBusy] = (0, import_react3.useState)(false);
  (0, import_react3.useEffect)(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 3e3);
    return () => clearTimeout(t);
  }, [confirmClear]);
  const loadEvents = (0, import_react3.useCallback)(async () => {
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
  (0, import_react3.useEffect)(() => {
    void loadEvents();
  }, [mcpVersion, loadEvents]);
  (0, import_react3.useEffect)(() => {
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
  const servers = (0, import_react3.useMemo)(() => {
    const set = /* @__PURE__ */ new Set();
    for (const ev of events) set.add(ev.serverName);
    return [...set].sort();
  }, [events]);
  const conversationOptions = (0, import_react3.useMemo)(() => {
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
  const convScopedEvents = (0, import_react3.useMemo)(() => {
    if (convFilter === "all") return events;
    return events.filter((ev) => (ev.dshSessionId || "__unscoped__") === convFilter);
  }, [events, convFilter]);
  const hotspots = (0, import_react3.useMemo)(() => {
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
  const filteredEvents = (0, import_react3.useMemo)(() => {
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
  const stats = (0, import_react3.useMemo)(() => {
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
  const waterfallGroups = (0, import_react3.useMemo)(() => {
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
  const serverOptions = (0, import_react3.useMemo)(
    () => [
      { value: "all", label: `\u5168\u90E8 MCP \u670D\u52A1`, badge: String(servers.length) },
      ...servers.map((srv) => ({ value: srv, label: srv }))
    ],
    [servers]
  );
  const categoryOptions = (0, import_react3.useMemo)(
    () => [
      { value: "all", label: "\u5168\u90E8\u76EE\u7684\u7C7B\u522B" },
      ...Object.entries(CATEGORY_LABEL).map(([key, label]) => ({ value: key, label }))
    ],
    []
  );
  const statusOptions = (0, import_react3.useMemo)(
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
    return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
      "div",
      {
        "data-mcp-event-id": ev.id,
        className: `abap-mcp-item status-${ev.status}`,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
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
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-item-top", children: [
                  stepNumber !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "abap-mcp-step-num", children: [
                    "#",
                    stepNumber
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: `abap-mcp-status-pill ${ev.status}`, children: [
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: `abap-diff-dot ${ev.status === "running" ? "pulse" : ""}` }),
                    ev.status === "running" ? "\u6267\u884C\u4E2D" : ev.status === "success" ? "\u6210\u529F" : "\u5931\u8D25"
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: `abap-mcp-cat-pill cat-${ev.category}`, children: CATEGORY_LABEL[ev.category] ?? ev.category }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { className: "abap-mcp-purpose", children: ev.purpose }),
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-right-meta", children: [
                    ev.diffChanged && ev.linkedFilePath && onJumpToDiff && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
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
                    ev.durationMs !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: `abap-diff-meta-pill ${isSlow ? "active-warn" : ""}`, children: [
                      isSlow ? "\u{1F422} " : "",
                      ev.durationMs,
                      " ms"
                    ] }),
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: { fontSize: 11, opacity: 0.65 }, children: formatTime(ev.startedAt) }),
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: { fontSize: 10, opacity: 0.55 }, children: expanded ? "\u25B2" : "\u25BC" })
                  ] })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-item-sub", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "abap-mcp-tool-badge", children: [
                    ev.serverName,
                    " \xB7 ",
                    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { children: ev.rawToolName })
                  ] }),
                  ev.targetLabel && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "abap-diff-meta-pill", children: [
                    "\u76EE\u6807: ",
                    ev.targetLabel
                  ] }),
                  ev.transport && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "abap-diff-meta-pill", children: [
                    "TR: ",
                    ev.transport
                  ] }),
                  layoutMode === "timeline" && ev.promptSummary && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "abap-mcp-prompt-ref", title: ev.promptSummary, children: [
                    "\u89E6\u53D1\u63D0\u95EE: ",
                    ev.promptSummary
                  ] })
                ] })
              ]
            }
          ),
          expanded && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-item-detail", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-detail-title", children: [
                "\u8C03\u7528\u53C2\u6570\uFF08\u5DF2\u81EA\u52A8\u8131\u654F\u4E0E\u957F\u6E90\u7801\u6458\u8981\uFF09\xB7 ",
                /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("code", { children: ev.publicName })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("pre", { className: "abap-mcp-pre", children: ev.argsSummary })
            ] }),
            (ev.errorMessage || ev.resultSummary) && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "abap-mcp-detail-title", children: ev.errorMessage ? "\u9519\u8BEF\u4FE1\u606F" : "\u8FD4\u56DE\u6458\u8981" }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("pre", { className: `abap-mcp-pre ${ev.errorMessage ? "is-error" : ""}`, children: ev.errorMessage || ev.resultSummary })
            ] })
          ] })
        ]
      },
      ev.id
    );
  };
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-root", children: [
    /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-stats-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-stat-card", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-label", children: "\u76D1\u63A7\u8C03\u7528" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-num", children: stats.total })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-stat-card", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-label", children: "\u53EA\u8BFB\u68C0\u7D22" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-num", style: { color: "#3b82f6" }, children: stats.reads })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-stat-card", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-label", children: "\u5199\u5165 / \u6FC0\u6D3B" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-num", style: { color: "#f59e0b" }, children: stats.writes })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-stat-card", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-label", children: "\u6162\u8C03\u7528 (\u22651s)" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-num", style: { color: "#a855f7" }, children: stats.slow })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-stat-card", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-label", children: "\u5931\u8D25" }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-mcp-stat-num", style: { color: "#ef4444" }, children: stats.errors })
        ] })
      ] }),
      hotspots.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-hotspot-bar", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { style: { fontWeight: 600, fontSize: 11.5 }, children: "\u26A0 \u7591\u4F3C\u9AD8\u9891\u8BD5\u9519 / \u53CD\u590D\u5931\u8D25\u5BF9\u8C61\uFF1A" }),
        hotspots.slice(0, 4).map((h) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)(
          "button",
          {
            type: "button",
            className: "abap-mcp-hotspot-chip",
            onClick: () => setSearchText(h.label),
            title: "\u70B9\u51FB\u7B5B\u9009\u6B64\u5BF9\u8C61\u7684\u8C03\u7528\u94FE\u8DEF",
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { children: h.label }),
              /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { style: { opacity: 0.8 }, children: [
                h.totalCalls,
                "\u6B21",
                h.errorCalls > 0 ? ` \xB7 ${h.errorCalls}\u9519` : ""
              ] })
            ]
          },
          h.key
        ))
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-filters-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-diff-segmented", children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${layoutMode === "timeline" ? "active" : ""}`,
              onClick: () => setLayoutMode("timeline"),
              children: "\u65F6\u95F4\u7EBF\u5217\u8868"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${layoutMode === "waterfall" ? "active" : ""}`,
              onClick: () => setLayoutMode("waterfall"),
              children: "\u6309 Turn \u7011\u5E03\u6D41"
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-diff-search-wrap", style: { width: 215 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-diff-search-icon", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
            /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "input",
            {
              type: "text",
              className: "abap-diff-search",
              placeholder: "\u641C\u7D22\u5DE5\u5177\u540D / \u8C03\u7528\u76EE\u7684 / \u5BF9\u8C61\u2026",
              value: searchText,
              onChange: (e) => setSearchText(e.target.value)
            }
          ),
          searchText && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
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
        conversationOptions.length > 1 && /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          CustomSelect,
          {
            options: conversationOptions,
            value: convFilter,
            onChange: setConvFilter,
            maxTriggerWidth: 210,
            menuMinWidth: 280,
            title: "\u6309\u5BF9\u8BDD\u7B5B\u9009 MCP \u76D1\u63A7\u65E5\u5FD7"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          CustomSelect,
          {
            options: serverOptions,
            value: serverFilter,
            onChange: setServerFilter,
            menuMinWidth: 200
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          CustomSelect,
          {
            options: categoryOptions,
            value: categoryFilter,
            onChange: setCategoryFilter,
            menuMinWidth: 160
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          CustomSelect,
          {
            options: statusOptions,
            value: statusFilter,
            onChange: setStatusFilter,
            menuMinWidth: 140
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
          "button",
          {
            type: "button",
            className: `abap-diff-btn sm ${onlySlow ? "active" : ""}`,
            onClick: () => setOnlySlow((v) => !v),
            title: "\u4EC5\u663E\u793A\u8017\u65F6 >= 1000ms \u7684\u8C03\u7528",
            children: "\u4EC5\u6162\u8C03\u7528"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { marginLeft: "auto", display: "inline-flex", gap: 6, alignItems: "center" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "button",
            {
              type: "button",
              disabled: busy,
              className: `abap-diff-btn sm ${monitorEnabled ? "" : "primary"}`,
              onClick: () => void handleToggleMonitor(),
              children: monitorEnabled ? "\u6682\u505C\u76D1\u63A7" : "\u5F00\u542F\u76D1\u63A7"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
            "button",
            {
              type: "button",
              disabled: busy || events.length === 0,
              className: `abap-diff-btn sm ${confirmClear ? "danger" : ""}`,
              onClick: () => void handleClear(),
              children: confirmClear ? "\u786E\u8BA4\u6E05\u7A7A?" : "\u6E05\u7A7A\u65E5\u5FD7"
            }
          )
        ] })
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "abap-mcp-list", children: !monitorEnabled && events.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-diff-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "abap-diff-empty-icon", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("svg", { width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M12 20h9M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z", strokeLinecap: "round", strokeLinejoin: "round" }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 14, fontWeight: 600 }, children: "MCP \u884C\u4E3A\u76D1\u63A7\u5F53\u524D\u5DF2\u6682\u505C" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { children: "\u70B9\u51FB\u53F3\u4E0A\u89D2\u300C\u5F00\u542F\u76D1\u63A7\u300D\u540E\uFF0CAI \u8C03\u7528\u7684\u6BCF\u4E2A MCP \u5DE5\u5177\u3001\u610F\u56FE\u4E0E\u7ED3\u679C\u90FD\u4F1A\u5B9E\u65F6\u8BB0\u5F55\u5728\u6B64\u3002" })
    ] }) : loading && events.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "abap-diff-empty", children: "\u6B63\u5728\u52A0\u8F7D MCP \u8C03\u7528\u884C\u4E3A\u8BB0\u5F55\u2026" }) : filteredEvents.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-diff-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "abap-diff-empty-icon", children: /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("svg", { width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", "aria-hidden": "true", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("circle", { cx: "11", cy: "11", r: "7" }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("path", { d: "M21 21l-4.35-4.35", strokeLinecap: "round" })
      ] }) }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { style: { fontSize: 14, fontWeight: 600 }, children: "\u6682\u65E0\u5339\u914D\u7684 MCP \u8C03\u7528\u8BB0\u5F55" }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { children: "\u5F53 AI \u8C03\u7528\u4EFB\u4F55 abap-adt \u6216\u5176\u4ED6 MCP \u5DE5\u5177\u65F6\uFF0C\u8FD9\u91CC\u4F1A\u5B9E\u65F6\u5C55\u793A\u8C03\u7528\u5DE5\u5177\u3001\u76EE\u7684\u3001\u76EE\u6807\u5BF9\u8C61\u4E0E\u53C2\u6570\u7ED3\u679C\u3002" })
    ] }) : layoutMode === "waterfall" ? waterfallGroups.map((grp) => /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-waterfall-group", children: [
      /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { className: "abap-mcp-waterfall-head", children: [
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, minWidth: 0 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("span", { className: "abap-diff-turn-badge", children: grp.turnLabel }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("strong", { className: "abap-mcp-waterfall-title", title: grp.title, children: grp.title })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("div", { style: { display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "abap-diff-meta-pill", children: [
            grp.events.length,
            " \u6B65"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "abap-diff-meta-pill", children: [
            "\u7D2F\u8BA1 ",
            grp.totalDurationMs,
            " ms"
          ] }),
          grp.errorCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime3.jsxs)("span", { className: "abap-mcp-status-pill error", children: [
            grp.errorCount,
            " \u5931\u8D25"
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: "abap-mcp-waterfall-steps", children: grp.events.map((ev, idx) => renderEventCard(ev, idx + 1)) })
    ] }, grp.key)) : filteredEvents.map((ev) => renderEventCard(ev)) })
  ] });
}

// src/client/styles.ts
var STYLE_ID = "dsh-abap-diff-styles";
var CSS = `
.abap-diff-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1, transparent));
  color: var(--dsw-alias-label-primary, inherit);
  font-family: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif);
  font-size: 13px;
  -webkit-app-region: no-drag;
}

.abap-diff-root *,
.abap-diff-root *::before,
.abap-diff-root *::after {
  box-sizing: border-box;
}

.abap-diff-root ::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.abap-diff-root ::-webkit-scrollbar-track {
  background: transparent;
}
.abap-diff-root ::-webkit-scrollbar-thumb {
  background: rgba(128, 128, 128, 0.28);
  border-radius: 999px;
}
.abap-diff-root ::-webkit-scrollbar-thumb:hover {
  background: rgba(128, 128, 128, 0.45);
}

/* \u2500\u2500 Top Primary Header \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-topbar {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-bg-layer-1, transparent);
  flex-wrap: wrap;
}

.abap-diff-topbar-left,
.abap-diff-topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-diff-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-right: 4px;
}

.abap-diff-brand-icon {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, rgba(59, 130, 246, 0.18), rgba(14, 165, 233, 0.12));
  color: #3b82f6;
  border: 1px solid rgba(59, 130, 246, 0.28);
}

.abap-diff-brand-title {
  font-size: 14px;
  font-weight: 650;
  letter-spacing: -0.01em;
}

.abap-diff-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
}

.abap-diff-status-badge.recording {
  background: rgba(34, 197, 94, 0.14);
  color: #22c55e;
  border-color: rgba(34, 197, 94, 0.35);
}

.abap-diff-status-badge.auto {
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  border-color: rgba(59, 130, 246, 0.3);
}

.abap-diff-status-badge.idle {
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.08));
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-diff-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.abap-diff-dot.pulse {
  animation: abapDiffPulse 1.6s ease-in-out infinite;
  box-shadow: 0 0 0 2px rgba(34, 197, 94, 0.2);
}

@keyframes abapDiffPulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.45; transform: scale(0.82); }
}

/* \u2500\u2500 Sub Toolbar (Diff Mode Controls) \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-subbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  flex-wrap: wrap;
}

.abap-diff-subbar-left,
.abap-diff-subbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

/* \u2500\u2500 Buttons, Inputs, Segmented Controls \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 29px;
  padding: 0 11px;
  border-radius: var(--dsw-radius-sm, 7px);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-primary, inherit);
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.08s ease;
  white-space: nowrap;
}

.abap-diff-btn.sm {
  height: 25px;
  padding: 0 9px;
  font-size: 11px;
}

.abap-diff-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
  border-color: var(--dsw-alias-border-l4, rgba(128, 128, 128, 0.36));
}

.abap-diff-btn:active:not(:disabled) {
  transform: translateY(0.5px);
}

.abap-diff-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}

.abap-diff-btn.primary {
  background: var(--dsw-alias-button-primary-fill, #2563eb);
  border-color: transparent;
  color: var(--dsw-alias-label-primary-foreground, #ffffff);
  box-shadow: 0 1px 2px rgba(37, 99, 235, 0.25);
}

.abap-diff-btn.primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover, #1d4ed8);
}

.abap-diff-btn.danger {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.32);
  color: #ef4444;
}

.abap-diff-btn.danger:hover:not(:disabled) {
  background: rgba(239, 68, 68, 0.2);
}

.abap-diff-btn.active {
  background: rgba(59, 130, 246, 0.14);
  border-color: rgba(59, 130, 246, 0.42);
  color: #3b82f6;
}

.abap-diff-select {
  height: 29px;
  padding: 0 10px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.25));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  max-width: 280px;
  outline: none;
  cursor: pointer;
}

.abap-diff-select:focus {
  border-color: #3b82f6;
}

.abap-diff-segmented {
  display: inline-flex;
  align-items: center;
  height: 28px;
  box-sizing: border-box;
  padding: 2px;
  gap: 2px;
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.09));
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
}

.abap-diff-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #8b949e);
  padding: 2px 9px;
  height: 100%;
  font-size: 11.5px;
  border-radius: 5px;
  cursor: pointer;
  font-weight: 500;
  transition: background 0.14s ease, color 0.14s ease;
  white-space: nowrap;
}

.abap-diff-seg-btn:hover:not(.active) {
  color: var(--dsw-alias-label-primary, inherit);
}

.abap-diff-seg-btn.active {
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.12));
  color: var(--dsw-alias-label-primary, inherit);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  font-weight: 600;
}

.abap-diff-count-pill {
  padding: 0 6px;
  height: 16px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  background: rgba(59, 130, 246, 0.15);
  color: #3b82f6;
}

/* \u2500\u2500 Settings Drawer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-settings-drawer {
  padding: 12px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 12px;
}

.abap-diff-settings-card {
  padding: 10px 12px;
  border-radius: var(--dsw-radius-md, 9px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.03));
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-diff-settings-card-title {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--dsw-alias-label-tertiary, #8b949e);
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
  width: 34px;
  height: 19px;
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
  background: rgba(128, 128, 128, 0.32);
  transition: background 0.16s ease;
}

.abap-diff-switch-track::after {
  content: '';
  position: absolute;
  left: 2px;
  top: 2px;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 0.16s ease;
}

.abap-diff-switch input:checked + .abap-diff-switch-track {
  background: #2563eb;
}

.abap-diff-switch input:checked + .abap-diff-switch-track::after {
  transform: translateX(15px);
}

.abap-diff-settings-number {
  width: 64px;
  height: 25px;
  padding: 0 7px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.28));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.08));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
}

.abap-diff-settings-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #22c55e;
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
  width: 320px;
  min-width: 250px;
  max-width: 390px;
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--dsw-alias-bg-layer-1, transparent);
}

.abap-diff-sidebar-top {
  padding: 10px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-diff-search-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.abap-diff-search-icon {
  position: absolute;
  left: 9px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  pointer-events: none;
  display: inline-flex;
}

.abap-diff-search {
  width: 100%;
  height: 30px;
  padding: 0 28px 0 28px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.22));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  outline: none;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.abap-diff-search:focus {
  border-color: #3b82f6;
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.14);
}

.abap-diff-search-clear {
  position: absolute;
  right: 6px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  cursor: pointer;
  font-size: 13px;
  line-height: 1;
  padding: 2px 4px;
  border-radius: 4px;
}

.abap-diff-search-clear:hover {
  background: rgba(128, 128, 128, 0.15);
}

.abap-diff-inactive-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 7px 10px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid rgba(245, 158, 11, 0.35);
  background: rgba(245, 158, 11, 0.11);
  color: #f59e0b;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}

.abap-diff-inactive-banner:hover {
  background: rgba(245, 158, 11, 0.17);
}

.abap-diff-inactive-banner.active {
  background: rgba(245, 158, 11, 0.24);
  border-color: rgba(245, 158, 11, 0.68);
}

.abap-diff-tree {
  flex: 1;
  overflow-y: auto;
  padding: 8px 6px;
}

.abap-diff-group-card {
  margin-bottom: 10px;
}

.abap-diff-group-header {
  padding: 5px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, #8b949e);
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
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  margin-right: 5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-diff-file-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  text-align: left;
  border: 1px solid transparent;
  border-radius: var(--dsw-radius-sm, 7px);
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  padding: 7px 9px;
  margin-bottom: 2px;
  cursor: pointer;
  font-size: 12px;
  transition: background 0.12s ease, border-color 0.12s ease;
}

.abap-diff-file-row:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.08));
}

.abap-diff-file-row.selected {
  background: rgba(59, 130, 246, 0.12);
  border-color: rgba(59, 130, 246, 0.28);
}

.abap-diff-file-row.selected::before {
  content: '';
  position: absolute;
  left: 0;
  top: 6px;
  bottom: 6px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: #3b82f6;
}

.abap-diff-kind-tag {
  width: 20px;
  height: 20px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-diff-kind-A { background: rgba(34, 197, 94, 0.16); color: #22c55e; border: 1px solid rgba(34, 197, 94, 0.28); }
.abap-diff-kind-M { background: rgba(245, 158, 11, 0.16); color: #f59e0b; border: 1px solid rgba(245, 158, 11, 0.28); }
.abap-diff-kind-D { background: rgba(239, 68, 68, 0.16); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.28); }

.abap-diff-file-main {
  flex: 1;
  min-width: 0;
}

.abap-diff-file-name {
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}

.abap-diff-file-sub {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  display: flex;
  align-items: center;
  gap: 5px;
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
  gap: 5px;
  font-size: 11px;
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  flex-shrink: 0;
}

.abap-diff-stat-add { color: #22c55e; }
.abap-diff-stat-del { color: #ef4444; }

.abap-diff-blocks {
  display: inline-flex;
  gap: 2px;
}
.abap-diff-block-unit {
  width: 6px;
  height: 6px;
  border-radius: 1.5px;
  background: rgba(128, 128, 128, 0.25);
}
.abap-diff-block-unit.add { background: #22c55e; }
.abap-diff-block-unit.del { background: #ef4444; }

/* \u2500\u2500 Diff Viewer \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-viewer {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--dsw-alias-markdown-code-block, var(--dsw-alias-bg-base, transparent));
}

.abap-diff-viewer-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-bg-layer-1, transparent);
}

.abap-diff-viewer-title {
  font-size: 13px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-diff-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 500;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-secondary, inherit);
}

.abap-diff-meta-pill.active-ok {
  color: #22c55e;
  border-color: rgba(34, 197, 94, 0.35);
  background: rgba(34, 197, 94, 0.1);
}

.abap-diff-meta-pill.active-warn {
  color: #f59e0b;
  border-color: rgba(245, 158, 11, 0.38);
  background: rgba(245, 158, 11, 0.11);
}

.abap-diff-meta-pill.external {
  color: #a855f7;
  border-color: rgba(168, 85, 247, 0.32);
  background: rgba(168, 85, 247, 0.1);
}

.abap-diff-meta-pill.drift {
  color: #f97316;
  border-color: rgba(249, 115, 22, 0.38);
  background: rgba(249, 115, 22, 0.12);
}

.abap-diff-drift-tag {
  display: inline-flex;
  align-items: center;
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  color: #f97316;
  background: rgba(249, 115, 22, 0.14);
  border: 1px solid rgba(249, 115, 22, 0.3);
}

.abap-diff-quality-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid rgba(239, 68, 68, 0.32);
  background: rgba(239, 68, 68, 0.09);
  color: #ef4444;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.abap-diff-quality-banner.active {
  background: rgba(239, 68, 68, 0.2);
  border-color: rgba(239, 68, 68, 0.6);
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
  padding: 0 5px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 600;
  border: 1px solid transparent;
}

.abap-quality-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 600;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
}

.abap-quality-pill:disabled {
  cursor: default;
}

.abap-quality-mini.status-pass,
.abap-quality-pill.status-pass {
  color: #22c55e;
  background: rgba(34, 197, 94, 0.12);
  border-color: rgba(34, 197, 94, 0.3);
}

.abap-quality-mini.status-warn,
.abap-quality-pill.status-warn {
  color: #f59e0b;
  background: rgba(245, 158, 11, 0.12);
  border-color: rgba(245, 158, 11, 0.32);
}

.abap-quality-mini.status-fail,
.abap-quality-mini.status-error,
.abap-quality-pill.status-fail,
.abap-quality-pill.status-error {
  color: #ef4444;
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.34);
}

.abap-quality-mini.stale,
.abap-quality-pill.stale {
  opacity: 0.65;
  border-style: dashed;
}

.abap-quality-stale-tag {
  font-size: 9.5px;
  padding: 0 3px;
  border-radius: 3px;
  background: rgba(128, 128, 128, 0.18);
}

.abap-diff-hunk-nav {
  display: inline-flex;
  align-items: center;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  overflow: hidden;
  height: 28px;
}

.abap-diff-hunk-btn {
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  cursor: pointer;
  padding: 0 8px;
  height: 100%;
  font-size: 11px;
  font-weight: 500;
}

.abap-diff-hunk-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
}

.abap-diff-hunk-counter {
  font-size: 11px;
  padding: 0 7px;
  color: var(--dsw-alias-label-secondary, #8b949e);
  border-left: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-diff-code-scroll {
  flex: 1;
  overflow: auto;
  min-height: 0;
  font-family: "JetBrains Mono", "Cascadia Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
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
  padding: 5px 10px;
  font-size: 11px;
  font-weight: 600;
  text-align: left;
  color: var(--dsw-alias-label-secondary, #8b949e);
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.1));
  backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.abap-diff-ln {
  width: 48px;
  min-width: 48px;
  padding: 0 8px;
  text-align: right;
  user-select: none;
  color: var(--dsw-alias-label-tertiary, #6e7681);
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  vertical-align: top;
  font-size: 11px;
}

.abap-diff-sign {
  width: 22px;
  min-width: 22px;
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
  border-right: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.22));
}

.abap-diff-line-add {
  background: rgba(34, 197, 94, 0.13);
}
.abap-diff-line-add.abap-diff-ln {
  background: rgba(34, 197, 94, 0.18);
  color: #22c55e;
}
.abap-diff-line-add .abap-diff-sign { color: #22c55e; font-weight: 700; }

.abap-diff-line-del {
  background: rgba(239, 68, 68, 0.13);
}
.abap-diff-line-del.abap-diff-ln {
  background: rgba(239, 68, 68, 0.18);
  color: #ef4444;
}
.abap-diff-line-del .abap-diff-sign { color: #ef4444; font-weight: 700; }

.abap-diff-line-empty {
  background: repeating-linear-gradient(
    -45deg,
    rgba(128, 128, 128, 0.04),
    rgba(128, 128, 128, 0.04) 4px,
    rgba(128, 128, 128, 0.08) 4px,
    rgba(128, 128, 128, 0.08) 8px
  );
}

.abap-diff-inline-add {
  background: rgba(34, 197, 94, 0.34);
  border-radius: 3px;
  padding: 1px 1px;
}

.abap-diff-inline-del {
  background: rgba(239, 68, 68, 0.34);
  border-radius: 3px;
  padding: 1px 1px;
}

.abap-diff-gap-row td {
  background: rgba(59, 130, 246, 0.06);
  color: var(--dsw-alias-label-secondary, #8b949e);
  padding: 5px 12px;
  font-size: 11px;
  text-align: center;
  border-top: 1px dashed rgba(59, 130, 246, 0.22);
  border-bottom: 1px dashed rgba(59, 130, 246, 0.22);
  font-family: var(--dsw-font-family, system-ui, sans-serif);
}

.abap-diff-gap-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid rgba(59, 130, 246, 0.25);
  background: rgba(59, 130, 246, 0.09);
  color: #3b82f6;
  cursor: pointer;
  font-size: 11px;
  font-weight: 500;
  transition: background 0.14s ease;
}

.abap-diff-gap-pill:hover {
  background: rgba(59, 130, 246, 0.18);
}

/* Theme-balanced ABAP / CDS / JSON syntax highlighting (works cleanly in light & dark modes) */
.abap-tok-keyword { color: #3b82f6; font-weight: 600; }
.abap-tok-comment { color: #8b949e; font-style: italic; }
.abap-tok-string { color: #10b981; }
.abap-tok-number { color: #f59e0b; }
.abap-tok-annotation { color: #a855f7; font-weight: 500; }

/* \u2500\u2500 Empty State \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 32px;
  text-align: center;
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-diff-empty-icon {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.08));
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  color: #3b82f6;
}

/* \u2500\u2500 Header Pill \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-header-pill-wrap {
  display: inline-flex;
  align-items: center;
  border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.25));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.07));
  overflow: hidden;
  height: 27px;
}

.abap-header-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 100%;
  padding: 0 10px;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease;
}

.abap-header-pill-btn + .abap-header-pill-btn {
  border-left: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
}

.abap-header-pill-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
}

.abap-header-pill-btn.recording {
  background: rgba(34, 197, 94, 0.14);
  color: #22c55e;
}

.abap-header-pill-btn.auto {
  color: #3b82f6;
}

/* \u2500\u2500 Footer Bar \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-diff-footer-bar {
  padding: 6px 16px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary, #8b949e);
  border-top: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  background: var(--dsw-alias-bg-layer-1, transparent);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.abap-diff-conv-badge {
  display: inline-block;
  max-width: 110px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 500;
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  flex-shrink: 0;
}

.abap-diff-failed-box {
  margin: 8px 4px 4px;
  padding: 9px 10px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid rgba(239, 68, 68, 0.3);
  background: rgba(239, 68, 68, 0.08);
}

/* \u2500\u2500 MCP Behavior Monitor \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-mcp-root {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--dsw-alias-bg-base, transparent);
}

.abap-mcp-header {
  padding: 12px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.03));
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.abap-mcp-stats-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 8px;
}

.abap-mcp-stat-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--dsw-radius-md, 9px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}

.abap-mcp-stat-num {
  font-size: 17px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.abap-mcp-stat-label {
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-mcp-filters-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.abap-mcp-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.abap-mcp-item {
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  border-left: 3px solid #22c55e;
  border-radius: var(--dsw-radius-md, 9px);
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.03));
  overflow: hidden;
  transition: border-color 0.14s ease, box-shadow 0.14s ease;
}

.abap-mcp-item:hover {
  border-color: var(--dsw-alias-border-l4, rgba(128, 128, 128, 0.34));
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.abap-mcp-item.status-running {
  border-left-color: #3b82f6;
}

.abap-mcp-item.status-error {
  border-left-color: #ef4444;
}

.abap-mcp-item-main {
  padding: 10px 13px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.abap-mcp-item-main:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.05));
}

.abap-mcp-item-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.abap-mcp-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}

.abap-mcp-status-pill.running {
  background: rgba(59, 130, 246, 0.14);
  color: #3b82f6;
}

.abap-mcp-status-pill.success {
  background: rgba(34, 197, 94, 0.13);
  color: #22c55e;
}

.abap-mcp-status-pill.error {
  background: rgba(239, 68, 68, 0.14);
  color: #ef4444;
}

.abap-mcp-cat-pill {
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(128, 128, 128, 0.12);
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-mcp-cat-pill.cat-write,
.abap-mcp-cat-pill.cat-create {
  background: rgba(245, 158, 11, 0.15);
  color: #f59e0b;
}

.abap-mcp-cat-pill.cat-delete {
  background: rgba(239, 68, 68, 0.15);
  color: #ef4444;
}

.abap-mcp-cat-pill.cat-activate {
  background: rgba(34, 197, 94, 0.15);
  color: #22c55e;
}

.abap-mcp-cat-pill.cat-read,
.abap-mcp-cat-pill.cat-search {
  background: rgba(59, 130, 246, 0.14);
  color: #3b82f6;
}

.abap-mcp-cat-pill.cat-test,
.abap-mcp-cat-pill.cat-transport {
  background: rgba(168, 85, 247, 0.14);
  color: #a855f7;
}

.abap-mcp-purpose {
  font-size: 13px;
  font-weight: 600;
}

.abap-mcp-right-meta {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.abap-mcp-item-sub {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary, #8b949e);
}

.abap-mcp-tool-badge {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 5px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.07));
}

.abap-mcp-prompt-ref {
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-mcp-item-detail {
  padding: 10px 13px;
  border-top: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 10px;
}

.abap-mcp-detail-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary, #8b949e);
  margin-bottom: 5px;
}

.abap-mcp-pre {
  margin: 0;
  padding: 9px 11px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-markdown-code-block, var(--dsw-alias-bg-base, rgba(0, 0, 0, 0.12)));
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 220px;
  overflow: auto;
}

.abap-mcp-pre.is-error {
  border-color: rgba(239, 68, 68, 0.35);
  color: #ef4444;
}

/* \u2500\u2500 Custom Select Dropdown \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-cselect {
  position: relative;
  display: inline-flex;
  min-width: 0;
  z-index: 40;
}

.abap-cselect.open {
  z-index: 90;
}

.abap-cselect.full {
  width: 100%;
  display: flex;
}

.abap-cselect-trigger {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  height: 30px;
  padding: 0 9px 0 10px;
  border-radius: var(--dsw-radius-sm, 8px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  min-width: 0;
  transition: border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease;
}

.abap-cselect-trigger:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
  border-color: var(--dsw-alias-border-l4, rgba(128, 128, 128, 0.38));
}

.abap-cselect.open .abap-cselect-trigger {
  border-color: #3b82f6;
  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.15);
}

.abap-cselect-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-cselect-badge {
  padding: 1px 6px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 500;
  background: var(--dsw-alias-bg-layer-3, rgba(128, 128, 128, 0.12));
  color: var(--dsw-alias-label-secondary, #6b7280);
  white-space: nowrap;
  flex-shrink: 0;
}

.abap-cselect-chevron {
  color: var(--dsw-alias-label-tertiary, #8b949e);
  flex-shrink: 0;
  transition: transform 0.15s ease;
}

.abap-cselect-chevron.open {
  transform: rotate(180deg);
}

.abap-cselect-menu {
  position: absolute;
  top: calc(100% + 5px);
  z-index: 120;
  max-width: min(460px, 92vw);
  max-height: 300px;
  overflow-y: auto;
  padding: 5px;
  border-radius: var(--dsw-radius-panel, 11px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.2));
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  backdrop-filter: blur(18px);
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-cselect-menu.align-left {
  left: 0;
}

.abap-cselect-menu.align-right {
  right: 0;
}

.abap-cselect-empty {
  padding: 12px;
  font-size: 12px;
  text-align: center;
  color: var(--dsw-alias-label-tertiary, #8b949e);
}

.abap-cselect-item {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 7px 9px;
  border: none;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background 0.1s ease;
}

.abap-cselect-item.hovered,
.abap-cselect-item:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.1));
}

.abap-cselect-item.selected {
  background: rgba(59, 130, 246, 0.12);
  color: #3b82f6;
  font-weight: 600;
}

.abap-cselect-item.selected .abap-cselect-badge {
  background: rgba(59, 130, 246, 0.16);
  color: #3b82f6;
}

.abap-cselect-item-check {
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #3b82f6;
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
  font-size: 11px;
  opacity: 0.72;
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
  padding: 7px 16px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.16));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.04));
  flex-wrap: wrap;
}

.abap-diff-find-hit {
  background: rgba(245, 158, 11, 0.36);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.abap-diff-find-hit.active {
  background: rgba(245, 158, 11, 0.78);
  outline: 1.5px solid #f59e0b;
}

.abap-diff-chunk-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 12px 16px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary, #8b949e);
  border-top: 1px dashed var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.03));
}

/* \u2500\u2500 MCP Hotspot & Waterfall View \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500 */
.abap-mcp-hotspot-bar {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
  padding: 7px 11px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid rgba(245, 158, 11, 0.32);
  background: rgba(245, 158, 11, 0.09);
  color: #f59e0b;
}

.abap-mcp-hotspot-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid rgba(245, 158, 11, 0.4);
  background: rgba(245, 158, 11, 0.12);
  color: inherit;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.abap-mcp-hotspot-chip:hover {
  background: rgba(245, 158, 11, 0.22);
}

.abap-mcp-waterfall-group {
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.18));
  border-radius: var(--dsw-radius-md, 10px);
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.03));
  overflow: hidden;
}

.abap-mcp-waterfall-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 13px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.15));
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}

.abap-mcp-waterfall-title {
  font-size: 12.5px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.abap-mcp-waterfall-steps {
  padding: 8px 10px 10px 18px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  border-left: 2px solid rgba(59, 130, 246, 0.25);
  margin-left: 14px;
}

.abap-mcp-step-num {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  font-weight: 700;
  color: var(--dsw-alias-label-tertiary, #8b949e);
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
  height: 28px;
  border-radius: var(--dsw-radius-sm, 7px);
  border: 1px solid var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.24));
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.06));
  overflow: hidden;
}

.abap-diff-group-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 100%;
  padding: 0 9px;
  border: none;
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.15));
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.14s ease, color 0.14s ease;
}

.abap-diff-group-btn:last-child {
  border-right: none;
}

.abap-diff-group-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.13));
}

.abap-diff-group-btn.active {
  background: rgba(59, 130, 246, 0.14);
  color: #3b82f6;
  font-weight: 600;
}

.abap-diff-group-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.abap-diff-group-btn.icon-only {
  padding: 0 7px;
}

.abap-diff-btn.sm {
  height: 28px;
  padding: 0 9px;
  font-size: 11.5px;
}

.abap-diff-btn.accent {
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.14), rgba(99, 102, 241, 0.14));
  border-color: rgba(59, 130, 246, 0.38);
  color: #2563eb;
  font-weight: 600;
}

.abap-diff-btn.accent:hover:not(:disabled) {
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.22), rgba(99, 102, 241, 0.22));
  border-color: rgba(59, 130, 246, 0.55);
}

.abap-diff-btn.copied {
  color: #16a34a;
  border-color: rgba(34, 197, 94, 0.4);
  background: rgba(34, 197, 94, 0.1);
}

.abap-diff-menu-wrap {
  position: relative;
  display: inline-flex;
}

.abap-diff-menu-popover {
  position: absolute;
  top: calc(100% + 5px);
  right: 0;
  min-width: 176px;
  padding: 5px;
  border-radius: var(--dsw-radius-panel, 11px);
  border: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.22));
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  backdrop-filter: blur(18px);
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
  z-index: 120;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.abap-diff-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 6px 9px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary, inherit);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.abap-diff-menu-item:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.12));
}

.abap-diff-menu-hint {
  font-size: 10px;
  opacity: 0.6;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

@keyframes abap-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.abap-spin {
  animation: abap-spin 0.9s linear infinite;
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
var import_jsx_runtime4 = require("react/jsx-runtime");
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
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("label", { className: "abap-diff-switch-row", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: label }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-switch", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
        "input",
        {
          type: "checkbox",
          disabled,
          checked,
          onChange: (e) => onChange(e.target.checked)
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-switch-track" })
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
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-blocks", "aria-hidden": "true", children: blocks.map((kind, idx) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
    "span",
    {
      className: `abap-diff-block-unit ${kind === "add" ? "add" : kind === "del" ? "del" : ""}`
    },
    idx
  )) });
}
function AbapDiffWorkbench() {
  ensureAbapDiffStyles();
  const [snapshot, setSnapshot] = (0, import_react4.useState)(getTrackerSnapshot);
  const [activeTab, setActiveTab] = (0, import_react4.useState)("diff");
  const [sessions, setSessions] = (0, import_react4.useState)([]);
  const [onlyChangedSessions, setOnlyChangedSessions] = (0, import_react4.useState)(readInitialOnlyChanged);
  const [onlyInactive, setOnlyInactive] = (0, import_react4.useState)(false);
  const [onlyQualityIssue, setOnlyQualityIssue] = (0, import_react4.useState)(false);
  const [focusMcpEventId, setFocusMcpEventId] = (0, import_react4.useState)(null);
  const [selectedSessionId, setSelectedSessionId] = (0, import_react4.useState)(null);
  const [sessionDetail, setSessionDetail] = (0, import_react4.useState)(null);
  const [selectedConversationId, setSelectedConversationId] = (0, import_react4.useState)("all");
  const [groupMode, setGroupMode] = (0, import_react4.useState)("turns");
  const [filterText, setFilterText] = (0, import_react4.useState)("");
  const [selection, setSelection] = (0, import_react4.useState)(null);
  const [diffDetail, setDiffDetail] = (0, import_react4.useState)(null);
  const [diffLoading, setDiffLoading] = (0, import_react4.useState)(false);
  const [diffError, setDiffError] = (0, import_react4.useState)(null);
  const [busyAction, setBusyAction] = (0, import_react4.useState)(false);
  const [reconciling, setReconciling] = (0, import_react4.useState)(false);
  const [reconcileNotice, setReconcileNotice] = (0, import_react4.useState)(null);
  const [confirmDeleteSession, setConfirmDeleteSession] = (0, import_react4.useState)(false);
  const [copiedRepo, setCopiedRepo] = (0, import_react4.useState)(false);
  const [exportNotice, setExportNotice] = (0, import_react4.useState)(null);
  const [showSettings, setShowSettings] = (0, import_react4.useState)(false);
  const [maxSessionsInput, setMaxSessionsInput] = (0, import_react4.useState)("50");
  const [maxMcpEventsInput, setMaxMcpEventsInput] = (0, import_react4.useState)("300");
  const [storageStats, setStorageStats] = (0, import_react4.useState)(null);
  const [settingsBusy, setSettingsBusy] = (0, import_react4.useState)(false);
  const [settingsNotice, setSettingsNotice] = (0, import_react4.useState)(null);
  const pendingFocusRef = (0, import_react4.useRef)(null);
  const pendingJumpRef = (0, import_react4.useRef)(null);
  (0, import_react4.useEffect)(() => {
    if (!confirmDeleteSession) return;
    const t = setTimeout(() => setConfirmDeleteSession(false), 3e3);
    return () => clearTimeout(t);
  }, [confirmDeleteSession]);
  (0, import_react4.useEffect)(() => {
    setConfirmDeleteSession(false);
  }, [selectedSessionId]);
  (0, import_react4.useEffect)(() => {
    setSnapshot(getTrackerSnapshot());
    return subscribeTrackerState(() => {
      setSnapshot(getTrackerSnapshot());
    });
  }, []);
  const state = snapshot.state;
  const version = state?.version ?? 0;
  const diffVersion = state?.diffVersion ?? version;
  const mcpVersion = state?.mcpVersion ?? version;
  (0, import_react4.useEffect)(() => {
    if (state?.settings) {
      setMaxSessionsInput(String(state.settings.maxSessions));
      setMaxMcpEventsInput(String(state.settings.maxMcpEvents ?? 300));
    }
  }, [state?.settings?.maxSessions, state?.settings?.maxMcpEvents]);
  const loadStorageStats = (0, import_react4.useCallback)(async () => {
    try {
      const res = await abapDiffApi.getStorageStats();
      setStorageStats(res.stats);
    } catch {
    }
  }, []);
  (0, import_react4.useEffect)(() => {
    if (showSettings) {
      void loadStorageStats();
    }
  }, [showSettings, diffVersion, loadStorageStats]);
  (0, import_react4.useEffect)(() => {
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
  const visibleSessions = (0, import_react4.useMemo)(
    () => filterVisibleSessions(sessions, onlyChangedSessions),
    [sessions, onlyChangedSessions]
  );
  const emptyClosedCount = (0, import_react4.useMemo)(() => countEmptyClosedSessions(sessions), [sessions]);
  const reloadSessions = (0, import_react4.useCallback)(async () => {
    try {
      const res = await abapDiffApi.listSessions();
      setSessions(res.sessions);
    } catch {
    }
  }, []);
  (0, import_react4.useEffect)(() => {
    setSelectedSessionId(
      (prev) => resolveSelectedSessionId(visibleSessions, prev, state?.activeSessionId)
    );
  }, [visibleSessions, state?.activeSessionId]);
  (0, import_react4.useEffect)(() => {
    void reloadSessions();
  }, [diffVersion, reloadSessions]);
  (0, import_react4.useEffect)(() => {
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
  (0, import_react4.useEffect)(() => {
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
  const conversationLabelMap = (0, import_react4.useMemo)(() => {
    const map = /* @__PURE__ */ new Map();
    for (const c of conversations) {
      map.set(c.dshSessionId, c.title);
    }
    return map;
  }, [conversations]);
  const activeConversation = (0, import_react4.useMemo)(() => {
    if (selectedConversationId === "all") return null;
    return conversations.find((c) => c.dshSessionId === selectedConversationId) ?? null;
  }, [conversations, selectedConversationId]);
  const effectiveSessionFiles = (0, import_react4.useMemo)(() => {
    if (!sessionDetail) return [];
    if (selectedConversationId === "all") return sessionDetail.files;
    return activeConversation?.files ?? [];
  }, [sessionDetail, selectedConversationId, activeConversation]);
  const inactiveCount = (0, import_react4.useMemo)(
    () => effectiveSessionFiles.filter((f) => f.active === false).length,
    [effectiveSessionFiles]
  );
  const qualityIssueCount = (0, import_react4.useMemo)(
    () => effectiveSessionFiles.filter((f) => {
      const badges = [f.quality?.syntax, f.quality?.atc, f.quality?.unitTest];
      return badges.some((b) => b && (b.status === "fail" || b.status === "error" || b.status === "warn" || b.stale));
    }).length,
    [effectiveSessionFiles]
  );
  (0, import_react4.useEffect)(() => {
    if (inactiveCount === 0 && onlyInactive) {
      setOnlyInactive(false);
    }
  }, [inactiveCount, onlyInactive]);
  (0, import_react4.useEffect)(() => {
    if (qualityIssueCount === 0 && onlyQualityIssue) {
      setOnlyQualityIssue(false);
    }
  }, [qualityIssueCount, onlyQualityIssue]);
  (0, import_react4.useEffect)(() => {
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
  (0, import_react4.useEffect)(() => {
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
  const matchesFilter = (0, import_react4.useCallback)(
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
  const selectedRecord = (0, import_react4.useMemo)(() => {
    if (!sessionDetail || !selection) return null;
    if (selection.turn !== "all") {
      const turn = sessionDetail.turns.find((t) => String(t.turnIndex) === selection.turn);
      const found = turn?.files.find((f) => f.filePath === selection.filePath);
      if (found) return found;
    }
    return effectiveSessionFiles.find((f) => f.filePath === selection.filePath) ?? null;
  }, [sessionDetail, selection, effectiveSessionFiles]);
  const groupedSessionFiles = (0, import_react4.useMemo)(() => {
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
  const turnGroups = (0, import_react4.useMemo)(() => {
    if (!sessionDetail) return [];
    return [...sessionDetail.turns].filter(
      (t) => selectedConversationId === "all" ? true : (t.dshSessionId || "__unscoped__") === selectedConversationId
    ).reverse().map((t) => ({
      ...t,
      files: t.files.filter(matchesFilter)
    })).filter((t) => t.files.length > 0);
  }, [sessionDetail, selectedConversationId, matchesFilter]);
  const visibleFailedCalls = (0, import_react4.useMemo)(() => {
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
  const handleConsumeFocusEvent = (0, import_react4.useCallback)(() => {
    setFocusMcpEventId(null);
  }, []);
  const totalAdds = effectiveSessionFiles.reduce((s, f) => s + f.additions, 0);
  const totalDels = effectiveSessionFiles.reduce((s, f) => s + f.deletions, 0);
  const visibleTurnsCount = selectedConversationId === "all" ? sessionDetail?.turns.length ?? 0 : activeConversation?.turnsCount ?? 0;
  const sessionOptions = (0, import_react4.useMemo)(
    () => visibleSessions.map((s) => ({
      value: s.id,
      label: s.title,
      badge: `${s.filesCount} \u5BF9\u8C61 \xB7 +${s.additions}/-${s.deletions}`,
      dotColor: s.status === "recording" ? "#22c55e" : void 0
    })),
    [visibleSessions]
  );
  const conversationOptions = (0, import_react4.useMemo)(
    () => [
      {
        value: "all",
        label: "\u5168\u90E8\u5BF9\u8BDD",
        badge: `${conversations.length} \u4E2A`
      },
      ...conversations.map((c) => ({
        value: c.dshSessionId,
        label: c.title,
        badge: `${c.filesCount} \u5BF9\u8C61 \xB7 +${c.additions}/-${c.deletions}`
      }))
    ],
    [conversations]
  );
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-root", children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-topbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-topbar-left", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-brand", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-brand-icon", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("svg", { width: "15", height: "15", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "4", cy: "4", r: "1.75" }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "4", cy: "12", r: "1.75" }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "12", cy: "6", r: "1.75" }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M4 5.75v4.5M12 7.75c0 2.5-2.5 2.75-8 2.75" })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-brand-title", children: "ABAP Diff" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
            "span",
            {
              className: `abap-diff-status-badge ${state?.recording ? "recording" : state?.settings?.autoStart ? "auto" : "idle"}`,
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `abap-diff-dot ${state?.recording ? "pulse" : ""}` }),
                state?.recording ? "\u8FFD\u8E2A\u4E2D" : state?.settings?.autoStart ? "\u81EA\u52A8\u5F85\u547D" : "\u672A\u542F\u52A8"
              ]
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-segmented", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${activeTab === "diff" ? "active" : ""}`,
              onClick: () => setActiveTab("diff"),
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u4EE3\u7801 Diff" }),
                effectiveSessionFiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-count-pill", children: effectiveSessionFiles.length })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${activeTab === "mcp" ? "active" : ""}`,
              onClick: () => setActiveTab("mcp"),
              children: [
                (state?.runningMcpCount ?? 0) > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-dot pulse", style: { color: "#3b82f6" } }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "MCP \u884C\u4E3A\u76D1\u63A7" }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-count-pill", children: state?.mcpEventsCount ?? 0 })
              ]
            }
          )
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-topbar-right", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          "button",
          {
            type: "button",
            disabled: busyAction,
            className: `abap-diff-btn ${state?.recording ? "danger" : "primary"}`,
            onClick: () => void handleToggleTracking(),
            children: state?.recording ? "\u5173\u95ED\u8FFD\u8E2A" : "\u542F\u52A8\u8FFD\u8E2A"
          }
        ),
        activeTab === "diff" && visibleSessions.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          CustomSelect,
          {
            options: sessionOptions,
            value: selectedSessionId ?? "",
            onChange: (val) => setSelectedSessionId(val || null),
            align: "right",
            maxTriggerWidth: 300,
            menuMinWidth: 340,
            title: onlyChangedSessions && emptyClosedCount > 0 ? `\u5207\u6362\u67E5\u770B\u8FFD\u8E2A\u4F1A\u8BDD\uFF08\u5DF2\u9690\u85CF ${emptyClosedCount} \u6761 0 \u4FEE\u6539\u7A7A\u8BB0\u5F55\uFF09` : "\u5207\u6362\u67E5\u770B\u5F53\u524D\u6216\u5386\u53F2\u8FFD\u8E2A\u4F1A\u8BDD"
          }
        ) : activeTab === "diff" && emptyClosedCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, opacity: 0.78 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
            "\u5DF2\u9690\u85CF ",
            emptyClosedCount,
            " \u6761\u7A7A\u8BB0\u5F55"
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              className: "abap-diff-btn sm",
              onClick: () => handleToggleOnlyChanged(false),
              children: "\u663E\u793A\u5168\u90E8"
            }
          )
        ] }) : null,
        activeTab === "diff" && sessionDetail && sessionDetail.status === "closed" && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          "button",
          {
            type: "button",
            disabled: busyAction,
            className: `abap-diff-btn ${confirmDeleteSession ? "danger" : ""}`,
            onClick: () => void handleDeleteSession(),
            title: "\u5220\u9664\u6B64\u5386\u53F2\u8BB0\u5F55",
            children: confirmDeleteSession ? "\u786E\u8BA4\u5220\u9664?" : "\u5220\u9664"
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
          "button",
          {
            type: "button",
            className: `abap-diff-btn ${showSettings ? "active" : ""}`,
            onClick: () => {
              setSettingsNotice(null);
              setShowSettings((v) => !v);
            },
            title: "\u63D2\u4EF6\u8BBE\u7F6E\uFF08\u81EA\u52A8\u8FFD\u8E2A\u3001MCP \u884C\u4E3A\u76D1\u63A7\u4E0E\u5B58\u50A8\u6E05\u7406\uFF09",
            children: [
              (state?.settings?.autoStart || state?.settings?.monitorMcp) && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-settings-dot" }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u8BBE\u7F6E" })
            ]
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          "button",
          {
            type: "button",
            className: "abap-diff-btn",
            onClick: () => {
              void refreshTrackerState();
              void reloadSessions();
            },
            children: "\u5237\u65B0"
          }
        )
      ] })
    ] }),
    activeTab === "diff" && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-subbar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-subbar-left", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-segmented", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${groupMode === "turns" ? "active" : ""}`,
              onClick: () => setGroupMode("turns"),
              children: "\u6309\u8F6E\u6B21"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${groupMode === "server" ? "active" : ""}`,
              onClick: () => setGroupMode("server"),
              children: "\u6309\u7CFB\u7EDF"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${groupMode === "transport" ? "active" : ""}`,
              onClick: () => setGroupMode("transport"),
              children: "\u6309 TR"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              className: `abap-diff-seg-btn ${groupMode === "type" ? "active" : ""}`,
              onClick: () => setGroupMode("type"),
              children: "\u6309\u7C7B\u578B"
            }
          )
        ] }),
        sessionDetail && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { fontSize: 12, opacity: 0.78 }, children: [
          visibleTurnsCount,
          " \u8F6E \xB7 ",
          effectiveSessionFiles.length,
          " \u4E2A\u5BF9\u8C61 \xB7",
          " ",
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stats", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stat-add", children: [
              "+",
              totalAdds
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stat-del", children: [
              "-",
              totalDels
            ] })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-subbar-right", children: [
        reconcileNotice && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          "span",
          {
            style: {
              fontSize: 12,
              color: reconcileNotice.startsWith("\u6821\u9A8C\u5931\u8D25") ? "#ef4444" : "#3b82f6",
              fontWeight: 500
            },
            children: reconcileNotice
          }
        ),
        exportNotice && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { fontSize: 12, color: "#22c55e", fontWeight: 500 }, children: exportNotice }),
        sessionDetail && effectiveSessionFiles.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
            "button",
            {
              type: "button",
              disabled: reconciling,
              className: "abap-diff-btn sm",
              onClick: () => void handleReconcile(),
              title: "\u53EA\u8BFB\u62C9\u53D6 SAP \u7EBF\u4E0A\u6FC0\u6D3B\u72B6\u6001\u4E0E\u6700\u65B0\u6E90\u7801\uFF0C\u68C0\u67E5\u662F\u5426\u6F0F\u6FC0\u6D3B\u6216\u88AB\u5916\u90E8\u4FEE\u6539",
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
                  "svg",
                  {
                    width: "12",
                    height: "12",
                    viewBox: "0 0 16 16",
                    fill: "none",
                    stroke: "currentColor",
                    strokeWidth: "1.7",
                    className: reconciling ? "abap-spin" : void 0,
                    "aria-hidden": "true",
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M13.5 8a5.5 5.5 0 1 1-1.4-3.7", strokeLinecap: "round" }),
                      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M13.5 2.5v3h-3", strokeLinecap: "round", strokeLinejoin: "round" })
                    ]
                  }
                ),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: reconciling ? "\u6821\u9A8C\u4E2D\u2026" : "\u6821\u9A8C\u7EBF\u4E0A\u72B6\u6001" })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              disabled: busyAction,
              className: "abap-diff-btn sm",
              onClick: () => void handleExport("markdown"),
              title: "\u5BFC\u51FA\u5F53\u524D\u4F1A\u8BDD\u7684 Markdown \u53D8\u66F4\u62A5\u544A",
              children: "\u5BFC\u51FA\u62A5\u544A (.md)"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              disabled: busyAction,
              className: "abap-diff-btn sm",
              onClick: () => void handleExport("patch"),
              title: "\u5BFC\u51FA\u5F53\u524D\u4F1A\u8BDD\u5168\u90E8\u4FEE\u6539\u7684 Unified Patch",
              children: "\u5BFC\u51FA Patch"
            }
          )
        ] })
      ] })
    ] }),
    showSettings && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-settings-drawer", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-settings-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-settings-card-title", children: "\u8FFD\u8E2A\u4E0E\u76D1\u63A7\u7B56\u7565" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          ToggleSwitch,
          {
            checked: Boolean(state?.settings?.autoStart),
            disabled: settingsBusy,
            label: "\u5199\u5165 ABAP \u65F6\u81EA\u52A8\u5F00\u542F\u8FFD\u8E2A",
            onChange: (v) => void handleToggleAutoStart(v)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          ToggleSwitch,
          {
            checked: state?.settings?.monitorMcp !== false,
            disabled: settingsBusy,
            label: "\u5B9E\u65F6\u76D1\u63A7 AI \u7684 MCP \u8C03\u7528\u884C\u4E3A\u4E0E\u76EE\u7684",
            onChange: (v) => void handleToggleMonitorMcp(v)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          ToggleSwitch,
          {
            checked: onlyChangedSessions,
            label: "\u9690\u85CF 0 \u4FEE\u6539\u7684\u5386\u53F2\u7A7A\u4F1A\u8BDD",
            onChange: handleToggleOnlyChanged
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-settings-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-settings-card-title", children: "\u5386\u53F2\u4FDD\u7559\u4E0E\u6E05\u7406" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u6700\u5927\u4F1A\u8BDD\u6570 (0 = \u4E0D\u9650)" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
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
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "MCP \u65E5\u5FD7\u4E0A\u9650 (10~2000)" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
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
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 2 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
            "button",
            {
              type: "button",
              disabled: settingsBusy,
              className: "abap-diff-btn sm primary",
              onClick: () => void handleSaveLimits(),
              children: "\u4FDD\u5B58\u4E0A\u9650"
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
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
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-settings-card", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-settings-card-title", children: "\u672C\u5730\u5F71\u5B50 Git \u4ED3\u5E93" }),
        storageStats ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 12, lineHeight: 1.6, opacity: 0.88 }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { children: [
            "\u5360\u7528\u7A7A\u95F4\uFF1A",
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("strong", { children: formatBytes(storageStats.repoBytes) })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { children: [
            "\u63D0\u4EA4\u6B21\u6570\uFF1A",
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("strong", { children: storageStats.commitsCount }),
            " \xB7 \u8DDF\u8E2A\u6587\u4EF6\uFF1A",
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("strong", { children: storageStats.objectsCount })
          ] })
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { fontSize: 12, opacity: 0.65 }, children: "\u6B63\u5728\u7EDF\u8BA1\u4ED3\u5E93\u5927\u5C0F\u2026" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8, marginTop: "auto" }, children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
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
          settingsNotice && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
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
      ] })
    ] }),
    activeTab === "mcp" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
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
    ) : /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-body", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-sidebar", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-sidebar-top", children: [
          conversations.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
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
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-search-wrap", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-search-icon", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("svg", { width: "13", height: "13", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "7", cy: "7", r: "4.5" }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M10.5 10.5L14 14", strokeLinecap: "round" })
            ] }) }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
              "input",
              {
                type: "text",
                className: "abap-diff-search",
                placeholder: "\u641C\u7D22\u5BF9\u8C61\u540D / \u7CFB\u7EDF / TR...",
                value: filterText,
                onChange: (e) => setFilterText(e.target.value)
              }
            ),
            filterText && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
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
          inactiveCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-diff-inactive-banner ${onlyInactive ? "active" : ""}`,
              onClick: () => setOnlyInactive((v) => !v),
              title: "\u70B9\u51FB\u5207\u6362\u4EC5\u663E\u793A\u672A\u6FC0\u6D3B\u7684 ABAP \u5BF9\u8C61",
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                  "\u26A0 ",
                  inactiveCount,
                  " \u4E2A\u5BF9\u8C61\u672A\u6FC0\u6D3B"
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { fontSize: 11 }, children: onlyInactive ? "\u663E\u793A\u5168\u90E8" : "\u70B9\u51FB\u7B5B\u9009" })
              ]
            }
          ),
          qualityIssueCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
            "button",
            {
              type: "button",
              className: `abap-diff-quality-banner ${onlyQualityIssue ? "active" : ""}`,
              onClick: () => setOnlyQualityIssue((v) => !v),
              title: "\u70B9\u51FB\u5207\u6362\u4EC5\u663E\u793A\u8BED\u6CD5/ATC/\u5355\u6D4B\u5B58\u5728\u5931\u8D25\u3001\u544A\u8B66\u6216\u5DF2\u8FC7\u671F\u7684\u5BF9\u8C61",
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
                  "\u2691 ",
                  qualityIssueCount,
                  " \u4E2A\u5BF9\u8C61\u5B58\u5728\u68C0\u67E5\u98CE\u9669/\u8FC7\u671F"
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { fontSize: 11 }, children: onlyQualityIssue ? "\u663E\u793A\u5168\u90E8" : "\u70B9\u51FB\u7B5B\u9009" })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-tree", children: [
          !sessionDetail ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-empty", style: { padding: 20 }, children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\u6682\u65E0\u8FFD\u8E2A\u4F1A\u8BDD" }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { fontSize: 12 }, children: "\u70B9\u51FB\u53F3\u4E0A\u89D2\u300C\u542F\u52A8\u8FFD\u8E2A\u300D\u540E\u8BA9 AI \u4FEE\u6539 ABAP \u4EE3\u7801\u5373\u53EF\u5728\u6B64\u67E5\u770B Diff\u3002" })
          ] }) : groupMode === "turns" ? turnGroups.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-empty", style: { padding: 20 }, children: sessionDetail.status === "recording" ? "\u8FFD\u8E2A\u5DF2\u5F00\u542F\uFF0C\u7B49\u5F85 AI \u6267\u884C ABAP \u5199\u64CD\u4F5C\u2026" : "\u5F53\u524D\u7B5B\u9009\u4E0B\u6CA1\u6709\u5339\u914D\u7684 ABAP \u4EE3\u7801\u4FEE\u6539\u3002" }) : turnGroups.map((turn) => {
            const convKey = turn.dshSessionId || "__unscoped__";
            const convTitle = conversationLabelMap.get(convKey);
            return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-group-card", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-group-header", title: turn.promptSummary, children: [
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-group-prompt", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-turn-badge", children: [
                    "T",
                    turn.turnIndex
                  ] }),
                  turn.promptSummary
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { display: "inline-flex", alignItems: "center", gap: 5 }, children: [
                  selectedConversationId === "all" && conversations.length > 1 && convTitle && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-conv-badge", title: convTitle, children: convTitle }),
                  /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: turn.files.length })
                ] })
              ] }),
              turn.files.map((f) => {
                const isSel = selection?.filePath === f.filePath && selection?.turn === String(turn.turnIndex);
                return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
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
          }) : groupedSessionFiles.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-empty", style: { padding: 20 }, children: sessionDetail.status === "recording" ? "\u8FFD\u8E2A\u5DF2\u5F00\u542F\uFF0C\u7B49\u5F85 AI \u6267\u884C ABAP \u5199\u64CD\u4F5C\u2026" : "\u5F53\u524D\u7B5B\u9009\u4E0B\u6CA1\u6709\u5339\u914D\u7684 ABAP \u4EE3\u7801\u4FEE\u6539\u3002" }) : groupedSessionFiles.map(([grp, files]) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-group-card", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-group-header", children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: grp }),
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: files.length })
            ] }),
            files.map((f) => {
              const isSel = selection?.filePath === f.filePath && selection?.turn === "all";
              return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
                FileRow,
                {
                  record: f,
                  selected: isSel,
                  onSelect: () => setSelection({ filePath: f.filePath, turn: "all" })
                },
                f.filePath
              );
            })
          ] }, grp)),
          visibleFailedCalls.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-failed-box", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 11, fontWeight: 700, color: "#ef4444", marginBottom: 4 }, children: [
              "\u5931\u8D25\u5199\u5165\u8BB0\u5F55 (",
              visibleFailedCalls.length,
              ")"
            ] }),
            visibleFailedCalls.slice(-5).map((fc, idx) => /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { fontSize: 11, opacity: 0.85, marginBottom: 3, lineHeight: 1.4 }, children: [
              /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("code", { children: fc.toolName }),
              " ",
              fc.objectKey,
              ": ",
              fc.error
            ] }, idx))
          ] })
        ] })
      ] }),
      selectedRecord ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
        DiffViewer,
        {
          sessionId: selectedSessionId,
          record: selectedRecord,
          diff: diffDetail,
          loading: diffLoading,
          error: diffError,
          onReconcileFile: (fp) => handleReconcile(fp),
          onInspectMcpEvent: handleInspectMcpEvent
        }
      ) : /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-empty", children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-empty-icon", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("svg", { width: "24", height: "24", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "4", cy: "4", r: "1.75" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "4", cy: "12", r: "1.75" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "12", cy: "6", r: "1.75" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M4 5.75v4.5M12 7.75c0 2.5-2.5 2.75-8 2.75" })
        ] }) }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { fontSize: 15, fontWeight: 600 }, children: state?.recording ? "ABAP \u53D8\u66F4\u8FFD\u8E2A\u8FD0\u884C\u4E2D" : state?.settings?.autoStart ? "ABAP \u81EA\u52A8\u8FFD\u8E2A\u5DF2\u5C31\u7EEA" : "\u51C6\u5907\u597D\u8FFD\u8E2A AI \u5BF9 SAP ABAP \u7684\u4FEE\u6539" }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { maxWidth: 460, lineHeight: 1.65, fontSize: 12.5 }, children: state?.recording ? "\u63D2\u4EF6\u6B63\u5728\u53EA\u8BFB\u76D1\u542C\u6240\u6709 abap-adt* / SAP MCP \u5199\u64CD\u4F5C\u3002\u6BCF\u5F53 AI \u4FEE\u6539\u3001\u521B\u5EFA\u3001\u5220\u9664\u6216\u6FC0\u6D3B ABAP \u5BF9\u8C61\u65F6\uFF0C\u4F1A\u81EA\u52A8\u62C9\u53D6 SAP \u57FA\u7EBF\u5E76\u751F\u6210\u672C\u5730 Git Diff\u3002" : state?.settings?.autoStart ? "\u5F53\u524D\u5DF2\u542F\u7528\u300C\u5199\u5165 ABAP \u65F6\u81EA\u52A8\u5F00\u542F\u8FFD\u8E2A\u300D\u3002\u53EA\u8981 AI \u5F00\u59CB\u6267\u884C ABAP \u4FEE\u6539\u3001\u521B\u5EFA\u6216\u5220\u9664\u5DE5\u5177\uFF0C\u63D2\u4EF6\u4F1A\u81EA\u52A8\u521B\u5EFA\u8FFD\u8E2A\u4F1A\u8BDD\u5E76\u8BB0\u5F55\u5B8C\u6574\u5BF9\u6BD4\u3002" : "\u70B9\u51FB\u53F3\u4E0A\u89D2\u300C\u542F\u52A8\u8FFD\u8E2A\u300D\u5F00\u59CB\u5F55\u5236\uFF0C\u968F\u65F6\u67E5\u770B\u6BCF\u4E00\u8F6E\u5BF9\u8BDD\u4E0E\u6BCF\u4E2A\u5BF9\u8C61\u7684\u7CBE\u786E Diff\uFF1B\u5207\u6362\u5230\u300CMCP \u884C\u4E3A\u76D1\u63A7\u300D\u53EF\u5B9E\u65F6\u67E5\u770B AI \u8C03\u7528\u4E86\u54EA\u4E9B\u5DE5\u5177\u4E0E\u8C03\u7528\u76EE\u7684\u3002" }),
        !state?.recording && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          "button",
          {
            type: "button",
            className: "abap-diff-btn primary",
            onClick: () => void handleToggleTracking(),
            children: "\u7ACB\u5373\u542F\u52A8\u8FFD\u8E2A"
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-footer-bar", children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { style: { display: "flex", alignItems: "center", gap: 10, overflow: "hidden" }, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { whiteSpace: "nowrap" }, children: [
        "\u5DF2\u8BC6\u522B MCP:",
        " ",
        state?.serversDetected?.length ? state.serversDetected.join(", ") : "\u7B49\u5F85 abap-adt \u5DE5\u5177\u6CE8\u518C"
      ] }) }),
      state?.repoPath && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { style: { display: "flex", alignItems: "center", gap: 8 }, children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 360 }, children: [
          "\u672C\u5730\u5F71\u5B50 Git: ",
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("code", { children: state.repoPath })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
          "button",
          {
            type: "button",
            className: "abap-diff-btn sm",
            onClick: () => {
              void navigator.clipboard?.writeText(state.repoPath).then(() => {
                setCopiedRepo(true);
                setTimeout(() => setCopiedRepo(false), 1500);
              });
            },
            children: copiedRepo ? "\u2713 \u5DF2\u590D\u5236" : "\u590D\u5236\u8DEF\u5F84"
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
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
    "button",
    {
      type: "button",
      className: `abap-diff-file-row ${selected ? "selected" : ""}`,
      onClick: onSelect,
      title: record.filePath,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: `abap-diff-kind-tag abap-diff-kind-${record.changeKind}`, children: record.changeKind }),
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-file-main", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-file-name", children: [
            record.objectName,
            record.includeType ? `.${record.includeType}` : ""
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-file-sub", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: record.objectType }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: "\xB7" }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { children: record.serverName }),
            record.transport && /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { children: [
              "\xB7 ",
              record.transport
            ] }),
            record.active === false && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { style: { color: "#f59e0b", fontWeight: 600 }, children: "\xB7 \u672A\u6FC0\u6D3B" }),
            record.syncStatus?.drifted === true && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: "abap-diff-drift-tag", children: "\u7EBF\u4E0A\u53D8\u66F4" })
          ] }),
          record.quality && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: "abap-diff-file-quality-row", children: [
            ["syntax", "\u8BED\u6CD5"],
            ["atc", "ATC"],
            ["unitTest", "\u5355\u6D4B"]
          ].map(([kind, label]) => {
            const badge = record.quality?.[kind];
            if (!badge) return null;
            const icon = badge.status === "pass" ? "\u2713" : badge.status === "warn" ? "\u26A0" : "\u2717";
            return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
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
        /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: "abap-diff-file-right", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stats", children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stat-add", children: [
              "+",
              record.additions
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: "abap-diff-stat-del", children: [
              "-",
              record.deletions
            ] })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(DiffRatioBlocks, { additions: record.additions, deletions: record.deletions })
        ] })
      ]
    }
  );
}

// src/client/HeaderPill.tsx
var import_react5 = require("react");
var import_jsx_runtime5 = require("react/jsx-runtime");
function HeaderPill({ dshSessionId: _dshSessionId, onOpenPanel }) {
  ensureAbapDiffStyles();
  const [snapshot, setSnapshot] = (0, import_react5.useState)(getTrackerSnapshot);
  const [busy, setBusy] = (0, import_react5.useState)(false);
  (0, import_react5.useEffect)(() => {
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
  const runningMcpCount = state?.runningMcpCount ?? 0;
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
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("div", { className: "abap-header-pill-wrap", children: [
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
      "button",
      {
        type: "button",
        disabled: busy,
        className: `abap-header-pill-btn ${recording ? "recording" : autoStart ? "auto" : ""}`,
        onClick: () => void toggle(),
        title: recording ? "\u70B9\u51FB\u5173\u95ED ABAP \u4EE3\u7801\u53D8\u66F4\u8FFD\u8E2A" : autoStart ? "\u5DF2\u542F\u7528\u81EA\u52A8\u8FFD\u8E2A\uFF1A\u68C0\u6D4B\u5230 ABAP MCP \u5199\u64CD\u4F5C\u65F6\u81EA\u52A8\u5F00\u542F\uFF08\u4E5F\u53EF\u70B9\u51FB\u7ACB\u5373\u5F00\u542F\uFF09" : "\u70B9\u51FB\u542F\u52A8 ABAP \u4EE3\u7801\u53D8\u66F4\u8FFD\u8E2A",
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { className: `abap-diff-dot ${recording ? "pulse" : ""}` }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: recording ? `ABAP\u8FFD\u8E2A\u4E2D (${count})` : autoStart ? "ABAP\u8FFD\u8E2A: \u81EA\u52A8" : "ABAP\u8FFD\u8E2A: \u5173" })
        ]
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
      "button",
      {
        type: "button",
        className: "abap-header-pill-btn",
        onClick: onOpenPanel,
        title: "\u6253\u5F00 ABAP Diff \u4E0E MCP \u884C\u4E3A\u76D1\u63A7\u9762\u677F",
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)("svg", { width: "12", height: "12", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.6", "aria-hidden": "true", children: [
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("circle", { cx: "4", cy: "4", r: "1.7" }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("circle", { cx: "4", cy: "12", r: "1.7" }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("circle", { cx: "12", cy: "6", r: "1.7" }),
            /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("path", { d: "M4 5.7v4.6M12 7.7c0 2.4-2.4 2.6-8 2.6" })
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("span", { children: "Diff" }),
          inactiveCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
            "span",
            {
              style: { color: "#f59e0b", fontWeight: 700 },
              title: `\u5F53\u524D\u6709 ${inactiveCount} \u4E2A\u672A\u6FC0\u6D3B\u7684 ABAP \u5BF9\u8C61`,
              children: [
                "\u26A0",
                inactiveCount
              ]
            }
          ),
          runningMcpCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
            "span",
            {
              className: "abap-diff-dot pulse",
              style: { color: "#3b82f6" },
              title: `\u5F53\u524D\u6709 ${runningMcpCount} \u4E2A MCP \u5DE5\u5177\u8C03\u7528\u6B63\u5728\u6267\u884C`
            }
          )
        ]
      }
    )
  ] });
}

// src/client/index.tsx
var import_jsx_runtime6 = require("react/jsx-runtime");
var name = "abap-diff";
var inject = ["slots"];
var PANEL_ID = "abap-diff";
function AbapDiffNavIcon({ size = 16 }) {
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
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
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("circle", { cx: "4", cy: "4", r: "1.75" }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("circle", { cx: "4", cy: "12", r: "1.75" }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("circle", { cx: "12", cy: "6", r: "1.75" }),
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("path", { d: "M4 5.75v4.5M12 7.75c0 2.5-2.5 2.75-8 2.75" })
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
        () => /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(AbapDiffWorkbench, {})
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
        (props) => /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(AbapDiffNavIcon, { size: props?.size ?? 16 })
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
          return /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(HeaderPill, { dshSessionId: sid, onOpenPanel: () => openWorkbench(sid) });
        }
      )
    );
  }, "abap-diff: header utility");
}

    return module.exports;
  }
});
