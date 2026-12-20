// dsh-plugin-abap-diff host bundle

// src/host/index.ts
import os from "node:os";
import path4 from "node:path";
import z from "@deepseek-ai/schemastery";

// src/host/interceptor.ts
import { randomUUID as randomUUID2 } from "node:crypto";

// src/host/tool-registry.ts
import path from "node:path";
var COMPOUND_TYPE_MAP = {
  "CLAS/OC": "CLAS",
  "PROG/P": "PROG",
  "PROG/I": "INCL",
  "INTF/OI": "INTF",
  "FUGR/F": "FUGR",
  "FUGR/FF": "FUNC",
  "MSAG/N": "MSAG",
  "TABL/DT": "TABL",
  STRUCT: "STRU",
  "STRU/DS": "STRU",
  "DDLS/DF": "DDLS",
  "BDEF/BDO": "BDEF",
  "SRVD/SRV": "SRVD",
  "SRVB/SVB": "SRVB",
  "DOMA/DD": "DOMA",
  "DTEL/DE": "DTEL",
  "DEVC/K": "DEVC",
  "ENHO/XH": "ENHO",
  "ENHO/XHB": "ENHO"
};
var SOURCE_DDL_READ_TYPES = /* @__PURE__ */ new Set([
  "PROG",
  "CLAS",
  "INTF",
  "FUNC",
  "FUGR",
  "INCL",
  "DDLS",
  "VIEW",
  "BDEF",
  "SRVD",
  "SRVB",
  "ENHO"
]);
var JSON_METADATA_TYPES = /* @__PURE__ */ new Set(["TABL", "DOMA", "DTEL", "DEVC"]);
function normalizeObjectType(raw) {
  const upper = String(raw || "").trim().toUpperCase();
  if (!upper) return "OBJ";
  if (upper in COMPOUND_TYPE_MAP) return COMPOUND_TYPE_MAP[upper];
  return upper.split("/")[0] || "OBJ";
}
function sanitizeSegment(value) {
  return String(value || "").trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/\.+$/g, "") || "UNKNOWN";
}
function parseMcpToolName(publicName) {
  const match = /^mcp__(.+?)__(.+)$/.exec(publicName);
  if (!match) return null;
  return { serverName: match[1], rawName: match[2] };
}
function isAbapServerName(serverName) {
  return /^abap[-_]?adt/i.test(serverName);
}
function normalizeNewlines(text) {
  return text.replace(/\r\n/g, "\n");
}
function stripMirrorBanner(text) {
  return text.replace(/\n\n\*----------------------------------------------------------------------\*\n\* \[SAP-MCP-Mirror:[\s\S]*?\*----------------------------------------------------------------------\*$/m, "").replace(/\n\n\* \[SAP-MCP-Mirror: MIRROR\][^\n]*\*$/m, "");
}
function hasActivationFailure(outputText) {
  if (!outputText) return false;
  return /\bactivation\s+failed\b|\bnot\s+activated\b|"\s*activated\s*"\s*:\s*false|激活失败|未成功激活/i.test(
    outputText
  );
}
function detectToolOutputError(result, outputText) {
  const res = result;
  if (res?.isError) {
    return String(res.error?.message ?? outputText ?? "Tool execution failed");
  }
  if (!outputText) return null;
  const trimmed = outputText.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") {
        if (parsed.isError === true || parsed.success === false || parsed.ok === false || parsed.status === "error") {
          const msg = typeof parsed.error === "string" && parsed.error || typeof parsed.message === "string" && parsed.message || "Tool reported failure";
          return msg;
        }
        if (typeof parsed.error === "string" && parsed.error.trim().length > 0 && parsed.error !== "none") {
          return parsed.error.trim();
        }
      }
    } catch {
    }
  }
  if (trimmed.length <= 1200) {
    if (/^(?:error|failed|exception|adt\s+error|http\s+[45]\d\d|锁定失败|修改失败)\s*[:：-]/i.test(trimmed)) {
      return trimmed.slice(0, 300);
    }
    if (/\bobject\s+\S+\s+is\s+(?:currently\s+)?locked\s+by\s+\S+/i.test(trimmed)) {
      return trimmed.slice(0, 300);
    }
  }
  return null;
}
function extractTextFromToolOutput(output) {
  if (!output || typeof output !== "object") return null;
  const obj = output;
  if (Array.isArray(obj.content)) {
    const texts = obj.content.filter((item) => item && item.type === "text" && typeof item.text === "string").map((item) => item.text);
    if (texts.length > 0) {
      return normalizeNewlines(stripMirrorBanner(texts.join("\n")));
    }
  }
  if (obj.structuredContent !== void 0) {
    return JSON.stringify(obj.structuredContent, null, 2);
  }
  if (obj.value !== void 0 && obj.value !== null) {
    if (typeof obj.value === "string") {
      return normalizeNewlines(stripMirrorBanner(obj.value));
    }
    if (typeof obj.value === "object") {
      const nested = extractTextFromToolOutput(obj.value);
      if (nested !== null) return nested;
      return JSON.stringify(obj.value, null, 2);
    }
  }
  return null;
}
function asString(v) {
  return typeof v === "string" && v.trim() ? v.trim() : void 0;
}
function parseTargetPair(rawTarget) {
  const trimmed = String(rawTarget || "").trim();
  if (!trimmed) return { kind: "" };
  const parts = trimmed.split(/\s+/);
  const kind = parts[0]?.toUpperCase() ?? "";
  const name2 = parts[1] ? parts.slice(1).join(" ").toUpperCase() : void 0;
  return { kind, name: name2 };
}
function extractDdlObjectName(source) {
  if (!source) return void 0;
  const m = /\bdefine\s+(?:structure|table|view(?:\s+entity)?)\s+([a-z0-9_/]+)/i.exec(source) ?? /\bextend\s+type\s+[a-z0-9_/]+\s+with\s+([a-z0-9_/]+)/i.exec(source);
  return m?.[1]?.toUpperCase();
}
function parseAbapGitFilename(filePath) {
  const base = path.posix.basename(String(filePath || "").replace(/\\/g, "/"));
  const m = /^([^.]+)\.([a-z0-9]+)(?:\.([a-z0-9_]+))?\.abap$/i.exec(base);
  if (!m) return null;
  const incRaw = m[3]?.toLowerCase();
  return {
    objectName: m[1].toUpperCase(),
    objectType: normalizeObjectType(m[2]),
    includeType: incRaw && incRaw !== "main" ? incRaw : void 0
  };
}
function parseAdtUrl(rawUrl) {
  if (!rawUrl) return null;
  let cleaned = String(rawUrl).trim();
  try {
    if (/^https?:\/\//i.test(cleaned)) {
      cleaned = new URL(cleaned).pathname;
    }
  } catch {
  }
  cleaned = cleaned.split("?")[0].split("#")[0].replace(/\/+$/, "");
  const decode = (s) => {
    try {
      return decodeURIComponent(s).toUpperCase();
    } catch {
      return s.toUpperCase();
    }
  };
  let m;
  if (m = /\/oo\/classes\/([^/]+)(?:\/includes\/([^/]+)|\/source\/main)?$/i.exec(cleaned)) {
    const inc = m[2] ? m[2].toLowerCase() : void 0;
    return {
      objectType: "CLAS",
      objectName: decode(m[1]),
      includeType: inc && inc !== "main" ? inc : void 0
    };
  }
  if (m = /\/oo\/interfaces\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "INTF", objectName: decode(m[1]) };
  }
  if (m = /\/programs\/programs\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "PROG", objectName: decode(m[1]) };
  }
  if (m = /\/programs\/includes\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "INCL", objectName: decode(m[1]) };
  }
  if (m = /\/functions\/groups\/([^/]+)\/fmodules\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "FUNC", objectName: decode(m[2]), parent: decode(m[1]) };
  }
  if (m = /\/functions\/groups\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "FUGR", objectName: decode(m[1]) };
  }
  if (m = /\/ddic\/ddl\/sources\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "DDLS", objectName: decode(m[1]) };
  }
  if (m = /\/bo\/behaviordefinitions\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "BDEF", objectName: decode(m[1]) };
  }
  if (m = /\/ddic\/srvd\/sources\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "SRVD", objectName: decode(m[1]) };
  }
  if (m = /\/(?:ddic\/srvb|businessservices)\/bindings\/([^/]+)$/i.exec(cleaned)) {
    return { objectType: "SRVB", objectName: decode(m[1]) };
  }
  if (m = /\/ddic\/views\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "VIEW", objectName: decode(m[1]) };
  }
  if (m = /\/ddic\/tables\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "TABL", objectName: decode(m[1]) };
  }
  if (m = /\/ddic\/structures\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "STRU", objectName: decode(m[1]) };
  }
  if (m = /\/ddic\/domains\/([^/]+)$/i.exec(cleaned)) {
    return { objectType: "DOMA", objectName: decode(m[1]) };
  }
  if (m = /\/ddic\/dataelements\/([^/]+)$/i.exec(cleaned)) {
    return { objectType: "DTEL", objectName: decode(m[1]) };
  }
  if (m = /\/enhancements\/enhoxh[a-z]?\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned)) {
    return { objectType: "ENHO", objectName: decode(m[1]) };
  }
  if (m = /\/packages\/([^/]+)$/i.exec(cleaned)) {
    return { objectType: "DEVC", objectName: decode(m[1]) };
  }
  if (m = /\/(?:messages|messageclass)\/([^/]+)$/i.exec(cleaned)) {
    return { objectType: "MSAG", objectName: decode(m[1]) };
  }
  const stripped = cleaned.replace(/\/source\/main$/i, "");
  const parts = stripped.split("/").filter(Boolean);
  if (parts.length > 0) {
    return {
      objectType: "OBJ",
      objectName: decode(parts[parts.length - 1])
    };
  }
  return null;
}
function stripSourceSubpath(rawUrl) {
  if (!rawUrl || !rawUrl.trim()) return void 0;
  return rawUrl.trim().replace(/(?:\/includes\/[^/?#]+|\/source\/main)(?:[?#].*)?$/i, "").replace(/\/+$/, "") || void 0;
}
function buildAdtObjectUrl(spec) {
  if (spec.objectUrl && spec.objectUrl.trim()) return spec.objectUrl.trim();
  const type = normalizeObjectType(spec.objectType);
  const name2 = encodeURIComponent(String(spec.objectName || "").trim().toLowerCase());
  if (!name2) return void 0;
  const inc = spec.includeType && spec.includeType !== "main" ? spec.includeType.toLowerCase() : void 0;
  const parent = spec.parent ? encodeURIComponent(spec.parent.trim().toLowerCase()) : void 0;
  if (type === "PROG") return `/sap/bc/adt/programs/programs/${name2}`;
  if (type === "INCL") return `/sap/bc/adt/programs/includes/${name2}`;
  if (type === "CLAS") {
    return inc ? `/sap/bc/adt/oo/classes/${name2}/includes/${encodeURIComponent(inc)}` : `/sap/bc/adt/oo/classes/${name2}`;
  }
  if (type === "INTF") return `/sap/bc/adt/oo/interfaces/${name2}`;
  if (type === "FUNC" && parent) {
    return `/sap/bc/adt/functions/groups/${parent}/fmodules/${name2}`;
  }
  if (type === "FUGR") return `/sap/bc/adt/functions/groups/${name2}`;
  if (type === "DDLS") return `/sap/bc/adt/ddic/ddl/sources/${name2}`;
  if (type === "BDEF") return `/sap/bc/adt/bo/behaviordefinitions/${name2}`;
  if (type === "SRVD") return `/sap/bc/adt/ddic/srvd/sources/${name2}`;
  if (type === "SRVB") return `/sap/bc/adt/businessservices/bindings/${name2}`;
  if (type === "TABL") return `/sap/bc/adt/ddic/tables/${name2}`;
  if (type === "STRU") return `/sap/bc/adt/ddic/structures/${name2}`;
  if (type === "DOMA") return `/sap/bc/adt/ddic/domains/${name2}`;
  if (type === "DTEL") return `/sap/bc/adt/ddic/dataelements/${name2}`;
  if (type === "MSAG") return `/sap/bc/adt/messageclass/${name2}`;
  return void 0;
}
function buildShadowFilePath(serverName, spec) {
  const srv = sanitizeSegment(serverName);
  const type = sanitizeSegment(normalizeObjectType(spec.objectType));
  const name2 = sanitizeSegment(spec.objectName.toUpperCase());
  const inc = spec.includeType ? spec.includeType.toLowerCase() : void 0;
  const lang = spec.language ? sanitizeSegment(spec.language.toLowerCase()) : void 0;
  if (type === "CLAS") {
    const suffix = inc && inc !== "main" ? `.clas.${sanitizeSegment(inc)}.abap` : ".clas.abap";
    return `${srv}/CLAS/${name2}${suffix}`;
  }
  if (type === "FUNC" && spec.parent) {
    return `${srv}/FUGR/${sanitizeSegment(spec.parent.toUpperCase())}/${name2}.func.abap`;
  }
  if (type === "TEXT") {
    return `${srv}/TEXT/${name2}${lang ? `.${lang}` : ""}.texts.json`;
  }
  if (type === "MSAG") {
    return `${srv}/MSAG/${name2}${lang ? `.${lang}` : ""}.msag.json`;
  }
  if (type === "UI5") {
    const fileSeg = spec.includeType ? spec.includeType.split("/").map((s) => sanitizeSegment(s)).join("/") : "app.json";
    return `${srv}/UI5/${name2}/${fileSeg}`;
  }
  const ext = type.toLowerCase();
  if (JSON_METADATA_TYPES.has(type)) {
    return `${srv}/${type}/${name2}.${ext}.json`;
  }
  return `${srv}/${type}/${name2}.${ext}.abap`;
}
function buildReadCalls(spec, preferHyperfocused = false) {
  const type = normalizeObjectType(spec.objectType);
  const name2 = spec.objectName.toUpperCase();
  const inc = spec.includeType && spec.includeType !== "main" ? spec.includeType.toLowerCase() : void 0;
  const parent = spec.parent?.toUpperCase();
  const lang = spec.language;
  const hyperCalls = [];
  const expertCalls = [];
  if (SOURCE_DDL_READ_TYPES.has(type)) {
    const params = { include_context: false };
    if (type === "CLAS" && inc) params.include = inc;
    if (type === "FUNC" && parent) params.parent = parent;
    hyperCalls.push({
      rawToolName: "SAP",
      args: { action: "read", target: `${type} ${name2}`, params }
    });
    const getSourceArgs = {
      object_type: type,
      name: name2,
      include_context: false
    };
    if (type === "CLAS" && inc) getSourceArgs.include = inc;
    if (type === "FUNC" && parent) getSourceArgs.parent = parent;
    expertCalls.push({ rawToolName: "GetSource", args: getSourceArgs });
    if (type === "PROG") {
      expertCalls.push({ rawToolName: "GetProgram", args: { program_name: name2 } });
    } else if (type === "CLAS") {
      if (inc) {
        expertCalls.push({ rawToolName: "GetClassInclude", args: { class_name: name2, include_type: inc } });
      } else {
        expertCalls.push({ rawToolName: "GetClass", args: { class_name: name2 } });
      }
    } else if (type === "INTF") {
      expertCalls.push({ rawToolName: "GetInterface", args: { interface_name: name2 } });
    } else if (type === "INCL") {
      expertCalls.push({ rawToolName: "GetInclude", args: { include_name: name2 } });
    } else if (type === "FUNC" && parent) {
      expertCalls.push({ rawToolName: "GetFunction", args: { function_name: name2, function_group: parent } });
    }
  } else if (type === "TABL") {
    hyperCalls.push({ rawToolName: "SAP", args: { action: "read", target: `TABL ${name2}` } });
    expertCalls.push({ rawToolName: "GetTable", args: { table_name: name2 } });
  } else if (type === "STRU") {
    hyperCalls.push({ rawToolName: "SAP", args: { action: "read", target: `STRUCT ${name2}` } });
    expertCalls.push({ rawToolName: "GetStructure", args: { structure_name: name2 } });
  } else if (type === "DOMA" || type === "DTEL") {
    hyperCalls.push({ rawToolName: "SAP", args: { action: "read", target: `TYPE_INFO ${name2}` } });
    expertCalls.push({ rawToolName: "GetTypeInfo", args: { type_name: name2 } });
  } else if (type === "MSAG") {
    hyperCalls.push(
      {
        rawToolName: "SAP",
        args: { action: "i18n", params: { op: "message_class_texts", name: name2, ...lang ? { language: lang } : {} } }
      },
      { rawToolName: "SAP", args: { action: "read", target: `MSAG ${name2}` } }
    );
    expertCalls.push(
      { rawToolName: "GetMessageClassTexts", args: { name: name2, ...lang ? { language: lang } : {} } },
      { rawToolName: "GetMessages", args: { message_class: name2 } }
    );
  } else if (type === "TEXT") {
    hyperCalls.push({
      rawToolName: "SAP",
      args: { action: "i18n", params: { op: "texts_get", program_name: name2, ...lang ? { language: lang } : {} } }
    });
    expertCalls.push(
      { rawToolName: "GetTextPool", args: { program_name: name2, ...lang ? { language: lang } : {} } },
      { rawToolName: "GetTextElements", args: { program: name2, ...lang ? { language: lang } : {} } }
    );
  } else if (type === "DEVC") {
    hyperCalls.push({ rawToolName: "SAP", args: { action: "read", target: `DEVC ${name2}` } });
    expertCalls.push({ rawToolName: "GetPackage", args: { package_name: name2 } });
  } else if (type === "UI5") {
    if (spec.includeType) {
      expertCalls.push({
        rawToolName: "UI5GetFileContent",
        args: { app_name: name2, file_path: spec.includeType }
      });
    } else {
      expertCalls.push({ rawToolName: "UI5GetApp", args: { app_name: name2 } });
    }
  }
  const combined = preferHyperfocused ? [...hyperCalls, ...expertCalls] : [...expertCalls, ...hyperCalls];
  const deduped = [];
  const seen = /* @__PURE__ */ new Set();
  for (const c of combined) {
    const key = `${c.rawToolName}:${JSON.stringify(c.args)}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(c);
    }
  }
  if (deduped.length === 0) return {};
  return {
    readCall: deduped[0],
    fallbackReadCalls: deduped.slice(1)
  };
}
function makeTargetSpec(serverName, spec, preferHyperfocused, withReads = true) {
  const normalizedType = normalizeObjectType(spec.objectType);
  const inc = normalizedType === "UI5" ? spec.includeType?.replace(/\\/g, "/").replace(/^\/+/, "") : spec.includeType && spec.includeType !== "main" ? spec.includeType.toLowerCase() : void 0;
  const normalized = {
    objectType: normalizedType,
    objectName: spec.objectName.toUpperCase(),
    includeType: inc,
    parent: spec.parent?.toUpperCase(),
    language: spec.language
  };
  const reads = withReads ? buildReadCalls(normalized, preferHyperfocused) : {};
  return {
    serverName,
    objectType: normalized.objectType,
    objectName: normalized.objectName,
    includeType: normalized.includeType,
    parent: normalized.parent,
    methodName: spec.methodName,
    language: spec.language,
    packageName: spec.packageName?.toUpperCase(),
    objectUrl: spec.objectUrl,
    filePath: buildShadowFilePath(serverName, normalized),
    readCall: reads.readCall,
    fallbackReadCalls: reads.fallbackReadCalls,
    fallbackSource: spec.fallbackSource,
    autoActivated: spec.autoActivated ?? false,
    transport: spec.transport,
    opKind: spec.opKind
  };
}
function buildEditSourceIntent(serverName, rawToolName, args, preferHyperfocused, autoActivated, useSourceAsFallback) {
  const objectUrl = asString(args.object_url);
  if (!objectUrl) return null;
  const parsed = parseAdtUrl(objectUrl) ?? { objectType: "OBJ", objectName: sanitizeSegment(objectUrl) };
  return {
    kind: "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: parsed.objectType,
          objectName: parsed.objectName,
          includeType: parsed.includeType,
          parent: parsed.parent,
          methodName: asString(args.method)?.toUpperCase(),
          objectUrl,
          fallbackSource: useSourceAsFallback ? asString(args.source) : void 0,
          autoActivated,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildWriteSourceIntent(serverName, rawToolName, args, preferHyperfocused, autoActivated) {
  const objectType = normalizeObjectType(asString(args.object_type) ?? "OBJ");
  const objectName = (asString(args.name) ?? "").toUpperCase();
  if (!objectName) return null;
  const mode = (asString(args.mode) ?? "upsert").toLowerCase();
  const incRaw = asString(args.include)?.toLowerCase();
  const includeType = incRaw && incRaw !== "main" ? incRaw : void 0;
  const parent = asString(args.parent)?.toUpperCase();
  const methodName = asString(args.method)?.toUpperCase();
  const transport = asString(args.transport);
  const targets = [
    makeTargetSpec(
      serverName,
      {
        objectType,
        objectName,
        includeType,
        parent,
        methodName,
        fallbackSource: asString(args.source),
        autoActivated,
        transport
      },
      preferHyperfocused
    )
  ];
  if (objectType === "CLAS" && asString(args.test_source)) {
    targets.push(
      makeTargetSpec(
        serverName,
        {
          objectType: "CLAS",
          objectName,
          includeType: "testclasses",
          fallbackSource: asString(args.test_source),
          autoActivated,
          transport
        },
        preferHyperfocused
      )
    );
  }
  return {
    kind: mode === "create" ? "create" : "edit",
    rawToolName,
    targets
  };
}
function buildWriteProgramIntent(serverName, rawToolName, args, preferHyperfocused, isCreate) {
  const objectName = (asString(args.program_name) ?? "").toUpperCase();
  if (!objectName) return null;
  return {
    kind: isCreate ? "create" : "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "PROG",
          objectName,
          fallbackSource: asString(args.source),
          autoActivated: true,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildWriteClassIntent(serverName, rawToolName, args, preferHyperfocused, autoActivated) {
  const objectName = (asString(args.class_name) ?? "").toUpperCase();
  if (!objectName) return null;
  return {
    kind: "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "CLAS",
          objectName,
          fallbackSource: asString(args.source),
          autoActivated,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildCreateClassWithTestsIntent(serverName, rawToolName, args, preferHyperfocused, autoActivated) {
  const objectName = (asString(args.class_name) ?? "").toUpperCase();
  if (!objectName) return null;
  const transport = asString(args.transport);
  return {
    kind: "create",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "CLAS",
          objectName,
          fallbackSource: asString(args.class_source),
          autoActivated,
          transport
        },
        preferHyperfocused
      ),
      makeTargetSpec(
        serverName,
        {
          objectType: "CLAS",
          objectName,
          includeType: "testclasses",
          fallbackSource: asString(args.test_source),
          autoActivated,
          transport
        },
        preferHyperfocused
      )
    ]
  };
}
function buildClassIncludeIntent(serverName, rawToolName, args, preferHyperfocused, isCreateTestInclude) {
  const objectName = (asString(args.class_name) ?? "").toUpperCase();
  if (!objectName) return null;
  const includeType = isCreateTestInclude ? "testclasses" : (asString(args.include_type) ?? asString(args.include) ?? "implementations").toLowerCase();
  return {
    kind: isCreateTestInclude ? "create" : "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "CLAS",
          objectName,
          includeType,
          fallbackSource: asString(args.source),
          autoActivated: false,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildCreateObjectIntent(serverName, rawToolName, args, preferHyperfocused) {
  const objectType = normalizeObjectType(asString(args.object_type) ?? "");
  const objectName = (asString(args.name) ?? "").toUpperCase();
  if (!objectType || objectType === "OBJ" || !objectName) return null;
  const parent = asString(args.parent_name)?.toUpperCase();
  const language = asString(args.language);
  const explicitSource = asString(args.source);
  const fallbackSource = explicitSource !== void 0 ? explicitSource : objectType === "MSAG" && args.messages !== void 0 ? JSON.stringify({ name: objectName, language: language ?? "default", messages: args.messages }, null, 2) : "";
  return {
    kind: "create",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType,
          objectName,
          parent,
          language,
          fallbackSource,
          autoActivated: false,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildDeleteObjectIntent(serverName, rawToolName, args, preferHyperfocused) {
  const objectUrl = asString(args.object_url);
  if (!objectUrl) return null;
  const parsed = parseAdtUrl(objectUrl) ?? { objectType: "OBJ", objectName: sanitizeSegment(objectUrl) };
  return {
    kind: "delete",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: parsed.objectType,
          objectName: parsed.objectName,
          includeType: parsed.includeType,
          parent: parsed.parent,
          objectUrl,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildWriteMessageClassTextsIntent(serverName, rawToolName, args, preferHyperfocused) {
  const name2 = (asString(args.name) ?? "").toUpperCase();
  if (!name2) return null;
  const language = asString(args.language);
  return {
    kind: "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "MSAG",
          objectName: name2,
          language,
          fallbackSource: JSON.stringify(
            { name: name2, language: language ?? "default", texts: args.texts ?? [] },
            null,
            2
          ),
          autoActivated: false,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildCreateTableIntent(serverName, rawToolName, args, preferHyperfocused) {
  const name2 = (asString(args.name) ?? "").toUpperCase();
  if (!name2) return null;
  let parsedFields = args.fields;
  if (typeof args.fields === "string") {
    try {
      parsedFields = JSON.parse(args.fields);
    } catch {
      parsedFields = args.fields;
    }
  }
  return {
    kind: "create",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "TABL",
          objectName: name2,
          fallbackSource: JSON.stringify(
            {
              name: name2,
              description: asString(args.description),
              package: asString(args.package),
              client_dependent: args.client_dependent,
              fields: parsedFields ?? []
            },
            null,
            2
          ),
          autoActivated: true,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildCreatePackageIntent(serverName, rawToolName, args, preferHyperfocused) {
  const name2 = (asString(args.name) ?? "").toUpperCase();
  if (!name2) return null;
  return {
    kind: "create",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "DEVC",
          objectName: name2,
          fallbackSource: JSON.stringify(
            {
              name: name2,
              description: asString(args.description),
              parent: asString(args.parent),
              software_component: asString(args.software_component)
            },
            null,
            2
          ),
          autoActivated: true,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildActivateIntent(serverName, rawToolName, args, preferHyperfocused) {
  const objectUrl = asString(args.object_url);
  const objectName = asString(args.object_name)?.toUpperCase();
  const parsed = objectUrl ? parseAdtUrl(objectUrl) : null;
  if (!parsed && !objectName) return null;
  const resolved = parsed ?? { objectType: "OBJ", objectName };
  return {
    kind: "activate",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: resolved.objectType,
          objectName: resolved.objectName,
          includeType: resolved.includeType,
          parent: resolved.parent,
          objectUrl,
          autoActivated: true
        },
        preferHyperfocused,
        false
      )
    ]
  };
}
function buildActivateMultipleIntent(serverName, rawToolName, args, preferHyperfocused) {
  const rawObjects = Array.isArray(args.objects) ? args.objects : [];
  const targets = [];
  for (const item of rawObjects) {
    if (typeof item === "string") {
      const { kind, name: name2 } = parseTargetPair(item);
      if (kind && name2) {
        targets.push(
          makeTargetSpec(
            serverName,
            { objectType: kind, objectName: name2, autoActivated: true },
            preferHyperfocused,
            false
          )
        );
      }
    } else if (item && typeof item === "object") {
      const rec = item;
      const url = asString(rec.url);
      const name2 = asString(rec.name)?.toUpperCase();
      const parsed = url ? parseAdtUrl(url) : null;
      const resolved = parsed ?? (name2 ? { objectType: "OBJ", objectName: name2 } : null);
      if (resolved) {
        targets.push(
          makeTargetSpec(
            serverName,
            {
              objectType: resolved.objectType,
              objectName: resolved.objectName,
              includeType: resolved.includeType,
              parent: resolved.parent,
              objectUrl: url,
              autoActivated: true
            },
            preferHyperfocused,
            false
          )
        );
      }
    }
  }
  if (targets.length === 0) return null;
  return {
    kind: "activate",
    rawToolName,
    targets
  };
}
function buildDeployFromFileIntent(serverName, rawToolName, args, preferHyperfocused) {
  const filePath = asString(args.file_path);
  if (!filePath) return null;
  const parsed = parseAbapGitFilename(filePath);
  if (!parsed) return null;
  return {
    kind: "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: parsed.objectType,
          objectName: parsed.objectName,
          includeType: parsed.includeType,
          autoActivated: true,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildSetTextElementsIntent(serverName, rawToolName, args, preferHyperfocused, autoActivated) {
  const program = (asString(args.program) ?? asString(args.program_name) ?? "").toUpperCase();
  if (!program) return null;
  const language = asString(args.language);
  const fallbackObj = args.texts !== void 0 ? { program, language: language ?? "default", texts: args.texts } : {
    program,
    language: language ?? "default",
    text_symbols: args.text_symbols ?? null,
    selection_texts: args.selection_texts ?? null,
    heading_texts: args.heading_texts ?? null
  };
  return {
    kind: "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "TEXT",
          objectName: program,
          language,
          fallbackSource: JSON.stringify(fallbackObj, null, 2),
          autoActivated,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function resolveObjectIdentity(args) {
  const url = asString(args.object_url) ?? asString(args.url);
  if (url) {
    const parsed = parseAdtUrl(url);
    if (parsed) return parsed;
  }
  const rawType = asString(args.object_type) ?? asString(args.type);
  const rawName = asString(args.name) ?? asString(args.object_name) ?? asString(args.old_name);
  if (rawType && rawName) {
    return {
      objectType: normalizeObjectType(rawType),
      objectName: rawName.toUpperCase(),
      includeType: asString(args.include)?.toLowerCase(),
      parent: asString(args.parent)?.toUpperCase()
    };
  }
  return null;
}
function buildCloneObjectIntent(serverName, rawToolName, args, preferHyperfocused) {
  const objType = normalizeObjectType(asString(args.object_type) ?? "OBJ");
  const targetName = (asString(args.target_name) ?? asString(args.new_name) ?? "").toUpperCase();
  if (objType === "OBJ" || !targetName) return null;
  return {
    kind: "create",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: objType,
          objectName: targetName,
          parent: asString(args.parent)?.toUpperCase(),
          fallbackSource: "",
          autoActivated: false,
          transport: asString(args.transport),
          opKind: "create"
        },
        preferHyperfocused
      )
    ]
  };
}
function buildMoveObjectIntent(serverName, rawToolName, args, preferHyperfocused) {
  const id = resolveObjectIdentity(args);
  if (!id) return null;
  const targetPkg = asString(args.target_package) ?? asString(args.package);
  return {
    kind: "edit",
    rawToolName,
    packageName: targetPkg,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: id.objectType,
          objectName: id.objectName,
          includeType: id.includeType,
          parent: id.parent,
          objectUrl: asString(args.object_url),
          autoActivated: true,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildRenameObjectIntent(serverName, rawToolName, args, preferHyperfocused) {
  const oldId = resolveObjectIdentity(args);
  const newName = (asString(args.new_name) ?? asString(args.target_name) ?? "").toUpperCase();
  if (!oldId && !newName) return null;
  const objType = oldId?.objectType ?? normalizeObjectType(asString(args.object_type) ?? "OBJ");
  if (objType === "OBJ") return null;
  const transport = asString(args.transport);
  const targets = [];
  if (oldId) {
    targets.push(
      makeTargetSpec(
        serverName,
        {
          objectType: oldId.objectType,
          objectName: oldId.objectName,
          includeType: oldId.includeType,
          parent: oldId.parent,
          objectUrl: asString(args.object_url),
          transport,
          opKind: "delete"
        },
        preferHyperfocused
      )
    );
  }
  if (newName) {
    targets.push(
      makeTargetSpec(
        serverName,
        {
          objectType: objType,
          objectName: newName,
          includeType: oldId?.includeType,
          parent: oldId?.parent,
          fallbackSource: "",
          autoActivated: true,
          transport,
          opKind: "create"
        },
        preferHyperfocused
      )
    );
  }
  if (targets.length === 0) return null;
  return {
    kind: "edit",
    rawToolName,
    targets
  };
}
function buildPrettyPrintIntent(serverName, rawToolName, args, preferHyperfocused) {
  const id = resolveObjectIdentity(args);
  if (!id) return null;
  return {
    kind: "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: id.objectType,
          objectName: id.objectName,
          includeType: id.includeType,
          parent: id.parent,
          objectUrl: asString(args.object_url),
          fallbackSource: asString(args.source),
          autoActivated: false,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildImportFromFileIntent(serverName, rawToolName, args, preferHyperfocused) {
  const filePath = asString(args.file_path) ?? asString(args.path);
  const parsedFromFile = filePath ? parseAbapGitFilename(filePath) : null;
  const id = resolveObjectIdentity(args) ?? parsedFromFile;
  if (!id) return null;
  return {
    kind: "edit",
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: id.objectType,
          objectName: id.objectName,
          includeType: id.includeType,
          parent: id.parent,
          autoActivated: Boolean(args.activate),
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function buildUi5Intent(serverName, rawToolName, args, kind, preferHyperfocused) {
  const appName = (asString(args.app_name) ?? asString(args.name) ?? "").toUpperCase();
  if (!appName) return null;
  const relFile = asString(args.file_path) ?? asString(args.path);
  const content = asString(args.content) ?? asString(args.source);
  return {
    kind,
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: "UI5",
          objectName: appName,
          includeType: relFile,
          fallbackSource: kind === "delete" ? void 0 : content ?? JSON.stringify({ app_name: appName, ...args }, null, 2),
          autoActivated: true,
          transport: asString(args.transport)
        },
        preferHyperfocused
      )
    ]
  };
}
function resolveHyperfocusedSapIntent(serverName, args) {
  const action = (asString(args.action) ?? "").toLowerCase();
  const targetStr = asString(args.target) ?? "";
  const params = args.params && typeof args.params === "object" ? args.params : {};
  const { kind: tKind, name: tName } = parseTargetPair(targetStr);
  if (action === "edit") {
    if (tKind === "COMPARE_SOURCE" || tKind === "LOCK" || tKind === "UNLOCK" || tKind === "PUBLISH_SERVICE" || tKind === "UNPUBLISH_SERVICE" || asString(params.type)?.toLowerCase() === "set_description") {
      return null;
    }
    if (tKind === "EDITSOURCE") {
      return buildEditSourceIntent(serverName, "SAP:edit:EDITSOURCE", params, true, true, false);
    }
    if (tKind === "UPDATE_SOURCE") {
      return buildEditSourceIntent(serverName, "SAP:edit:UPDATE_SOURCE", params, true, false, true);
    }
    if (tKind === "CLAS_INCLUDE") {
      return buildClassIncludeIntent(
        serverName,
        "SAP:edit:CLAS_INCLUDE",
        { ...params, class_name: tName ?? params.class_name },
        true,
        false
      );
    }
    if (tKind === "ACTIVATE") {
      return buildActivateIntent(serverName, "SAP:edit:ACTIVATE", params, true);
    }
    if (tKind === "ACTIVATE_MULTI") {
      return buildActivateMultipleIntent(serverName, "SAP:edit:ACTIVATE_MULTI", params, true);
    }
    if (tKind === "ACTIVATE_PACKAGE") {
      return {
        kind: "activate-package",
        rawToolName: "SAP:edit:ACTIVATE_PACKAGE",
        targets: [],
        packageName: (asString(params.package) ?? asString(params.package_name) ?? tName)?.toUpperCase()
      };
    }
    const pType = asString(params.type)?.toLowerCase();
    if (pType === "write_program") {
      return buildWriteProgramIntent(serverName, "SAP:edit:write_program", params, true, false);
    }
    if (pType === "write_class") {
      return buildWriteClassIntent(serverName, "SAP:edit:write_class", params, true, true);
    }
    if (tKind && tName) {
      return buildWriteSourceIntent(
        serverName,
        "SAP:edit",
        { ...params, object_type: tKind, name: tName, mode: "update" },
        true,
        true
      );
    }
    return null;
  }
  if (action === "create") {
    if (tKind === "PROGRAM") {
      return buildWriteProgramIntent(serverName, "SAP:create:PROGRAM", params, true, true);
    }
    if (tKind === "CLASS_WITH_TESTS") {
      return buildCreateClassWithTestsIntent(serverName, "SAP:create:CLASS_WITH_TESTS", params, true, true);
    }
    if (tKind === "CLAS_TEST_INCLUDE") {
      return buildClassIncludeIntent(serverName, "SAP:create:CLAS_TEST_INCLUDE", params, true, true);
    }
    if (tKind === "OBJECT") {
      return buildCreateObjectIntent(serverName, "SAP:create:OBJECT", params, true);
    }
    if (tKind === "TABL") {
      return buildCreateTableIntent(
        serverName,
        "SAP:create:TABL",
        { ...params, name: tName ?? params.name },
        true
      );
    }
    if (tKind === "STRUCT" || tKind === "APPEND") {
      const source = asString(params.source);
      const objName = tName ?? asString(params.name)?.toUpperCase() ?? extractDdlObjectName(source);
      if (!objName) return null;
      return {
        kind: "create",
        rawToolName: `SAP:create:${tKind}`,
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: "STRU",
              objectName: objName,
              fallbackSource: source ?? "",
              autoActivated: true,
              transport: asString(params.transport)
            },
            true
          )
        ]
      };
    }
    if (tKind === "DOMA" || tKind === "DTEL") {
      const objName = tName ?? asString(params.name)?.toUpperCase();
      if (!objName) return null;
      return {
        kind: "create",
        rawToolName: `SAP:create:${tKind}`,
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: tKind,
              objectName: objName,
              fallbackSource: JSON.stringify({ type: tKind, name: objName, ...params }, null, 2),
              autoActivated: true,
              transport: asString(params.transport)
            },
            true
          )
        ]
      };
    }
    if (tKind === "ENHO" || tKind === "BADI_IMPL") {
      const objName = tName ?? asString(params.name)?.toUpperCase();
      if (!objName) return null;
      const source = asString(params.source);
      return {
        kind: "create",
        rawToolName: `SAP:create:${tKind}`,
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: "ENHO",
              objectName: objName,
              fallbackSource: source ?? JSON.stringify({ type: tKind, name: objName, ...params }, null, 2),
              autoActivated: Boolean(source || tKind === "BADI_IMPL"),
              transport: asString(params.transport)
            },
            true
          )
        ]
      };
    }
    if (tKind === "DEVC") {
      return buildCreatePackageIntent(
        serverName,
        "SAP:create:DEVC",
        { ...params, name: tName ?? params.name },
        true
      );
    }
    if (tKind === "CLONE") {
      return buildCloneObjectIntent(serverName, "SAP:create:CLONE", params, true);
    }
    return null;
  }
  if (action === "delete") {
    if (tKind === "UI5_FILE" || tKind === "UI5_APP") {
      return buildUi5Intent(
        serverName,
        `SAP:delete:${tKind}`,
        { ...params, app_name: tName ?? params.app_name },
        "delete",
        true
      );
    }
    if (tKind === "OBJECT") {
      return buildDeleteObjectIntent(serverName, "SAP:delete:OBJECT", params, true);
    }
    if (tKind && tName) {
      return {
        kind: "delete",
        rawToolName: "SAP:delete",
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: tKind,
              objectName: tName,
              parent: asString(params.parent)?.toUpperCase(),
              transport: asString(params.transport)
            },
            true
          )
        ]
      };
    }
    return null;
  }
  if (action === "i18n") {
    if (params.dry_run === true) return null;
    const op = (asString(params.op) ?? "").toLowerCase();
    if (op === "texts_set") {
      return buildSetTextElementsIntent(
        serverName,
        "SAP:i18n:texts_set",
        { ...params, program_name: tName ?? params.program_name },
        true,
        true
      );
    }
    if (op === "write_message_texts") {
      return buildWriteMessageClassTextsIntent(
        serverName,
        "SAP:i18n:write_message_texts",
        { ...params, name: tName ?? params.name },
        true
      );
    }
    return null;
  }
  if (action === "system") {
    const pType = asString(params.type)?.toLowerCase();
    if (pType === "deploy_from_file" || tKind === "DEPLOY_FROM_FILE") {
      return buildDeployFromFileIntent(serverName, "SAP:system:deploy_from_file", params, true);
    }
    if (pType === "import_from_file" || tKind === "IMPORT_FROM_FILE") {
      return buildImportFromFileIntent(serverName, "SAP:system:import_from_file", params, true);
    }
    if (pType === "rename" || tKind === "RENAME") {
      return buildRenameObjectIntent(serverName, "SAP:system:rename", params, true);
    }
    if (pType === "move" || tKind === "MOVE") {
      return buildMoveObjectIntent(serverName, "SAP:system:move", params, true);
    }
    if (pType === "pretty_print" || tKind === "PRETTY_PRINT") {
      return buildPrettyPrintIntent(serverName, "SAP:system:pretty_print", params, true);
    }
    return null;
  }
  return null;
}
function extractPackageName(args) {
  return (asString(args.package) ?? asString(args.package_name) ?? asString(args.target_package))?.toUpperCase();
}
function finalizeIntent(intent, args) {
  if (!intent) return null;
  const pkg = intent.packageName?.toUpperCase() ?? extractPackageName(args);
  const disableAutoActivate = args.activate === false || args.activate === "false";
  for (const t of intent.targets) {
    if (!t.packageName && pkg) t.packageName = pkg;
    if (disableAutoActivate && t.autoActivated) t.autoActivated = false;
  }
  if (!intent.packageName && pkg) {
    intent.packageName = pkg;
  }
  return intent;
}
function resolveWriteIntent(serverName, rawToolName, rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
  if (rawToolName === "SAP") {
    const params = args.params && typeof args.params === "object" ? args.params : {};
    return finalizeIntent(resolveHyperfocusedSapIntent(serverName, args), params);
  }
  let intent = null;
  switch (rawToolName) {
    case "EditSource":
      intent = buildEditSourceIntent(serverName, rawToolName, args, false, true, false);
      break;
    case "UpdateSource":
      intent = buildEditSourceIntent(serverName, rawToolName, args, false, false, true);
      break;
    case "WriteSource":
      intent = buildWriteSourceIntent(serverName, rawToolName, args, false, true);
      break;
    case "WriteProgram":
      intent = buildWriteProgramIntent(serverName, rawToolName, args, false, false);
      break;
    case "CreateAndActivateProgram":
      intent = buildWriteProgramIntent(serverName, rawToolName, args, false, true);
      break;
    case "WriteClass":
      intent = buildWriteClassIntent(serverName, rawToolName, args, false, true);
      break;
    case "CreateClassWithTests":
      intent = buildCreateClassWithTestsIntent(serverName, rawToolName, args, false, true);
      break;
    case "UpdateClassInclude":
      intent = buildClassIncludeIntent(serverName, rawToolName, args, false, false);
      break;
    case "CreateTestInclude":
      intent = buildClassIncludeIntent(serverName, rawToolName, args, false, true);
      break;
    case "CreateObject":
      intent = buildCreateObjectIntent(serverName, rawToolName, args, false);
      break;
    case "DeleteObject":
      intent = buildDeleteObjectIntent(serverName, rawToolName, args, false);
      break;
    case "WriteMessageClassTexts":
      intent = buildWriteMessageClassTextsIntent(serverName, rawToolName, args, false);
      break;
    case "CreateTable":
      intent = buildCreateTableIntent(serverName, rawToolName, args, false);
      break;
    case "CreatePackage":
      intent = buildCreatePackageIntent(serverName, rawToolName, args, false);
      break;
    case "SetTextElements":
      intent = buildSetTextElementsIntent(serverName, rawToolName, args, false, false);
      break;
    case "Activate":
      intent = buildActivateIntent(serverName, rawToolName, args, false);
      break;
    case "ActivateMultiple":
      intent = buildActivateMultipleIntent(serverName, rawToolName, args, false);
      break;
    case "ActivatePackage":
      intent = {
        kind: "activate-package",
        rawToolName,
        targets: [],
        packageName: (asString(args.package) ?? asString(args.package_name))?.toUpperCase()
      };
      break;
    case "DeployFromFile":
      intent = buildDeployFromFileIntent(serverName, rawToolName, args, false);
      break;
    case "ImportFromFile":
      intent = buildImportFromFileIntent(serverName, rawToolName, args, false);
      break;
    case "CloneObject":
      intent = buildCloneObjectIntent(serverName, rawToolName, args, false);
      break;
    case "MoveObject":
      intent = buildMoveObjectIntent(serverName, rawToolName, args, false);
      break;
    case "RenameObject":
      intent = buildRenameObjectIntent(serverName, rawToolName, args, false);
      break;
    case "PrettyPrint":
      intent = buildPrettyPrintIntent(serverName, rawToolName, args, false);
      break;
    case "UI5CreateApp":
      intent = buildUi5Intent(serverName, rawToolName, args, "create", false);
      break;
    case "UI5UploadFile":
      intent = buildUi5Intent(serverName, rawToolName, args, "edit", false);
      break;
    case "UI5DeleteFile":
    case "UI5DeleteApp":
      intent = buildUi5Intent(serverName, rawToolName, args, "delete", false);
      break;
    default:
      intent = null;
  }
  return finalizeIntent(intent, args);
}

// src/host/mcp-monitor.ts
var SENSITIVE_KEY_RE = /(?:pass(?:word|wd)?|secret|token|api[-_]?key|auth(?:orization)?|cookie|credential|private[-_]?key)/i;
var SOURCE_KEY_RE = /^(?:source|class_source|test_source|content|new_string|old_string|body|code)$/i;
function redactSecretsInText(text) {
  return text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi, "$1 [REDACTED]").replace(
    /\b(sap-password|password|passwd|secret|token|api[-_]?key|apikey|authorization)\s*([=:])\s*([^\s"',;&}]+)/gi,
    "$1$2[REDACTED]"
  );
}
function sanitizeValue(key, value, depth = 0) {
  if (SENSITIVE_KEY_RE.test(key)) {
    return "[REDACTED]";
  }
  if (typeof value === "string") {
    const redacted = redactSecretsInText(value);
    const lineCount = redacted.split(/\r?\n/).length;
    if (SOURCE_KEY_RE.test(key) && redacted.length > 160) {
      return `${redacted.slice(0, 140)}\u2026 [\u5171 ${lineCount} \u884C, ${redacted.length} \u5B57\u7B26]`;
    }
    if (redacted.length > 260) {
      return `${redacted.slice(0, 240)}\u2026 [\u5171 ${redacted.length} \u5B57\u7B26]`;
    }
    return redacted;
  }
  if (Array.isArray(value)) {
    if (depth >= 2) return `[Array(${value.length})]`;
    const sliced = value.slice(0, 6).map((item, idx) => sanitizeValue(String(idx), item, depth + 1));
    if (value.length > 6) sliced.push(`\u2026 (+${value.length - 6} \u9879)`);
    return sliced;
  }
  if (value && typeof value === "object") {
    if (depth >= 2) return "{...}";
    const out = {};
    const entries = Object.entries(value);
    for (const [k, v] of entries.slice(0, 12)) {
      if (v !== void 0) out[k] = sanitizeValue(k, v, depth + 1);
    }
    if (entries.length > 12) {
      out.__more__ = `+${entries.length - 12} \u4E2A\u5B57\u6BB5`;
    }
    return out;
  }
  return value;
}
function formatArgsSummary(rawArgs) {
  if (!rawArgs || typeof rawArgs !== "object") return "{}";
  try {
    const sanitized = sanitizeValue("root", rawArgs, 0);
    const json = JSON.stringify(sanitized, null, 2);
    return json.length > 1800 ? `${json.slice(0, 1800)}
\u2026(\u5DF2\u622A\u65AD)` : json;
  } catch {
    return "{}";
  }
}
function summarizeToolResult(outputText, errorMessage) {
  if (errorMessage) {
    return redactSecretsInText(errorMessage).replace(/\s+/g, " ").trim().slice(0, 240);
  }
  if (!outputText) return void 0;
  const cleaned = redactSecretsInText(outputText).replace(/\s+/g, " ").trim();
  if (!cleaned) return void 0;
  const lineCount = outputText.split(/\r?\n/).length;
  if (cleaned.length <= 220) return cleaned;
  return `${cleaned.slice(0, 210)}\u2026 (\u5171 ${lineCount} \u884C)`;
}
function extractPrimaryTargetFromArgs(args) {
  const transport = asString(args.transport);
  const url = asString(args.object_url) ?? asString(args.url);
  if (url) {
    const parsed = parseAdtUrl(url);
    if (parsed) {
      const targetLabel = `${parsed.objectType} ${parsed.objectName}${parsed.includeType ? ` (${parsed.includeType})` : ""}`;
      return {
        objectType: parsed.objectType,
        objectName: parsed.objectName,
        targetLabel,
        transport
      };
    }
    return { targetLabel: url, transport };
  }
  const name2 = asString(args.object_name) ?? asString(args.name) ?? asString(args.class_name) ?? asString(args.program_name) ?? asString(args.interface_name) ?? asString(args.table_name) ?? asString(args.structure_name) ?? asString(args.function_name) ?? asString(args.include_name) ?? asString(args.type_name) ?? asString(args.package_name) ?? asString(args.package) ?? asString(args.app_name) ?? asString(args.target_name);
  const rawType = asString(args.object_type) ?? asString(args.type);
  const objectType = rawType ? normalizeObjectType(rawType) : void 0;
  if (name2) {
    const upperName = name2.toUpperCase();
    return {
      objectType,
      objectName: upperName,
      targetLabel: objectType ? `${objectType} ${upperName}` : upperName,
      transport
    };
  }
  const query = asString(args.query) ?? asString(args.pattern) ?? asString(args.sql) ?? asString(args.file_path) ?? asString(args.path) ?? asString(args.transport);
  return {
    targetLabel: query,
    transport
  };
}
function analyzeWriteIntentBehavior(intent, args) {
  const first = intent.targets[0];
  const targetLabel = first ? `${first.objectType} ${first.objectName}${first.includeType ? ` (${first.includeType})` : ""}` : intent.packageName ? `PACKAGE ${intent.packageName}` : void 0;
  const transport = first?.transport ?? asString(args.transport);
  if (intent.kind === "activate" || intent.kind === "activate-package") {
    const detail = intent.targets.length > 1 ? `${intent.targets.length} \u4E2A\u5BF9\u8C61 (${intent.targets.slice(0, 3).map((t) => t.objectName).join(", ")}${intent.targets.length > 3 ? "\u2026" : ""})` : targetLabel ?? intent.packageName ?? "ABAP \u5BF9\u8C61";
    return {
      category: "activate",
      readOnly: false,
      purpose: `\u6FC0\u6D3B ${detail}`,
      targetLabel: detail,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport
    };
  }
  if (intent.kind === "create") {
    const isClone = intent.rawToolName === "CloneObject" || intent.rawToolName === "SAP:create:CLONE";
    const label = targetLabel ?? "ABAP \u5BF9\u8C61";
    return {
      category: "create",
      readOnly: false,
      purpose: isClone ? `\u514B\u9686\u521B\u5EFA ${label}` : `\u65B0\u5EFA ${label}${first?.autoActivated ? "\uFF08\u542B\u81EA\u52A8\u6FC0\u6D3B\uFF09" : ""}`,
      targetLabel,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport
    };
  }
  if (intent.kind === "delete") {
    const label = targetLabel ?? "ABAP \u5BF9\u8C61";
    return {
      category: "delete",
      readOnly: false,
      purpose: `\u5220\u9664 ${label}`,
      targetLabel,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport
    };
  }
  if (intent.rawToolName === "RenameObject" || intent.rawToolName === "SAP:system:rename") {
    const newName = asString(args.new_name)?.toUpperCase();
    const label = newName ? `${first?.objectName ?? ""} \u2192 ${newName}` : targetLabel ?? "\u5BF9\u8C61";
    return {
      category: "write",
      readOnly: false,
      purpose: `\u91CD\u547D\u540D\u5BF9\u8C61 ${label}`,
      targetLabel: label,
      objectType: first?.objectType,
      objectName: newName ?? first?.objectName,
      transport
    };
  }
  if (intent.rawToolName === "MoveObject" || intent.rawToolName === "SAP:system:move") {
    return {
      category: "write",
      readOnly: false,
      purpose: `\u79FB\u52A8 ${targetLabel ?? "\u5BF9\u8C61"} \u81F3\u5305 ${intent.packageName ?? ""}`.trim(),
      targetLabel,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport
    };
  }
  if (intent.rawToolName === "PrettyPrint" || intent.rawToolName === "SAP:system:pretty_print") {
    return {
      category: "write",
      readOnly: false,
      purpose: `\u683C\u5F0F\u5316 ABAP \u4EE3\u7801 ${targetLabel ?? ""}`.trim(),
      targetLabel,
      objectType: first?.objectType,
      objectName: first?.objectName,
      transport
    };
  }
  const methodHint = first?.methodName ? ` \xB7 \u65B9\u6CD5 ${first.methodName}` : "";
  return {
    category: "write",
    readOnly: false,
    purpose: `\u4FEE\u6539 ${targetLabel ?? "ABAP \u5BF9\u8C61"}${methodHint}`,
    targetLabel,
    objectType: first?.objectType,
    objectName: first?.objectName,
    transport
  };
}
function analyzeHyperfocusedSapNonWrite(args) {
  const action = (asString(args.action) ?? "").toLowerCase();
  const targetStr = asString(args.target) ?? "";
  const params = args.params && typeof args.params === "object" ? args.params : {};
  const { kind, name: name2 } = parseTargetPair(targetStr);
  const extracted = extractPrimaryTargetFromArgs(params);
  const targetLabel = targetStr || extracted.targetLabel;
  const objectType = kind && kind !== "OBJECT" ? normalizeObjectType(kind) : extracted.objectType;
  const objectName = name2 ?? extracted.objectName;
  switch (action) {
    case "read":
      return {
        category: "read",
        readOnly: true,
        purpose: `\u8BFB\u53D6 ${targetLabel || "SAP \u5BF9\u8C61"} \u6E90\u7801\u6216\u5143\u6570\u636E`,
        targetLabel,
        objectType,
        objectName,
        transport: extracted.transport
      };
    case "search":
    case "grep":
    case "find":
      return {
        category: "search",
        readOnly: true,
        purpose: `\u68C0\u7D22 SAP \u5BF9\u8C61/\u5F15\u7528 (${asString(params.query) ?? asString(params.pattern) ?? targetLabel ?? "\u5168\u5C40"})`,
        targetLabel,
        objectType,
        objectName
      };
    case "test":
    case "check":
      return {
        category: "test",
        readOnly: true,
        purpose: `\u6267\u884C\u8BED\u6CD5/ATC/\u5355\u5143\u6D4B\u8BD5 (${targetLabel || "\u5BF9\u8C61"})`,
        targetLabel,
        objectType,
        objectName
      };
    case "analyze":
      return {
        category: "search",
        readOnly: true,
        purpose: `\u5206\u6790\u8C03\u7528\u94FE/\u4F9D\u8D56\u7ED3\u6784 (${targetLabel || "\u5BF9\u8C61"})`,
        targetLabel,
        objectType,
        objectName
      };
    case "debug":
    case "trace":
      return {
        category: "debug",
        readOnly: true,
        purpose: `\u8C03\u8BD5/\u8DDF\u8E2A\u6216\u6392\u67E5 Dump (${targetLabel || "SAP"})`,
        targetLabel,
        objectType,
        objectName
      };
    case "edit":
      return {
        category: kind === "COMPARE_SOURCE" ? "read" : "system",
        readOnly: kind === "COMPARE_SOURCE",
        purpose: kind === "LOCK" ? `\u9501\u5B9A SAP \u5BF9\u8C61 ${extracted.targetLabel ?? ""}`.trim() : kind === "UNLOCK" ? `\u89E3\u9501 SAP \u5BF9\u8C61 ${extracted.targetLabel ?? ""}`.trim() : kind === "COMPARE_SOURCE" ? `\u5BF9\u6BD4\u6E90\u7801\u5DEE\u5F02 ${extracted.targetLabel ?? ""}`.trim() : `\u6267\u884C SAP \u7F16\u8F91\u8F85\u52A9\u52A8\u4F5C (${targetLabel || "edit"})`,
        targetLabel,
        objectType,
        objectName,
        transport: extracted.transport
      };
    case "transport":
      return {
        category: "transport",
        readOnly: !/create|release|delete/i.test(targetStr),
        purpose: `\u4F20\u8F93\u8BF7\u6C42(TR)\u64CD\u4F5C: ${targetLabel || "\u67E5\u8BE2"}`,
        targetLabel,
        transport: extracted.transport
      };
    case "i18n":
      return {
        category: "read",
        readOnly: true,
        purpose: `\u67E5\u8BE2\u591A\u8BED\u8A00\u6587\u672C/\u6D88\u606F\u7C7B (${asString(params.op) ?? targetLabel ?? ""})`,
        targetLabel,
        objectType,
        objectName
      };
    case "system":
      return {
        category: "system",
        readOnly: true,
        purpose: `\u67E5\u8BE2 SAP \u7CFB\u7EDF\u4FE1\u606F/\u7EC4\u4EF6 (${asString(params.type) ?? targetLabel ?? ""})`,
        targetLabel
      };
    default:
      return {
        category: "other",
        readOnly: true,
        purpose: `\u8C03\u7528 SAP(${action || "unknown"}) ${targetLabel ?? ""}`.trim(),
        targetLabel,
        objectType,
        objectName
      };
  }
}
var EXPERT_TOOL_MAP = [
  { pattern: /^GetTableContents$/i, category: "read", readOnly: true, verb: "\u67E5\u8BE2\u8868\u6570\u636E\u9884\u89C8" },
  { pattern: /^Get(Source|Program|Class|ClassInclude|ClassComponents|ClassInfo|Interface|Include|Function|FunctionGroup|Structure|Table|TypeInfo|Package|TextElements|Messages|ObjectStructure|Variants|PrettyPrinterSettings)$/i, category: "read", readOnly: true, verb: "\u8BFB\u53D6\u6E90\u7801/\u5143\u6570\u636E" },
  { pattern: /^(SearchObject|GrepObject|GrepObjects|GrepPackage|GrepPackages|FindDefinition|FindReferences|GetCallersOf|GetCalleesOf|GetCallGraph|CompareCallGraphs|AnalyzeCallGraph|GetTypeHierarchy|GetCDSDependencies|ListDependencies|CompareSource|CodeCompletion)$/i, category: "search", readOnly: true, verb: "\u4EE3\u7801\u641C\u7D22/\u5F15\u7528\u4E0E\u4F9D\u8D56\u5206\u6790" },
  { pattern: /^(SyntaxCheck|RunATCCheck|GetATCCustomizing|RunUnitTests)$/i, category: "test", readOnly: true, verb: "\u8FD0\u884C\u8BED\u6CD5/ATC/\u5355\u5143\u6D4B\u8BD5" },
  { pattern: /^(GetTransport|GetTransportInfo|GetUserTransports|ListTransports)$/i, category: "transport", readOnly: true, verb: "\u67E5\u8BE2\u4F20\u8F93\u8BF7\u6C42(TR)" },
  { pattern: /^(CreateTransport|ReleaseTransport|DeleteTransport)$/i, category: "transport", readOnly: false, verb: "\u7BA1\u7406\u4F20\u8F93\u8BF7\u6C42(TR)" },
  { pattern: /^(ExecuteABAP|RunReport|RunReportAsync|CallRFC)$/i, category: "debug", readOnly: false, verb: "\u6267\u884C ABAP \u7A0B\u5E8F / RFC \u8C03\u7528" },
  { pattern: /^(GetDump|ListDumps|GetTrace|ListTraces|ListSQLTraces|GetSQLTraceState|RunQuery|GetAsyncResult)$/i, category: "debug", readOnly: true, verb: "\u53EA\u8BFB SQL \u67E5\u8BE2 / Trace / Dump \u5206\u6790" },
  { pattern: /^(Debugger|AMDP)/i, category: "debug", readOnly: false, verb: "ABAP / AMDP \u8C03\u8BD5\u64CD\u4F5C" },
  { pattern: /^(LockObject|UnlockObject|PublishServiceBinding|UnpublishServiceBinding|InstallAbapGit|InstallDummyTest|InstallZADTVSP)$/i, category: "system", readOnly: false, verb: "\u9501 / \u670D\u52A1\u53D1\u5E03 / \u5B89\u88C5\u9AD8\u5371\u64CD\u4F5C" },
  { pattern: /^(GetSystemInfo|GetConnectionInfo|GetInstalledComponents|GetFeatures|GetAbapHelp|GetTransaction|GetInactiveObjects)$/i, category: "system", readOnly: true, verb: "\u67E5\u8BE2\u7CFB\u7EDF\u4FE1\u606F / \u672A\u6FC0\u6D3B\u6E05\u5355" },
  { pattern: /^(UI5Get|UI5List)/i, category: "read", readOnly: true, verb: "\u8BFB\u53D6 UI5 \u5E94\u7528\u4FE1\u606F" },
  { pattern: /^(Git|ExportToFile|SaveToFile)/i, category: "system", readOnly: true, verb: "abapGit/\u5BFC\u51FA\u8F85\u52A9\u64CD\u4F5C" }
];
function analyzeMcpBehavior(input) {
  const argsObj = input.args && typeof input.args === "object" ? input.args : {};
  const argsSummary = formatArgsSummary(argsObj);
  if (input.writeIntent) {
    return {
      ...analyzeWriteIntentBehavior(input.writeIntent, argsObj),
      argsSummary
    };
  }
  if (input.isAbapServer && input.rawToolName === "SAP") {
    return {
      ...analyzeHyperfocusedSapNonWrite(argsObj),
      argsSummary
    };
  }
  const extracted = extractPrimaryTargetFromArgs(argsObj);
  if (input.isAbapServer) {
    for (const rule of EXPERT_TOOL_MAP) {
      if (rule.pattern.test(input.rawToolName)) {
        return {
          category: rule.category,
          readOnly: rule.readOnly,
          purpose: `${rule.verb}${extracted.targetLabel ? `: ${extracted.targetLabel}` : ""}`,
          ...extracted,
          argsSummary
        };
      }
    }
    return {
      category: "other",
      readOnly: !/^(create|update|write|edit|delete|deploy|import|clone|move|rename)/i.test(input.rawToolName),
      purpose: `\u8C03\u7528 ABAP \u5DE5\u5177 ${input.rawToolName}${extracted.targetLabel ? ` (${extracted.targetLabel})` : ""}`,
      ...extracted,
      argsSummary
    };
  }
  const lower = input.rawToolName.toLowerCase();
  const genericTarget = asString(argsObj.query) ?? asString(argsObj.topic) ?? asString(argsObj.libraryName) ?? asString(argsObj.url) ?? asString(argsObj.path) ?? asString(argsObj.file_path) ?? asString(argsObj.name) ?? asString(argsObj.id) ?? asString(argsObj.title) ?? asString(argsObj.command);
  let category = "other";
  let readOnly = true;
  let verb = "\u8C03\u7528\u5DE5\u5177";
  if (/search|find|query|grep|lookup|resolve/i.test(lower)) {
    category = "search";
    verb = "\u68C0\u7D22/\u67E5\u8BE2";
  } else if (/get|read|list|fetch|show|inspect|view|describe/i.test(lower)) {
    category = "read";
    verb = "\u8BFB\u53D6/\u83B7\u53D6";
  } else if (/create|add|new|insert|post/i.test(lower)) {
    category = "create";
    readOnly = false;
    verb = "\u521B\u5EFA";
  } else if (/delete|remove|drop|destroy/i.test(lower)) {
    category = "delete";
    readOnly = false;
    verb = "\u5220\u9664";
  } else if (/update|edit|write|set|patch|save|upload|put|modify/i.test(lower)) {
    category = "write";
    readOnly = false;
    verb = "\u4FEE\u6539/\u5199\u5165";
  } else if (/run|exec|test|check|lint|build/i.test(lower)) {
    category = "test";
    readOnly = false;
    verb = "\u6267\u884C/\u68C0\u67E5";
  }
  return {
    category,
    readOnly,
    purpose: `[${input.serverName}] ${verb} ${input.rawToolName}${genericTarget ? `: ${genericTarget}` : ""}`,
    targetLabel: genericTarget,
    argsSummary
  };
}

// src/host/mcp-reader.ts
import { randomUUID } from "node:crypto";
function hasMcpTool(ctx, publicName) {
  try {
    return Boolean(ctx.tools?.get?.(publicName));
  } catch {
    return false;
  }
}
async function invokeReadToolResult(ctx, serverName, rawToolName, args, timeoutMs = 25e3) {
  const publicName = `mcp__${serverName}__${rawToolName}`;
  try {
    const toolDef = ctx.tools?.get?.(publicName);
    if (!toolDef || typeof toolDef.execute !== "function") {
      return { output: null, error: `\u5DE5\u5177 ${publicName} \u672A\u6302\u8F7D\u6216\u4E0D\u53EF\u6267\u884C` };
    }
    const output = await toolDef.execute(args, {
      signal: AbortSignal.timeout(timeoutMs),
      callId: `abap-diff-read-${Date.now()}-${randomUUID().slice(0, 6)}`,
      name: publicName,
      arguments: args,
      deferContext: () => {
      }
    });
    const text = extractTextFromToolOutput(output);
    const rec = output && typeof output === "object" ? output : null;
    if (rec?.isError || rec?.error?.message) {
      return {
        output: null,
        error: rec.error?.message || text || `${rawToolName} \u8C03\u7528\u8FD4\u56DE\u9519\u8BEF`
      };
    }
    if (text === null) {
      return { output: null, error: `${rawToolName} \u8FD4\u56DE\u7A7A\u5185\u5BB9` };
    }
    return { output: text };
  } catch (err) {
    return {
      output: null,
      error: err instanceof Error ? err.message : String(err)
    };
  }
}
async function tryReadTargetDetailed(ctx, target) {
  const candidates = [target.readCall, ...target.fallbackReadCalls ?? []].filter(
    (c) => Boolean(c)
  );
  let lastError;
  for (const call of candidates) {
    const publicName = `mcp__${target.serverName}__${call.rawToolName}`;
    try {
      if (!ctx.tools?.get?.(publicName)) continue;
    } catch {
      continue;
    }
    const res = await invokeReadToolResult(ctx, target.serverName, call.rawToolName, call.args);
    if (res.output !== null) return { source: res.output };
    if (res.error) lastError = res.error;
  }
  return { source: null, ...lastError ? { error: lastError } : {} };
}
async function tryReadTarget(ctx, target) {
  const res = await tryReadTargetDetailed(ctx, target);
  return res.source;
}

// src/host/quality-parser.ts
function resolveTargetFromArgs(serverName, args, rawTargetStr) {
  const url = asString(args.object_url) ?? asString(args.url);
  if (url) {
    const parsed = parseAdtUrl(url);
    if (parsed) {
      return {
        serverName,
        objectType: parsed.objectType,
        objectName: parsed.objectName,
        includeType: parsed.includeType,
        parent: parsed.parent,
        filePath: buildShadowFilePath(serverName, parsed)
      };
    }
  }
  const pair = rawTargetStr ? parseTargetPair(rawTargetStr) : { kind: "", name: void 0 };
  const rawType = asString(args.object_type) ?? (pair.kind && !/^(SYNTAX|ATC|UNIT|TEST|CHECK)$/i.test(pair.kind) ? pair.kind : void 0) ?? (asString(args.class_name) ? "CLAS" : asString(args.program_name) ? "PROG" : void 0);
  const rawName = asString(args.name) ?? asString(args.object_name) ?? asString(args.class_name) ?? asString(args.program_name) ?? pair.name;
  if (!rawName) return null;
  const objectType = normalizeObjectType(rawType ?? "OBJ");
  const objectName = rawName.toUpperCase();
  const includeType = asString(args.include)?.toLowerCase();
  const parent = asString(args.parent)?.toUpperCase();
  return {
    serverName,
    objectType,
    objectName,
    includeType: includeType && includeType !== "main" ? includeType : void 0,
    parent,
    filePath: buildShadowFilePath(serverName, {
      objectType,
      objectName,
      includeType,
      parent
    })
  };
}
function resolveQualityCheckIntent(serverName, rawToolName, rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
  if (rawToolName === "SyntaxCheck") {
    const target = resolveTargetFromArgs(serverName, args);
    return target ? { kind: "syntax", ...target } : null;
  }
  if (rawToolName === "RunATCCheck") {
    const target = resolveTargetFromArgs(serverName, args);
    return target ? { kind: "atc", ...target } : null;
  }
  if (rawToolName === "RunUnitTests") {
    const target = resolveTargetFromArgs(serverName, args);
    return target ? { kind: "unitTest", ...target } : null;
  }
  if (rawToolName === "SAP") {
    const action = (asString(args.action) ?? "").toLowerCase();
    const targetStr = asString(args.target) ?? "";
    const params = args.params && typeof args.params === "object" ? args.params : {};
    const pType = (asString(params.type) ?? "").toLowerCase();
    if (action !== "test" && action !== "check" && !(action === "analyze" && pType.includes("syntax"))) {
      return null;
    }
    const combined = `${pType} ${targetStr.toLowerCase()}`;
    let kind = "unitTest";
    if (combined.includes("syntax")) kind = "syntax";
    else if (combined.includes("atc")) kind = "atc";
    else if (action === "check" && !combined.includes("unit")) kind = "syntax";
    const target = resolveTargetFromArgs(serverName, params, targetStr);
    return target ? { kind, ...target } : null;
  }
  return null;
}
function tryParseJson(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}
function parseSyntaxOutput(text, checkedAt, mcpEventId) {
  const parsed = tryParseJson(text);
  if (parsed && typeof parsed === "object") {
    const obj = !Array.isArray(parsed) ? parsed : null;
    const list = Array.isArray(parsed) ? parsed : obj ? Array.isArray(obj.errors) ? obj.errors : Array.isArray(obj.messages) ? obj.messages : Array.isArray(obj.results) ? obj.results : null : null;
    if (list) {
      let errors2 = 0;
      let warnings2 = 0;
      for (const item of list) {
        if (!item || typeof item !== "object") {
          if (typeof item === "string" && item.trim()) errors2++;
          continue;
        }
        const rec = item;
        const sev = String(rec.severity ?? rec.type ?? rec.level ?? "E").toUpperCase();
        if (sev === "W" || sev === "WARNING" || sev === "WARN") warnings2++;
        else if (sev === "I" || sev === "INFO") continue;
        else errors2++;
      }
      if (errors2 > 0) {
        return { status: "fail", summary: `${errors2} \u9519\u8BEF`, errors: errors2, warnings: warnings2, checkedAt, stale: false, mcpEventId };
      }
      if (warnings2 > 0) {
        return { status: "warn", summary: `${warnings2} \u544A\u8B66`, errors: 0, warnings: warnings2, checkedAt, stale: false, mcpEventId };
      }
      return { status: "pass", summary: "\u901A\u8FC7", errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
    }
    if (obj) {
      if (obj.hasErrors === true || obj.valid === false) {
        return { status: "fail", summary: "\u5B58\u5728\u8BED\u6CD5\u9519\u8BEF", errors: 1, checkedAt, stale: false, mcpEventId };
      }
      if (obj.hasErrors === false || obj.valid === true) {
        return { status: "pass", summary: "\u901A\u8FC7", errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
      }
    }
  }
  if (/\bno\s+syntax\s+errors\b|\b0\s+errors?\b|\bsyntax\s+check\s+passed\b|语法检查通过|无语法错误/i.test(text)) {
    return { status: "pass", summary: "\u901A\u8FC7", errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
  }
  const errMatch = /(\d+)\s+errors?\b/i.exec(text);
  const warnMatch = /(\d+)\s+warnings?\b/i.exec(text);
  const errors = errMatch ? Number.parseInt(errMatch[1], 10) : /\bsyntax\s+error\b|语法错误/i.test(text) ? 1 : 0;
  const warnings = warnMatch ? Number.parseInt(warnMatch[1], 10) : 0;
  if (errors > 0) {
    return { status: "fail", summary: `${errors} \u9519\u8BEF`, errors, warnings, checkedAt, stale: false, mcpEventId };
  }
  if (warnings > 0) {
    return { status: "warn", summary: `${warnings} \u544A\u8B66`, errors: 0, warnings, checkedAt, stale: false, mcpEventId };
  }
  return { status: "pass", summary: "\u901A\u8FC7", errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
}
function parseAtcOutput(text, checkedAt, mcpEventId) {
  const parsed = tryParseJson(text);
  if (parsed && typeof parsed === "object") {
    const list = Array.isArray(parsed) ? parsed : parsed.findings ?? parsed.results ?? parsed.items;
    if (Array.isArray(list)) {
      let errors2 = 0;
      let warnings2 = 0;
      let infos = 0;
      for (const item of list) {
        if (!item || typeof item !== "object") continue;
        const rec = item;
        const p = String(rec.priority ?? rec.severity ?? rec.level ?? "2").toUpperCase();
        if (p === "1" || p === "E" || p === "ERROR" || p === "HIGH") errors2++;
        else if (p === "2" || p === "W" || p === "WARNING" || p === "WARN" || p === "MEDIUM") warnings2++;
        else infos++;
      }
      if (errors2 > 0) {
        return { status: "fail", summary: `${errors2} \u9519\u8BEF`, errors: errors2, warnings: warnings2, infos, checkedAt, stale: false, mcpEventId };
      }
      if (warnings2 > 0) {
        return { status: "warn", summary: `${warnings2} \u544A\u8B66`, errors: 0, warnings: warnings2, infos, checkedAt, stale: false, mcpEventId };
      }
      return {
        status: "pass",
        summary: infos > 0 ? `\u901A\u8FC7 (${infos} \u63D0\u793A)` : "\u901A\u8FC7",
        errors: 0,
        warnings: 0,
        infos,
        checkedAt,
        stale: false,
        mcpEventId
      };
    }
  }
  if (/\b0\s+findings\b|\bno\s+findings\b|\bno\s+atc\b|无\s*ATC\s*问题/i.test(text)) {
    return { status: "pass", summary: "\u901A\u8FC7", errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
  }
  let errors = 0;
  let warnings = 0;
  let hasSummaryP1 = false;
  let hasSummaryP2 = false;
  for (const m of text.matchAll(/\bpriority\s*1\s*[:=]\s*(\d+)\b/gi)) {
    hasSummaryP1 = true;
    errors += Number.parseInt(m[1], 10);
  }
  for (const m of text.matchAll(/\bpriority\s*2\s*[:=]\s*(\d+)\b/gi)) {
    hasSummaryP2 = true;
    warnings += Number.parseInt(m[1], 10);
  }
  const explicitErrLabel = /\berrors?\s*[:=]\s*(\d+)\b/i.exec(text);
  const explicitErrBefore = /(\d+)\s+(?:errors?|priority\s*1)\b/i.exec(text);
  if (!hasSummaryP1 && explicitErrLabel) {
    hasSummaryP1 = true;
    errors = Number.parseInt(explicitErrLabel[1], 10);
  } else if (!hasSummaryP1 && explicitErrBefore) {
    hasSummaryP1 = true;
    errors = Number.parseInt(explicitErrBefore[1], 10);
  }
  const explicitWarnLabel = /\bwarnings?\s*[:=]\s*(\d+)\b/i.exec(text);
  const explicitWarnBefore = /(\d+)\s+(?:warnings?|priority\s*2)\b/i.exec(text);
  if (!hasSummaryP2 && explicitWarnLabel) {
    hasSummaryP2 = true;
    warnings = Number.parseInt(explicitWarnLabel[1], 10);
  } else if (!hasSummaryP2 && explicitWarnBefore) {
    hasSummaryP2 = true;
    warnings = Number.parseInt(explicitWarnBefore[1], 10);
  }
  if (!hasSummaryP1) {
    const p1Matches = text.match(/\bPriority\s*1\b(?!\s*[:=]\s*\d)|\[E\]/gi);
    if (p1Matches) errors += p1Matches.length;
  }
  if (!hasSummaryP2) {
    const p2Matches = text.match(/\bPriority\s*2\b(?!\s*[:=]\s*\d)|\[W\]/gi);
    if (p2Matches) warnings += p2Matches.length;
  }
  if (errors > 0) {
    return { status: "fail", summary: `${errors} \u9519\u8BEF`, errors, warnings, checkedAt, stale: false, mcpEventId };
  }
  if (warnings > 0) {
    return { status: "warn", summary: `${warnings} \u544A\u8B66`, errors: 0, warnings, checkedAt, stale: false, mcpEventId };
  }
  return { status: "pass", summary: "\u901A\u8FC7", errors: 0, warnings: 0, checkedAt, stale: false, mcpEventId };
}
function parseUnitTestOutput(text, checkedAt, mcpEventId) {
  const parsed = tryParseJson(text);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const obj = parsed;
    let passed = typeof obj.passed === "number" ? obj.passed : void 0;
    let failed = typeof obj.failed === "number" ? obj.failed : void 0;
    const total = typeof obj.total === "number" ? obj.total : void 0;
    if (passed === void 0 && failed === void 0 && Array.isArray(obj.test_classes ?? obj.methods)) {
      const items = obj.test_classes ?? obj.methods;
      passed = 0;
      failed = 0;
      for (const it of items) {
        if (!it || typeof it !== "object") continue;
        if (typeof it.passed === "number") passed += it.passed;
        if (typeof it.failed === "number") failed += it.failed;
        if (Array.isArray(it.methods)) {
          for (const m of it.methods) {
            const st = String(m?.status ?? "").toLowerCase();
            if (st === "fail" || st === "failed" || st === "error") failed++;
            else if (st === "pass" || st === "passed" || st === "ok") passed++;
          }
        }
      }
    }
    if (passed !== void 0 || failed !== void 0 || total !== void 0) {
      const f = failed ?? 0;
      const p = passed ?? (total !== void 0 ? Math.max(0, total - f) : 0);
      const t = total ?? p + f;
      if (t === 0) {
        return { status: "warn", summary: "\u65E0\u5355\u6D4B", passed: 0, failed: 0, checkedAt, stale: false, mcpEventId };
      }
      if (f > 0) {
        return { status: "fail", summary: `${f}/${t} \u5931\u8D25`, passed: p, failed: f, checkedAt, stale: false, mcpEventId };
      }
      return { status: "pass", summary: `${p}/${t} \u901A\u8FC7`, passed: p, failed: 0, checkedAt, stale: false, mcpEventId };
    }
  }
  if (/\bno\s+(?:unit\s+)?tests?\b|\b0\s+(?:unit\s+)?tests?\b|\b0\/0\b/i.test(text)) {
    return { status: "warn", summary: "\u65E0\u5355\u6D4B", passed: 0, failed: 0, checkedAt, stale: false, mcpEventId };
  }
  const ratioMatch = /(\d+)\s*\/\s*(\d+)\s*(?:unit\s*)?tests?\s*passed/i.exec(text);
  if (ratioMatch) {
    const passed = Number.parseInt(ratioMatch[1], 10);
    const total = Number.parseInt(ratioMatch[2], 10);
    const failed = Math.max(0, total - passed);
    if (total === 0) {
      return { status: "warn", summary: "\u65E0\u5355\u6D4B", passed: 0, failed: 0, checkedAt, stale: false, mcpEventId };
    }
    if (failed > 0) {
      return { status: "fail", summary: `${failed}/${total} \u5931\u8D25`, passed, failed, checkedAt, stale: false, mcpEventId };
    }
    return { status: "pass", summary: `${passed}/${total} \u901A\u8FC7`, passed, failed: 0, checkedAt, stale: false, mcpEventId };
  }
  const passMatch = /(?:(\d+)\s+passed\b|\bpassed\s*[:=]\s*(\d+))/i.exec(text);
  const failMatch = /(?:(\d+)\s+failed\b|\bfailed\s*[:=]\s*(\d+))/i.exec(text);
  if (passMatch || failMatch) {
    const passed = passMatch ? Number.parseInt(passMatch[1] ?? passMatch[2], 10) : 0;
    const failed = failMatch ? Number.parseInt(failMatch[1] ?? failMatch[2], 10) : 0;
    const total = passed + failed;
    if (passMatch && total === 0) {
      return { status: "warn", summary: "\u65E0\u5355\u6D4B", passed: 0, failed: 0, checkedAt, stale: false, mcpEventId };
    }
    if (failed > 0) {
      return { status: "fail", summary: `${failed}/${total} \u5931\u8D25`, passed, failed, checkedAt, stale: false, mcpEventId };
    }
    if (passMatch) {
      return { status: "pass", summary: `${passed}/${total} \u901A\u8FC7`, passed, failed: 0, checkedAt, stale: false, mcpEventId };
    }
  }
  if (/\b(?:tests?|unit\s*tests?)\s+failed\b|\bfailed\b/i.test(text) && !/(?:\b0\s+failed\b|\bfailed\s*[:=]\s*0\b)/i.test(text)) {
    return { status: "fail", summary: "\u5355\u6D4B\u5931\u8D25", failed: 1, checkedAt, stale: false, mcpEventId };
  }
  return { status: "pass", summary: "\u901A\u8FC7", checkedAt, stale: false, mcpEventId };
}
function parseQualityCheckOutput(kind, outputText, toolError, mcpEventId) {
  const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
  if (toolError) {
    return {
      status: "error",
      summary: "\u68C0\u67E5\u5931\u8D25",
      checkedAt,
      stale: false,
      mcpEventId
    };
  }
  const text = outputText ?? "";
  if (kind === "syntax") return parseSyntaxOutput(text, checkedAt, mcpEventId);
  if (kind === "atc") return parseAtcOutput(text, checkedAt, mcpEventId);
  return parseUnitTestOutput(text, checkedAt, mcpEventId);
}

// src/host/interceptor.ts
var FILE_LOCK_SAFETY_MS = 6e4;
function hasRegisteredTool(ctx, toolName) {
  try {
    return Boolean(ctx.tools?.get?.(toolName));
  } catch {
    return false;
  }
}
function isAbapMcpServer(ctx, serverName) {
  if (isAbapServerName(serverName)) return true;
  return hasRegisteredTool(ctx, `mcp__${serverName}__SAP`) || hasRegisteredTool(ctx, `mcp__${serverName}__GetSource`) || hasRegisteredTool(ctx, `mcp__${serverName}__EditSource`);
}
function scanRegisteredServers(ctx, store) {
  try {
    let names = [];
    if (typeof ctx.tools?.getAll === "function") {
      const list = ctx.tools.getAll();
      if (Array.isArray(list)) {
        names = list.map((t) => String(t?.name ?? "")).filter(Boolean);
      }
    } else {
      const view = ctx.tools?.view?.();
      if (view?.knownNames) {
        names = [...view.knownNames].map(String);
      }
    }
    if (names.length === 0) return;
    const found = /* @__PURE__ */ new Set();
    for (const fullName of names) {
      const parsed = parseMcpToolName(fullName);
      if (parsed && (isAbapServerName(parsed.serverName) || parsed.rawName === "SAP" || parsed.rawName === "GetSource" || parsed.rawName === "EditSource")) {
        found.add(parsed.serverName);
      }
    }
    if (found.size > 0) {
      store.registerDetectedServers([...found]);
    }
  } catch {
  }
}
function attachAbapInterceptor(ctx, git, store) {
  const pendingCalls = /* @__PURE__ */ new Map();
  const callSessionMap = /* @__PURE__ */ new Map();
  const fileLocks = /* @__PURE__ */ new Map();
  let latestActiveDshSessionId;
  const acquireFileLocks = async (rawPaths) => {
    const uniqueSorted = [...new Set(rawPaths.filter(Boolean))].sort();
    if (uniqueSorted.length === 0) return () => {
    };
    const releasers = [];
    for (const fp of uniqueSorted) {
      const prev = fileLocks.get(fp) ?? Promise.resolve();
      let resolveCurrent;
      const tail = new Promise((r) => {
        resolveCurrent = r;
      });
      fileLocks.set(fp, tail);
      await prev;
      releasers.push(() => {
        resolveCurrent();
        if (fileLocks.get(fp) === tail) {
          fileLocks.delete(fp);
        }
      });
    }
    let released = false;
    const releaseAll = () => {
      if (released) return;
      released = true;
      clearTimeout(safetyTimer);
      for (let i = releasers.length - 1; i >= 0; i--) {
        releasers[i]();
      }
    };
    const safetyTimer = setTimeout(releaseAll, FILE_LOCK_SAFETY_MS);
    safetyTimer.unref?.();
    return releaseAll;
  };
  scanRegisteredServers(ctx, store);
  const offToolsChange = ctx.on("tools/change", () => {
    scanRegisteredServers(ctx, store);
  });
  const offSessionEvent = ctx.on("session/event", (session, event) => {
    try {
      const dshSessionId = typeof session?.id === "string" ? session.id : typeof session?.header?.id === "string" ? session.header.id : void 0;
      if (dshSessionId) latestActiveDshSessionId = dshSessionId;
      const type = event?.type;
      if (type === "user/message") {
        const content = event?.data?.content;
        let text = "";
        if (typeof content === "string") {
          text = content;
        } else if (Array.isArray(content)) {
          text = content.filter((b) => b?.type === "text" && typeof b?.text === "string").map((b) => b.text).join(" ");
        }
        if (text) store.noteUserPrompt(dshSessionId, text);
      } else if (type === "turn/start") {
        store.noteTurnStart(dshSessionId);
      } else if (type === "turn/end") {
        void store.noteTurnEnd(dshSessionId);
      } else if (type === "tool/call") {
        const callId = event?.data?.callId ?? event?.data?.id;
        if (typeof callId === "string" && dshSessionId) {
          callSessionMap.set(callId, dshSessionId);
        }
      }
    } catch {
    }
  });
  const offPre = ctx.on("tools/pre-execute", async (exec, next) => {
    let releaseLocks;
    try {
      const publicName = String(exec?.name ?? "");
      const parsedName = parseMcpToolName(publicName);
      if (parsedName) {
        const dshSessionId = callSessionMap.get(String(exec?.callId ?? "")) ?? (typeof exec?.sessionId === "string" ? exec.sessionId : void 0) ?? (typeof exec?.session?.id === "string" ? exec.session.id : void 0) ?? (typeof exec?.agent?.sessionId === "string" ? exec.agent.sessionId : void 0) ?? (typeof exec?.agent?.session?.id === "string" ? exec.agent.session.id : void 0) ?? latestActiveDshSessionId;
        const abapServer = isAbapMcpServer(ctx, parsedName.serverName);
        if (abapServer) {
          store.registerDetectedServers([parsedName.serverName]);
        }
        const intent = abapServer ? resolveWriteIntent(parsedName.serverName, parsedName.rawName, exec?.arguments) : null;
        if (abapServer && store.isServerReadOnlyLocked(parsedName.serverName)) {
          const analyzed = analyzeMcpBehavior({
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            args: exec?.arguments,
            isAbapServer: abapServer,
            writeIntent: intent
          });
          if (intent !== null || !analyzed.readOnly) {
            const blockMsg = `READONLY_LOCKED: \u7CFB\u7EDF ${parsedName.serverName} \u5DF2\u5F00\u542F\u53EA\u8BFB\u4FDD\u62A4\u9501\u5B9A\uFF0C\u5DF2\u62E6\u622A\u5199\u64CD\u4F5C ${parsedName.rawName}\uFF08${analyzed.purpose}\uFF09\u3002\u5982\u9700\u89E3\u9664\uFF0C\u8BF7\u5728 ABAP Diff \u8BBE\u7F6E\u4E2D\u5173\u95ED\u8BE5\u7CFB\u7EDF\u7684\u53EA\u8BFB\u9501\u5B9A\u3002`;
            if (store.getSettings().monitorMcp) {
              const blockedId = `mcp-${Date.now()}-${randomUUID2().slice(0, 6)}`;
              const nowIso = (/* @__PURE__ */ new Date()).toISOString();
              await store.recordMcpCallStart({
                id: blockedId,
                callId: String(exec?.callId ?? blockedId),
                serverName: parsedName.serverName,
                rawToolName: parsedName.rawName,
                publicName,
                isAbapServer: true,
                category: analyzed.category,
                readOnly: false,
                purpose: `\u53EA\u8BFB\u9501\u5B9A\u5DF2\u62E6\u622A \xB7 ${analyzed.purpose}`,
                targetLabel: analyzed.targetLabel,
                objectType: analyzed.objectType,
                objectName: analyzed.objectName,
                transport: analyzed.transport,
                argsSummary: analyzed.argsSummary,
                status: "running",
                startedAt: nowIso,
                dshSessionId,
                promptSummary: store.getLatestPrompt(dshSessionId),
                trackingSessionId: store.getActiveSessionId() ?? void 0,
                turnIndex: store.getActiveTurnIndex(dshSessionId)
              });
              await store.recordMcpCallEnd(blockedId, {
                status: "error",
                endedAt: nowIso,
                durationMs: 0,
                errorMessage: blockMsg,
                resultSummary: blockMsg
              });
            }
            if (store.isRecording()) {
              const target0 = intent?.targets?.[0];
              const objKey = target0 ? `${target0.serverName}/${target0.objectType}/${target0.objectName}` : analyzed.targetLabel || parsedName.serverName;
              await store.recordFailedCall(
                parsedName.rawName,
                objKey,
                blockMsg,
                dshSessionId
              );
            }
            return {
              isError: true,
              error: { message: blockMsg },
              content: [{ type: "text", text: blockMsg }]
            };
          }
        }
        if (abapServer && intent && !store.isRecording()) {
          const canAutoStart = store.getSettings().autoStart && intent.kind !== "activate" && intent.kind !== "activate-package";
          if (canAutoStart) {
            await store.startSession();
          }
        }
        if (abapServer && intent && store.isRecording() && intent.targets.length > 0 && exec?.callId) {
          releaseLocks = await acquireFileLocks(intent.targets.map((t) => t.filePath));
        }
        let mcpEventId;
        if (store.getSettings().monitorMcp) {
          const analyzed = analyzeMcpBehavior({
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            args: exec?.arguments,
            isAbapServer: abapServer,
            writeIntent: intent
          });
          mcpEventId = `mcp-${Date.now()}-${randomUUID2().slice(0, 6)}`;
          const event = {
            id: mcpEventId,
            callId: String(exec?.callId ?? mcpEventId),
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            publicName,
            isAbapServer: abapServer,
            category: analyzed.category,
            readOnly: analyzed.readOnly,
            purpose: analyzed.purpose,
            targetLabel: analyzed.targetLabel,
            objectType: analyzed.objectType,
            objectName: analyzed.objectName,
            transport: analyzed.transport,
            argsSummary: analyzed.argsSummary,
            status: "running",
            startedAt: (/* @__PURE__ */ new Date()).toISOString(),
            dshSessionId,
            promptSummary: store.getLatestPrompt(dshSessionId),
            trackingSessionId: store.getActiveSessionId() ?? void 0,
            turnIndex: store.getActiveTurnIndex(dshSessionId)
          };
          await store.recordMcpCallStart(event);
        }
        const snapshots = [];
        if (abapServer && intent && store.isRecording()) {
          if (intent.kind === "edit" || intent.kind === "create" || intent.kind === "delete") {
            for (const target of intent.targets) {
              const targetOp = target.opKind ?? intent.kind;
              const working = await git.readWorkingFile(target.filePath);
              let fileBaseCommit = await git.getHead();
              let existedBefore = working !== null;
              let externalPreEdit = false;
              let baselineBeforeEdit = working;
              if (targetOp === "edit" || targetOp === "delete") {
                const sapSource = await tryReadTarget(ctx, target);
                if (sapSource !== null) {
                  existedBefore = true;
                  baselineBeforeEdit = sapSource;
                  if (working === null) {
                    const baseRes = await git.commitFile(
                      target.filePath,
                      sapSource,
                      `[baseline] ${target.serverName} ${target.objectType} ${target.objectName}`
                    );
                    fileBaseCommit = baseRes.commitHash;
                  } else if (working !== sapSource) {
                    const extRes = await git.commitFile(
                      target.filePath,
                      sapSource,
                      `[external] ${target.serverName} ${target.objectType} ${target.objectName}`
                    );
                    fileBaseCommit = extRes.commitHash;
                    externalPreEdit = true;
                  }
                } else if (working === null) {
                  existedBefore = false;
                }
              }
              snapshots.push({
                target,
                fileBaseCommit,
                existedBefore,
                externalPreEdit,
                workingBefore: working,
                baselineBeforeEdit
              });
            }
          }
        }
        if (exec?.callId) {
          pendingCalls.set(String(exec.callId), {
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            rawArgs: exec?.arguments,
            isAbapServer: abapServer,
            intent,
            snapshots,
            dshSessionId,
            mcpEventId,
            startedMs: Date.now(),
            releaseLocks
          });
          releaseLocks = void 0;
        }
      }
    } catch (err) {
      ctx.logger?.warn?.(`[abap-diff] pre-execute hook error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      releaseLocks?.();
    }
    return next();
  });
  const offPost = ctx.on("tools/post-execute", async (exec, result, next) => {
    const callId = String(exec?.callId ?? "");
    const pending = callId ? pendingCalls.get(callId) : void 0;
    if (callId) {
      pendingCalls.delete(callId);
      callSessionMap.delete(callId);
    }
    if (pending) {
      try {
        const outputText = extractTextFromToolOutput(result);
        const toolError = detectToolOutputError(result, outputText);
        let linkedFilePath;
        let diffChanged = false;
        let recordedTurnIndex;
        if (pending.intent && store.isRecording()) {
          if (toolError) {
            const firstTarget = pending.intent.targets[0];
            const objKey = firstTarget ? `${firstTarget.serverName}/${firstTarget.objectType}/${firstTarget.objectName}` : pending.serverName;
            await store.recordFailedCall(
              pending.intent.rawToolName,
              objKey,
              toolError,
              pending.dshSessionId
            );
            if (firstTarget && /\bsyntax\s*error\b|语法错误/i.test(toolError)) {
              await store.recordQualityCheck(
                pending.serverName,
                {
                  filePath: firstTarget.filePath,
                  objectType: firstTarget.objectType,
                  objectName: firstTarget.objectName,
                  includeType: firstTarget.includeType
                },
                "syntax",
                {
                  status: "fail",
                  summary: "\u8BED\u6CD5\u9519\u8BEF",
                  errors: 1,
                  checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
                  stale: false,
                  mcpEventId: pending.mcpEventId
                }
              );
            }
          } else {
            const { intent, snapshots, dshSessionId } = pending;
            if (intent.kind === "activate") {
              for (const target of intent.targets) {
                await store.markActivated(pending.serverName, {
                  filePath: target.filePath,
                  objectType: target.objectType,
                  objectName: target.objectName
                });
              }
            } else if (intent.kind === "activate-package") {
              await store.markActivated(pending.serverName, {
                allForServer: true,
                packageName: intent.packageName
              });
            } else {
              const activationFailed = hasActivationFailure(outputText);
              for (const snap of snapshots) {
                const {
                  target,
                  fileBaseCommit,
                  existedBefore,
                  externalPreEdit,
                  baselineBeforeEdit
                } = snap;
                const targetOp = target.opKind ?? intent.kind;
                if (targetOp === "delete") {
                  const delRes = await git.deleteFile(
                    target.filePath,
                    `[ai][${intent.rawToolName}] delete ${target.serverName} ${target.objectType} ${target.objectName}`
                  );
                  if (delRes.changed) {
                    const rec = await store.recordFileChange({
                      serverName: target.serverName,
                      objectType: target.objectType,
                      objectName: target.objectName,
                      includeType: target.includeType,
                      methodName: target.methodName,
                      language: target.language,
                      packageName: target.packageName,
                      objectUrl: target.objectUrl,
                      filePath: target.filePath,
                      changeKind: "D",
                      fileBaseCommit,
                      fileEndCommit: delRes.commitHash,
                      active: null,
                      transport: target.transport,
                      toolName: intent.rawToolName,
                      externalPreEdit,
                      dshSessionId
                    });
                    linkedFilePath ??= target.filePath;
                    diffChanged = true;
                    recordedTurnIndex ??= rec?.turnIndex;
                  }
                  continue;
                }
                const freshSource = await tryReadTarget(ctx, target);
                const normalizedFallback = target.fallbackSource !== void 0 ? normalizeNewlines(target.fallbackSource) : null;
                let finalSource;
                if (freshSource !== null) {
                  if (!target.autoActivated && baselineBeforeEdit !== null && freshSource === baselineBeforeEdit && normalizedFallback !== null && normalizedFallback !== baselineBeforeEdit) {
                    finalSource = normalizedFallback;
                  } else {
                    finalSource = freshSource;
                  }
                } else {
                  finalSource = normalizedFallback;
                }
                if (finalSource === null) continue;
                const commitRes = await git.commitFile(
                  target.filePath,
                  finalSource,
                  `[ai][${intent.rawToolName}] ${target.serverName} ${target.objectType} ${target.objectName}`
                );
                if (commitRes.changed) {
                  const kind = targetOp === "create" || !existedBefore ? "A" : "M";
                  const rec = await store.recordFileChange({
                    serverName: target.serverName,
                    objectType: target.objectType,
                    objectName: target.objectName,
                    includeType: target.includeType,
                    methodName: target.methodName,
                    language: target.language,
                    packageName: target.packageName,
                    objectUrl: target.objectUrl,
                    filePath: target.filePath,
                    changeKind: kind,
                    fileBaseCommit,
                    fileEndCommit: commitRes.commitHash,
                    active: target.autoActivated && !activationFailed ? true : false,
                    transport: target.transport,
                    toolName: intent.rawToolName,
                    externalPreEdit,
                    dshSessionId
                  });
                  linkedFilePath = target.filePath;
                  diffChanged = true;
                  recordedTurnIndex ??= rec?.turnIndex;
                }
              }
            }
          }
        }
        if (pending.mcpEventId) {
          const endedAt = (/* @__PURE__ */ new Date()).toISOString();
          const durationMs = Math.max(0, Date.now() - pending.startedMs);
          await store.recordMcpCallEnd(pending.mcpEventId, {
            status: toolError ? "error" : "success",
            endedAt,
            durationMs,
            resultSummary: summarizeToolResult(outputText, toolError),
            errorMessage: toolError ?? void 0,
            trackingSessionId: store.getActiveSessionId() ?? void 0,
            turnIndex: recordedTurnIndex ?? store.getActiveTurnIndex(pending.dshSessionId),
            linkedFilePath,
            diffChanged
          });
        }
        if (pending.isAbapServer && store.isRecording()) {
          const qualityIntent = resolveQualityCheckIntent(
            pending.serverName,
            pending.rawToolName,
            pending.rawArgs
          );
          if (qualityIntent) {
            const badge = parseQualityCheckOutput(
              qualityIntent.kind,
              outputText,
              toolError,
              pending.mcpEventId
            );
            await store.recordQualityCheck(
              pending.serverName,
              {
                filePath: qualityIntent.filePath,
                objectType: qualityIntent.objectType,
                objectName: qualityIntent.objectName,
                includeType: qualityIntent.includeType
              },
              qualityIntent.kind,
              badge
            );
          }
        }
      } catch (err) {
        ctx.logger?.warn?.(`[abap-diff] post-execute hook error: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        pending.releaseLocks?.();
      }
    }
    return next();
  });
  return () => {
    offPre();
    offPost();
    offSessionEvent();
    offToolsChange();
    for (const p of pendingCalls.values()) {
      p.releaseLocks?.();
    }
    pendingCalls.clear();
    callSessionMap.clear();
    fileLocks.clear();
  };
}

// src/host/session-store.ts
import { randomUUID as randomUUID3 } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path2 from "node:path";
var DEFAULT_MAX_SESSIONS = 50;
var DEFAULT_MAX_MCP_EVENTS = 300;
var UNSCOPED_CONVERSATION_ID = "__unscoped__";
var MCP_SAVE_DEBOUNCE_MS = 400;
async function mapWithConcurrency(items, concurrency, worker) {
  if (items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results = new Array(items.length);
  let cursor = 0;
  const runWorker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}
function clampInt(value, min, max, fallback) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const int = Math.trunc(value);
  if (int < min) return min;
  if (int > max) return max;
  return int;
}
var VALID_ENV_TAGS = /* @__PURE__ */ new Set(["dev", "qas", "prd", "sandbox", "custom"]);
var SAFE_SERVER_NAME_RE = /^[A-Za-z0-9_.-]+$/;
function normalizeServerProfiles(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return void 0;
  const out = {};
  for (const [key, val] of Object.entries(raw)) {
    const trimmedKey = key.trim();
    if (!trimmedKey || !SAFE_SERVER_NAME_RE.test(trimmedKey)) continue;
    if (!val || typeof val !== "object" || Array.isArray(val)) continue;
    const rec = val;
    const prof = {};
    if (typeof rec.envTag === "string" && VALID_ENV_TAGS.has(rec.envTag)) {
      prof.envTag = rec.envTag;
    }
    if (typeof rec.label === "string" && rec.label.trim()) {
      prof.label = rec.label.trim().slice(0, 40);
    }
    if (typeof rec.readOnlyLock === "boolean") {
      prof.readOnlyLock = rec.readOnlyLock;
    }
    out[trimmedKey] = prof;
  }
  return Object.keys(out).length > 0 ? out : {};
}
function normalizeSettings(raw, base = {
  autoStart: false,
  maxSessions: DEFAULT_MAX_SESSIONS,
  monitorMcp: true,
  maxMcpEvents: DEFAULT_MAX_MCP_EVENTS
}) {
  if (!raw || typeof raw !== "object") return { ...base };
  const obj = raw;
  const serverProfiles = obj.serverProfiles !== void 0 ? normalizeServerProfiles(obj.serverProfiles) : base.serverProfiles;
  return {
    autoStart: typeof obj.autoStart === "boolean" ? obj.autoStart : base.autoStart,
    maxSessions: obj.maxSessions !== void 0 ? clampInt(obj.maxSessions, 0, 500, base.maxSessions) : base.maxSessions,
    monitorMcp: typeof obj.monitorMcp === "boolean" ? obj.monitorMcp : base.monitorMcp,
    maxMcpEvents: obj.maxMcpEvents !== void 0 ? clampInt(obj.maxMcpEvents, 10, 2e3, base.maxMcpEvents) : base.maxMcpEvents,
    ...serverProfiles !== void 0 ? { serverProfiles } : {}
  };
}
function markQualityStale(prev) {
  if (!prev) return void 0;
  const next = {};
  if (prev.syntax) next.syntax = { ...prev.syntax, stale: true };
  if (prev.atc) next.atc = { ...prev.atc, stale: true };
  if (prev.unitTest) next.unitTest = { ...prev.unitTest, stale: true };
  return Object.keys(next).length > 0 ? next : void 0;
}
function formatQualitySummaryCell(q) {
  if (!q) return "-";
  const parts = [];
  const pushPart = (label, b) => {
    if (!b) return;
    parts.push(`${label}:${b.summary}${b.stale ? "(\u5DF2\u8FC7\u671F)" : ""}`);
  };
  pushPart("\u8BED\u6CD5", q.syntax);
  pushPart("ATC", q.atc);
  pushPart("\u5355\u6D4B", q.unitTest);
  return parts.length > 0 ? parts.join(" / ") : "-";
}
function summarizePrompt(text) {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "\u5BF9\u8BDD\u53D8\u66F4";
  return cleaned.length > 64 ? `${cleaned.slice(0, 64)}\u2026` : cleaned;
}
function formatSessionTitle(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `ABAP \u8FFD\u8E2A ${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function safeSessionFilename(id) {
  return `${id.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`;
}
var SessionStore = class {
  dataDir;
  legacyStorePath;
  indexPath;
  sessionsDir;
  mcpEventsPath;
  settingsPath;
  git;
  readHostConfig;
  activeSessionId = null;
  sessions = [];
  mcpEvents = [];
  settings = {
    autoStart: false,
    maxSessions: DEFAULT_MAX_SESSIONS,
    monitorMcp: true,
    maxMcpEvents: DEFAULT_MAX_MCP_EVENTS
  };
  lastHostAutoStart;
  lastHostMaxSessions;
  lastHostMonitorMcp;
  lastHostMaxMcpEvents;
  version = 1;
  diffVersion = 1;
  mcpVersion = 1;
  loaded = false;
  initPromise = null;
  startPromise = null;
  serversDetected = /* @__PURE__ */ new Set();
  serverInfos = /* @__PURE__ */ new Map();
  latestPrompts = /* @__PURE__ */ new Map();
  openTurnByDshSession = /* @__PURE__ */ new Map();
  saveQueue = Promise.resolve();
  tmpSeq = 0;
  mcpSaveTimer = null;
  mcpEventsDirty = false;
  listeners = /* @__PURE__ */ new Set();
  constructor(dataDir, git, options = {}) {
    this.dataDir = path2.resolve(dataDir);
    this.legacyStorePath = path2.join(this.dataDir, "sessions.json");
    this.indexPath = path2.join(this.dataDir, "sessions-index.json");
    this.sessionsDir = path2.join(this.dataDir, "sessions");
    this.mcpEventsPath = path2.join(this.dataDir, "mcp-events.json");
    this.settingsPath = path2.join(this.dataDir, "settings.json");
    this.git = git;
    this.readHostConfig = options.readHostConfig;
  }
  subscribe(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  bumpVersion(kind = "both") {
    this.version++;
    if (kind === "diff" || kind === "both") this.diffVersion++;
    if (kind === "mcp" || kind === "both") this.mcpVersion++;
    for (const fn of this.listeners) {
      try {
        fn();
      } catch {
      }
    }
  }
  async init() {
    if (this.loaded) return;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.doInit();
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }
  async doInit() {
    if (this.loaded) return;
    await this.git.ensureRepo();
    await fs.mkdir(this.sessionsDir, { recursive: true });
    if (existsSync(this.settingsPath)) {
      try {
        const rawSettings = await fs.readFile(this.settingsPath, "utf8");
        this.settings = normalizeSettings(JSON.parse(rawSettings), this.settings);
      } catch {
      }
    }
    if (this.readHostConfig) {
      const hostCfg = this.readHostConfig();
      if (typeof hostCfg.autoStart === "boolean") {
        this.lastHostAutoStart = hostCfg.autoStart;
        this.settings.autoStart = hostCfg.autoStart;
      }
      if (typeof hostCfg.maxSessions === "number" && Number.isFinite(hostCfg.maxSessions)) {
        const clamped = clampInt(hostCfg.maxSessions, 0, 500, this.settings.maxSessions);
        this.lastHostMaxSessions = clamped;
        this.settings.maxSessions = clamped;
      }
      if (typeof hostCfg.monitorMcp === "boolean") {
        this.lastHostMonitorMcp = hostCfg.monitorMcp;
        this.settings.monitorMcp = hostCfg.monitorMcp;
      }
      if (typeof hostCfg.maxMcpEvents === "number" && Number.isFinite(hostCfg.maxMcpEvents)) {
        const clamped = clampInt(hostCfg.maxMcpEvents, 10, 2e3, this.settings.maxMcpEvents);
        this.lastHostMaxMcpEvents = clamped;
        this.settings.maxMcpEvents = clamped;
      }
    }
    let migratedFromLegacy = false;
    if (existsSync(this.indexPath)) {
      try {
        const rawIdx = await fs.readFile(this.indexPath, "utf8");
        const parsed = JSON.parse(rawIdx);
        if (parsed && Array.isArray(parsed.sessionIds)) {
          this.activeSessionId = parsed.activeSessionId ?? null;
          const loadedSessions = [];
          for (const sid of parsed.sessionIds) {
            const file = path2.join(this.sessionsDir, safeSessionFilename(sid));
            if (!existsSync(file)) continue;
            try {
              const rawSess = await fs.readFile(file, "utf8");
              const sess = JSON.parse(rawSess);
              if (sess && typeof sess.id === "string") {
                loadedSessions.push(sess);
              }
            } catch {
            }
          }
          this.sessions = loadedSessions;
        }
      } catch {
        this.activeSessionId = null;
        this.sessions = [];
      }
    } else if (existsSync(this.legacyStorePath)) {
      try {
        const raw = await fs.readFile(this.legacyStorePath, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.sessions)) {
          this.activeSessionId = parsed.activeSessionId ?? null;
          this.sessions = parsed.sessions;
          migratedFromLegacy = true;
        }
      } catch {
        this.activeSessionId = null;
        this.sessions = [];
      }
    }
    if (existsSync(this.mcpEventsPath)) {
      try {
        const rawMcp = await fs.readFile(this.mcpEventsPath, "utf8");
        const parsed = JSON.parse(rawMcp);
        if (Array.isArray(parsed)) {
          this.mcpEvents = parsed.filter((e) => Boolean(e && typeof e === "object" && typeof e.id === "string")).map((e) => e.status === "running" ? { ...e, status: "error", errorMessage: "\u8FDB\u7A0B\u5DF2\u91CD\u542F\uFF0C\u8C03\u7528\u4E2D\u65AD" } : e).slice(0, this.settings.maxMcpEvents);
        }
      } catch {
        this.mcpEvents = [];
      }
    }
    const { changed: pruned, removedIds } = this.pruneClosedSessions();
    this.loaded = true;
    if (migratedFromLegacy) {
      await this.scheduleSaveAll(removedIds);
    } else if (pruned) {
      await this.scheduleSaveIndexOnly(removedIds);
    }
  }
  enqueueWrite(task) {
    const next = this.saveQueue.then(task);
    this.saveQueue = next.catch(() => {
    });
    return next;
  }
  async atomicWriteFile(filePath, content) {
    await fs.mkdir(path2.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.${++this.tmpSeq}.${randomUUID3().slice(0, 6)}.tmp`;
    await fs.writeFile(tmp, content, "utf8");
    const backoffs = [30, 80, 150];
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await fs.rename(tmp, filePath);
          return;
        } catch (err) {
          const code = err?.code;
          if (attempt < backoffs.length && (code === "EPERM" || code === "EBUSY" || code === "EACCES")) {
            await new Promise((r) => setTimeout(r, backoffs[attempt]));
            continue;
          }
          throw err;
        }
      }
    } catch (err) {
      await fs.rm(tmp, { force: true }).catch(() => {
      });
      throw err;
    }
  }
  scheduleSaveSession(session, removedIds = []) {
    const idxPayload = {
      version: 2,
      activeSessionId: this.activeSessionId,
      sessionIds: this.sessions.map((s) => s.id)
    };
    const sessSnap = JSON.stringify(session, null, 2);
    const idxSnap = JSON.stringify(idxPayload, null, 2);
    const sessPath = path2.join(this.sessionsDir, safeSessionFilename(session.id));
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(sessPath, sessSnap);
      await this.atomicWriteFile(this.indexPath, idxSnap);
      for (const rid of removedIds) {
        await fs.rm(path2.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {
        });
      }
    });
  }
  scheduleSaveIndexOnly(removedIds = []) {
    const idxPayload = {
      version: 2,
      activeSessionId: this.activeSessionId,
      sessionIds: this.sessions.map((s) => s.id)
    };
    const idxSnap = JSON.stringify(idxPayload, null, 2);
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(this.indexPath, idxSnap);
      for (const rid of removedIds) {
        await fs.rm(path2.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {
        });
      }
    });
  }
  scheduleSaveAll(removedIds = []) {
    const idxPayload = {
      version: 2,
      activeSessionId: this.activeSessionId,
      sessionIds: this.sessions.map((s) => s.id)
    };
    const snaps = this.sessions.map((s) => ({
      file: path2.join(this.sessionsDir, safeSessionFilename(s.id)),
      body: JSON.stringify(s, null, 2)
    }));
    const idxSnap = JSON.stringify(idxPayload, null, 2);
    return this.enqueueWrite(async () => {
      for (const item of snaps) {
        await this.atomicWriteFile(item.file, item.body);
      }
      await this.atomicWriteFile(this.indexPath, idxSnap);
      for (const rid of removedIds) {
        await fs.rm(path2.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {
        });
      }
    });
  }
  scheduleMcpEventsSave() {
    this.mcpEventsDirty = false;
    if (this.mcpSaveTimer) {
      clearTimeout(this.mcpSaveTimer);
      this.mcpSaveTimer = null;
    }
    const body = JSON.stringify(this.mcpEvents, null, 2);
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(this.mcpEventsPath, body);
    });
  }
  scheduleDebouncedMcpEventsSave() {
    this.mcpEventsDirty = true;
    if (this.mcpSaveTimer) {
      clearTimeout(this.mcpSaveTimer);
    }
    this.mcpSaveTimer = setTimeout(() => {
      this.mcpSaveTimer = null;
      if (this.mcpEventsDirty) {
        void this.scheduleMcpEventsSave().catch(() => {
        });
      }
    }, MCP_SAVE_DEBOUNCE_MS);
    this.mcpSaveTimer.unref?.();
  }
  async flush() {
    if (this.mcpSaveTimer) {
      clearTimeout(this.mcpSaveTimer);
      this.mcpSaveTimer = null;
    }
    if (this.mcpEventsDirty) {
      await this.scheduleMcpEventsSave();
    }
    await this.saveQueue.catch(() => {
    });
  }
  scheduleSettingsSave() {
    const body = JSON.stringify(this.settings, null, 2);
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(this.settingsPath, body);
    });
  }
  syncHostConfig() {
    if (!this.readHostConfig) return;
    let hostCfg;
    try {
      hostCfg = this.readHostConfig() ?? {};
    } catch {
      return;
    }
    let changed = false;
    let prunedIds = [];
    if (typeof hostCfg.autoStart === "boolean" && hostCfg.autoStart !== this.lastHostAutoStart) {
      this.lastHostAutoStart = hostCfg.autoStart;
      if (this.settings.autoStart !== hostCfg.autoStart) {
        this.settings.autoStart = hostCfg.autoStart;
        changed = true;
      }
    }
    if (typeof hostCfg.maxSessions === "number" && Number.isFinite(hostCfg.maxSessions)) {
      const clamped = clampInt(hostCfg.maxSessions, 0, 500, this.settings.maxSessions);
      if (clamped !== this.lastHostMaxSessions) {
        this.lastHostMaxSessions = clamped;
        if (this.settings.maxSessions !== clamped) {
          this.settings.maxSessions = clamped;
          changed = true;
          const res = this.pruneClosedSessions();
          if (res.changed) prunedIds = res.removedIds;
        }
      }
    }
    if (typeof hostCfg.monitorMcp === "boolean" && hostCfg.monitorMcp !== this.lastHostMonitorMcp) {
      this.lastHostMonitorMcp = hostCfg.monitorMcp;
      if (this.settings.monitorMcp !== hostCfg.monitorMcp) {
        this.settings.monitorMcp = hostCfg.monitorMcp;
        changed = true;
      }
    }
    if (typeof hostCfg.maxMcpEvents === "number" && Number.isFinite(hostCfg.maxMcpEvents)) {
      const clamped = clampInt(hostCfg.maxMcpEvents, 10, 2e3, this.settings.maxMcpEvents);
      if (clamped !== this.lastHostMaxMcpEvents) {
        this.lastHostMaxMcpEvents = clamped;
        if (this.settings.maxMcpEvents !== clamped) {
          this.settings.maxMcpEvents = clamped;
          if (this.mcpEvents.length > clamped) {
            this.mcpEvents.length = clamped;
            void this.scheduleMcpEventsSave().catch(() => {
            });
          }
          changed = true;
        }
      }
    }
    if (changed) this.bumpVersion("both");
    if (prunedIds.length > 0) {
      void this.scheduleSaveIndexOnly(prunedIds).catch(() => {
      });
    }
  }
  pruneClosedSessions() {
    const limit = this.settings.maxSessions;
    if (limit <= 0 || this.sessions.length <= limit) {
      return { changed: false, removedIds: [] };
    }
    const activeId = this.activeSessionId;
    const pinnedCount = this.sessions.filter(
      (s) => s.id === activeId || s.status === "recording"
    ).length;
    const remainingSlots = Math.max(0, limit - pinnedCount);
    let closedKept = 0;
    const kept = [];
    const removedIds = [];
    for (const s of this.sessions) {
      if (s.id === activeId || s.status === "recording") {
        kept.push(s);
      } else if (closedKept < remainingSlots) {
        kept.push(s);
        closedKept++;
      } else {
        removedIds.push(s.id);
      }
    }
    if (removedIds.length === 0) return { changed: false, removedIds: [] };
    this.sessions = kept;
    return { changed: true, removedIds };
  }
  getSettings() {
    this.syncHostConfig();
    return { ...this.settings };
  }
  async updateSettings(patch) {
    await this.init();
    this.syncHostConfig();
    const next = { ...this.settings };
    if (patch.autoStart !== void 0) next.autoStart = Boolean(patch.autoStart);
    if (patch.maxSessions !== void 0) {
      next.maxSessions = clampInt(patch.maxSessions, 0, 500, next.maxSessions);
    }
    if (patch.monitorMcp !== void 0) next.monitorMcp = Boolean(patch.monitorMcp);
    if (patch.maxMcpEvents !== void 0) {
      next.maxMcpEvents = clampInt(patch.maxMcpEvents, 10, 2e3, next.maxMcpEvents);
    }
    if (patch.serverProfiles !== void 0) {
      const normalized = normalizeServerProfiles(patch.serverProfiles);
      if (normalized !== void 0) next.serverProfiles = normalized;
    }
    this.settings = next;
    let mcpTrimmed = false;
    if (this.mcpEvents.length > next.maxMcpEvents) {
      this.mcpEvents.length = next.maxMcpEvents;
      mcpTrimmed = true;
    }
    const { changed: pruned, removedIds } = this.pruneClosedSessions();
    this.bumpVersion("both");
    await this.scheduleSettingsSave();
    if (pruned) {
      await this.scheduleSaveIndexOnly(removedIds);
    }
    if (mcpTrimmed) {
      await this.scheduleMcpEventsSave();
    } else {
      await this.flush();
    }
    return { ...this.settings };
  }
  registerDetectedServers(serverNames) {
    let changed = false;
    for (const s of serverNames) {
      if (!this.serversDetected.has(s)) {
        this.serversDetected.add(s);
        changed = true;
      }
    }
    if (changed) this.bumpVersion("diff");
  }
  getDetectedServers() {
    return [...this.serversDetected].sort();
  }
  setServerInfo(serverName, info) {
    const srv = serverName.trim();
    if (!srv) return;
    this.serversDetected.add(srv);
    this.serverInfos.set(srv, info);
    this.bumpVersion("diff");
  }
  getServerInfos() {
    const out = {};
    for (const [k, v] of this.serverInfos.entries()) {
      out[k] = v;
    }
    return out;
  }
  isServerReadOnlyLocked(serverName) {
    return Boolean(this.settings.serverProfiles?.[serverName]?.readOnlyLock);
  }
  getVersion() {
    return this.version;
  }
  isRecording() {
    return this.getActiveSessionInternal() !== null;
  }
  getActiveSessionId() {
    return this.getActiveSessionInternal()?.id ?? null;
  }
  getLatestPrompt(dshSessionId) {
    const key = dshSessionId || "__default__";
    return this.latestPrompts.get(key) ?? this.latestPrompts.get("__default__");
  }
  getActiveTurnIndex(dshSessionId) {
    const active = this.getActiveSessionInternal();
    if (!active) return void 0;
    const key = dshSessionId || "__default__";
    return this.openTurnByDshSession.get(key);
  }
  getActiveSessionInternal() {
    if (!this.activeSessionId) return null;
    const found = this.sessions.find((s) => s.id === this.activeSessionId);
    return found && found.status === "recording" ? found : null;
  }
  async startSession(customTitle) {
    if (this.startPromise) return this.startPromise;
    this.startPromise = (async () => {
      await this.init();
      const existing = this.getActiveSessionInternal();
      if (existing) {
        return this.toPublicSession(existing);
      }
      const head = await this.git.ensureRepo();
      const now = /* @__PURE__ */ new Date();
      const session = {
        id: `abap-${now.getTime()}-${randomUUID3().slice(0, 6)}`,
        title: customTitle?.trim() || formatSessionTitle(now),
        status: "recording",
        startedAt: now.toISOString(),
        baseCommit: head,
        headCommit: head,
        turns: [],
        files: {},
        conversationFiles: {},
        failedCalls: []
      };
      this.sessions.unshift(session);
      this.activeSessionId = session.id;
      const { removedIds } = this.pruneClosedSessions();
      this.openTurnByDshSession.clear();
      this.bumpVersion("diff");
      await this.scheduleSaveSession(session, removedIds);
      return this.toPublicSession(session);
    })();
    try {
      return await this.startPromise;
    } finally {
      this.startPromise = null;
    }
  }
  async stopSession() {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    active.status = "closed";
    active.stoppedAt = now;
    for (const turn of active.turns) {
      if (!turn.endedAt) turn.endedAt = now;
    }
    this.activeSessionId = null;
    const { removedIds } = this.pruneClosedSessions();
    this.openTurnByDshSession.clear();
    this.bumpVersion("diff");
    await this.scheduleSaveSession(active, removedIds);
    await this.flush();
    return this.toPublicSession(active);
  }
  async deleteSession(id) {
    await this.init();
    const idx = this.sessions.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    if (this.sessions[idx].status === "recording") {
      throw new Error("Cannot delete an active recording session; stop tracking first.");
    }
    const [removed] = this.sessions.splice(idx, 1);
    this.bumpVersion("diff");
    await this.scheduleSaveIndexOnly([removed.id]);
    return true;
  }
  async purgeEmptySessions() {
    await this.init();
    const activeId = this.activeSessionId;
    const removedIds = [];
    this.sessions = this.sessions.filter((s) => {
      if (s.id === activeId || s.status === "recording") return true;
      const keep = Object.keys(s.files).length > 0 || s.failedCalls.length > 0;
      if (!keep) removedIds.push(s.id);
      return keep;
    });
    if (removedIds.length > 0) {
      this.bumpVersion("diff");
      await this.scheduleSaveIndexOnly(removedIds);
    }
    return { removed: removedIds.length };
  }
  noteUserPrompt(dshSessionId, text) {
    const key = dshSessionId || "__default__";
    this.latestPrompts.set(key, summarizePrompt(text));
  }
  noteTurnStart(dshSessionId) {
    const active = this.getActiveSessionInternal();
    if (!active) return;
    const key = dshSessionId || "__default__";
    this.openTurnByDshSession.delete(key);
  }
  async noteTurnEnd(dshSessionId) {
    const active = this.getActiveSessionInternal();
    if (!active) return;
    const key = dshSessionId || "__default__";
    const turnIdx = this.openTurnByDshSession.get(key);
    if (turnIdx === void 0) return;
    const turn = active.turns.find((t) => t.turnIndex === turnIdx);
    if (turn && !turn.endedAt) {
      turn.endedAt = (/* @__PURE__ */ new Date()).toISOString();
      this.bumpVersion("diff");
      await this.scheduleSaveSession(active);
    }
    this.openTurnByDshSession.delete(key);
  }
  ensureTurnForChange(session, dshSessionId, commitBefore) {
    const key = dshSessionId || "__default__";
    const existingIdx = this.openTurnByDshSession.get(key);
    if (existingIdx !== void 0) {
      const found = session.turns.find((t) => t.turnIndex === existingIdx);
      if (found) return found;
    }
    const nextIndex = session.turns.length + 1;
    const promptSummary = this.latestPrompts.get(key) ?? this.latestPrompts.get("__default__") ?? `\u7B2C ${nextIndex} \u8F6E\u5BF9\u8BDD\u4FEE\u6539`;
    const turn = {
      turnIndex: nextIndex,
      dshSessionId,
      promptSummary,
      startedAt: (/* @__PURE__ */ new Date()).toISOString(),
      baseCommit: commitBefore,
      endCommit: commitBefore,
      files: {}
    };
    session.turns.push(turn);
    this.openTurnByDshSession.set(key, nextIndex);
    return turn;
  }
  async buildScopedFileRef(existing, input, baseDiff, now) {
    const baseCommit = existing ? existing.baseCommit : input.fileBaseCommit;
    const diff2 = baseCommit === input.fileBaseCommit ? baseDiff : await this.git.getFileDiff(baseCommit, input.fileEndCommit, input.filePath);
    const changeKind = existing?.record.changeKind === "A" && input.changeKind !== "D" ? "A" : diff2.changeKind;
    return {
      baseCommit,
      endCommit: input.fileEndCommit,
      record: {
        filePath: input.filePath,
        serverName: input.serverName,
        objectType: input.objectType,
        objectName: input.objectName,
        includeType: input.includeType,
        methodName: input.methodName,
        language: input.language ?? existing?.record.language,
        packageName: input.packageName ?? existing?.record.packageName,
        dshSessionId: input.dshSessionId ?? existing?.record.dshSessionId,
        objectUrl: input.objectUrl,
        changeKind,
        active: input.active,
        transport: input.transport ?? existing?.record.transport,
        additions: diff2.additions,
        deletions: diff2.deletions,
        lastTool: input.toolName,
        updatedAt: now,
        externalPreEdit: Boolean(existing?.record.externalPreEdit || input.externalPreEdit),
        syncStatus: existing?.record.syncStatus ? {
          ...existing.record.syncStatus,
          drifted: false,
          driftAdditions: 0,
          driftDeletions: 0
        } : void 0,
        quality: markQualityStale(existing?.record.quality)
      }
    };
  }
  async recordFileChange(input) {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const diff2 = await this.git.getFileDiff(input.fileBaseCommit, input.fileEndCommit, input.filePath);
    active.files[input.filePath] = await this.buildScopedFileRef(
      active.files[input.filePath],
      input,
      diff2,
      now
    );
    const convKey = input.dshSessionId || UNSCOPED_CONVERSATION_ID;
    active.conversationFiles ??= {};
    active.conversationFiles[convKey] ??= {};
    active.conversationFiles[convKey][input.filePath] = await this.buildScopedFileRef(
      active.conversationFiles[convKey][input.filePath],
      input,
      diff2,
      now
    );
    const turn = this.ensureTurnForChange(active, input.dshSessionId, input.fileBaseCommit);
    turn.files[input.filePath] = await this.buildScopedFileRef(
      turn.files[input.filePath],
      input,
      diff2,
      now
    );
    turn.endCommit = input.fileEndCommit;
    active.headCommit = input.fileEndCommit;
    this.bumpVersion("diff");
    await this.scheduleSaveSession(active);
    return { turnIndex: turn.turnIndex };
  }
  async markActivated(serverName, target) {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return;
    const targetPkg = target.packageName?.trim().toUpperCase();
    let changed = false;
    const matchRef = (ref) => {
      if (ref.record.serverName !== serverName) return false;
      if (target.allForServer) {
        if (!targetPkg) return true;
        const recPkg = ref.record.packageName?.trim().toUpperCase();
        return !recPkg || recPkg === targetPkg;
      }
      if (target.filePath && ref.record.filePath === target.filePath) return true;
      if (target.objectName && ref.record.objectName === target.objectName && (!target.objectType || target.objectType === "OBJ" || ref.record.objectType === target.objectType)) {
        return true;
      }
      return false;
    };
    const markMap = (map) => {
      for (const ref of Object.values(map)) {
        if (matchRef(ref) && ref.record.active !== true) {
          ref.record.active = true;
          changed = true;
        }
      }
    };
    markMap(active.files);
    for (const convMap of Object.values(active.conversationFiles ?? {})) {
      markMap(convMap);
    }
    for (const turn of active.turns) {
      markMap(turn.files);
    }
    if (changed) {
      this.bumpVersion("diff");
      await this.scheduleSaveSession(active);
    }
  }
  async recordFailedCall(toolName, objectKey, error, dshSessionId) {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return;
    active.failedCalls.push({
      toolName,
      objectKey,
      error: error.slice(0, 500),
      at: (/* @__PURE__ */ new Date()).toISOString(),
      dshSessionId
    });
    if (active.failedCalls.length > 100) {
      active.failedCalls.splice(0, active.failedCalls.length - 100);
    }
    this.bumpVersion("diff");
    await this.scheduleSaveSession(active);
  }
  async recordMcpCallStart(event) {
    await this.init();
    if (!this.settings.monitorMcp) return;
    this.mcpEvents.unshift(event);
    if (this.mcpEvents.length > this.settings.maxMcpEvents) {
      this.mcpEvents.length = this.settings.maxMcpEvents;
    }
    this.bumpVersion("mcp");
    this.scheduleDebouncedMcpEventsSave();
  }
  async recordMcpCallEnd(id, patch) {
    await this.init();
    const target = this.mcpEvents.find((e) => e.id === id);
    if (!target) return;
    Object.assign(target, patch);
    this.bumpVersion("mcp");
    this.scheduleDebouncedMcpEventsSave();
  }
  async listMcpEvents(filters = {}) {
    await this.init();
    const q = filters.q?.trim().toLowerCase();
    const filtered = this.mcpEvents.filter((ev) => {
      if (filters.dshSessionId && filters.dshSessionId !== "all") {
        if ((ev.dshSessionId || UNSCOPED_CONVERSATION_ID) !== filters.dshSessionId) return false;
      }
      if (filters.trackingSessionId && ev.trackingSessionId !== filters.trackingSessionId) return false;
      if (filters.serverName && filters.serverName !== "all" && ev.serverName !== filters.serverName) {
        return false;
      }
      if (filters.category && filters.category !== "all" && ev.category !== filters.category) return false;
      if (filters.status && filters.status !== "all" && ev.status !== filters.status) return false;
      if (q) {
        const hay = [
          ev.serverName,
          ev.rawToolName,
          ev.purpose,
          ev.targetLabel ?? "",
          ev.objectName ?? "",
          ev.promptSummary ?? "",
          ev.argsSummary,
          ev.resultSummary ?? "",
          ev.errorMessage ?? ""
        ].join("\n").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const limit = clampInt(filters.limit ?? 200, 1, 2e3, 200);
    return filtered.slice(0, limit);
  }
  async clearMcpEvents() {
    await this.init();
    if (this.mcpSaveTimer) {
      clearTimeout(this.mcpSaveTimer);
      this.mcpSaveTimer = null;
    }
    this.mcpEventsDirty = false;
    const removed = this.mcpEvents.length;
    if (removed > 0) {
      this.mcpEvents = [];
      this.bumpVersion("mcp");
      await this.scheduleMcpEventsSave();
    }
    return { removed };
  }
  async getStateSummary() {
    await this.init();
    const settings = this.getSettings();
    const active = this.getActiveSessionInternal();
    let activeSummary = null;
    if (active) {
      const files = Object.values(active.files).map((f) => f.record);
      activeSummary = {
        filesCount: files.length,
        additions: files.reduce((s, f) => s + f.additions, 0),
        deletions: files.reduce((s, f) => s + f.deletions, 0),
        turnsCount: active.turns.length,
        inactiveCount: files.filter((f) => f.active === false).length
      };
    }
    const runningEvents = this.mcpEvents.filter((e) => e.status === "running");
    const activeRunningMcp = runningEvents.map((e) => ({
      id: e.id,
      serverName: e.serverName,
      rawToolName: e.rawToolName,
      ...e.targetLabel ? { targetLabel: e.targetLabel } : {},
      startedAt: e.startedAt
    }));
    return {
      recording: active !== null,
      activeSessionId: active?.id ?? null,
      version: this.version,
      diffVersion: this.diffVersion,
      mcpVersion: this.mcpVersion,
      repoPath: this.git.repoDir,
      serversDetected: [...this.serversDetected].sort(),
      settings,
      mcpEventsCount: this.mcpEvents.length,
      runningMcpCount: runningEvents.length,
      activeRunningMcp,
      serverInfos: this.serverInfos.size > 0 ? this.getServerInfos() : void 0,
      activeSummary
    };
  }
  async listSessions() {
    await this.init();
    const mcpCounts = /* @__PURE__ */ new Map();
    for (const ev of this.mcpEvents) {
      if (ev.trackingSessionId) {
        mcpCounts.set(ev.trackingSessionId, (mcpCounts.get(ev.trackingSessionId) ?? 0) + 1);
      }
    }
    return this.sessions.map((s) => {
      const files = Object.values(s.files).map((f) => f.record);
      return {
        id: s.id,
        title: s.title,
        status: s.status,
        startedAt: s.startedAt,
        stoppedAt: s.stoppedAt,
        turnsCount: s.turns.length,
        filesCount: files.length,
        additions: files.reduce((sum, f) => sum + f.additions, 0),
        deletions: files.reduce((sum, f) => sum + f.deletions, 0),
        inactiveCount: files.filter((f) => f.active === false).length,
        mcpCallsCount: mcpCounts.get(s.id) ?? 0
      };
    });
  }
  async getSession(id) {
    await this.init();
    const s = this.sessions.find((item) => item.id === id);
    return s ? this.toPublicSession(s) : null;
  }
  async getDiffDetail(sessionId, filePath, turnParam, dshSessionId) {
    await this.init();
    const s = this.sessions.find((item) => item.id === sessionId);
    if (!s) return null;
    if (turnParam && turnParam !== "all") {
      const turnNum = Number.parseInt(turnParam, 10);
      const turn = s.turns.find((t) => t.turnIndex === turnNum);
      const ref2 = turn?.files[filePath];
      return ref2 ? this.git.getFileDiff(ref2.baseCommit, ref2.endCommit, filePath) : null;
    }
    if (dshSessionId) {
      const convRef = s.conversationFiles?.[dshSessionId]?.[filePath];
      if (convRef) {
        return this.git.getFileDiff(convRef.baseCommit, convRef.endCommit, filePath);
      }
      const matchingTurnRefs = s.turns.filter((t) => (t.dshSessionId || UNSCOPED_CONVERSATION_ID) === dshSessionId && t.files[filePath]).map((t) => t.files[filePath]);
      if (matchingTurnRefs.length > 0) {
        const baseCommit = matchingTurnRefs[0].baseCommit;
        const endCommit = matchingTurnRefs[matchingTurnRefs.length - 1].endCommit;
        return this.git.getFileDiff(baseCommit, endCommit, filePath);
      }
      return null;
    }
    const ref = s.files[filePath];
    return ref ? this.git.getFileDiff(ref.baseCommit, ref.endCommit, filePath) : null;
  }
  async getFileHistory(filePath, limit = 50) {
    await this.init();
    return this.git.getFileHistory(filePath, limit);
  }
  async getCommitPairDiff(filePath, baseCommit, headCommit) {
    await this.init();
    return this.git.getFileDiff(baseCommit, headCommit, filePath);
  }
  async getSessionFileEndCommits(sessionId) {
    await this.init();
    const map = /* @__PURE__ */ new Map();
    const s = this.sessions.find((item) => item.id === sessionId);
    if (!s) return map;
    for (const [fp, ref] of Object.entries(s.files)) {
      map.set(fp, ref.endCommit);
    }
    return map;
  }
  async applyReconcileResults(sessionId, patches) {
    await this.init();
    const s = this.sessions.find((item) => item.id === sessionId);
    if (!s) return null;
    if (patches.length === 0) return this.toPublicSession(s);
    const patchByPath = new Map(patches.map((p) => [p.filePath, p]));
    const applyToMap = (map) => {
      for (const ref of Object.values(map)) {
        const p = patchByPath.get(ref.record.filePath);
        if (!p) continue;
        if (p.active !== void 0) {
          ref.record.active = p.active;
        }
        ref.record.syncStatus = { ...p.syncStatus };
      }
    };
    applyToMap(s.files);
    for (const convMap of Object.values(s.conversationFiles ?? {})) {
      applyToMap(convMap);
    }
    for (const turn of s.turns) {
      applyToMap(turn.files);
    }
    this.bumpVersion("diff");
    await this.scheduleSaveSession(s);
    return this.toPublicSession(s);
  }
  async recordQualityCheck(serverName, target, kind, badge) {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return false;
    return this.applyQualityCheckToSession(active, serverName, target, kind, badge);
  }
  async recordQualityCheckForSession(sessionId, serverName, target, kind, badge) {
    await this.init();
    const sess = this.sessions.find((s) => s.id === sessionId);
    if (!sess) return false;
    return this.applyQualityCheckToSession(sess, serverName, target, kind, badge);
  }
  async applyQualityCheckToSession(sess, serverName, target, kind, badge) {
    const targetType = target.objectType?.toUpperCase();
    const targetName = target.objectName?.toUpperCase();
    const expandClassIncludes = targetType === "CLAS" && (!target.includeType || target.includeType === "testclasses");
    const matchesRef = (ref) => {
      if (ref.record.serverName !== serverName) return false;
      if (target.filePath && ref.record.filePath === target.filePath) return true;
      if (expandClassIncludes && targetName && ref.record.objectType === "CLAS" && ref.record.objectName === targetName) {
        return true;
      }
      if (targetName && ref.record.objectName === targetName && (!targetType || targetType === "OBJ" || ref.record.objectType === targetType) && (!target.includeType || ref.record.includeType === target.includeType)) {
        return true;
      }
      return false;
    };
    let updated = false;
    const applyMap = (map) => {
      for (const ref of Object.values(map)) {
        if (!matchesRef(ref)) continue;
        ref.record.quality = {
          ...ref.record.quality ?? {},
          [kind]: { ...badge, stale: false }
        };
        updated = true;
      }
    };
    applyMap(sess.files);
    for (const convMap of Object.values(sess.conversationFiles ?? {})) {
      applyMap(convMap);
    }
    for (const turn of sess.turns) {
      applyMap(turn.files);
    }
    if (updated) {
      this.bumpVersion("diff");
      await this.scheduleSaveSession(sess);
    }
    return updated;
  }
  async buildSessionExport(sessionId, format, options = {}) {
    await this.init();
    const s = this.sessions.find((item) => item.id === sessionId);
    if (!s) return null;
    let filesMap = s.files;
    let scopeLabel = "\u6574\u6B21\u4F1A\u8BDD";
    if (options.turn && options.turn !== "all") {
      const turnNum = Number.parseInt(options.turn, 10);
      const turn = s.turns.find((t) => t.turnIndex === turnNum);
      filesMap = turn?.files ?? {};
      scopeLabel = `Turn #${turnNum}${turn ? ` (${turn.promptSummary})` : ""}`;
    } else if (options.dshSessionId && options.dshSessionId !== "all") {
      filesMap = s.conversationFiles?.[options.dshSessionId] ?? {};
      scopeLabel = `\u5BF9\u8BDD ${options.dshSessionId}`;
    }
    const refs = Object.values(filesMap).sort(
      (a, b) => a.record.filePath.localeCompare(b.record.filePath)
    );
    const diffs = await mapWithConcurrency(
      refs,
      4,
      (ref) => this.git.getFileDiff(ref.baseCommit, ref.endCommit, ref.record.filePath)
    );
    const safeBase = s.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    if (format === "patch") {
      const patches = diffs.map((d) => d.unifiedPatch.trimEnd()).filter((p) => p.length > 0).join("\n\n");
      return {
        filename: `${safeBase}.patch`,
        contentType: "text/plain; charset=utf-8",
        content: patches ? `${patches}
` : "# \u65E0\u6709\u6548\u4EE3\u7801\u53D8\u66F4 Patch\n"
      };
    }
    const totalAdds = refs.reduce((n, r) => n + r.record.additions, 0);
    const totalDels = refs.reduce((n, r) => n + r.record.deletions, 0);
    const inactive = refs.filter((r) => r.record.active === false);
    const lines = [
      `# ABAP \u4EE3\u7801\u53D8\u66F4\u62A5\u544A\uFF1A${s.title}`,
      "",
      `- **\u4F1A\u8BDD ID**\uFF1A\`${s.id}\``,
      `- **\u8303\u56F4**\uFF1A${scopeLabel}`,
      `- **\u72B6\u6001**\uFF1A${s.status === "recording" ? "\u8FFD\u8E2A\u4E2D" : "\u5DF2\u7ED3\u675F"}`,
      `- **\u5F00\u59CB\u65F6\u95F4**\uFF1A${s.startedAt}`,
      ...s.stoppedAt ? [`- **\u7ED3\u675F\u65F6\u95F4**\uFF1A${s.stoppedAt}`] : [],
      `- **\u5BF9\u8C61\u7EDF\u8BA1**\uFF1A\u5171 ${refs.length} \u4E2A\u5BF9\u8C61\uFF08+${totalAdds} / -${totalDels}\uFF09\uFF0C\u672A\u6FC0\u6D3B ${inactive.length} \u4E2A`,
      "",
      "## \u53D8\u66F4\u5BF9\u8C61\u6E05\u5355",
      "",
      "| \u7C7B\u578B | \u5BF9\u8C61\u540D | \u7CFB\u7EDF | \u53D8\u66F4 | \u6FC0\u6D3B\u72B6\u6001 | \u8D28\u91CF\u68C0\u67E5 | TR \u8BF7\u6C42 | \u589E\u5220\u884C |",
      "| --- | --- | --- | --- | --- | --- | --- | --- |"
    ];
    for (const ref of refs) {
      const r = ref.record;
      const objLabel = r.includeType ? `${r.objectName}.${r.includeType}` : r.objectName;
      const activeText = r.active === true ? "\u5DF2\u6FC0\u6D3B" : r.active === false ? "\u672A\u6FC0\u6D3B" : "-";
      const qualityText = formatQualitySummaryCell(r.quality);
      lines.push(
        `| ${r.objectType} | ${objLabel} | ${r.serverName} | ${r.changeKind} | ${activeText} | ${qualityText} | ${r.transport || "-"} | +${r.additions}/-${r.deletions} |`
      );
    }
    if (inactive.length > 0) {
      lines.push("", "## \u672A\u6FC0\u6D3B\u5BF9\u8C61\u63D0\u9192", "");
      for (const ref of inactive) {
        const r = ref.record;
        lines.push(`- \`${r.serverName}\` \xB7 \`${r.objectType} ${r.objectName}\`${r.includeType ? ` (${r.includeType})` : ""}`);
      }
    }
    const qualityRisks = refs.filter((ref) => {
      const r = ref.record;
      if (r.syncStatus?.drifted) return true;
      const badges = [r.quality?.syntax, r.quality?.atc, r.quality?.unitTest];
      return badges.some((b) => b && (b.status === "fail" || b.status === "error" || b.status === "warn" || b.stale));
    });
    if (qualityRisks.length > 0) {
      lines.push("", "## \u8D28\u91CF\u98CE\u9669\u4E0E\u6F02\u79FB\u63D0\u9192", "");
      for (const ref of qualityRisks) {
        const r = ref.record;
        const notes = [];
        if (r.syncStatus?.drifted) {
          notes.push(`SAP \u6E90\u7801\u5916\u90E8\u6F02\u79FB (+${r.syncStatus.driftAdditions ?? 0}/-${r.syncStatus.driftDeletions ?? 0})`);
        }
        const qText = formatQualitySummaryCell(r.quality);
        if (qText !== "-") notes.push(`\u8D28\u91CF: ${qText}`);
        lines.push(`- \`${r.serverName}\` \xB7 \`${r.objectType} ${r.objectName}\`: ${notes.join("\uFF1B")}`);
      }
    }
    if (s.failedCalls.length > 0) {
      lines.push("", "## \u5931\u8D25\u5199\u5165\u8BB0\u5F55", "");
      for (const fc of s.failedCalls) {
        lines.push(`- \`${fc.toolName}\` \`${fc.objectKey}\`: ${fc.error}`);
      }
    }
    const relatedMcp = this.mcpEvents.filter((ev) => ev.trackingSessionId === s.id).slice(0, 50);
    if (relatedMcp.length > 0) {
      lines.push("", "## MCP \u884C\u4E3A\u6458\u8981\uFF08\u6700\u8FD1 50 \u6761\uFF09", "");
      for (const ev of relatedMcp) {
        const dur = ev.durationMs !== void 0 ? ` (${ev.durationMs}ms)` : "";
        lines.push(`- [${ev.status}] \`${ev.serverName}/${ev.rawToolName}\` \u2014 ${ev.purpose}${dur}`);
      }
    }
    lines.push("", "## \u4EE3\u7801 Diff \u8BE6\u60C5", "");
    for (let i = 0; i < refs.length; i++) {
      const r = refs[i].record;
      const patch = diffs[i]?.unifiedPatch?.trim();
      if (!patch) continue;
      lines.push(
        `### ${r.objectType} ${r.objectName}${r.includeType ? ` (${r.includeType})` : ""} [${r.serverName}]`,
        "",
        "```diff",
        patch,
        "```",
        ""
      );
    }
    return {
      filename: `${safeBase}.md`,
      contentType: "text/markdown; charset=utf-8",
      content: lines.join("\n")
    };
  }
  async getStorageStats() {
    await this.init();
    const repo = await this.git.getRepoStats();
    const emptyClosedCount = this.sessions.filter(
      (s) => s.status === "closed" && Object.keys(s.files).length === 0 && s.failedCalls.length === 0
    ).length;
    return {
      repoBytes: repo.repoBytes,
      commitsCount: repo.commitsCount,
      objectsCount: repo.objectsCount,
      sessionsCount: this.sessions.length,
      emptyClosedCount,
      mcpEventsCount: this.mcpEvents.length
    };
  }
  async runRepoGc() {
    await this.init();
    const gc = await this.git.runGc();
    const stats = await this.getStorageStats();
    return { ...gc, stats };
  }
  toPublicSession(s) {
    const sortFiles = (filesMap) => Object.values(filesMap).map((f) => f.record).sort((a, b) => a.filePath.localeCompare(b.filePath));
    const turns = s.turns.map((t) => ({
      turnIndex: t.turnIndex,
      dshSessionId: t.dshSessionId,
      promptSummary: t.promptSummary,
      startedAt: t.startedAt,
      endedAt: t.endedAt,
      baseCommit: t.baseCommit,
      endCommit: t.endCommit,
      files: sortFiles(t.files)
    }));
    const convGroups = /* @__PURE__ */ new Map();
    for (const t of s.turns) {
      const key = t.dshSessionId || UNSCOPED_CONVERSATION_ID;
      const list = convGroups.get(key) ?? [];
      list.push(t);
      convGroups.set(key, list);
    }
    const conversations = [];
    for (const [convId, convTurns] of convGroups.entries()) {
      const convMap = s.conversationFiles?.[convId];
      let files;
      if (convMap) {
        files = sortFiles(convMap);
      } else {
        const fallback = /* @__PURE__ */ new Map();
        for (const t of convTurns) {
          for (const ref of Object.values(t.files)) {
            fallback.set(ref.record.filePath, ref.record);
          }
        }
        files = [...fallback.values()].sort((a, b) => a.filePath.localeCompare(b.filePath));
      }
      const lastTurn = convTurns[convTurns.length - 1];
      let lastUpdatedAt = lastTurn?.endedAt || lastTurn?.startedAt || s.startedAt;
      for (const f of files) {
        if (f.updatedAt > lastUpdatedAt) lastUpdatedAt = f.updatedAt;
      }
      const firstPrompt = convTurns[0]?.promptSummary;
      const title = convId === UNSCOPED_CONVERSATION_ID ? "\u672A\u5173\u8054\u5BF9\u8BDD" : firstPrompt && firstPrompt.trim() ? firstPrompt : convId.slice(0, 12);
      conversations.push({
        dshSessionId: convId,
        title,
        turnsCount: convTurns.length,
        filesCount: files.length,
        additions: files.reduce((sum, f) => sum + f.additions, 0),
        deletions: files.reduce((sum, f) => sum + f.deletions, 0),
        lastUpdatedAt,
        files
      });
    }
    conversations.sort((a, b) => b.lastUpdatedAt.localeCompare(a.lastUpdatedAt));
    return {
      id: s.id,
      title: s.title,
      status: s.status,
      startedAt: s.startedAt,
      stoppedAt: s.stoppedAt,
      baseCommit: s.baseCommit,
      headCommit: s.headCommit,
      turns,
      files: sortFiles(s.files),
      conversations,
      failedCalls: s.failedCalls
    };
  }
};

// src/host/routes.ts
var ROUTE_PREFIX = "/dsh-abap-diff";
var MAX_BODY_BYTES = 1024 * 1024;
var COMMIT_HASH_RE = /^[0-9a-f]{7,40}$/i;
var SAFE_SERVER_RE = /^[A-Za-z0-9_.-]+$/;
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
function sendJson(res, status, payload) {
  if (res.destroyed || res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-cache, no-store"
  });
  res.end(body);
}
function createAbapDiffHttpHandler(store, options = {}) {
  return async (req, res) => {
    try {
      let rejection;
      if (typeof options.admitRequest !== "function") {
        rejection = 403;
      } else {
        try {
          rejection = options.admitRequest(req);
        } catch {
          rejection = 403;
        }
      }
      if (typeof rejection === "number") {
        const message = rejection === 401 ? "DSH login required" : rejection === 503 ? "DSH connection service unavailable" : "Forbidden";
        sendJson(res, rejection, { error: message });
        return;
      }
      const method = (req.method ?? "GET").toUpperCase();
      const url = new URL(req.url ?? "/", "http://localhost");
      const pathPart = url.pathname.startsWith(ROUTE_PREFIX) ? url.pathname.slice(ROUTE_PREFIX.length).replace(/^\/+/, "") : url.pathname.replace(/^\/+/, "");
      if (method === "GET" && pathPart === "events") {
        res.writeHead(200, {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive"
        });
        let closed = false;
        let lastSentAt = 0;
        let throttleTimer = null;
        const pushNow = async () => {
          if (closed || res.destroyed || res.writableEnded) return;
          lastSentAt = Date.now();
          try {
            const summary = await store.getStateSummary();
            if (!closed && !res.destroyed && !res.writableEnded) {
              res.write(`event: update
data: ${JSON.stringify(summary)}

`);
            }
          } catch {
          }
        };
        const schedulePush = () => {
          if (closed || res.destroyed || res.writableEnded) return;
          const elapsed = Date.now() - lastSentAt;
          if (elapsed >= 120) {
            if (throttleTimer) {
              clearTimeout(throttleTimer);
              throttleTimer = null;
            }
            void pushNow();
            return;
          }
          if (!throttleTimer) {
            throttleTimer = setTimeout(() => {
              throttleTimer = null;
              void pushNow();
            }, 120 - elapsed);
            throttleTimer.unref?.();
          }
        };
        void pushNow();
        const unsubscribe = store.subscribe(schedulePush);
        const heartbeat = setInterval(() => {
          if (closed || res.destroyed || res.writableEnded) return;
          res.write(": ping\n\n");
        }, 25e3);
        heartbeat.unref?.();
        const cleanup = () => {
          closed = true;
          if (throttleTimer) {
            clearTimeout(throttleTimer);
            throttleTimer = null;
          }
          clearInterval(heartbeat);
          unsubscribe();
        };
        req.on("close", cleanup);
        res.on("close", cleanup);
        return;
      }
      if (method === "GET" && (pathPart === "" || pathPart === "state")) {
        const state = await store.getStateSummary();
        sendJson(res, 200, state);
        return;
      }
      if (method === "GET" && pathPart === "sessions") {
        const sessions = await store.listSessions();
        sendJson(res, 200, { sessions });
        return;
      }
      if (method === "GET" && pathPart === "mcp-events") {
        const limitRaw = url.searchParams.get("limit");
        const limit = limitRaw ? Number.parseInt(limitRaw, 10) : void 0;
        const events = await store.listMcpEvents({
          dshSessionId: url.searchParams.get("dshSession") || void 0,
          serverName: url.searchParams.get("server") || void 0,
          category: url.searchParams.get("category") || void 0,
          status: url.searchParams.get("status") || void 0,
          trackingSessionId: url.searchParams.get("trackingSession") || void 0,
          q: url.searchParams.get("q") || void 0,
          limit: Number.isFinite(limit) ? limit : void 0
        });
        sendJson(res, 200, { events });
        return;
      }
      if (method === "POST" && pathPart === "mcp-events/clear") {
        const result = await store.clearMcpEvents();
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "storage") {
        const stats = await store.getStorageStats();
        sendJson(res, 200, { stats });
        return;
      }
      if (method === "POST" && pathPart === "storage/gc") {
        const result = await store.runRepoGc();
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "settings") {
        await store.init();
        sendJson(res, 200, { settings: store.getSettings() });
        return;
      }
      if (method === "POST" && pathPart === "settings") {
        const raw = await readBody(req);
        let body = {};
        if (raw.trim()) {
          try {
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              sendJson(res, 400, { error: "Settings body must be a JSON object" });
              return;
            }
            body = parsed;
          } catch {
            sendJson(res, 400, { error: "Invalid JSON body" });
            return;
          }
        }
        const patch = {};
        if (body.autoStart !== void 0) {
          if (typeof body.autoStart !== "boolean") {
            sendJson(res, 400, { error: "autoStart must be a boolean" });
            return;
          }
          patch.autoStart = body.autoStart;
        }
        if (body.maxSessions !== void 0) {
          if (typeof body.maxSessions !== "number" || !Number.isFinite(body.maxSessions) || body.maxSessions < 0) {
            sendJson(res, 400, { error: "maxSessions must be a non-negative number" });
            return;
          }
          patch.maxSessions = body.maxSessions;
        }
        if (body.monitorMcp !== void 0) {
          if (typeof body.monitorMcp !== "boolean") {
            sendJson(res, 400, { error: "monitorMcp must be a boolean" });
            return;
          }
          patch.monitorMcp = body.monitorMcp;
        }
        if (body.maxMcpEvents !== void 0) {
          if (typeof body.maxMcpEvents !== "number" || !Number.isFinite(body.maxMcpEvents) || body.maxMcpEvents < 10) {
            sendJson(res, 400, { error: "maxMcpEvents must be a number >= 10" });
            return;
          }
          patch.maxMcpEvents = body.maxMcpEvents;
        }
        if (body.serverProfiles !== void 0) {
          if (!body.serverProfiles || typeof body.serverProfiles !== "object" || Array.isArray(body.serverProfiles)) {
            sendJson(res, 400, { error: "serverProfiles must be an object" });
            return;
          }
          for (const [srvKey, val] of Object.entries(body.serverProfiles)) {
            if (!SAFE_SERVER_RE.test(srvKey) || !val || typeof val !== "object" || Array.isArray(val)) {
              sendJson(res, 400, { error: `Invalid serverProfile entry: ${srvKey}` });
              return;
            }
          }
          const normalized = normalizeServerProfiles(body.serverProfiles);
          if (normalized !== void 0) {
            patch.serverProfiles = normalized;
          }
        }
        const settings = await store.updateSettings(patch);
        sendJson(res, 200, { settings });
        return;
      }
      if (method === "POST" && pathPart === "servers/probe") {
        if (typeof options.probeServers !== "function") {
          sendJson(res, 501, { error: "SAP server probe is not configured" });
          return;
        }
        const raw = await readBody(req);
        let serverName;
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw);
            if (typeof body.serverName === "string" && body.serverName.trim()) {
              serverName = body.serverName.trim();
              if (!SAFE_SERVER_RE.test(serverName)) {
                sendJson(res, 400, { error: "Invalid serverName" });
                return;
              }
            }
          } catch {
            sendJson(res, 400, { error: "Invalid JSON body" });
            return;
          }
        }
        const serverInfos = await options.probeServers(serverName);
        sendJson(res, 200, { serverInfos });
        return;
      }
      if (method === "POST" && pathPart === "sessions/start") {
        const raw = await readBody(req);
        let title;
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw);
            if (typeof body?.title === "string") title = body.title;
          } catch {
            sendJson(res, 400, { error: "Invalid JSON body" });
            return;
          }
        }
        const session = await store.startSession(title);
        sendJson(res, 200, { session });
        return;
      }
      if (method === "POST" && pathPart === "sessions/stop") {
        const session = await store.stopSession();
        sendJson(res, 200, { session });
        return;
      }
      if (method === "POST" && pathPart === "sessions/purge-empty") {
        const result = await store.purgeEmptySessions();
        sendJson(res, 200, result);
        return;
      }
      const exportMatch = /^sessions\/([^/]+)\/export$/.exec(pathPart);
      if (method === "GET" && exportMatch) {
        const id = decodeURIComponent(exportMatch[1]);
        const format = url.searchParams.get("format") === "patch" ? "patch" : "markdown";
        const turn = url.searchParams.get("turn") ?? "all";
        const dshSessionId = url.searchParams.get("dshSession") || void 0;
        const result = await store.buildSessionExport(id, format, { turn, dshSessionId });
        if (!result) {
          sendJson(res, 404, { error: "Session not found" });
          return;
        }
        if (url.searchParams.get("download") === "1") {
          res.writeHead(200, {
            "content-type": result.contentType,
            "content-disposition": `attachment; filename="${result.filename}"`,
            "cache-control": "no-cache, no-store"
          });
          res.end(result.content);
          return;
        }
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "history") {
        const filePath = url.searchParams.get("file") ?? "";
        if (!filePath.trim()) {
          sendJson(res, 400, { error: "Missing required query parameter: file" });
          return;
        }
        const limitRaw = url.searchParams.get("limit");
        const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 50;
        try {
          const commits = await store.getFileHistory(
            filePath,
            Number.isFinite(limit) ? limit : 50
          );
          sendJson(res, 200, { commits });
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
        }
        return;
      }
      if (method === "GET" && pathPart === "history/diff") {
        const filePath = url.searchParams.get("file") ?? "";
        const from = (url.searchParams.get("from") ?? "").trim();
        const to = (url.searchParams.get("to") ?? "").trim();
        if (!filePath.trim()) {
          sendJson(res, 400, { error: "Missing required query parameter: file" });
          return;
        }
        if (!COMMIT_HASH_RE.test(from) || !COMMIT_HASH_RE.test(to)) {
          sendJson(res, 400, { error: "Invalid commit hash (from / to)" });
          return;
        }
        try {
          const diff2 = await store.getCommitPairDiff(filePath, from, to);
          sendJson(res, 200, { diff: diff2 });
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
        }
        return;
      }
      if (method === "GET" && pathPart === "sap/impact") {
        if (typeof options.getObjectImpact !== "function") {
          sendJson(res, 501, { error: "SAP object impact explorer is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const objectType = (url.searchParams.get("objectType") ?? "").trim();
        const objectName = (url.searchParams.get("objectName") ?? "").trim();
        const objectUrl = (url.searchParams.get("objectUrl") ?? "").trim() || void 0;
        const parent = (url.searchParams.get("parent") ?? "").trim() || void 0;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!objectType || !objectName) {
          sendJson(res, 400, { error: "Missing required query parameters: objectType, objectName" });
          return;
        }
        const result = await options.getObjectImpact({
          serverName,
          objectType,
          objectName,
          objectUrl,
          parent
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/search") {
        if (typeof options.searchSapObjects !== "function") {
          sendJson(res, 501, { error: "SAP object search is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const q = (url.searchParams.get("q") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!q) {
          sendJson(res, 400, { error: "Missing required query parameter: q" });
          return;
        }
        const limitRaw = url.searchParams.get("limit");
        const limitParsed = limitRaw ? Number.parseInt(limitRaw, 10) : 30;
        const limit = Number.isFinite(limitParsed) ? Math.min(50, Math.max(1, limitParsed)) : 30;
        const objectType = (url.searchParams.get("type") ?? "").trim().toUpperCase() || void 0;
        const hits = await options.searchSapObjects({ serverName, query: q, ...objectType ? { objectType } : {}, limit });
        sendJson(res, 200, { hits });
        return;
      }
      if (method === "GET" && pathPart === "sap/source") {
        if (typeof options.readSapObjectSource !== "function") {
          sendJson(res, 501, { error: "SAP source reader is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const objectType = (url.searchParams.get("objectType") ?? "").trim();
        const objectName = (url.searchParams.get("objectName") ?? "").trim();
        const includeType = (url.searchParams.get("includeType") ?? "").trim() || void 0;
        const parent = (url.searchParams.get("parent") ?? "").trim() || void 0;
        const objectUrl = (url.searchParams.get("objectUrl") ?? "").trim() || void 0;
        const previewRaw = url.searchParams.get("previewRows");
        const previewParsed = previewRaw ? Number.parseInt(previewRaw, 10) : 0;
        const previewRows = Number.isFinite(previewParsed) ? Math.min(50, Math.max(0, previewParsed)) : 0;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!objectType || !objectName) {
          sendJson(res, 400, { error: "Missing required query parameters: objectType, objectName" });
          return;
        }
        const source = await options.readSapObjectSource({
          serverName,
          objectType,
          objectName,
          includeType,
          parent,
          objectUrl,
          previewRows
        });
        sendJson(res, 200, source);
        return;
      }
      if (method === "GET" && pathPart === "sap/transports") {
        if (typeof options.listSapTransports !== "function") {
          sendJson(res, 501, { error: "SAP transport list is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const user = (url.searchParams.get("user") ?? "").trim() || void 0;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        const transports = await options.listSapTransports({ serverName, user });
        sendJson(res, 200, { transports });
        return;
      }
      if (method === "GET" && pathPart === "sap/transport-detail") {
        if (typeof options.getSapTransportDetail !== "function") {
          sendJson(res, 501, { error: "SAP transport detail is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const trkorr = (url.searchParams.get("tr") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!trkorr) {
          sendJson(res, 400, { error: "Missing required query parameter: tr" });
          return;
        }
        const detail = await options.getSapTransportDetail({ serverName, trkorr });
        sendJson(res, 200, detail);
        return;
      }
      if (method === "GET" && pathPart === "sap/dumps") {
        if (typeof options.listSapDumps !== "function") {
          sendJson(res, 501, { error: "SAP dump list is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const user = (url.searchParams.get("user") ?? "").trim() || void 0;
        const program = (url.searchParams.get("program") ?? "").trim() || void 0;
        const limitRaw = url.searchParams.get("limit");
        const limitParsed = limitRaw ? Number.parseInt(limitRaw, 10) : 15;
        const limit = Number.isFinite(limitParsed) ? Math.min(50, Math.max(1, limitParsed)) : 15;
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        const dumps = await options.listSapDumps({ serverName, user, program, limit });
        sendJson(res, 200, { dumps });
        return;
      }
      const dumpDetailMatch = /^sap\/dumps\/([^/]+)$/.exec(pathPart);
      if (method === "GET" && dumpDetailMatch) {
        if (typeof options.getSapDumpDetail !== "function") {
          sendJson(res, 501, { error: "SAP dump reader is not configured" });
          return;
        }
        const dumpId = decodeURIComponent(dumpDetailMatch[1]).trim();
        const serverName = (url.searchParams.get("server") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!dumpId) {
          sendJson(res, 400, { error: "Missing dumpId" });
          return;
        }
        const detail = await options.getSapDumpDetail({ serverName, dumpId });
        sendJson(res, 200, detail);
        return;
      }
      if (method === "GET" && pathPart === "sap/inactive") {
        if (typeof options.listSapInactiveObjects !== "function") {
          sendJson(res, 501, { error: "SAP inactive list is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        const items = await options.listSapInactiveObjects({ serverName });
        sendJson(res, 200, { items });
        return;
      }
      if (method === "GET" && pathPart === "sap/package") {
        if (typeof options.getSapPackageInventory !== "function") {
          sendJson(res, 501, { error: "SAP package browser is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const packageName = (url.searchParams.get("package") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!packageName) {
          sendJson(res, 400, { error: "Missing required query parameter: package" });
          return;
        }
        const inventory = await options.getSapPackageInventory({ serverName, packageName });
        sendJson(res, 200, inventory);
        return;
      }
      if (method === "GET" && pathPart === "sap/fugr") {
        if (typeof options.getSapFunctionGroupMembers !== "function") {
          sendJson(res, 501, { error: "SAP function group browser is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const functionGroup = (url.searchParams.get("name") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!functionGroup) {
          sendJson(res, 400, { error: "Missing required query parameter: name" });
          return;
        }
        const members = await options.getSapFunctionGroupMembers({ serverName, functionGroup });
        sendJson(res, 200, members);
        return;
      }
      const qualityCheckMatch = /^sessions\/([^/]+)\/quality-check$/.exec(pathPart);
      if (method === "POST" && qualityCheckMatch) {
        if (typeof options.runQualityCheck !== "function") {
          sendJson(res, 501, { error: "SAP quality runner is not configured" });
          return;
        }
        const id = decodeURIComponent(qualityCheckMatch[1]);
        const raw = await readBody(req);
        const opts = {};
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw);
            if (Array.isArray(body.kinds)) {
              const valid = body.kinds.filter(
                (k) => k === "syntax" || k === "atc" || k === "unitTest"
              );
              if (valid.length > 0) opts.kinds = valid;
            }
            if (typeof body.filePath === "string" && body.filePath.trim()) {
              opts.filePath = body.filePath.trim();
            }
          } catch {
            sendJson(res, 400, { error: "Invalid JSON body" });
            return;
          }
        }
        const result = await options.runQualityCheck(id, opts);
        if (!result) {
          sendJson(res, 404, { error: "Session not found" });
          return;
        }
        sendJson(res, 200, result);
        return;
      }
      const reconcileMatch = /^sessions\/([^/]+)\/reconcile$/.exec(pathPart);
      if (method === "POST" && reconcileMatch) {
        if (typeof options.reconcileSession !== "function") {
          sendJson(res, 501, { error: "SAP live reconcile is not configured" });
          return;
        }
        const id = decodeURIComponent(reconcileMatch[1]);
        const raw = await readBody(req);
        let opts = {};
        if (raw.trim()) {
          try {
            const body = JSON.parse(raw);
            if (typeof body.checkInactive === "boolean") opts.checkInactive = body.checkInactive;
            if (typeof body.checkDrift === "boolean") opts.checkDrift = body.checkDrift;
            if (typeof body.filePath === "string" && body.filePath.trim()) {
              opts.filePath = body.filePath.trim();
            }
          } catch {
            sendJson(res, 400, { error: "Invalid JSON body" });
            return;
          }
        }
        const result = await options.reconcileSession(id, opts);
        if (!result) {
          sendJson(res, 404, { error: "Session not found" });
          return;
        }
        sendJson(res, 200, result);
        return;
      }
      const liveDriftMatch = /^sessions\/([^/]+)\/live-drift$/.exec(pathPart);
      if (method === "GET" && liveDriftMatch) {
        if (typeof options.getLiveDriftDiff !== "function") {
          sendJson(res, 501, { error: "SAP live drift is not configured" });
          return;
        }
        const id = decodeURIComponent(liveDriftMatch[1]);
        const filePath = url.searchParams.get("file") ?? "";
        if (!filePath) {
          sendJson(res, 400, { error: "Missing required query parameter: file" });
          return;
        }
        const diff2 = await options.getLiveDriftDiff(id, filePath);
        if (!diff2) {
          sendJson(res, 404, { error: "Live drift target not found for session/file" });
          return;
        }
        sendJson(res, 200, { diff: diff2 });
        return;
      }
      const diffMatch = /^sessions\/([^/]+)\/diff$/.exec(pathPart);
      if (method === "GET" && diffMatch) {
        const id = decodeURIComponent(diffMatch[1]);
        const filePath = url.searchParams.get("file") ?? "";
        const turn = url.searchParams.get("turn") ?? "all";
        const dshSession = url.searchParams.get("dshSession") || void 0;
        if (!filePath) {
          sendJson(res, 400, { error: "Missing required query parameter: file" });
          return;
        }
        const diff2 = await store.getDiffDetail(id, filePath, turn, dshSession);
        if (!diff2) {
          sendJson(res, 404, { error: "Diff not found for session/file" });
          return;
        }
        sendJson(res, 200, { diff: diff2 });
        return;
      }
      const sessionMatch = /^sessions\/([^/]+)$/.exec(pathPart);
      if (sessionMatch) {
        const id = decodeURIComponent(sessionMatch[1]);
        if (method === "GET") {
          const session = await store.getSession(id);
          if (!session) {
            sendJson(res, 404, { error: "Session not found" });
            return;
          }
          sendJson(res, 200, { session });
          return;
        }
        if (method === "DELETE") {
          const deleted = await store.deleteSession(id);
          if (!deleted) {
            sendJson(res, 404, { error: "Session not found" });
            return;
          }
          sendJson(res, 200, { ok: true });
          return;
        }
      }
      sendJson(res, 404, { error: `Unknown route: ${method} ${url.pathname}` });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  };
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
  addToPath: function addToPath(path5, added, removed, oldPosInc, options) {
    var last = path5.lastComponent;
    if (last && !options.oneChangePerToken && last.added === added && last.removed === removed) {
      return {
        oldPos: path5.oldPos + oldPosInc,
        lastComponent: {
          count: last.count + 1,
          added,
          removed,
          previousComponent: last.previousComponent
        }
      };
    } else {
      return {
        oldPos: path5.oldPos + oldPosInc,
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
function ownKeys(e, r) {
  var t = Object.keys(e);
  if (Object.getOwnPropertySymbols) {
    var o = Object.getOwnPropertySymbols(e);
    r && (o = o.filter(function(r2) {
      return Object.getOwnPropertyDescriptor(e, r2).enumerable;
    })), t.push.apply(t, o);
  }
  return t;
}
function _objectSpread2(e) {
  for (var r = 1; r < arguments.length; r++) {
    var t = null != arguments[r] ? arguments[r] : {};
    r % 2 ? ownKeys(Object(t), true).forEach(function(r2) {
      _defineProperty(e, r2, t[r2]);
    }) : Object.getOwnPropertyDescriptors ? Object.defineProperties(e, Object.getOwnPropertyDescriptors(t)) : ownKeys(Object(t)).forEach(function(r2) {
      Object.defineProperty(e, r2, Object.getOwnPropertyDescriptor(t, r2));
    });
  }
  return e;
}
function _toPrimitive(t, r) {
  if ("object" != typeof t || !t) return t;
  var e = t[Symbol.toPrimitive];
  if (void 0 !== e) {
    var i = e.call(t, r || "default");
    if ("object" != typeof i) return i;
    throw new TypeError("@@toPrimitive must return a primitive value.");
  }
  return ("string" === r ? String : Number)(t);
}
function _toPropertyKey(t) {
  var i = _toPrimitive(t, "string");
  return "symbol" == typeof i ? i : i + "";
}
function _typeof(o) {
  "@babel/helpers - typeof";
  return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o2) {
    return typeof o2;
  } : function(o2) {
    return o2 && "function" == typeof Symbol && o2.constructor === Symbol && o2 !== Symbol.prototype ? "symbol" : typeof o2;
  }, _typeof(o);
}
function _defineProperty(obj, key, value) {
  key = _toPropertyKey(key);
  if (key in obj) {
    Object.defineProperty(obj, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    });
  } else {
    obj[key] = value;
  }
  return obj;
}
function _toConsumableArray(arr) {
  return _arrayWithoutHoles(arr) || _iterableToArray(arr) || _unsupportedIterableToArray(arr) || _nonIterableSpread();
}
function _arrayWithoutHoles(arr) {
  if (Array.isArray(arr)) return _arrayLikeToArray(arr);
}
function _iterableToArray(iter) {
  if (typeof Symbol !== "undefined" && iter[Symbol.iterator] != null || iter["@@iterator"] != null) return Array.from(iter);
}
function _unsupportedIterableToArray(o, minLen) {
  if (!o) return;
  if (typeof o === "string") return _arrayLikeToArray(o, minLen);
  var n = Object.prototype.toString.call(o).slice(8, -1);
  if (n === "Object" && o.constructor) n = o.constructor.name;
  if (n === "Map" || n === "Set") return Array.from(o);
  if (n === "Arguments" || /^(?:Ui|I)nt(?:8|16|32)(?:Clamped)?Array$/.test(n)) return _arrayLikeToArray(o, minLen);
}
function _arrayLikeToArray(arr, len) {
  if (len == null || len > arr.length) len = arr.length;
  for (var i = 0, arr2 = new Array(len); i < len; i++) arr2[i] = arr[i];
  return arr2;
}
function _nonIterableSpread() {
  throw new TypeError("Invalid attempt to spread non-iterable instance.\nIn order to be iterable, non-array objects must have a [Symbol.iterator]() method.");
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
function structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options) {
  if (!options) {
    options = {};
  }
  if (typeof options === "function") {
    options = {
      callback: options
    };
  }
  if (typeof options.context === "undefined") {
    options.context = 4;
  }
  if (options.newlineIsToken) {
    throw new Error("newlineIsToken may not be used with patch-generation functions, only with diffing functions");
  }
  if (!options.callback) {
    return diffLinesResultToPatch(diffLines(oldStr, newStr, options));
  } else {
    var _options = options, _callback = _options.callback;
    diffLines(oldStr, newStr, _objectSpread2(_objectSpread2({}, options), {}, {
      callback: function callback(diff2) {
        var patch = diffLinesResultToPatch(diff2);
        _callback(patch);
      }
    }));
  }
  function diffLinesResultToPatch(diff2) {
    if (!diff2) {
      return;
    }
    diff2.push({
      value: "",
      lines: []
    });
    function contextLines(lines) {
      return lines.map(function(entry) {
        return " " + entry;
      });
    }
    var hunks = [];
    var oldRangeStart = 0, newRangeStart = 0, curRange = [], oldLine = 1, newLine = 1;
    var _loop = function _loop2() {
      var current = diff2[i], lines = current.lines || splitLines(current.value);
      current.lines = lines;
      if (current.added || current.removed) {
        var _curRange;
        if (!oldRangeStart) {
          var prev = diff2[i - 1];
          oldRangeStart = oldLine;
          newRangeStart = newLine;
          if (prev) {
            curRange = options.context > 0 ? contextLines(prev.lines.slice(-options.context)) : [];
            oldRangeStart -= curRange.length;
            newRangeStart -= curRange.length;
          }
        }
        (_curRange = curRange).push.apply(_curRange, _toConsumableArray(lines.map(function(entry) {
          return (current.added ? "+" : "-") + entry;
        })));
        if (current.added) {
          newLine += lines.length;
        } else {
          oldLine += lines.length;
        }
      } else {
        if (oldRangeStart) {
          if (lines.length <= options.context * 2 && i < diff2.length - 2) {
            var _curRange2;
            (_curRange2 = curRange).push.apply(_curRange2, _toConsumableArray(contextLines(lines)));
          } else {
            var _curRange3;
            var contextSize = Math.min(lines.length, options.context);
            (_curRange3 = curRange).push.apply(_curRange3, _toConsumableArray(contextLines(lines.slice(0, contextSize))));
            var _hunk = {
              oldStart: oldRangeStart,
              oldLines: oldLine - oldRangeStart + contextSize,
              newStart: newRangeStart,
              newLines: newLine - newRangeStart + contextSize,
              lines: curRange
            };
            hunks.push(_hunk);
            oldRangeStart = 0;
            newRangeStart = 0;
            curRange = [];
          }
        }
        oldLine += lines.length;
        newLine += lines.length;
      }
    };
    for (var i = 0; i < diff2.length; i++) {
      _loop();
    }
    for (var _i = 0, _hunks = hunks; _i < _hunks.length; _i++) {
      var hunk = _hunks[_i];
      for (var _i2 = 0; _i2 < hunk.lines.length; _i2++) {
        if (hunk.lines[_i2].endsWith("\n")) {
          hunk.lines[_i2] = hunk.lines[_i2].slice(0, -1);
        } else {
          hunk.lines.splice(_i2 + 1, 0, "\\ No newline at end of file");
          _i2++;
        }
      }
    }
    return {
      oldFileName,
      newFileName,
      oldHeader,
      newHeader,
      hunks
    };
  }
}
function formatPatch(diff2) {
  if (Array.isArray(diff2)) {
    return diff2.map(formatPatch).join("\n");
  }
  var ret = [];
  if (diff2.oldFileName == diff2.newFileName) {
    ret.push("Index: " + diff2.oldFileName);
  }
  ret.push("===================================================================");
  ret.push("--- " + diff2.oldFileName + (typeof diff2.oldHeader === "undefined" ? "" : "	" + diff2.oldHeader));
  ret.push("+++ " + diff2.newFileName + (typeof diff2.newHeader === "undefined" ? "" : "	" + diff2.newHeader));
  for (var i = 0; i < diff2.hunks.length; i++) {
    var hunk = diff2.hunks[i];
    if (hunk.oldLines === 0) {
      hunk.oldStart -= 1;
    }
    if (hunk.newLines === 0) {
      hunk.newStart -= 1;
    }
    ret.push("@@ -" + hunk.oldStart + "," + hunk.oldLines + " +" + hunk.newStart + "," + hunk.newLines + " @@");
    ret.push.apply(ret, hunk.lines);
  }
  return ret.join("\n") + "\n";
}
function createTwoFilesPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options) {
  var _options2;
  if (typeof options === "function") {
    options = {
      callback: options
    };
  }
  if (!((_options2 = options) !== null && _options2 !== void 0 && _options2.callback)) {
    var patchObj = structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, options);
    if (!patchObj) {
      return;
    }
    return formatPatch(patchObj);
  } else {
    var _options3 = options, _callback2 = _options3.callback;
    structuredPatch(oldFileName, newFileName, oldStr, newStr, oldHeader, newHeader, _objectSpread2(_objectSpread2({}, options), {}, {
      callback: function callback(patchObj2) {
        if (!patchObj2) {
          _callback2();
        } else {
          _callback2(formatPatch(patchObj2));
        }
      }
    }));
  }
}
function splitLines(text) {
  var hasTrailingNl = text.endsWith("\n");
  var result = text.split("\n").map(function(line) {
    return line + "\n";
  });
  if (hasTrailingNl) {
    result.pop();
  } else {
    result.push(result.pop().slice(0, -1));
  }
  return result;
}

// src/host/sap-reconcile.ts
var INACTIVE_OBJECT_TYPE_PATTERN = "PROG|CLAS|INTF|FUGR|FUNC|INCL|TABL|STRU|DOMA|DTEL|DDLS|BDEF|SRVD|SRVB|VIEW|MSAG|DEVC|ENHO|TTYP|DDLX|DCLS";
var INACTIVE_JSON_PAIR_RE = new RegExp(
  `^(${INACTIVE_OBJECT_TYPE_PATTERN})(?:\\/[A-Z]+)?\\s+([A-Z0-9_/$~-]+)$`,
  "i"
);
var INACTIVE_PLAIN_PAIR_RE = new RegExp(
  `\\b(${INACTIVE_OBJECT_TYPE_PATTERN})(?:\\/[A-Z]+)?\\s+([A-Z0-9_/$~-]{2,})\\b`
);
function addParsedInactiveItem(result, typeRaw, nameRaw, urlRaw) {
  if (typeof urlRaw === "string" && urlRaw.trim()) {
    const parsed = parseAdtUrl(urlRaw);
    if (parsed) {
      if (parsed.objectType && parsed.objectType !== "OBJ") {
        result.keys.add(`${parsed.objectType}:${parsed.objectName}`);
      } else {
        result.untypedNames.add(parsed.objectName);
      }
      return;
    }
  }
  const name2 = typeof nameRaw === "string" ? nameRaw.trim().toUpperCase() : "";
  if (!name2) return;
  const type = typeof typeRaw === "string" && typeRaw.trim() ? normalizeObjectType(typeRaw) : "";
  if (type && type !== "OBJ") {
    result.keys.add(`${type}:${name2}`);
  } else {
    result.untypedNames.add(name2);
  }
}
function parseInactiveObjectsOutput(text) {
  const result = { keys: /* @__PURE__ */ new Set(), untypedNames: /* @__PURE__ */ new Set() };
  const trimmed = text.trim();
  if (!trimmed) return result;
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? parsed.inactiveObjects ?? parsed.inactive_objects ?? parsed.objects ?? parsed.items ?? parsed.results : null;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (typeof item === "string") {
            const parsedUrl = parseAdtUrl(item);
            if (parsedUrl) {
              if (parsedUrl.objectType && parsedUrl.objectType !== "OBJ") {
                result.keys.add(`${parsedUrl.objectType}:${parsedUrl.objectName}`);
              } else {
                result.untypedNames.add(parsedUrl.objectName);
              }
            } else {
              const m = INACTIVE_JSON_PAIR_RE.exec(item.trim());
              if (m) {
                addParsedInactiveItem(result, m[1], m[2]);
              } else if (!/\s/.test(item.trim())) {
                addParsedInactiveItem(result, "", item.trim());
              }
            }
          } else if (item && typeof item === "object") {
            const rec = item;
            addParsedInactiveItem(
              result,
              rec.object_type ?? rec.objectType ?? rec.type,
              rec.object_name ?? rec.objectName ?? rec.name ?? rec["adtcore:name"],
              rec.object_url ?? rec.objectUrl ?? rec.uri ?? rec.url ?? rec["adtcore:uri"]
            );
          }
        }
        return result;
      }
    } catch {
    }
  }
  if (/\bno\s+inactive\s+objects\b|0\s+inactive\b|无未激活对象|没有未激活/i.test(trimmed)) {
    return result;
  }
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const urlMatch = /(\/sap\/bc\/adt\/[^\s"',)]+)/i.exec(line);
    if (urlMatch) {
      addParsedInactiveItem(result, "", "", urlMatch[1]);
      continue;
    }
    const pairMatch = INACTIVE_PLAIN_PAIR_RE.exec(line);
    if (pairMatch) {
      addParsedInactiveItem(result, pairMatch[1], pairMatch[2]);
    }
  }
  return result;
}
async function fetchInactiveObjects(ctx, serverName) {
  const expertTool = `mcp__${serverName}__GetInactiveObjects`;
  if (hasMcpTool(ctx, expertTool)) {
    const res = await invokeReadToolResult(ctx, serverName, "GetInactiveObjects", {});
    if (res.output === null) {
      return {
        supported: false,
        parsed: { keys: /* @__PURE__ */ new Set(), untypedNames: /* @__PURE__ */ new Set() },
        error: res.error || "GetInactiveObjects \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6"
      };
    }
    const err = detectToolOutputError(void 0, res.output);
    if (err) {
      return {
        supported: false,
        parsed: { keys: /* @__PURE__ */ new Set(), untypedNames: /* @__PURE__ */ new Set() },
        error: err
      };
    }
    return { supported: true, parsed: parseInactiveObjectsOutput(res.output) };
  }
  const hyperTool = `mcp__${serverName}__SAP`;
  if (hasMcpTool(ctx, hyperTool)) {
    const candidates = [
      { action: "analyze", params: { type: "inactive_objects" } },
      { action: "system", target: "INACTIVE_OBJECTS" },
      { action: "read", target: "INACTIVE_OBJECTS" }
    ];
    let lastError;
    for (const args of candidates) {
      const res = await invokeReadToolResult(ctx, serverName, "SAP", args);
      if (res.output === null) {
        if (res.error) lastError = res.error;
        continue;
      }
      if (/\bunknown\b|\bunsupported\b|\binvalid\s+(?:action|target)\b|not\s+supported|no handler found/i.test(res.output)) {
        lastError = res.output;
        continue;
      }
      const err = detectToolOutputError(void 0, res.output);
      if (err) {
        lastError = err;
        continue;
      }
      return { supported: true, parsed: parseInactiveObjectsOutput(res.output) };
    }
    if (lastError) {
      return {
        supported: false,
        parsed: { keys: /* @__PURE__ */ new Set(), untypedNames: /* @__PURE__ */ new Set() },
        error: lastError
      };
    }
  }
  return {
    supported: false,
    parsed: { keys: /* @__PURE__ */ new Set(), untypedNames: /* @__PURE__ */ new Set() }
  };
}
function isRecordInInactiveSet(record, parsed) {
  const type = normalizeObjectType(record.objectType);
  const name2 = record.objectName.toUpperCase();
  if (parsed.keys.has(`${type}:${name2}`)) return true;
  return parsed.untypedNames.has(name2);
}
function extractParentForRecord(record) {
  if (record.objectUrl) {
    const parsed = parseAdtUrl(record.objectUrl);
    if (parsed?.parent) return parsed.parent;
  }
  const m = /^[^/]+\/FUGR\/([^/]+)\/[^/]+\.func\.abap$/i.exec(record.filePath);
  if (m) return decodeURIComponent(m[1]);
  return void 0;
}
function buildTargetSpecForRecord(ctx, record) {
  const preferHyperfocused = Boolean(
    hasMcpTool(ctx, `mcp__${record.serverName}__SAP`) && !hasMcpTool(ctx, `mcp__${record.serverName}__GetSource`)
  );
  const parent = extractParentForRecord(record);
  const reads = buildReadCalls(
    {
      objectType: record.objectType,
      objectName: record.objectName,
      includeType: record.includeType,
      language: record.language,
      parent
    },
    preferHyperfocused
  );
  return {
    serverName: record.serverName,
    objectType: record.objectType,
    objectName: record.objectName,
    includeType: record.includeType,
    language: record.language,
    parent,
    objectUrl: record.objectUrl,
    filePath: record.filePath,
    readCall: reads.readCall,
    fallbackReadCalls: reads.fallbackReadCalls
  };
}
function countLineChanges(beforeText, afterText) {
  const parts = diffLines(beforeText, afterText);
  let additions = 0;
  let deletions = 0;
  for (const part of parts) {
    const lines = part.value.split("\n");
    if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    if (part.added) additions += lines.length;
    else if (part.removed) deletions += lines.length;
  }
  return { additions, deletions };
}
async function checkObjectDrift(ctx, git, endCommit, record) {
  const spec = buildTargetSpecForRecord(ctx, record);
  if (!spec.readCall && (!spec.fallbackReadCalls || spec.fallbackReadCalls.length === 0)) {
    return { error: `\u4E0D\u652F\u6301\u53EA\u8BFB\u56DE\u8BFB ${record.objectType}` };
  }
  const liveRaw = await tryReadTarget(ctx, spec);
  if (liveRaw === null) {
    return { error: `\u65E0\u6CD5\u4ECE ${record.serverName} \u8BFB\u53D6 ${record.objectType} ${record.objectName}` };
  }
  const err = detectToolOutputError(void 0, liveRaw);
  if (err) {
    return { error: err };
  }
  const sapLiveSource = normalizeNewlines(liveRaw);
  const localEndSource = normalizeNewlines(await git.showAtCommit(endCommit, record.filePath) ?? "");
  if (sapLiveSource === localEndSource) {
    return { drifted: false, driftAdditions: 0, driftDeletions: 0 };
  }
  const { additions, deletions } = countLineChanges(localEndSource, sapLiveSource);
  return {
    drifted: true,
    driftAdditions: additions,
    driftDeletions: deletions
  };
}
async function reconcileSession(ctx, git, store, sessionId, options = {}) {
  const checkInactive = options.checkInactive !== false;
  const checkDrift = options.checkDrift !== false;
  const targetSession = await store.getSession(sessionId);
  if (!targetSession) return null;
  const endCommits = await store.getSessionFileEndCommits(sessionId);
  const candidates = targetSession.files.filter(
    (f) => f.changeKind !== "D" && (!options.filePath || f.filePath === options.filePath)
  );
  const checkedAt = (/* @__PURE__ */ new Date()).toISOString();
  const servers = [...new Set(candidates.map((f) => f.serverName))].sort();
  const errors = [];
  const inactiveMap = /* @__PURE__ */ new Map();
  let inactiveCheckSupported = false;
  if (checkInactive && servers.length > 0) {
    for (const srv of servers) {
      const res = await fetchInactiveObjects(ctx, srv);
      inactiveMap.set(srv, { supported: res.supported, parsed: res.parsed });
      if (res.supported) inactiveCheckSupported = true;
      if (res.error) errors.push({ serverName: srv, message: res.error });
    }
  }
  let activatedUpdated = 0;
  let deactivatedUpdated = 0;
  let driftChecked = 0;
  let driftedCount = 0;
  const patches = await mapWithConcurrency(candidates, 3, async (record) => {
    const syncStatus = {
      ...record.syncStatus ?? {},
      checkedAt,
      error: void 0
    };
    let nextActive = record.active;
    if (checkInactive) {
      const srvInactive = inactiveMap.get(record.serverName);
      if (srvInactive?.supported) {
        const isInactiveInSap = isRecordInInactiveSet(record, srvInactive.parsed);
        syncStatus.sapActive = !isInactiveInSap;
        if (record.active === false && !isInactiveInSap) {
          nextActive = true;
          activatedUpdated++;
        } else if (record.active === true && isInactiveInSap) {
          nextActive = false;
          deactivatedUpdated++;
        }
      } else {
        syncStatus.sapActive = null;
      }
    }
    if (checkDrift) {
      const endCommit = endCommits.get(record.filePath);
      if (endCommit) {
        const driftRes = await checkObjectDrift(ctx, git, endCommit, record);
        if (driftRes.error) {
          syncStatus.error = driftRes.error;
          errors.push({
            filePath: record.filePath,
            serverName: record.serverName,
            message: driftRes.error
          });
        } else {
          driftChecked++;
          syncStatus.drifted = driftRes.drifted;
          syncStatus.driftAdditions = driftRes.driftAdditions;
          syncStatus.driftDeletions = driftRes.driftDeletions;
          if (driftRes.drifted) driftedCount++;
        }
      }
    }
    return {
      filePath: record.filePath,
      active: nextActive,
      syncStatus
    };
  });
  const updatedSession = await store.applyReconcileResults(sessionId, patches);
  return {
    summary: {
      sessionId,
      checkedAt,
      serversChecked: servers,
      inactiveCheckSupported,
      activatedUpdated,
      deactivatedUpdated,
      driftChecked,
      driftedCount,
      errors
    },
    session: updatedSession ?? targetSession
  };
}
async function getLiveDriftDiff(ctx, git, store, sessionId, filePath) {
  const session = await store.getSession(sessionId);
  const record = session?.files.find((f) => f.filePath === filePath);
  const endCommits = await store.getSessionFileEndCommits(sessionId);
  const endCommit = endCommits.get(filePath);
  if (!record || !endCommit) return null;
  const spec = buildTargetSpecForRecord(ctx, record);
  const liveRaw = await tryReadTarget(ctx, spec);
  if (liveRaw === null) {
    throw new Error(`\u65E0\u6CD5\u4ECE ${record.serverName} \u8BFB\u53D6 ${record.objectType} ${record.objectName} \u5B9E\u65F6\u6E90\u7801`);
  }
  const err = detectToolOutputError(void 0, liveRaw);
  if (err) {
    throw new Error(err);
  }
  const localEndSource = normalizeNewlines(await git.showAtCommit(endCommit, filePath) ?? "");
  const sapLiveSource = normalizeNewlines(liveRaw);
  const { additions, deletions } = countLineChanges(localEndSource, sapLiveSource);
  const unifiedPatch = createTwoFilesPatch(
    `a/${filePath} (${endCommit.slice(0, 7)})`,
    `b/${filePath} (SAP-LIVE)`,
    localEndSource,
    sapLiveSource,
    "",
    "",
    { context: 3 }
  );
  return {
    filePath,
    baseCommit: endCommit,
    headCommit: "SAP-LIVE",
    changeKind: "M",
    beforeText: localEndSource,
    afterText: sapLiveSource,
    additions,
    deletions,
    unifiedPatch
  };
}

// src/host/sap-explorer.ts
var KNOWN_TYPE_RE = /^(PROG|CLAS|INTF|FUGR|FUNC|INCL|TABL|STRU|DOMA|DTEL|DDLS|BDEF|SRVD|SRVB|VIEW|MSAG|DEVC|ENHO|TTYP|DDLX|DCLS)$/i;
function pushRef(seen, out, ref) {
  const type = normalizeObjectType(ref.objectType || "OBJ");
  const name2 = String(ref.objectName || "").trim().toUpperCase();
  if (!name2) return;
  const key = `${type}:${name2}:${ref.parent?.toUpperCase() ?? ""}`;
  if (seen.has(key)) return;
  seen.add(key);
  out.push({
    ...ref,
    objectType: type,
    objectName: name2
  });
}
function parseReferenceList(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? parsed.references ?? parsed.callers ?? parsed.dependencies ?? parsed.items ?? parsed.results ?? parsed.nodes ?? parsed.objects : null;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const rec = item;
          const urlRaw = typeof (rec.object_url ?? rec.objectUrl ?? rec.uri ?? rec.URI ?? rec.url ?? rec["adtcore:uri"]) === "string" ? String(
            rec.object_url ?? rec.objectUrl ?? rec.uri ?? rec.URI ?? rec.url ?? rec["adtcore:uri"]
          ) : void 0;
          const parsedUrl = urlRaw ? parseAdtUrl(urlRaw) : null;
          const rawType = rec.object_type ?? rec.objectType ?? rec.type ?? rec.Type ?? rec["adtcore:type"];
          const rawName = rec.object_name ?? rec.objectName ?? rec.name ?? rec.Name ?? rec["adtcore:name"] ?? rec.ddls_name;
          const rawDesc = rec.description ?? rec.Description ?? rec["adtcore:description"] ?? rec.text;
          const rawPkg = rec.package_name ?? rec.packageName ?? rec.PackageName ?? rec.package;
          const rawParent = rec.parent ?? rec.function_group;
          const objectType = parsedUrl?.objectType && parsedUrl.objectType !== "OBJ" ? parsedUrl.objectType : typeof rawType === "string" && rawType.trim() ? normalizeObjectType(rawType) : "OBJ";
          const objectName = parsedUrl?.objectName || (typeof rawName === "string" ? rawName.trim() : "");
          if (!objectName) continue;
          pushRef(seen, out, {
            objectType,
            objectName,
            ...typeof rawDesc === "string" && rawDesc.trim() ? { description: rawDesc.trim() } : {},
            ...typeof rawPkg === "string" && rawPkg.trim() ? { packageName: rawPkg.trim() } : {},
            ...urlRaw ? { objectUrl: urlRaw } : {},
            ...parsedUrl?.parent ? { parent: parsedUrl.parent } : typeof rawParent === "string" && rawParent.trim() ? { parent: rawParent.trim().toUpperCase() } : {}
          });
        }
        if (out.length > 0) return out;
      }
    } catch {
    }
  }
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const urlMatch = /(\/sap\/bc\/adt\/[^\s"',)]+)/i.exec(line);
    if (urlMatch) {
      const parsed = parseAdtUrl(urlMatch[1]);
      if (parsed) {
        pushRef(seen, out, {
          objectType: parsed.objectType,
          objectName: parsed.objectName,
          objectUrl: urlMatch[1],
          ...parsed.parent ? { parent: parsed.parent } : {}
        });
        continue;
      }
    }
    const pairMatch = /\b(PROG|CLAS|INTF|FUGR|FUNC|INCL|TABL|STRU|DOMA|DTEL|DDLS|BDEF|SRVD|SRVB|VIEW|MSAG|DEVC|ENHO|TTYP|DDLX|DCLS)(?:\/[A-Z]+)?\s+([A-Z0-9_/$~-]{2,})(?:\s+[-–:]\s+(.+))?$/i.exec(
      line
    );
    if (pairMatch && KNOWN_TYPE_RE.test(pairMatch[1])) {
      pushRef(seen, out, {
        objectType: normalizeObjectType(pairMatch[1]),
        objectName: pairMatch[2],
        ...pairMatch[3]?.trim() ? { description: pairMatch[3].trim() } : {}
      });
    }
  }
  return out;
}
async function getObjectImpact(ctx, query) {
  const serverName = query.serverName.trim();
  const type = normalizeObjectType(query.objectType);
  const name2 = query.objectName.trim().toUpperCase();
  const parent = query.parent?.trim().toUpperCase();
  const objectUrl = buildAdtObjectUrl({
    objectType: type,
    objectName: name2,
    parent,
    objectUrl: stripSourceSubpath(query.objectUrl)
  });
  const attempts = [];
  if (type === "DDLS") {
    if (hasMcpTool(ctx, `mcp__${serverName}__GetCDSDependencies`)) {
      attempts.push({
        toolName: "GetCDSDependencies",
        args: { ddls_name: name2, dependency_level: "hierarchy", with_associations: true }
      });
    }
    if (objectUrl && hasMcpTool(ctx, `mcp__${serverName}__FindReferences`)) {
      attempts.push({ toolName: "FindReferences", args: { object_url: objectUrl } });
    }
  } else {
    if (objectUrl && hasMcpTool(ctx, `mcp__${serverName}__FindReferences`)) {
      attempts.push({ toolName: "FindReferences", args: { object_url: objectUrl } });
    }
    if (objectUrl && (type === "CLAS" || type === "FUNC" || type === "PROG" || type === "INTF") && hasMcpTool(ctx, `mcp__${serverName}__GetCallersOf`)) {
      attempts.push({
        toolName: "GetCallersOf",
        args: { object_uri: objectUrl, max_depth: 3 }
      });
    }
  }
  if (attempts.length === 0 && hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    if (type === "DDLS") {
      attempts.push({
        toolName: "SAP",
        args: {
          action: "read",
          target: `CDS_DEPS ${name2}`
        }
      });
      attempts.push({
        toolName: "SAP",
        args: {
          action: "analyze",
          params: { type: "cds_impact", cds_view: name2 }
        }
      });
    } else if (objectUrl) {
      attempts.push({
        toolName: "SAP",
        args: {
          action: "analyze",
          params: { type: "references", object_url: objectUrl }
        }
      });
    } else {
      attempts.push({
        toolName: "SAP",
        args: {
          action: "analyze",
          params: { type: "callers", object_type: type, object_name: name2 }
        }
      });
    }
  }
  if (attempts.length === 0) {
    throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D FindReferences / GetCDSDependencies / GetCallersOf / SAP \u5DE5\u5177`);
  }
  const combinedRefs = [];
  const seen = /* @__PURE__ */ new Set();
  const rawParts = [];
  const toolsUsed = [];
  let lastError = null;
  for (const attempt of attempts) {
    const res = await invokeReadToolResult(ctx, serverName, attempt.toolName, attempt.args);
    if (res.output === null) {
      lastError = res.error || `${attempt.toolName} \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6`;
      continue;
    }
    const err = detectToolOutputError(void 0, res.output);
    if (err) {
      lastError = err;
      continue;
    }
    toolsUsed.push(attempt.toolName);
    rawParts.push(res.output);
    for (const r of parseReferenceList(res.output)) {
      pushRef(seen, combinedRefs, r);
    }
  }
  if (toolsUsed.length === 0 && lastError) {
    throw new Error(lastError);
  }
  return {
    references: combinedRefs,
    rawText: rawParts.join("\n\n"),
    toolUsed: toolsUsed.join(" + ")
  };
}
function detectLanguageForType(objectType) {
  const t = normalizeObjectType(objectType);
  if (t === "DDLS" || t === "BDEF" || t === "SRVD" || t === "DDLX" || t === "DCLS") return "cds";
  if (t === "SRVB" || t === "UI5") return "json";
  return "abap";
}
function parseJsonFlexible(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}
async function searchSapObjects(ctx, query) {
  const serverName = query.serverName.trim();
  const q = query.query.trim();
  if (!q) return [];
  const limit = Math.min(50, Math.max(1, Math.floor(query.limit ?? 30)));
  const objectTypeFilter = query.objectType?.trim().toUpperCase() || void 0;
  let out = null;
  let callError;
  if (hasMcpTool(ctx, `mcp__${serverName}__SearchObject`)) {
    const res = await invokeReadToolResult(ctx, serverName, "SearchObject", {
      query: q,
      maxResults: limit,
      ...objectTypeFilter ? { object_type: objectTypeFilter } : {}
    });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, "SAP", {
      action: "search",
      target: q,
      params: objectTypeFilter ? { type: objectTypeFilter, max: limit } : { maxResults: limit }
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D SearchObject \u6216 SAP \u5DE5\u5177`);
  }
  if (out === null) {
    throw new Error(callError || `${serverName} SearchObject \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6`);
  }
  const err = detectToolOutputError(void 0, out);
  if (err) throw new Error(err);
  const refs = parseReferenceList(out);
  return refs.slice(0, limit).map((ref) => ({
    serverName,
    objectType: ref.objectType,
    objectName: ref.objectName,
    ...ref.description ? { description: ref.description } : {},
    ...ref.packageName ? { packageName: ref.packageName } : {},
    ...ref.objectUrl ? { objectUrl: ref.objectUrl } : {},
    ...ref.parent ? { parent: ref.parent } : {}
  }));
}
async function readSapObjectSource(ctx, query) {
  const serverName = query.serverName.trim();
  const objectType = normalizeObjectType(query.objectType);
  const objectName = query.objectName.trim().toUpperCase();
  const includeRaw = query.includeType?.trim().toLowerCase();
  const includeType = includeRaw && includeRaw !== "main" ? includeRaw : void 0;
  const parent = query.parent?.trim().toUpperCase() || void 0;
  const resolvedUrl = query.objectUrl?.trim() || buildAdtObjectUrl({
    objectType,
    objectName,
    includeType,
    parent
  });
  const baseLanguage = detectLanguageForType(objectType);
  const cappedRows = Math.min(50, Math.max(0, Math.floor(query.previewRows ?? 0)));
  const syntheticRecord = {
    filePath: objectType === "FUNC" && parent ? `${serverName}/FUGR/${parent}/${objectName}.func.abap` : `${serverName}/${objectType}/${objectName}.abap`,
    serverName,
    objectType,
    objectName,
    includeType,
    language: baseLanguage,
    objectUrl: resolvedUrl,
    changeKind: "M",
    active: true,
    additions: 0,
    deletions: 0,
    lastTool: "GetSource",
    updatedAt: ""
  };
  const readRes = await tryReadTargetDetailed(ctx, buildTargetSpecForRecord(ctx, syntheticRecord));
  const sourceText = readRes.source;
  let language = baseLanguage;
  if (sourceText && (sourceText.trim().startsWith("{") || sourceText.trim().startsWith("["))) {
    language = "json";
  }
  let tablePreviewText;
  if (objectType === "TABL" && cappedRows > 0) {
    let previewOut = null;
    if (hasMcpTool(ctx, `mcp__${serverName}__GetTableContents`)) {
      const res = await invokeReadToolResult(ctx, serverName, "GetTableContents", {
        table_name: objectName,
        max_rows: cappedRows
      });
      previewOut = res.output;
    } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      const res = await invokeReadToolResult(ctx, serverName, "SAP", {
        action: "query",
        target: `TABL_CONTENTS ${objectName}`,
        params: { max_rows: cappedRows }
      });
      previewOut = res.output;
    }
    if (previewOut !== null) {
      const previewErr = detectToolOutputError(void 0, previewOut);
      if (!previewErr && previewOut.trim()) {
        tablePreviewText = previewOut;
      }
    }
  }
  if (sourceText === null && !tablePreviewText) {
    throw new Error(readRes.error || `\u65E0\u6CD5\u8BFB\u53D6 ${objectType} ${objectName} \u6E90\u7801`);
  }
  return {
    serverName,
    objectType,
    objectName,
    ...includeType ? { includeType } : {},
    ...parent ? { parent } : {},
    language,
    sourceText: sourceText ?? "",
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString(),
    ...tablePreviewText ? { tablePreviewText } : {}
  };
}
function parseTransportsOutput(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const pushItem = (item) => {
    const tr = item.trkorr.trim().toUpperCase();
    if (!tr || seen.has(tr)) return;
    seen.add(tr);
    out.push({ ...item, trkorr: tr });
  };
  const parsed = parseJsonFlexible(trimmed);
  if (parsed) {
    const list = Array.isArray(parsed) ? parsed : typeof parsed === "object" ? parsed.transports ?? parsed.requests ?? parsed.workbench ?? parsed.customizing ?? parsed.items ?? parsed.results : null;
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (typeof entry === "string") {
          const m = /\b([A-Z]\w{2}K\d{5,})\b/i.exec(entry);
          if (m) pushItem({ trkorr: m[1] });
          continue;
        }
        if (!entry || typeof entry !== "object") continue;
        const rec = entry;
        const trkorr = String(
          rec.trkorr ?? rec.transport ?? rec.number ?? rec.request ?? rec.id ?? ""
        ).trim();
        if (!trkorr) continue;
        pushItem({
          trkorr,
          type: typeof (rec.type ?? rec.trfunction) === "string" ? String(rec.type ?? rec.trfunction) : void 0,
          status: typeof (rec.status ?? rec.trstatus) === "string" ? String(rec.status ?? rec.trstatus) : void 0,
          statusText: typeof rec.statusText === "string" && rec.statusText.trim() ? rec.statusText.trim() : void 0,
          bucket: typeof rec.bucket === "string" && rec.bucket.trim() ? rec.bucket.trim().toLowerCase() : void 0,
          owner: typeof (rec.owner ?? rec.as4user ?? rec.user) === "string" ? String(rec.owner ?? rec.as4user ?? rec.user) : void 0,
          description: typeof (rec.description ?? rec.as4text ?? rec.text) === "string" ? String(rec.description ?? rec.as4text ?? rec.text) : void 0,
          targetSystem: typeof (rec.targetSystem ?? rec.tarsystem ?? rec.target) === "string" ? String(rec.targetSystem ?? rec.tarsystem ?? rec.target) : void 0,
          tasksCount: Array.isArray(rec.tasks) ? rec.tasks.length : typeof rec.tasksCount === "number" ? rec.tasksCount : void 0
        });
      }
      if (out.length > 0) return out;
    }
  }
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = /\b([A-Z][A-Z0-9]{2}K\d{5,})\b(?:\s*[:|-]?\s*(.+))?/i.exec(line);
    if (m) {
      pushItem({
        trkorr: m[1],
        ...m[2]?.trim() ? { description: m[2].trim() } : {}
      });
    }
  }
  return out;
}
function extractUserFromConnectionInfo(text) {
  const parsed = parseJsonFlexible(text);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const rec = parsed;
    const raw = rec.user ?? rec.username ?? rec.user_name ?? rec.sy_uname ?? rec.syUname;
    if (typeof raw === "string" && raw.trim()) return raw.trim().toUpperCase();
  }
  const m = /\b(?:user(?:_?name)?|sy-uname)\s*[:=]\s*([A-Z0-9_$-]{2,})/i.exec(text);
  return m?.[1]?.toUpperCase();
}
async function listSapTransports(ctx, query) {
  const serverName = query.serverName.trim();
  let user = query.user?.trim().toUpperCase() || void 0;
  let lastErr = null;
  if (hasMcpTool(ctx, `mcp__${serverName}__ListTransports`)) {
    const res = await invokeReadToolResult(
      ctx,
      serverName,
      "ListTransports",
      user ? { user } : {}
    );
    if (res.output !== null) {
      const err = detectToolOutputError(void 0, res.output);
      if (!err) {
        return parseTransportsOutput(res.output);
      }
      lastErr = err;
    } else if (res.error) {
      lastErr = res.error;
    }
  }
  if (hasMcpTool(ctx, `mcp__${serverName}__GetUserTransports`)) {
    if (!user && hasMcpTool(ctx, `mcp__${serverName}__GetConnectionInfo`)) {
      const connRes = await invokeReadToolResult(ctx, serverName, "GetConnectionInfo", {});
      if (connRes.output) {
        user = extractUserFromConnectionInfo(connRes.output);
      }
    }
    if (!user) {
      lastErr = "\u672A\u83B7\u53D6\u5230\u5F53\u524D SAP \u7528\u6237\u540D\uFF0C\u8BF7\u5728\u4E0A\u65B9\u7B5B\u9009\u6846\u8F93\u5165\u7528\u6237\u540D\u540E\u91CD\u8BD5";
    } else {
      const res = await invokeReadToolResult(ctx, serverName, "GetUserTransports", {
        user_name: user
      });
      if (res.output !== null) {
        const err = detectToolOutputError(void 0, res.output);
        if (!err) {
          return parseTransportsOutput(res.output);
        }
        lastErr = err;
      } else if (res.error) {
        lastErr = res.error;
      }
    }
  }
  if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, "SAP", {
      action: "system",
      params: user ? { type: "list_transports", user } : { type: "list_transports" }
    });
    if (res.output !== null) {
      const err = detectToolOutputError(void 0, res.output);
      if (!err) {
        return parseTransportsOutput(res.output);
      }
      lastErr = err;
    } else if (res.error) {
      lastErr = res.error;
    }
  }
  if (lastErr) throw new Error(lastErr);
  throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D ListTransports / GetUserTransports / SAP \u5DE5\u5177`);
}
function normalizeTransportObject(raw) {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw;
  const objectName = String(rec.name ?? rec.obj_name ?? rec.object_name ?? "").trim();
  if (!objectName) return null;
  const rawType = String(rec.wbtype ?? rec.type ?? rec.object ?? "OBJ").trim();
  let objectType = normalizeObjectType(rawType);
  if (objectType === "REPS" || objectType === "REPT") objectType = "PROG";
  if (objectType === "FUNC") objectType = "FUNC";
  return {
    ...typeof rec.pgmid === "string" && rec.pgmid.trim() ? { pgmid: rec.pgmid.trim() } : {},
    objectType,
    rawType: typeof rec.type === "string" ? rec.type.trim() : rawType,
    objectName,
    ...typeof (rec.info ?? rec.description) === "string" && String(rec.info ?? rec.description).trim() ? { info: String(rec.info ?? rec.description).trim() } : {}
  };
}
async function getSapTransportDetail(ctx, query) {
  const serverName = query.serverName.trim();
  const trkorr = query.trkorr.trim().toUpperCase();
  if (!trkorr) throw new Error("Missing trkorr");
  let out = null;
  let callError;
  if (hasMcpTool(ctx, `mcp__${serverName}__GetTransport`)) {
    const res = await invokeReadToolResult(ctx, serverName, "GetTransport", { transport: trkorr });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, "SAP", {
      action: "system",
      params: { type: "get_transport", transport: trkorr }
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D GetTransport \u6216 SAP \u5DE5\u5177`);
  }
  if (out === null) throw new Error(callError || `${serverName} \u8BFB\u53D6 TR ${trkorr} \u5931\u8D25`);
  const err = detectToolOutputError(void 0, out);
  if (err) throw new Error(err);
  const parsed = parseJsonFlexible(out);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      trkorr,
      description: out.trim().slice(0, 300),
      objects: [],
      tasks: []
    };
  }
  const rec = parsed;
  const directObjects = [];
  if (Array.isArray(rec.objects)) {
    for (const o of rec.objects) {
      const norm = normalizeTransportObject(o);
      if (norm) directObjects.push(norm);
    }
  }
  const tasks = [];
  if (Array.isArray(rec.tasks)) {
    for (const t of rec.tasks) {
      if (!t || typeof t !== "object") continue;
      const tr = t;
      const tNum = String(tr.number ?? tr.trkorr ?? "").trim().toUpperCase();
      if (!tNum) continue;
      const tObjs = [];
      if (Array.isArray(tr.objects)) {
        for (const o of tr.objects) {
          const norm = normalizeTransportObject(o);
          if (norm) tObjs.push(norm);
        }
      }
      tasks.push({
        trkorr: tNum,
        ...typeof tr.owner === "string" && tr.owner.trim() ? { owner: tr.owner.trim() } : {},
        ...typeof tr.type === "string" && tr.type.trim() ? { type: tr.type.trim() } : {},
        ...typeof tr.status === "string" && tr.status.trim() ? { status: tr.status.trim() } : {},
        ...typeof tr.statusText === "string" && tr.statusText.trim() ? { statusText: tr.statusText.trim() } : {},
        ...typeof tr.description === "string" && tr.description.trim() ? { description: tr.description.trim() } : {},
        objects: tObjs
      });
    }
  }
  return {
    trkorr: String(rec.number ?? rec.trkorr ?? trkorr).trim().toUpperCase(),
    ...typeof rec.owner === "string" && rec.owner.trim() ? { owner: rec.owner.trim() } : {},
    ...typeof rec.description === "string" && rec.description.trim() ? { description: rec.description.trim() } : {},
    ...typeof rec.type === "string" && rec.type.trim() ? { type: rec.type.trim() } : {},
    ...typeof rec.status === "string" && rec.status.trim() ? { status: rec.status.trim() } : {},
    ...typeof rec.statusText === "string" && rec.statusText.trim() ? { statusText: rec.statusText.trim() } : {},
    ...typeof (rec.target ?? rec.targetSystem) === "string" && String(rec.target ?? rec.targetSystem).trim() ? { targetSystem: String(rec.target ?? rec.targetSystem).trim() } : {},
    ...typeof rec.changedAt === "string" && rec.changedAt.trim() ? { changedAt: rec.changedAt.trim() } : {},
    ...typeof rec.client === "string" && rec.client.trim() ? { client: rec.client.trim() } : {},
    objects: directObjects,
    tasks
  };
}
function parseDumpsOutput(text) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const parsed = parseJsonFlexible(trimmed);
  if (parsed) {
    const list = Array.isArray(parsed) ? parsed : typeof parsed === "object" ? parsed.dumps ?? parsed.items ?? parsed.results : null;
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (!entry || typeof entry !== "object") continue;
        const rec = entry;
        const dumpId = String(rec.dumpId ?? rec.dump_id ?? rec.id ?? "").trim();
        if (!dumpId || seen.has(dumpId)) continue;
        seen.add(dumpId);
        const atRaw = typeof rec.at === "string" ? rec.at : void 0;
        const isoMatch = atRaw ? /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})/.exec(atRaw) : null;
        out.push({
          dumpId,
          exceptionType: typeof (rec.exceptionType ?? rec.errorType ?? rec.exception ?? rec.error) === "string" ? String(rec.exceptionType ?? rec.errorType ?? rec.exception ?? rec.error) : void 0,
          program: typeof (rec.program ?? rec.object ?? rec.report) === "string" ? String(rec.program ?? rec.object ?? rec.report) : void 0,
          user: typeof (rec.user ?? rec.uname) === "string" ? String(rec.user ?? rec.uname) : void 0,
          date: typeof rec.date === "string" ? rec.date : isoMatch?.[1],
          time: typeof rec.time === "string" ? rec.time : isoMatch?.[2],
          summary: typeof (rec.summary ?? rec.message ?? rec.title) === "string" ? String(rec.summary ?? rec.message ?? rec.title) : void 0
        });
      }
      if (out.length > 0) return out;
    }
  }
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const m = /^([A-Za-z0-9_.:-]{4,})\s+(?:([A-Z0-9_]+)\s+)?(?:in\s+([A-Z0-9_/$~]+)\s*)?(?:[-–:]\s*(.+))?$/i.exec(line);
    if (m && !/^(no dumps|total|count)/i.test(line)) {
      if (seen.has(m[1])) continue;
      seen.add(m[1]);
      out.push({
        dumpId: m[1],
        ...m[2] ? { exceptionType: m[2] } : {},
        ...m[3] ? { program: m[3] } : {},
        summary: m[4]?.trim() || line
      });
    }
  }
  return out;
}
async function listSapDumps(ctx, query) {
  const serverName = query.serverName.trim();
  const limit = Math.min(50, Math.max(1, Math.floor(query.limit ?? 15)));
  const user = query.user?.trim().toUpperCase() || void 0;
  const program = query.program?.trim().toUpperCase() || void 0;
  let out = null;
  let callError;
  if (hasMcpTool(ctx, `mcp__${serverName}__ListDumps`)) {
    const res = await invokeReadToolResult(ctx, serverName, "ListDumps", {
      max_results: limit,
      ...user ? { user } : {},
      ...program ? { program } : {}
    });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, "SAP", {
      action: "analyze",
      params: {
        type: "list_dumps",
        max_results: limit,
        ...user ? { user } : {},
        ...program ? { program } : {}
      }
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D ListDumps \u6216 SAP \u5DE5\u5177`);
  }
  if (out === null) throw new Error(callError || `${serverName} ListDumps \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6`);
  const err = detectToolOutputError(void 0, out);
  if (err) throw new Error(err);
  return parseDumpsOutput(out).slice(0, limit);
}
async function getSapDumpDetail(ctx, query) {
  const serverName = query.serverName.trim();
  const dumpId = query.dumpId.trim();
  if (!dumpId) throw new Error("Missing dumpId");
  let out = null;
  let callError;
  if (hasMcpTool(ctx, `mcp__${serverName}__GetDump`)) {
    const res = await invokeReadToolResult(ctx, serverName, "GetDump", { dump_id: dumpId });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, "SAP", {
      action: "analyze",
      params: { type: "get_dump", dump_id: dumpId }
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D GetDump \u6216 SAP \u5DE5\u5177`);
  }
  if (out === null) throw new Error(callError || `${serverName} GetDump \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6`);
  const err = detectToolOutputError(void 0, out);
  if (err) throw new Error(err);
  const firstLine = out.split(/\r?\n/).find((l) => l.trim().length > 0)?.trim();
  return {
    dumpId,
    ...firstLine ? { summary: firstLine.slice(0, 180) } : {},
    rawText: out
  };
}
async function listSapInactiveObjects(ctx, query) {
  const serverName = query.serverName.trim();
  const res = await fetchInactiveObjects(ctx, serverName);
  if (!res.supported && res.error) {
    throw new Error(res.error);
  }
  const items = [];
  for (const key of res.parsed.keys) {
    const colon = key.indexOf(":");
    const objectType = colon > 0 ? key.slice(0, colon) : "OBJ";
    const objectName = colon > 0 ? key.slice(colon + 1) : key;
    const objectUrl = buildAdtObjectUrl({ objectType, objectName });
    items.push({
      serverName,
      objectType,
      objectName,
      ...objectUrl ? { objectUrl } : {}
    });
  }
  for (const name2 of res.parsed.untypedNames) {
    items.push({
      serverName,
      objectType: "OBJ",
      objectName: name2
    });
  }
  return items.sort((a, b) => a.objectName.localeCompare(b.objectName));
}
async function getSapPackageInventory(ctx, query) {
  const serverName = query.serverName.trim();
  const packageName = query.packageName.trim().toUpperCase();
  if (!packageName) throw new Error("Missing packageName");
  let out = null;
  let callError;
  if (hasMcpTool(ctx, `mcp__${serverName}__GetPackage`)) {
    const res = await invokeReadToolResult(ctx, serverName, "GetPackage", { package_name: packageName });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const res = await invokeReadToolResult(ctx, serverName, "SAP", {
      action: "read",
      target: `DEVC ${packageName}`,
      params: { inventory: true }
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D GetPackage \u6216 SAP \u5DE5\u5177`);
  }
  if (out === null) throw new Error(callError || `${serverName} \u8BFB\u53D6\u5F00\u53D1\u5305 ${packageName} \u5931\u8D25`);
  const err = detectToolOutputError(void 0, out);
  if (err) throw new Error(err);
  const subpackages = [];
  const subSeen = /* @__PURE__ */ new Set();
  const objects = [];
  const objSeen = /* @__PURE__ */ new Set();
  let description;
  const parsed = parseJsonFlexible(out);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    const rec = parsed;
    if (typeof rec.description === "string" && rec.description.trim()) {
      description = rec.description.trim();
    }
    const rawSubs = Array.isArray(rec.subpackages) ? rec.subpackages : Array.isArray(rec.subPackages) ? rec.subPackages : [];
    for (const sub of rawSubs) {
      if (typeof sub === "string" && sub.trim()) {
        const name2 = sub.trim().toUpperCase();
        if (!subSeen.has(name2) && name2 !== packageName) {
          subSeen.add(name2);
          subpackages.push({ name: name2 });
        }
      } else if (sub && typeof sub === "object") {
        const sr = sub;
        const name2 = String(sr.name ?? sr.devclass ?? sr.package ?? "").trim().toUpperCase();
        if (name2 && !subSeen.has(name2) && name2 !== packageName) {
          subSeen.add(name2);
          const desc = typeof (sr.description ?? sr.ctext) === "string" ? String(sr.description ?? sr.ctext).trim() : void 0;
          subpackages.push({ name: name2, ...desc ? { description: desc } : {} });
        }
      }
    }
    const rawObjs = Array.isArray(rec.objects) ? rec.objects : Array.isArray(rec.items) ? rec.items : Array.isArray(rec.results) ? rec.results : [];
    for (const entry of rawObjs) {
      if (!entry || typeof entry !== "object") continue;
      const er = entry;
      const rawType = String(er.type ?? er.object_type ?? er.objectType ?? er.object ?? "OBJ").trim();
      const objectType = normalizeObjectType(rawType);
      const objectName = String(er.name ?? er.obj_name ?? er.object_name ?? er.objectName ?? "").trim().toUpperCase();
      if (!objectName) continue;
      if (objectType === "DEVC") {
        if (objectName !== packageName && !subSeen.has(objectName)) {
          subSeen.add(objectName);
          const desc = typeof er.description === "string" ? er.description.trim() : void 0;
          subpackages.push({ name: objectName, ...desc ? { description: desc } : {} });
        }
        continue;
      }
      const key = `${objectType}:${objectName}`;
      if (objSeen.has(key)) continue;
      objSeen.add(key);
      const author = typeof er.author === "string" && er.author.trim() ? er.author.trim() : void 0;
      const rawDesc = typeof er.description === "string" && er.description.trim() ? er.description.trim() : author ? `\u4F5C\u8005: ${author}` : void 0;
      const objectUrl = buildAdtObjectUrl({ objectType, objectName });
      objects.push({
        serverName,
        objectType,
        objectName,
        packageName,
        ...rawDesc ? { description: rawDesc } : {},
        ...objectUrl ? { objectUrl } : {}
      });
    }
  } else {
    for (const ref of parseReferenceList(out)) {
      if (ref.objectType === "DEVC") {
        if (ref.objectName !== packageName && !subSeen.has(ref.objectName)) {
          subSeen.add(ref.objectName);
          subpackages.push({ name: ref.objectName, ...ref.description ? { description: ref.description } : {} });
        }
        continue;
      }
      const key = `${ref.objectType}:${ref.objectName}`;
      if (objSeen.has(key)) continue;
      objSeen.add(key);
      objects.push({
        serverName,
        ...ref,
        packageName: ref.packageName || packageName
      });
    }
  }
  objects.sort((a, b) => a.objectType.localeCompare(b.objectType) || a.objectName.localeCompare(b.objectName));
  subpackages.sort((a, b) => a.name.localeCompare(b.name));
  return {
    serverName,
    packageName,
    ...description ? { description } : {},
    subpackages,
    objects,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function getSapFunctionGroupMembers(ctx, query) {
  const serverName = query.serverName.trim();
  const functionGroup = query.functionGroup.trim().toUpperCase();
  if (!functionGroup || !/^[A-Z0-9_/$~-]+$/.test(functionGroup)) {
    throw new Error("Invalid functionGroup");
  }
  const functions = [];
  const fnSeen = /* @__PURE__ */ new Set();
  const includes = [];
  const incSeen = /* @__PURE__ */ new Set();
  const pushFn = (nameRaw, descRaw) => {
    const name2 = typeof nameRaw === "string" ? nameRaw.trim().toUpperCase() : "";
    if (!name2 || fnSeen.has(name2)) return;
    fnSeen.add(name2);
    const description = typeof descRaw === "string" && descRaw.trim() ? descRaw.trim() : void 0;
    functions.push({ name: name2, ...description ? { description } : {} });
  };
  if (hasMcpTool(ctx, `mcp__${serverName}__GetFunctionGroup`)) {
    const res = await invokeReadToolResult(ctx, serverName, "GetFunctionGroup", {
      function_group: functionGroup
    });
    if (res.output) {
      const parsed = parseJsonFlexible(res.output);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const rec = parsed;
        const rawFms = Array.isArray(rec.functions) ? rec.functions : Array.isArray(rec.function_modules) ? rec.function_modules : [];
        for (const fm of rawFms) {
          if (typeof fm === "string") pushFn(fm);
          else if (fm && typeof fm === "object") {
            const fr = fm;
            pushFn(fr.name ?? fr.funcname, fr.description ?? fr.stext);
          }
        }
      }
    }
  } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
    const pname = `SAPL${functionGroup}`;
    const sqlRes = await invokeReadToolResult(ctx, serverName, "SAP", {
      action: "query",
      target: "SQL",
      params: {
        sql_query: `SELECT b~funcname, t~stext FROM tfdir AS b LEFT JOIN tftit AS t ON t~funcname = b~funcname AND t~spras = @sy-langu WHERE b~pname = '${pname}' ORDER BY b~funcname`,
        max_rows: 100
      }
    });
    if (sqlRes.output) {
      const parsed = parseJsonFlexible(sqlRes.output);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const rows = parsed.Rows ?? parsed.rows;
        if (Array.isArray(rows)) {
          for (const r of rows) {
            if (!r || typeof r !== "object") continue;
            const rr = r;
            pushFn(rr.FUNCNAME ?? rr.funcname, rr.STEXT ?? rr.stext);
          }
        }
      }
    }
    const progRes = await invokeReadToolResult(ctx, serverName, "SAP", {
      action: "read",
      target: `PROG ${pname}`,
      params: { include_context: false }
    });
    if (progRes.output) {
      for (const rawLine of progRes.output.split(/\r?\n/)) {
        if (/^\s*(?:\*|")/.test(rawLine)) continue;
        const m = /^\s*INCLUDE\s+([A-Z0-9_/$~-]+)\s*(?:\.|,)/i.exec(rawLine);
        if (m?.[1]) {
          const inc = m[1].toUpperCase();
          if (!incSeen.has(inc)) {
            incSeen.add(inc);
            includes.push(inc);
          }
        }
      }
    }
  } else {
    throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D GetFunctionGroup \u6216 SAP \u5DE5\u5177`);
  }
  functions.sort((a, b) => a.name.localeCompare(b.name));
  return {
    serverName,
    functionGroup,
    functions,
    includes,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// src/host/sap-quality-runner.ts
import { randomUUID as randomUUID4 } from "node:crypto";
var SYNTAX_SUPPORTED_TYPES = /* @__PURE__ */ new Set([
  "PROG",
  "CLAS",
  "INTF",
  "FUNC",
  "FUGR",
  "INCL",
  "DDLS",
  "BDEF",
  "SRVD",
  "SRVB",
  "ENHO"
]);
var ATC_SKIPPED_TYPES = /* @__PURE__ */ new Set(["TEXT", "MSAG", "UI5", "DEVC"]);
var UNIT_TEST_SUPPORTED_TYPES = /* @__PURE__ */ new Set(["CLAS", "PROG", "FUGR", "FUNC"]);
var KIND_PURPOSE = {
  syntax: "\u624B\u52A8\u8D28\u68C0 \xB7 \u8BED\u6CD5\u68C0\u67E5",
  atc: "\u624B\u52A8\u8D28\u68C0 \xB7 ATC \u9759\u6001\u68C0\u67E5",
  unitTest: "\u624B\u52A8\u8D28\u68C0 \xB7 ABAP Unit \u5355\u6D4B"
};
var EXPERT_TOOL = {
  syntax: "SyntaxCheck",
  atc: "RunATCCheck",
  unitTest: "RunUnitTests"
};
function isKindApplicable(record, kind) {
  const type = normalizeObjectType(record.objectType);
  if (kind === "syntax") return SYNTAX_SUPPORTED_TYPES.has(type);
  if (kind === "atc") return !ATC_SKIPPED_TYPES.has(type);
  return UNIT_TEST_SUPPORTED_TYPES.has(type);
}
async function runSessionQualityChecks(ctx, git, store, sessionId, options = {}) {
  const session = await store.getSession(sessionId);
  if (!session) return null;
  const requestedKinds = options.kinds && options.kinds.length > 0 ? [...new Set(options.kinds)] : ["syntax", "atc", "unitTest"];
  const candidates = session.files.filter((f) => {
    if (f.changeKind === "D") return false;
    if (options.filePath && f.filePath !== options.filePath) return false;
    return true;
  });
  const endCommits = await store.getSessionFileEndCommits(sessionId);
  const tasks = [];
  const seenObjChecks = /* @__PURE__ */ new Set();
  let skippedCount = 0;
  for (const record of candidates) {
    const normType = normalizeObjectType(record.objectType);
    for (const kind of requestedKinds) {
      if (!isKindApplicable(record, kind)) {
        skippedCount++;
        continue;
      }
      if (!options.filePath && normType === "CLAS" && (kind === "atc" || kind === "unitTest")) {
        const key = `${record.serverName}:CLAS:${record.objectName}:${kind}`;
        if (seenObjChecks.has(key)) continue;
        seenObjChecks.add(key);
      }
      tasks.push({ record, kind });
    }
  }
  let checkedCount = 0;
  let passedCount = 0;
  let warnCount = 0;
  let failCount = 0;
  const errors = [];
  await mapWithConcurrency(tasks, 3, async ({ record, kind }) => {
    const type = normalizeObjectType(record.objectType);
    const parent = extractParentForRecord(record);
    let objectUrl = buildAdtObjectUrl({
      objectType: type,
      objectName: record.objectName,
      includeType: kind === "syntax" ? record.includeType : void 0,
      parent,
      objectUrl: kind === "syntax" ? record.objectUrl : stripSourceSubpath(record.objectUrl)
    });
    if (kind === "syntax" && type === "CLAS" && !record.includeType && objectUrl && !objectUrl.includes("/source/")) {
      objectUrl = `${objectUrl}/source/main`;
    }
    if (kind === "syntax" && type === "PROG" && objectUrl && !objectUrl.includes("/source/")) {
      objectUrl = `${objectUrl}/source/main`;
    }
    const expertName = EXPERT_TOOL[kind];
    const hasExpert = hasMcpTool(ctx, `mcp__${record.serverName}__${expertName}`);
    const hasHyper = hasMcpTool(ctx, `mcp__${record.serverName}__SAP`);
    if (!hasExpert && !hasHyper) {
      skippedCount++;
      errors.push({
        filePath: record.filePath,
        kind,
        message: `${record.serverName} \u672A\u66B4\u9732 ${expertName} \u6216 SAP \u5DE5\u5177`
      });
      return;
    }
    let rawToolName = expertName;
    let callArgs = {};
    if (kind === "syntax") {
      let content = await tryReadTarget(ctx, buildTargetSpecForRecord(ctx, record));
      if (content === null) {
        const endCommit = endCommits.get(record.filePath);
        if (endCommit) {
          content = await git.showAtCommit(endCommit, record.filePath);
        }
      }
      if (content === null) {
        skippedCount++;
        errors.push({
          filePath: record.filePath,
          kind,
          message: `\u65E0\u6CD5\u8BFB\u53D6 ${type} ${record.objectName} \u6E90\u7801\u7528\u4E8E\u8BED\u6CD5\u68C0\u67E5`
        });
        return;
      }
      if (hasExpert) {
        if (!objectUrl) {
          skippedCount++;
          errors.push({ filePath: record.filePath, kind, message: "\u7F3A\u5C11\u6709\u6548\u7684 ADT object_url" });
          return;
        }
        callArgs = { object_url: objectUrl, content };
      } else {
        rawToolName = "SAP";
        callArgs = {
          action: "analyze",
          params: {
            type: "syntax_check",
            ...objectUrl ? { object_url: objectUrl } : { object_type: type, object_name: record.objectName },
            content,
            ...record.includeType ? { include: record.includeType } : {}
          }
        };
      }
    } else if (kind === "atc") {
      if (hasExpert) {
        if (!objectUrl) {
          skippedCount++;
          errors.push({ filePath: record.filePath, kind, message: "\u7F3A\u5C11\u6709\u6548\u7684 ADT object_url" });
          return;
        }
        callArgs = { object_url: objectUrl, max_results: 100 };
      } else {
        rawToolName = "SAP";
        callArgs = {
          action: "test",
          params: {
            type: "atc",
            ...objectUrl ? { object_url: objectUrl } : { object_type: type, object_name: record.objectName },
            max_results: 100
          }
        };
      }
    } else {
      if (hasExpert) {
        if (!objectUrl) {
          skippedCount++;
          errors.push({ filePath: record.filePath, kind, message: "\u7F3A\u5C11\u6709\u6548\u7684 ADT object_url" });
          return;
        }
        callArgs = { object_url: objectUrl, include_dangerous: false, include_long: false };
      } else {
        rawToolName = "SAP";
        callArgs = {
          action: "test",
          target: `${type} ${record.objectName}`,
          params: {
            ...objectUrl ? { object_url: objectUrl } : {},
            include_dangerous: false,
            include_long: false
          }
        };
      }
    }
    const mcpEventId = `mcp-${Date.now()}-${randomUUID4().slice(0, 6)}`;
    const startedMs = Date.now();
    const mcpEvent = {
      id: mcpEventId,
      callId: mcpEventId,
      serverName: record.serverName,
      rawToolName,
      publicName: `mcp__${record.serverName}__${rawToolName}`,
      isAbapServer: true,
      category: "test",
      readOnly: true,
      purpose: `${KIND_PURPOSE[kind]}: ${type} ${record.objectName}`,
      targetLabel: `${type} ${record.objectName}`,
      objectType: type,
      objectName: record.objectName,
      argsSummary: JSON.stringify(
        kind === "syntax" ? { ...callArgs, content: "<source omitted>" } : callArgs
      ).slice(0, 300),
      status: "running",
      startedAt: (/* @__PURE__ */ new Date()).toISOString(),
      trackingSessionId: sessionId,
      linkedFilePath: record.filePath
    };
    await store.recordMcpCallStart(mcpEvent);
    const res = await invokeReadToolResult(ctx, record.serverName, rawToolName, callArgs);
    const out = res.output;
    const toolErr = out === null ? res.error || `${rawToolName} \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6` : detectToolOutputError(void 0, out);
    await store.recordMcpCallEnd(mcpEventId, {
      status: toolErr ? "error" : "success",
      endedAt: (/* @__PURE__ */ new Date()).toISOString(),
      durationMs: Math.max(0, Date.now() - startedMs),
      resultSummary: summarizeToolResult(out, toolErr),
      errorMessage: toolErr ?? void 0,
      linkedFilePath: record.filePath
    });
    const badge = parseQualityCheckOutput(kind, out, toolErr, mcpEventId);
    await store.recordQualityCheckForSession(
      sessionId,
      record.serverName,
      {
        filePath: record.filePath,
        objectType: type,
        objectName: record.objectName,
        includeType: record.includeType
      },
      kind,
      badge
    );
    checkedCount++;
    if (badge.status === "pass") passedCount++;
    else if (badge.status === "warn") warnCount++;
    else failCount++;
    if (toolErr) {
      errors.push({ filePath: record.filePath, kind, message: toolErr });
    }
  });
  const updatedSession = await store.getSession(sessionId) ?? session;
  return {
    summary: {
      sessionId,
      checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
      kinds: requestedKinds,
      checkedCount,
      passedCount,
      warnCount,
      failCount,
      skippedCount,
      errors
    },
    session: updatedSession
  };
}

// src/host/sap-system-info.ts
function parseFlexibleJson(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function pickString(rec, keys) {
  if (!rec) return void 0;
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return void 0;
}
function extractRegexField(text, pattern) {
  const m = pattern.exec(text);
  return m?.[1]?.trim() || void 0;
}
function mergeSnapshotFromText(target, text) {
  const json = parseFlexibleJson(text);
  if (json) {
    target.sid ??= pickString(json, ["sid", "system_id", "sysid", "systemId", "SID"])?.toUpperCase();
    target.client ??= pickString(json, ["client", "mandt", "sap_client", "Client"]);
    target.user ??= pickString(json, ["user", "username", "user_name", "sy_uname", "syUname"])?.toUpperCase();
    target.host ??= pickString(json, ["host", "ashost", "hostname", "server", "url"]);
    target.release ??= pickString(json, ["release", "sap_release", "version", "netweaver"]);
  }
  target.sid ??= extractRegexField(text, /\b(?:sid|sysid|system[\s_-]?id)\s*[:=]\s*([A-Z0-9]{3})\b/i)?.toUpperCase();
  target.client ??= extractRegexField(text, /\b(?:client|mandt)\s*[:=]\s*(\d{3})\b/i);
  target.user ??= extractRegexField(text, /\b(?:user(?:_?name)?|sy-uname)\s*[:=]\s*([A-Z0-9_$-]{2,})\b/i)?.toUpperCase();
  target.host ??= extractRegexField(text, /\b(?:host(?:name)?|ashost|server)\s*[:=]\s*([^\s,;]+)/i);
  target.release ??= extractRegexField(text, /\b(?:release|sap[\s_-]?release)\s*[:=]\s*([A-Z0-9._-]{2,})/i);
}
async function probeSapServerInfo(ctx, serverName) {
  const srv = serverName.trim();
  const hasSysInfo = hasMcpTool(ctx, `mcp__${srv}__GetSystemInfo`);
  const hasConnInfo = hasMcpTool(ctx, `mcp__${srv}__GetConnectionInfo`);
  const hasHyper = hasMcpTool(ctx, `mcp__${srv}__SAP`);
  if (!hasSysInfo && !hasConnInfo && !hasHyper) {
    throw new Error(`\u7CFB\u7EDF ${srv} \u672A\u6302\u8F7D GetSystemInfo / GetConnectionInfo / SAP \u5DE5\u5177`);
  }
  const acc = {};
  let succeeded = 0;
  let lastError = null;
  if (hasSysInfo) {
    const res = await invokeReadToolResult(ctx, srv, "GetSystemInfo", {});
    const err = res.output === null ? res.error || "GetSystemInfo \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6" : detectToolOutputError(void 0, res.output);
    if (!err && res.output) {
      mergeSnapshotFromText(acc, res.output);
      succeeded++;
    } else {
      lastError = err;
    }
  }
  if (hasConnInfo) {
    const res = await invokeReadToolResult(ctx, srv, "GetConnectionInfo", {});
    const err = res.output === null ? res.error || "GetConnectionInfo \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6" : detectToolOutputError(void 0, res.output);
    if (!err && res.output) {
      mergeSnapshotFromText(acc, res.output);
      succeeded++;
    } else {
      lastError = err;
    }
  }
  if (succeeded === 0 && hasHyper) {
    const res = await invokeReadToolResult(ctx, srv, "SAP", {
      action: "system",
      params: { type: "system_info" }
    });
    const err = res.output === null ? res.error || "SAP system_info \u8C03\u7528\u5931\u8D25\u6216\u8D85\u65F6" : detectToolOutputError(void 0, res.output);
    if (!err && res.output) {
      mergeSnapshotFromText(acc, res.output);
      succeeded++;
    } else {
      lastError = err;
    }
  }
  if (succeeded === 0 && lastError) {
    throw new Error(lastError);
  }
  return {
    ...acc.sid ? { sid: acc.sid } : {},
    ...acc.client ? { client: acc.client } : {},
    ...acc.user ? { user: acc.user } : {},
    ...acc.host ? { host: acc.host } : {},
    ...acc.release ? { release: acc.release } : {},
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function probeAllServers(ctx, store, targetServerName) {
  const targets = targetServerName?.trim() ? [targetServerName.trim()] : store.getDetectedServers();
  if (targets.length > 0) {
    await mapWithConcurrency(targets, 3, async (srv) => {
      try {
        const snapshot = await probeSapServerInfo(ctx, srv);
        store.setServerInfo(srv, snapshot);
      } catch {
      }
    });
  }
  return store.getServerInfos();
}

// src/host/shadow-git.ts
import { execFile } from "node:child_process";
import { existsSync as existsSync2 } from "node:fs";
import fs2 from "node:fs/promises";
import path3 from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
var ShadowGitRepo = class {
  repoDir;
  lock = Promise.resolve();
  gcBarrier = Promise.resolve();
  initialized = false;
  constructor(repoDir) {
    this.repoDir = path3.resolve(repoDir);
  }
  withLock(fn) {
    const prev = this.lock;
    let release;
    this.lock = new Promise((r) => {
      release = r;
    });
    return prev.then(fn).finally(() => release());
  }
  async waitForGc() {
    await this.gcBarrier;
  }
  resolveSafePath(relPath) {
    const normalized = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
    const absPath = path3.resolve(this.repoDir, normalized);
    const rel = path3.relative(this.repoDir, absPath);
    if (!rel || rel.startsWith("..") || path3.isAbsolute(rel)) {
      throw new Error(`Invalid shadow repo path: ${relPath}`);
    }
    return { absPath, gitPath: rel.replace(/\\/g, "/") };
  }
  async git(args, allowNonZero = false) {
    try {
      const { stdout, stderr } = await execFileAsync("git", ["-c", "core.quotepath=false", ...args], {
        cwd: this.repoDir,
        maxBuffer: 32 * 1024 * 1024,
        windowsHide: true
      });
      return { stdout: String(stdout ?? ""), stderr: String(stderr ?? ""), code: 0 };
    } catch (err) {
      const e = err;
      if (allowNonZero) {
        return {
          stdout: String(e.stdout ?? ""),
          stderr: String(e.stderr ?? ""),
          code: typeof e.code === "number" ? e.code : 1
        };
      }
      throw new Error(`git ${args.join(" ")} failed: ${e.stderr || e.message || String(err)}`);
    }
  }
  async ensureRepo() {
    return this.withLock(async () => {
      return this.ensureRepoUnlocked();
    });
  }
  async ensureRepoUnlocked() {
    if (this.initialized && existsSync2(path3.join(this.repoDir, ".git"))) {
      const head2 = await this.git(["rev-parse", "HEAD"], true);
      if (head2.code === 0 && head2.stdout.trim()) {
        return head2.stdout.trim();
      }
    }
    await fs2.mkdir(this.repoDir, { recursive: true });
    if (!existsSync2(path3.join(this.repoDir, ".git"))) {
      await this.git(["init", "-b", "main"]);
    }
    await this.git(["config", "user.name", "DSH ABAP Tracker"]);
    await this.git(["config", "user.email", "abap-tracker@dsh.local"]);
    await this.git(["config", "core.autocrlf", "false"]);
    const head = await this.git(["rev-parse", "HEAD"], true);
    if (head.code !== 0 || !head.stdout.trim()) {
      await this.git(["commit", "--allow-empty", "-m", "[init] initialize ABAP shadow repository"]);
    }
    this.initialized = true;
    const verified = await this.git(["rev-parse", "HEAD"]);
    return verified.stdout.trim();
  }
  async getHead() {
    return this.withLock(async () => this.ensureRepoUnlocked());
  }
  async readWorkingFile(relPath) {
    const { absPath } = this.resolveSafePath(relPath);
    try {
      const raw = await fs2.readFile(absPath, "utf8");
      return normalizeNewlines(raw);
    } catch {
      return null;
    }
  }
  async commitFile(relPath, content, message) {
    return this.withLock(async () => {
      const headBefore = await this.ensureRepoUnlocked();
      const { absPath, gitPath } = this.resolveSafePath(relPath);
      const normalized = normalizeNewlines(content);
      await fs2.mkdir(path3.dirname(absPath), { recursive: true });
      await fs2.writeFile(absPath, normalized, "utf8");
      await this.git(["add", "-f", "--", gitPath]);
      const diffCheck = await this.git(["diff", "--cached", "--quiet"], true);
      if (diffCheck.code === 0) {
        return { commitHash: headBefore, changed: false };
      }
      await this.git(["commit", "--no-verify", "-m", message]);
      const headAfter = await this.git(["rev-parse", "HEAD"]);
      return { commitHash: headAfter.stdout.trim(), changed: true };
    });
  }
  async deleteFile(relPath, message) {
    return this.withLock(async () => {
      const headBefore = await this.ensureRepoUnlocked();
      const { absPath, gitPath } = this.resolveSafePath(relPath);
      if (!existsSync2(absPath)) {
        return { commitHash: headBefore, changed: false };
      }
      await fs2.rm(absPath, { force: true });
      await this.git(["add", "-A", "--", gitPath]);
      const diffCheck = await this.git(["diff", "--cached", "--quiet"], true);
      if (diffCheck.code === 0) {
        return { commitHash: headBefore, changed: false };
      }
      await this.git(["commit", "--no-verify", "-m", message]);
      const headAfter = await this.git(["rev-parse", "HEAD"]);
      return { commitHash: headAfter.stdout.trim(), changed: true };
    });
  }
  async getRangeNumStat(baseCommit, headCommit) {
    if (!baseCommit || !headCommit || baseCommit === headCommit) return [];
    await this.waitForGc();
    const [statusRes, numstatRes] = await Promise.all([
      this.git(["diff", "--name-status", "--no-renames", baseCommit, headCommit], true),
      this.git(["diff", "--numstat", "--no-renames", baseCommit, headCommit], true)
    ]);
    const statusMap = /* @__PURE__ */ new Map();
    for (const line of statusRes.stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = line.split("	");
      if (parts.length < 2) continue;
      const code = parts[0].trim().charAt(0).toUpperCase();
      const filePath = parts[1].trim();
      const kind = code === "A" ? "A" : code === "D" ? "D" : "M";
      statusMap.set(filePath, kind);
    }
    const entries = [];
    for (const line of numstatRes.stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = line.split("	");
      if (parts.length < 3) continue;
      const add = parts[0] === "-" ? 0 : Number.parseInt(parts[0], 10) || 0;
      const del = parts[1] === "-" ? 0 : Number.parseInt(parts[1], 10) || 0;
      const filePath = parts.slice(2).join("	").trim();
      entries.push({
        filePath,
        changeKind: statusMap.get(filePath) ?? "M",
        additions: add,
        deletions: del
      });
    }
    return entries;
  }
  async showAtCommit(commitHash, relPath) {
    await this.waitForGc();
    const { gitPath } = this.resolveSafePath(relPath);
    const res = await this.git(["show", `${commitHash}:${gitPath}`], true);
    if (res.code !== 0) return null;
    return normalizeNewlines(res.stdout);
  }
  countPatchStats(unifiedPatch) {
    if (!unifiedPatch) return { additions: 0, deletions: 0 };
    let additions = 0;
    let deletions = 0;
    let inHunk = false;
    for (const line of unifiedPatch.split(/\r?\n/)) {
      if (line.startsWith("@@ ")) {
        inHunk = true;
        continue;
      }
      if (!inHunk) continue;
      if (line.startsWith("diff --git ")) {
        inHunk = false;
        continue;
      }
      if (line.startsWith("+")) additions++;
      else if (line.startsWith("-")) deletions++;
    }
    return { additions, deletions };
  }
  async getFileDiff(baseCommit, headCommit, relPath) {
    await this.waitForGc();
    const { gitPath } = this.resolveSafePath(relPath);
    const [beforeRaw, afterRaw, diffRes] = await Promise.all([
      this.showAtCommit(baseCommit, gitPath),
      this.showAtCommit(headCommit, gitPath),
      this.git(["diff", "-U3", "--no-renames", baseCommit, headCommit, "--", gitPath], true)
    ]);
    const changeKind = beforeRaw === null ? afterRaw === null ? "D" : "A" : afterRaw === null ? "D" : "M";
    const { additions, deletions } = this.countPatchStats(diffRes.stdout);
    return {
      filePath: gitPath,
      baseCommit,
      headCommit,
      changeKind,
      beforeText: beforeRaw ?? "",
      afterText: afterRaw ?? "",
      additions,
      deletions,
      unifiedPatch: diffRes.stdout
    };
  }
  async getFileHistory(relPath, limit = 50) {
    await this.waitForGc();
    if (!existsSync2(path3.join(this.repoDir, ".git"))) return [];
    const { gitPath } = this.resolveSafePath(relPath);
    const maxCount = Math.max(1, Math.min(200, Math.floor(limit) || 50));
    const res = await this.git(
      ["log", "-n", String(maxCount), "--format=%H%x1f%aI%x1f%s", "--", gitPath],
      true
    );
    if (res.code !== 0 || !res.stdout.trim()) return [];
    const items = [];
    for (const line of res.stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const [commitHash, date, ...msgParts] = line.split("");
      if (!commitHash || !/^[0-9a-f]{7,40}$/i.test(commitHash.trim())) continue;
      const hash = commitHash.trim();
      const message = msgParts.join("").trim();
      let sourceKind = "other";
      let toolName;
      if (message.startsWith("[baseline]")) {
        sourceKind = "baseline";
      } else if (message.startsWith("[external]")) {
        sourceKind = "external";
      } else {
        const aiMatch = /^\[ai\]\[([^\]]+)\]/i.exec(message);
        if (aiMatch) {
          sourceKind = "ai";
          toolName = aiMatch[1];
        } else if (message.startsWith("[ai]")) {
          sourceKind = "ai";
        }
      }
      items.push({
        commitHash: hash,
        shortHash: hash.slice(0, 7),
        date: (date ?? "").trim(),
        message,
        sourceKind,
        ...toolName ? { toolName } : {}
      });
    }
    return items;
  }
  async computeDirBytes(dir) {
    if (!existsSync2(dir)) return 0;
    let total = 0;
    const entries = await fs2.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path3.join(dir, entry.name);
      if (entry.isDirectory()) {
        total += await this.computeDirBytes(full);
      } else if (entry.isFile()) {
        const st = await fs2.stat(full).catch(() => null);
        if (st) total += st.size;
      }
    }
    return total;
  }
  async getRepoStats() {
    return this.withLock(async () => {
      await this.ensureRepoUnlocked();
      const [repoBytes, countRes, lsRes] = await Promise.all([
        this.computeDirBytes(this.repoDir),
        this.git(["rev-list", "--count", "HEAD"], true),
        this.git(["ls-files"], true)
      ]);
      const commitsCount = Number.parseInt(countRes.stdout.trim(), 10) || 0;
      const objectsCount = lsRes.stdout.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
      return { repoBytes, commitsCount, objectsCount };
    });
  }
  async runGc() {
    return this.withLock(async () => {
      await this.ensureRepoUnlocked();
      const beforeBytes = await this.computeDirBytes(this.repoDir);
      let releaseGc;
      const barrier = new Promise((r) => {
        releaseGc = r;
      });
      this.gcBarrier = barrier;
      try {
        await this.git(["gc", "--prune=now"], true);
      } finally {
        releaseGc();
      }
      const afterBytes = await this.computeDirBytes(this.repoDir);
      return { beforeBytes, afterBytes };
    });
  }
};

// src/host/index.ts
var name = "abap-diff";
var inject = ["webServer", "tools"];
function valueOf(field) {
  if (field && typeof field === "object" && "get" in field && typeof field.get === "function") {
    return field.get();
  }
  return field;
}
var Config = z.object({
  dataDir: z.string().loose().description("\u672C\u5730\u5F71\u5B50 Git \u4ED3\u5E93\u4E0E\u4F1A\u8BDD\u6570\u636E\u7684\u5B58\u50A8\u76EE\u5F55\uFF08\u7559\u7A7A\u9ED8\u8BA4 ~/.dsh/abap-diff\uFF09"),
  autoStart: z.boolean().loose().volatile().description("\u68C0\u6D4B\u5230 ABAP MCP \u5199\u64CD\u4F5C\u65F6\u81EA\u52A8\u5F00\u542F\u8FFD\u8E2A\u4F1A\u8BDD"),
  maxSessions: z.number().loose().volatile().description("\u5386\u53F2\u8FFD\u8E2A\u4F1A\u8BDD\u6700\u5927\u4FDD\u7559\u6570\u91CF\uFF080 \u8868\u793A\u4E0D\u9650\u5236\uFF0C\u9ED8\u8BA4 50\uFF09"),
  monitorMcp: z.boolean().loose().volatile().description("\u5B9E\u65F6\u76D1\u63A7 AI \u7684 MCP \u5DE5\u5177\u8C03\u7528\u884C\u4E3A\u4E0E\u8C03\u7528\u76EE\u7684\uFF08\u9ED8\u8BA4\u5F00\u542F\uFF09"),
  maxMcpEvents: z.number().loose().volatile().description("MCP \u884C\u4E3A\u76D1\u63A7\u65E5\u5FD7\u6700\u5927\u4FDD\u7559\u6761\u6570\uFF0810~2000\uFF0C\u9ED8\u8BA4 300\uFF09")
}).loose();
function resolveDshHomeDir() {
  const envHome = process.env.DSH_HOME;
  if (envHome && envHome.trim().length > 0) {
    const trimmed = envHome.trim();
    if (trimmed === "~") return os.homedir();
    if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
      return path4.join(os.homedir(), trimmed.slice(2));
    }
    return path4.resolve(trimmed);
  }
  return path4.join(os.homedir(), ".dsh");
}
function admissionFacts(request) {
  const host = request.headers.host ?? "localhost";
  const encrypted = request.socket?.encrypted === true;
  const scheme = encrypted ? "https" : "http";
  let url;
  try {
    url = new URL(request.url ?? "/", `${scheme}://${host}`).href;
  } catch {
    url = `${scheme}://localhost/`;
  }
  return {
    method: request.method ?? "GET",
    headers: request.headers,
    socket: request.socket,
    url
  };
}
function createConnectionGate(ctx) {
  let authCtx;
  let connCtx;
  ctx.effect?.(() => {
    const scope = ctx.inject?.(["connection", "connection.authentication"], (loginCtx) => {
      authCtx = loginCtx;
      return () => {
        if (authCtx === loginCtx) authCtx = void 0;
      };
    });
    return () => {
      authCtx = void 0;
      if (scope && typeof scope.dispose === "function") {
        void Promise.resolve(scope.dispose()).catch(() => {
        });
      }
    };
  }, "abap-diff: connection authentication scope");
  ctx.effect?.(() => {
    const scope = ctx.inject?.(["connection"], (cCtx) => {
      connCtx = cCtx;
      return () => {
        if (connCtx === cCtx) connCtx = void 0;
      };
    });
    return () => {
      connCtx = void 0;
      if (scope && typeof scope.dispose === "function") {
        void Promise.resolve(scope.dispose()).catch(() => {
        });
      }
    };
  }, "abap-diff: connection scope");
  return (req) => {
    const connection = (authCtx ?? connCtx ?? ctx).get?.("connection");
    if (!connection) return 503;
    try {
      if (typeof connection.requestRejection === "function") {
        const rejection = connection.requestRejection(req);
        return typeof rejection === "number" ? rejection : void 0;
      }
      if (typeof connection.admit === "function") {
        const answer = connection.admit(admissionFacts(req));
        if (typeof answer?.rejection === "number") return answer.rejection;
        const kind = answer?.peer?.principal?.kind;
        if (!answer || kind !== void 0 && kind !== "owner") return 403;
        return void 0;
      }
      return 403;
    } catch {
      return 403;
    }
  };
}
function apply(ctx, config = {}) {
  const configuredDir = valueOf(config.dataDir);
  const dataDir = typeof configuredDir === "string" && configuredDir.trim().length > 0 ? configuredDir.trim() : path4.join(resolveDshHomeDir(), "abap-diff");
  const git = new ShadowGitRepo(path4.join(dataDir, "repo"));
  const readHostConfig = () => {
    const out = {};
    const autoStart = valueOf(config.autoStart);
    if (typeof autoStart === "boolean") out.autoStart = autoStart;
    const maxSessions = valueOf(config.maxSessions);
    if (typeof maxSessions === "number" && Number.isFinite(maxSessions)) out.maxSessions = maxSessions;
    const monitorMcp = valueOf(config.monitorMcp);
    if (typeof monitorMcp === "boolean") out.monitorMcp = monitorMcp;
    const maxMcpEvents = valueOf(config.maxMcpEvents);
    if (typeof maxMcpEvents === "number" && Number.isFinite(maxMcpEvents)) out.maxMcpEvents = maxMcpEvents;
    return out;
  };
  const store = new SessionStore(dataDir, git, { readHostConfig });
  void store.init().catch((err) => {
    ctx.logger?.error?.(`[abap-diff] init failed: ${err instanceof Error ? err.message : String(err)}`);
  });
  const admitRequest = createConnectionGate(ctx);
  ctx.effect(
    () => ctx.webServer.register({
      kind: "prefix",
      path: ROUTE_PREFIX,
      handler: createAbapDiffHttpHandler(store, {
        admitRequest,
        reconcileSession: (sessionId, opts) => reconcileSession(ctx, git, store, sessionId, opts),
        getLiveDriftDiff: (sessionId, filePath) => getLiveDriftDiff(ctx, git, store, sessionId, filePath),
        runQualityCheck: (sessionId, opts) => runSessionQualityChecks(ctx, git, store, sessionId, opts),
        getObjectImpact: (query) => getObjectImpact(ctx, query),
        searchSapObjects: (query) => searchSapObjects(ctx, query),
        readSapObjectSource: (query) => readSapObjectSource(ctx, query),
        listSapTransports: (query) => listSapTransports(ctx, query),
        getSapTransportDetail: (query) => getSapTransportDetail(ctx, query),
        listSapDumps: (query) => listSapDumps(ctx, query),
        getSapDumpDetail: (query) => getSapDumpDetail(ctx, query),
        listSapInactiveObjects: (query) => listSapInactiveObjects(ctx, query),
        getSapPackageInventory: (query) => getSapPackageInventory(ctx, query),
        getSapFunctionGroupMembers: (query) => getSapFunctionGroupMembers(ctx, query),
        probeServers: (serverName) => probeAllServers(ctx, store, serverName)
      })
    }),
    "abap-diff: http routes"
  );
  ctx.effect(() => attachAbapInterceptor(ctx, git, store), "abap-diff: mcp interceptor");
  ctx.effect(
    () => () => {
      void store.flush();
    },
    "abap-diff: flush pending writes on dispose"
  );
  ctx.effect(() => {
    const commands = ctx.get?.("commands");
    if (!commands || typeof commands.register !== "function") return () => {
    };
    return commands.register({
      name: "abap-diff",
      description: "\u63A7\u5236 ABAP \u53D8\u66F4\u8FFD\u8E2A\u4E0E MCP \u884C\u4E3A\u76D1\u63A7\uFF1Astart | stop | status | auto | monitor | mcp | inactive | sync | check | report | gc",
      input: { hint: "[start | stop | status | auto on|off | monitor on|off | mcp | inactive | sync | check | report | gc]" },
      handler: async ({ rawInput }) => {
        const sub = rawInput.trim().toLowerCase() || "status";
        if (sub === "start") {
          const s = await store.startSession();
          return {
            kind: "success",
            text: `\u5DF2\u542F\u52A8 ABAP \u53D8\u66F4\u8FFD\u8E2A (${s.title})\uFF0C\u53EF\u5728\u5DE6\u4FA7\u300CABAP Diff\u300D\u9762\u677F\u67E5\u770B\u5B9E\u65F6\u5BF9\u6BD4\u3002`
          };
        }
        if (sub === "stop") {
          const stopped = await store.stopSession();
          if (!stopped) {
            return { kind: "success", text: "\u5F53\u524D\u672A\u5728\u8FFD\u8E2A\u4E2D\u3002" };
          }
          const add = stopped.files.reduce((n, f) => n + f.additions, 0);
          const del = stopped.files.reduce((n, f) => n + f.deletions, 0);
          return {
            kind: "success",
            text: `\u5DF2\u505C\u6B62\u8FFD\u8E2A (${stopped.title})\uFF1A\u5171\u53D8\u66F4 ${stopped.files.length} \u4E2A\u5BF9\u8C61 (+${add} / -${del})\uFF0C\u672C\u5730\u4ED3\u5E93\uFF1A${git.repoDir}`
          };
        }
        if (sub === "auto on" || sub === "auto off" || sub === "auto") {
          const nextAuto = sub === "auto" ? !store.getSettings().autoStart : sub === "auto on";
          const updated = await store.updateSettings({ autoStart: nextAuto });
          return {
            kind: "success",
            text: `ABAP \u81EA\u52A8\u8FFD\u8E2A\u5DF2${updated.autoStart ? "\u5F00\u542F" : "\u5173\u95ED"}\u3002`
          };
        }
        if (sub === "monitor on" || sub === "monitor off" || sub === "monitor") {
          const nextMon = sub === "monitor" ? !store.getSettings().monitorMcp : sub === "monitor on";
          const updated = await store.updateSettings({ monitorMcp: nextMon });
          return {
            kind: "success",
            text: `MCP \u884C\u4E3A\u76D1\u63A7\u5DF2${updated.monitorMcp ? "\u5F00\u542F" : "\u5173\u95ED"}\u3002`
          };
        }
        if (sub === "mcp") {
          const events = await store.listMcpEvents({ limit: 10 });
          if (events.length === 0) {
            return { kind: "success", text: "\u6682\u65E0 MCP \u884C\u4E3A\u76D1\u63A7\u8BB0\u5F55\u3002" };
          }
          const lines = events.map((ev) => {
            const dur = ev.durationMs !== void 0 ? ` (${ev.durationMs}ms)` : "";
            return `- [${ev.status}] ${ev.serverName}/${ev.rawToolName}\uFF1A${ev.purpose}${dur}`;
          });
          return {
            kind: "success",
            text: `\u6700\u8FD1 ${events.length} \u6761 MCP \u8C03\u7528\uFF1A
${lines.join("\n")}`
          };
        }
        if (sub === "inactive") {
          const state2 = await store.getStateSummary();
          const sid = state2.activeSessionId ?? (await store.listSessions())[0]?.id;
          const sess = sid ? await store.getSession(sid) : null;
          const inactive = sess?.files.filter((f) => f.active === false) ?? [];
          if (inactive.length === 0) {
            return { kind: "success", text: "\u5F53\u524D\u4F1A\u8BDD\u6CA1\u6709\u672A\u6FC0\u6D3B\u7684 ABAP \u5BF9\u8C61\u3002" };
          }
          return {
            kind: "success",
            text: `\u5171\u6709 ${inactive.length} \u4E2A\u672A\u6FC0\u6D3B\u5BF9\u8C61\uFF1A
${inactive.map((f) => `- [${f.serverName}] ${f.objectType} ${f.objectName}${f.includeType ? ` (${f.includeType})` : ""}`).join("\n")}`
          };
        }
        if (sub === "report") {
          const state2 = await store.getStateSummary();
          const sid = state2.activeSessionId ?? (await store.listSessions())[0]?.id;
          if (!sid) return { kind: "success", text: "\u6682\u65E0\u53EF\u5BFC\u51FA\u7684\u8FFD\u8E2A\u4F1A\u8BDD\u3002" };
          const exp = await store.buildSessionExport(sid, "markdown");
          return {
            kind: "success",
            text: exp ? exp.content.slice(0, 3500) : "\u672A\u627E\u5230\u4F1A\u8BDD\u5185\u5BB9\u3002"
          };
        }
        if (sub === "sync" || sub === "reconcile") {
          const state2 = await store.getStateSummary();
          const sid = state2.activeSessionId ?? (await store.listSessions())[0]?.id;
          if (!sid) return { kind: "success", text: "\u6682\u65E0\u53EF\u5BF9\u8D26\u7684\u8FFD\u8E2A\u4F1A\u8BDD\u3002" };
          const res = await reconcileSession(ctx, git, store, sid, {});
          if (!res) return { kind: "success", text: "\u672A\u627E\u5230\u8FFD\u8E2A\u4F1A\u8BDD\u3002" };
          const s = res.summary;
          return {
            kind: "success",
            text: `SAP \u53EA\u8BFB\u5BF9\u8D26\u5B8C\u6210\uFF1A\u68C0\u67E5 ${s.driftChecked} \u4E2A\u5BF9\u8C61\uFF0C\u66F4\u65B0\u6FC0\u6D3B ${s.activatedUpdated} \u4E2A\uFF08\u53CD\u5411\u672A\u6FC0\u6D3B ${s.deactivatedUpdated} \u4E2A\uFF09\uFF0C\u53D1\u73B0\u6E90\u7801\u6F02\u79FB ${s.driftedCount} \u4E2A\u3002`
          };
        }
        if (sub === "check" || sub.startsWith("check ")) {
          const arg = sub.slice("check".length).trim();
          const kinds = arg === "syntax" ? ["syntax"] : arg === "atc" ? ["atc"] : arg === "ut" || arg === "unit" || arg === "unittest" ? ["unitTest"] : ["syntax", "atc", "unitTest"];
          const state2 = await store.getStateSummary();
          const sid = state2.activeSessionId ?? (await store.listSessions())[0]?.id;
          if (!sid) return { kind: "success", text: "\u6682\u65E0\u53EF\u8D28\u68C0\u7684\u8FFD\u8E2A\u4F1A\u8BDD\u3002" };
          const res = await runSessionQualityChecks(ctx, git, store, sid, { kinds });
          if (!res) return { kind: "success", text: "\u672A\u627E\u5230\u8FFD\u8E2A\u4F1A\u8BDD\u3002" };
          const s = res.summary;
          return {
            kind: "success",
            text: `ABAP \u53EA\u8BFB\u8D28\u68C0\u5B8C\u6210\uFF08${s.kinds.join("/")}\uFF09\uFF1A\u5171\u68C0\u67E5 ${s.checkedCount} \u9879\uFF08\u901A\u8FC7 ${s.passedCount}\uFF0C\u544A\u8B66 ${s.warnCount}\uFF0C\u5931\u8D25 ${s.failCount}\uFF0C\u8DF3\u8FC7 ${s.skippedCount}\uFF09\u3002`
          };
        }
        if (sub === "gc") {
          const res = await store.runRepoGc();
          return {
            kind: "success",
            text: `\u672C\u5730\u5F71\u5B50\u4ED3\u5E93\u538B\u7F29\u5B8C\u6210\uFF1A${Math.round(res.beforeBytes / 1024)} KB \u2192 ${Math.round(res.afterBytes / 1024)} KB\uFF08\u5171 ${res.stats.commitsCount} \u6B21\u63D0\u4EA4\uFF09\u3002`
          };
        }
        const state = await store.getStateSummary();
        const autoLabel = state.settings.autoStart ? "\u81EA\u52A8\u8FFD\u8E2A: \u5F00" : "\u81EA\u52A8\u8FFD\u8E2A: \u5173";
        const monLabel = state.settings.monitorMcp ? `MCP\u76D1\u63A7: \u5F00(${state.mcpEventsCount})` : "MCP\u76D1\u63A7: \u5173";
        if (!state.recording || !state.activeSummary) {
          return {
            kind: "success",
            text: `ABAP \u8FFD\u8E2A\u5F53\u524D\u672A\u542F\u52A8\uFF08${autoLabel} \xB7 ${monLabel}\uFF09\u3002\u8F93\u5165 /abap-diff start \u6216 /abap-diff auto on \u5F00\u542F\u3002`
          };
        }
        return {
          kind: "success",
          text: `ABAP \u8FFD\u8E2A\u8FDB\u884C\u4E2D\uFF08${autoLabel} \xB7 ${monLabel}\uFF09\uFF1A\u5DF2\u8BB0\u5F55 ${state.activeSummary.turnsCount} \u8F6E\u5BF9\u8BDD\u3001${state.activeSummary.filesCount} \u4E2A\u5BF9\u8C61 (+${state.activeSummary.additions} / -${state.activeSummary.deletions}\uFF0C\u672A\u6FC0\u6D3B ${state.activeSummary.inactiveCount})\u3002`
        };
      }
    });
  }, "abap-diff: slash command");
}
export {
  Config,
  apply,
  createConnectionGate,
  inject,
  name
};
//# sourceMappingURL=index.js.map
