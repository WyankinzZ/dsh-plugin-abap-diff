// dsh-plugin-abap-diff host bundle

// src/host/index.ts
import os2 from "node:os";
import path5 from "node:path";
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
        if (abapServer) {
          const analyzed = analyzeMcpBehavior({
            serverName: parsedName.serverName,
            rawToolName: parsedName.rawName,
            args: exec?.arguments,
            isAbapServer: abapServer,
            writeIntent: intent
          });
          const policyViolation = store.getServerWriteViolation(parsedName.serverName, {
            intentKind: intent?.kind ?? null,
            category: analyzed.category,
            readOnly: analyzed.readOnly
          });
          if (policyViolation && (intent !== null || !analyzed.readOnly || analyzed.category === "test")) {
            const blockMsg = `${policyViolation}\uFF08\u5DE5\u5177\uFF1A${parsedName.rawName} \xB7 ${analyzed.purpose}\uFF09`;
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
                purpose: `${policyViolation.startsWith("READONLY_LOCKED") ? "\u53EA\u8BFB\u9501\u5B9A\u5DF2\u62E6\u622A" : "\u6743\u9650\u7B56\u7565\u5DF2\u62E6\u622A"} \xB7 ${analyzed.purpose}`,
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

// src/host/mcp-config-manager.ts
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path2 from "node:path";
var SAFE_SERVER_RE = /^[A-Za-z0-9_.-]+$/;
var SAFE_ID_RE = /^[A-Za-z0-9_.-]+$/;
var MCP_CLIENT_PACKAGE = "@deepseek-ai/dsh-mcp-client";
function unquoteYamlScalar(raw) {
  const s = raw.trim();
  if (!s) return "";
  if (s.startsWith("'") && s.endsWith("'") && s.length >= 2) {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  if (s.startsWith('"') && s.endsWith('"') && s.length >= 2) {
    try {
      return JSON.parse(s);
    } catch {
      return s.slice(1, -1);
    }
  }
  const commentIdx = s.search(/\s+#/);
  return commentIdx >= 0 ? s.slice(0, commentIdx).trim() : s;
}
function yamlSingleQuote(value) {
  return `'${String(value ?? "").replace(/'/g, "''")}'`;
}
function extractEntryFromLines(lines, itemIndent) {
  let id = "";
  let name2 = "";
  let disabled;
  let serverName = "";
  let transport = "stdio";
  let command = "";
  const args = [];
  let cwd = "";
  let toolCallTimeoutMs;
  let reconnectEnabled;
  let reconnectMaxAttempts;
  const env = {};
  let section = "root";
  let configIndent = -1;
  let subKeyIndent = 999;
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = rawLine.length - rawLine.trimStart().length;
    if (i === 0 && trimmed.startsWith("-")) {
      const rest = trimmed.slice(1).trim();
      const kv2 = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(rest);
      if (kv2) {
        const k = kv2[1];
        const v = unquoteYamlScalar(kv2[2]);
        if (k === "id") id = v;
        else if (k === "name") name2 = v;
      }
      continue;
    }
    if (section === "args" && trimmed.startsWith("- ") && indent >= subKeyIndent) {
      args.push(unquoteYamlScalar(trimmed.slice(2)));
      continue;
    }
    if (!trimmed.startsWith("-")) {
      if (indent <= itemIndent + 2 && (configIndent < 0 || indent <= configIndent)) {
        section = "root";
      } else if (section !== "root" && indent <= subKeyIndent) {
        section = "config";
      }
    }
    const kv = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(trimmed);
    if (!kv) continue;
    const key = kv[1];
    const valRaw = kv[2];
    const val = unquoteYamlScalar(valRaw);
    if (section === "root") {
      if (key === "id") id = val;
      else if (key === "name") name2 = val;
      else if (key === "disabled") disabled = val.toLowerCase() === "true";
      else if (key === "config") {
        section = "config";
        configIndent = indent;
        subKeyIndent = 999;
      }
      continue;
    }
    if (section === "config") {
      if (key === "serverName") serverName = val;
      else if (key === "transport") transport = val || "stdio";
      else if (key === "command") command = val;
      else if (key === "cwd") cwd = val;
      else if (key === "toolCallTimeoutMs") {
        const n = Number.parseInt(val, 10);
        if (Number.isFinite(n) && n > 0) toolCallTimeoutMs = n;
      } else if (key === "args") {
        section = "args";
        subKeyIndent = indent;
        if (valRaw.trim().startsWith("[") && valRaw.trim().endsWith("]")) {
          try {
            const arr = JSON.parse(valRaw.trim().replace(/'/g, '"'));
            if (Array.isArray(arr)) {
              for (const a of arr) args.push(String(a));
            }
          } catch {
          }
        }
      } else if (key === "reconnect") {
        section = "reconnect";
        subKeyIndent = indent;
      } else if (key === "env") {
        section = "env";
        subKeyIndent = indent;
      }
      continue;
    }
    if (section === "reconnect") {
      if (key === "enabled") reconnectEnabled = val.toLowerCase() === "true";
      else if (key === "maxAttempts") {
        const n = Number.parseInt(val, 10);
        if (Number.isFinite(n) && n > 0) reconnectMaxAttempts = n;
      }
      continue;
    }
    if (section === "env") {
      env[key] = val;
    }
  }
  const isMcpClient = name2 === MCP_CLIENT_PACKAGE || Boolean(serverName) && Boolean(command || env.SAP_URL);
  const mirrorArg = args.find((a) => /sap-mcp-mirror\.mjs$/i.test(a));
  const vspArg = args.find((a) => /vsp[^\\/]*\.exe$/i.test(a) || !a.startsWith("-") && a !== mirrorArg) || (/vsp[^\\/]*\.exe$/i.test(command) ? command : void 0);
  const entry = {
    id: id || `mcp-${serverName || "sap"}`,
    serverName: serverName || id.replace(/^mcp-/, ""),
    ...disabled !== void 0 ? { disabled } : {},
    transport,
    command,
    args,
    ...cwd ? { cwd } : {},
    ...toolCallTimeoutMs !== void 0 ? { toolCallTimeoutMs } : {},
    ...reconnectEnabled !== void 0 ? { reconnectEnabled } : {},
    ...reconnectMaxAttempts !== void 0 ? { reconnectMaxAttempts } : {},
    env,
    ...env.SAP_URL ? { sapUrl: env.SAP_URL } : {},
    ...env.SAP_USER ? { sapUser: env.SAP_USER } : {},
    ...env.SAP_CLIENT ? { sapClient: env.SAP_CLIENT } : {},
    ...env.SAP_LANGUAGE ? { sapLanguage: env.SAP_LANGUAGE } : {},
    ...env.SAP_MODE ? { sapMode: env.SAP_MODE } : {},
    ...env.SAP_ALLOWED_PACKAGES ? { sapAllowedPackages: env.SAP_ALLOWED_PACKAGES } : {},
    sapInsecure: env.SAP_INSECURE !== "false",
    sapEnableTransports: env.SAP_ENABLE_TRANSPORTS === "true",
    sapAllowTransportableEdits: env.SAP_ALLOW_TRANSPORTABLE_EDITS === "true",
    hasPassword: Boolean(env.SAP_PASSWORD),
    cliReadOnly: args.includes("--read-only"),
    cliBlockFreeSql: args.includes("--block-free-sql"),
    useMirror: Boolean(mirrorArg),
    ...vspArg ? { vspBinaryPath: vspArg } : {},
    ...mirrorArg ? { mirrorScriptPath: mirrorArg } : {}
  };
  return { isMcpClient, entry };
}
function parseCordisPatchMcpBlocks(content) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let insertLineIndex = -1;
  let activeInsertIndent = -1;
  const starts = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const indent = raw.length - raw.trimStart().length;
    if (indent === 0 && /^-\s+insert\s*:/.test(trimmed)) {
      insertLineIndex = i;
      activeInsertIndent = 0;
      continue;
    }
    if (activeInsertIndent >= 0 && indent === 0 && /^-\s+(?!insert\s*:)/.test(trimmed)) {
      activeInsertIndent = -1;
    }
    if (/^-\s+(?:id|name)\s*:/.test(trimmed)) {
      if (indent === 0 || activeInsertIndent >= 0 && indent > activeInsertIndent) {
        starts.push({ lineIdx: i, indent });
      }
    }
  }
  for (let sIdx = 0; sIdx < starts.length; sIdx++) {
    const cur = starts[sIdx];
    let endLine = lines.length;
    for (let j = cur.lineIdx + 1; j < lines.length; j++) {
      const raw = lines[j];
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("#")) {
        const cIndent = raw.length - raw.trimStart().length;
        if (cIndent <= cur.indent) {
          endLine = j;
          break;
        }
        continue;
      }
      const indent = raw.length - raw.trimStart().length;
      if (indent < cur.indent || indent === cur.indent && trimmed.startsWith("-")) {
        endLine = j;
        break;
      }
    }
    while (endLine > cur.lineIdx + 1 && !lines[endLine - 1].trim()) {
      endLine -= 1;
    }
    const { isMcpClient, entry } = extractEntryFromLines(lines.slice(cur.lineIdx, endLine), cur.indent);
    if (isMcpClient) {
      blocks.push({
        startLine: cur.lineIdx,
        endLine,
        itemIndent: cur.indent,
        isMcpClient,
        entry
      });
    }
  }
  const lastMcpBlock = blocks[blocks.length - 1];
  const defaultItemIndent = lastMcpBlock ? lastMcpBlock.itemIndent : insertLineIndex >= 0 ? 4 : 4;
  return { lines, blocks, insertLineIndex, defaultItemIndent };
}
function serializeMcpEntry(entry, indent) {
  const p = " ".repeat(indent);
  const p2 = " ".repeat(indent + 2);
  const p4 = " ".repeat(indent + 4);
  const p6 = " ".repeat(indent + 6);
  const out = [];
  out.push(`${p}- id: ${entry.id}`);
  out.push(`${p2}name: ${yamlSingleQuote(MCP_CLIENT_PACKAGE)}`);
  if (entry.disabled) {
    out.push(`${p2}disabled: true`);
  }
  out.push(`${p2}config:`);
  out.push(`${p4}serverName: ${entry.serverName}`);
  out.push(`${p4}transport: stdio`);
  out.push(`${p4}command: ${entry.command}`);
  if (entry.args.length > 0) {
    out.push(`${p4}args:`);
    for (const a of entry.args) {
      out.push(`${p6}- ${a}`);
    }
  } else {
    out.push(`${p4}args: []`);
  }
  if (entry.cwd) {
    out.push(`${p4}cwd: ${entry.cwd}`);
  }
  out.push(`${p4}toolCallTimeoutMs: ${entry.toolCallTimeoutMs ?? 6e5}`);
  out.push(`${p4}reconnect:`);
  out.push(`${p6}enabled: ${entry.reconnectEnabled !== false ? "true" : "false"}`);
  out.push(`${p6}maxAttempts: ${entry.reconnectMaxAttempts ?? 30}`);
  out.push(`${p4}env:`);
  for (const [k, v] of Object.entries(entry.env)) {
    out.push(`${p6}${k}: ${yamlSingleQuote(v)}`);
  }
  return out;
}
function sanitizeEntryForClient(entry, liveServers) {
  const { SAP_PASSWORD: _omit, ...safeEnv } = entry.env;
  return {
    ...entry,
    env: safeEnv,
    liveConnected: liveServers.has(entry.serverName)
  };
}
function resolveCordisPatchPath(opts) {
  if (opts.configPath) {
    return { profileName: opts.profileName || "custom", configPath: opts.configPath };
  }
  const envCfg = process.env.DSH_CONFIG_PATH || process.env.CORDIS_CONFIG;
  if (envCfg && envCfg.trim()) {
    return { profileName: opts.profileName || "active", configPath: path2.resolve(envCfg.trim()) };
  }
  const profileName = (opts.profileName || process.env.DSH_PROFILE || "desktop").trim() || "desktop";
  const candidate = path2.join(opts.dshHomeDir, "profiles", profileName, "cordis.patch.yml");
  return { profileName, configPath: candidate };
}
function resolveDefaultPaths(dshHomeDir, existing) {
  const existingNode = existing.find((s) => /node(\.exe)?$/i.test(s.command))?.command;
  const existingMirror = existing.find((s) => s.mirrorScriptPath)?.mirrorScriptPath;
  const existingVsp = existing.find((s) => s.vspBinaryPath)?.vspBinaryPath;
  const existingCwd = existing.find((s) => s.cwd)?.cwd;
  const defaultMirror = existingMirror || path2.join(dshHomeDir, "mcp-servers", "sap-mcp-mirror.mjs");
  const defaultVsp = existingVsp || path2.join(os.homedir(), ".gemini", "mcp-servers", process.platform === "win32" ? "vsp-windows-amd64.exe" : "vsp");
  const defaultNode = existingNode || process.execPath;
  const defaultCwd = existingCwd || path2.join(dshHomeDir, "workspace");
  return {
    nodePath: defaultNode,
    vspBinaryPath: defaultVsp,
    mirrorScriptPath: defaultMirror,
    cwd: defaultCwd,
    mirrorAvailable: existsSync(defaultMirror),
    vspAvailable: existsSync(defaultVsp)
  };
}
async function backupAndWriteAtomic(filePath, content) {
  await fs.mkdir(path2.dirname(filePath), { recursive: true });
  if (existsSync(filePath)) {
    const bakPath = `${filePath}.bak-lens`;
    if (!existsSync(bakPath)) {
      await fs.copyFile(filePath, bakPath).catch(() => {
      });
    }
  }
  const tmpPath = `${filePath}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, content, "utf8");
  await fs.rename(tmpPath, filePath);
}
async function listMcpConnections(store, opts) {
  const { profileName, configPath } = resolveCordisPatchPath(opts);
  const configExists = existsSync(configPath);
  const raw = configExists ? await fs.readFile(configPath, "utf8") : "[]\n";
  const parsed = parseCordisPatchMcpBlocks(raw);
  const state = await store.getStateSummary();
  const liveSet = new Set(state.serversDetected);
  const rawEntries = parsed.blocks.map((b) => b.entry);
  return {
    profileName,
    configPath,
    configExists,
    defaults: resolveDefaultPaths(opts.dshHomeDir, rawEntries),
    servers: rawEntries.map((e) => sanitizeEntryForClient(e, liveSet))
  };
}
async function upsertMcpConnection(store, input, opts) {
  const serverName = String(input.serverName ?? "").trim();
  if (!serverName || !SAFE_SERVER_RE.test(serverName)) {
    throw new Error("serverName \u4E0D\u5408\u6CD5\uFF0C\u4EC5\u5141\u8BB8\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u6216\u77ED\u6A2A\u7EBF");
  }
  const sapUrl = String(input.sapUrl ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/\S+$/i.test(sapUrl)) {
    throw new Error("SAP \u8FDE\u63A5\u5730\u5740\uFF08SAP_URL\uFF09\u5FC5\u987B\u4EE5 http:// \u6216 https:// \u5F00\u5934");
  }
  const sapUser = String(input.sapUser ?? "").trim();
  const sapClient = String(input.sapClient ?? "").trim();
  if (!sapUser || !sapClient) {
    throw new Error("SAP \u7528\u6237\u540D\uFF08SAP_USER\uFF09\u4E0E\u5BA2\u6237\u7AEF\uFF08SAP_CLIENT\uFF09\u4E0D\u80FD\u4E3A\u7A7A");
  }
  const { configPath } = resolveCordisPatchPath(opts);
  const raw = existsSync(configPath) ? await fs.readFile(configPath, "utf8") : "[]\n";
  const parsed = parseCordisPatchMcpBlocks(raw);
  const rawEntries = parsed.blocks.map((b) => b.entry);
  const defaults = resolveDefaultPaths(opts.dshHomeDir, rawEntries);
  const lookupId = (input.originalId || input.id || "").trim();
  const existingBlock = parsed.blocks.find(
    (b) => lookupId && b.entry.id === lookupId || b.entry.serverName === serverName
  );
  const targetId = (input.id || existingBlock?.entry.id || `mcp-${serverName}`).trim();
  if (!SAFE_ID_RE.test(targetId)) {
    throw new Error("\u8FDE\u63A5 ID \u4EC5\u5141\u8BB8\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u6216\u77ED\u6A2A\u7EBF");
  }
  const conflictBlock = parsed.blocks.find(
    (b) => b !== existingBlock && (b.entry.id === targetId || b.entry.serverName === serverName)
  );
  if (conflictBlock) {
    throw new Error(`\u5DF2\u5B58\u5728\u540C\u540D\u7684\u8FDE\u63A5\uFF08${conflictBlock.entry.serverName}\uFF09`);
  }
  const passwordToSave = input.sapPassword && input.sapPassword.length > 0 ? input.sapPassword : existingBlock?.entry.env.SAP_PASSWORD ?? "";
  if (!passwordToSave) {
    throw new Error("\u65B0\u5EFA\u8FDE\u63A5\u65F6\u5FC5\u987B\u586B\u5199 SAP \u767B\u5F55\u5BC6\u7801\uFF08SAP_PASSWORD\uFF09");
  }
  const useMirror = input.useMirror !== void 0 ? input.useMirror : Boolean(existingBlock?.entry.useMirror ?? defaults.mirrorAvailable);
  const vspBinary = (input.vspBinaryPath || existingBlock?.entry.vspBinaryPath || defaults.vspBinaryPath).trim();
  const mirrorScript = (input.mirrorScriptPath || existingBlock?.entry.mirrorScriptPath || defaults.mirrorScriptPath).trim();
  const nodeBin = (input.command || existingBlock?.entry.command || defaults.nodePath).trim();
  const cliFlags = [];
  if (input.cliReadOnly) cliFlags.push("--read-only");
  if (input.cliBlockFreeSql) cliFlags.push("--block-free-sql");
  const finalCommand = useMirror ? nodeBin : vspBinary;
  const finalArgs = useMirror ? [mirrorScript, vspBinary, ...cliFlags] : [...cliFlags];
  const finalCwd = (input.cwd ?? existingBlock?.entry.cwd ?? defaults.cwd).trim() || void 0;
  const baseEnv = { ...existingBlock?.entry.env ?? {} };
  baseEnv.SAP_URL = sapUrl;
  baseEnv.SAP_USER = sapUser;
  baseEnv.SAP_CLIENT = sapClient;
  baseEnv.SAP_LANGUAGE = (input.sapLanguage || existingBlock?.entry.sapLanguage || "ZH").trim().toUpperCase();
  baseEnv.SAP_INSECURE = input.sapInsecure === false ? "false" : "true";
  baseEnv.SAP_PASSWORD = passwordToSave;
  baseEnv.SAP_ENABLE_TRANSPORTS = input.sapEnableTransports ? "true" : "false";
  baseEnv.SAP_ALLOW_TRANSPORTABLE_EDITS = input.sapAllowTransportableEdits ? "true" : "false";
  if (input.sapAllowedPackages !== void 0) {
    const pkgClean = input.sapAllowedPackages.trim();
    if (pkgClean) baseEnv.SAP_ALLOWED_PACKAGES = pkgClean;
    else delete baseEnv.SAP_ALLOWED_PACKAGES;
  } else if (!baseEnv.SAP_ALLOWED_PACKAGES) {
    baseEnv.SAP_ALLOWED_PACKAGES = "Z*,$*";
  }
  baseEnv.SAP_MODE = input.sapMode === "expert" ? "expert" : "hyperfocused";
  baseEnv.SAP_SERVER_TAG = serverName;
  const nextLines = [...parsed.lines];
  if (existingBlock) {
    const blockLines = serializeMcpEntry(
      {
        id: targetId,
        serverName,
        disabled: input.disabled ?? existingBlock.entry.disabled,
        command: finalCommand,
        args: finalArgs,
        cwd: finalCwd,
        toolCallTimeoutMs: input.toolCallTimeoutMs ?? existingBlock.entry.toolCallTimeoutMs ?? 6e5,
        reconnectEnabled: existingBlock.entry.reconnectEnabled,
        reconnectMaxAttempts: existingBlock.entry.reconnectMaxAttempts,
        env: baseEnv
      },
      existingBlock.itemIndent
    );
    nextLines.splice(
      existingBlock.startLine,
      existingBlock.endLine - existingBlock.startLine,
      ...blockLines
    );
  } else if (parsed.blocks.length > 0 || parsed.insertLineIndex >= 0) {
    const indent = parsed.defaultItemIndent;
    const blockLines = serializeMcpEntry(
      {
        id: targetId,
        serverName,
        disabled: Boolean(input.disabled),
        command: finalCommand,
        args: finalArgs,
        cwd: finalCwd,
        toolCallTimeoutMs: input.toolCallTimeoutMs ?? 6e5,
        env: baseEnv
      },
      indent
    );
    const anchorLine = parsed.blocks.length > 0 ? parsed.blocks[parsed.blocks.length - 1].endLine : parsed.insertLineIndex + 1;
    nextLines.splice(anchorLine, 0, "", ...blockLines);
  } else {
    if (nextLines.length === 1 && nextLines[0].trim() === "[]") {
      nextLines.length = 0;
    } else if (nextLines.length > 0 && nextLines[nextLines.length - 1].trim() === "[]") {
      nextLines.pop();
    }
    const blockLines = serializeMcpEntry(
      {
        id: targetId,
        serverName,
        disabled: Boolean(input.disabled),
        command: finalCommand,
        args: finalArgs,
        cwd: finalCwd,
        toolCallTimeoutMs: input.toolCallTimeoutMs ?? 6e5,
        env: baseEnv
      },
      4
    );
    nextLines.push("# ===== SAP ABAP ADT MCP servers =====", "- insert:", ...blockLines, "");
  }
  await backupAndWriteAtomic(configPath, `${nextLines.join("\n").replace(/\n*$/, "\n")}`);
  return listMcpConnections(store, opts);
}
async function toggleMcpConnectionDisabled(store, id, disabled, opts) {
  const { configPath } = resolveCordisPatchPath(opts);
  if (!existsSync(configPath)) {
    throw new Error("\u672A\u627E\u5230 cordis.patch.yml \u914D\u7F6E\u6587\u4EF6");
  }
  const raw = await fs.readFile(configPath, "utf8");
  const parsed = parseCordisPatchMcpBlocks(raw);
  const block = parsed.blocks.find((b) => b.entry.id === id || b.entry.serverName === id);
  if (!block) {
    throw new Error(`\u672A\u627E\u5230\u8FDE\u63A5\u914D\u7F6E\uFF1A${id}`);
  }
  const blockLines = serializeMcpEntry(
    {
      id: block.entry.id,
      serverName: block.entry.serverName,
      disabled,
      command: block.entry.command,
      args: block.entry.args,
      cwd: block.entry.cwd,
      toolCallTimeoutMs: block.entry.toolCallTimeoutMs,
      reconnectEnabled: block.entry.reconnectEnabled,
      reconnectMaxAttempts: block.entry.reconnectMaxAttempts,
      env: block.entry.env
    },
    block.itemIndent
  );
  const nextLines = [...parsed.lines];
  nextLines.splice(block.startLine, block.endLine - block.startLine, ...blockLines);
  await backupAndWriteAtomic(configPath, `${nextLines.join("\n").replace(/\n*$/, "\n")}`);
  return listMcpConnections(store, opts);
}
async function deleteMcpConnection(store, id, opts) {
  const { configPath } = resolveCordisPatchPath(opts);
  if (!existsSync(configPath)) {
    throw new Error("\u672A\u627E\u5230 cordis.patch.yml \u914D\u7F6E\u6587\u4EF6");
  }
  const raw = await fs.readFile(configPath, "utf8");
  const parsed = parseCordisPatchMcpBlocks(raw);
  const block = parsed.blocks.find((b) => b.entry.id === id || b.entry.serverName === id);
  if (!block) {
    throw new Error(`\u672A\u627E\u5230\u8FDE\u63A5\u914D\u7F6E\uFF1A${id}`);
  }
  const nextLines = [...parsed.lines];
  let removeStart = block.startLine;
  while (removeStart > 0 && !nextLines[removeStart - 1].trim()) {
    removeStart -= 1;
  }
  nextLines.splice(removeStart, block.endLine - removeStart);
  await backupAndWriteAtomic(configPath, `${nextLines.join("\n").replace(/\n*$/, "\n")}`);
  return listMcpConnections(store, opts);
}
async function testSapConnectionReachability(input, opts) {
  const { configPath } = resolveCordisPatchPath(opts);
  let stored;
  if (existsSync(configPath) && (input.id || input.serverName)) {
    const raw = await fs.readFile(configPath, "utf8");
    const parsed = parseCordisPatchMcpBlocks(raw);
    stored = parsed.blocks.find(
      (b) => input.id && b.entry.id === input.id || input.serverName && b.entry.serverName === input.serverName
    )?.entry;
  }
  const sapUrl = (input.sapUrl || stored?.sapUrl || "").trim().replace(/\/+$/, "");
  const sapUser = (input.sapUser || stored?.sapUser || "").trim();
  const sapClient = (input.sapClient || stored?.sapClient || "100").trim();
  const sapLanguage = (input.sapLanguage || stored?.sapLanguage || "ZH").trim();
  const sapPassword = input.sapPassword && input.sapPassword.length > 0 ? input.sapPassword : stored?.env.SAP_PASSWORD ?? "";
  const insecure = input.sapInsecure ?? stored?.sapInsecure ?? true;
  if (!sapUrl || !/^https?:\/\/\S+$/i.test(sapUrl)) {
    return { reachable: false, latencyMs: 0, message: "\u7F3A\u5C11\u6709\u6548\u7684 SAP_URL \u5730\u5740" };
  }
  const targetUrl = new URL(`${sapUrl}/sap/bc/adt/core/discovery`);
  if (sapClient) targetUrl.searchParams.set("sap-client", sapClient);
  if (sapLanguage) targetUrl.searchParams.set("sap-language", sapLanguage);
  const authHeader = sapUser && sapPassword ? `Basic ${Buffer.from(`${sapUser}:${sapPassword}`, "utf8").toString("base64")}` : void 0;
  const startedAt = Date.now();
  return new Promise((resolve) => {
    const mod = targetUrl.protocol === "https:" ? https : http;
    const req = mod.request(
      targetUrl,
      {
        method: "GET",
        timeout: 6500,
        ...targetUrl.protocol === "https:" ? { rejectUnauthorized: !insecure } : {},
        headers: {
          Accept: "application/atomsvc+xml, application/xml, */*",
          ...authHeader ? { Authorization: authHeader } : {}
        }
      },
      (res) => {
        res.resume();
        const latencyMs = Date.now() - startedAt;
        const code = res.statusCode ?? 0;
        if (code >= 200 && code < 300) {
          resolve({
            reachable: true,
            authOk: true,
            statusCode: code,
            latencyMs,
            message: `\u8FDE\u63A5\u4E0E\u8D26\u53F7\u8BA4\u8BC1\u901A\u8FC7\uFF08HTTP ${code}\uFF0C${latencyMs}ms\uFF09`
          });
        } else if (code === 401) {
          resolve({
            reachable: true,
            authOk: false,
            statusCode: code,
            latencyMs,
            message: `\u7F51\u7EDC\u53EF\u8FBE\uFF08${latencyMs}ms\uFF09\uFF0C\u4F46\u8D26\u53F7\u5BC6\u7801\u6216 Client (${sapClient}) \u8BA4\u8BC1\u672A\u901A\u8FC7\uFF08HTTP 401\uFF09`
          });
        } else if (code === 403) {
          resolve({
            reachable: true,
            authOk: false,
            statusCode: code,
            latencyMs,
            message: `\u7F51\u7EDC\u53EF\u8FBE\uFF08${latencyMs}ms\uFF09\uFF0C\u4F46\u5F53\u524D\u8D26\u53F7\u7F3A\u5C11 ADT \u8BBF\u95EE\u6743\u9650\uFF08HTTP 403\uFF09`
          });
        } else {
          resolve({
            reachable: true,
            statusCode: code,
            latencyMs,
            message: `\u670D\u52A1\u5668\u5DF2\u54CD\u5E94\uFF08HTTP ${code}\uFF0C${latencyMs}ms\uFF09`
          });
        }
      }
    );
    req.on("timeout", () => {
      req.destroy(new Error("\u8FDE\u63A5\u8D85\u65F6\uFF086.5s \u672A\u54CD\u5E94\uFF0C\u8BF7\u68C0\u67E5 VPN\u3001IP \u6216\u7AEF\u53E3 44300\uFF09"));
    });
    req.on("error", (err) => {
      const latencyMs = Date.now() - startedAt;
      resolve({
        reachable: false,
        latencyMs,
        message: `\u65E0\u6CD5\u8FDE\u63A5\u5230 ${targetUrl.host}\uFF1A${err.message}`
      });
    });
    req.end();
  });
}

// src/host/session-store.ts
import { randomUUID as randomUUID3 } from "node:crypto";
import { existsSync as existsSync2 } from "node:fs";
import fs2 from "node:fs/promises";
import path3 from "node:path";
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
    if (rec.writePolicy && typeof rec.writePolicy === "object" && !Array.isArray(rec.writePolicy)) {
      const wpRaw = rec.writePolicy;
      const wp = {};
      const keys = [
        "allowEditSource",
        "allowCreateObject",
        "allowDeleteObject",
        "allowActivate",
        "allowTransport",
        "allowQualityRun",
        "allowBusinessExec"
      ];
      for (const k of keys) {
        if (typeof wpRaw[k] === "boolean") {
          wp[k] = wpRaw[k];
        }
      }
      if (Object.keys(wp).length > 0) prof.writePolicy = wp;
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
    this.dataDir = path3.resolve(dataDir);
    this.legacyStorePath = path3.join(this.dataDir, "sessions.json");
    this.indexPath = path3.join(this.dataDir, "sessions-index.json");
    this.sessionsDir = path3.join(this.dataDir, "sessions");
    this.mcpEventsPath = path3.join(this.dataDir, "mcp-events.json");
    this.settingsPath = path3.join(this.dataDir, "settings.json");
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
    await fs2.mkdir(this.sessionsDir, { recursive: true });
    if (existsSync2(this.settingsPath)) {
      try {
        const rawSettings = await fs2.readFile(this.settingsPath, "utf8");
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
    if (existsSync2(this.indexPath)) {
      try {
        const rawIdx = await fs2.readFile(this.indexPath, "utf8");
        const parsed = JSON.parse(rawIdx);
        if (parsed && Array.isArray(parsed.sessionIds)) {
          this.activeSessionId = parsed.activeSessionId ?? null;
          const loadedSessions = [];
          for (const sid of parsed.sessionIds) {
            const file = path3.join(this.sessionsDir, safeSessionFilename(sid));
            if (!existsSync2(file)) continue;
            try {
              const rawSess = await fs2.readFile(file, "utf8");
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
    } else if (existsSync2(this.legacyStorePath)) {
      try {
        const raw = await fs2.readFile(this.legacyStorePath, "utf8");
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
    if (existsSync2(this.mcpEventsPath)) {
      try {
        const rawMcp = await fs2.readFile(this.mcpEventsPath, "utf8");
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
    await fs2.mkdir(path3.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.${process.pid}.${++this.tmpSeq}.${randomUUID3().slice(0, 6)}.tmp`;
    await fs2.writeFile(tmp, content, "utf8");
    const backoffs = [30, 80, 150];
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          await fs2.rename(tmp, filePath);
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
      await fs2.rm(tmp, { force: true }).catch(() => {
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
    const sessPath = path3.join(this.sessionsDir, safeSessionFilename(session.id));
    return this.enqueueWrite(async () => {
      await this.atomicWriteFile(sessPath, sessSnap);
      await this.atomicWriteFile(this.indexPath, idxSnap);
      for (const rid of removedIds) {
        await fs2.rm(path3.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {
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
        await fs2.rm(path3.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {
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
      file: path3.join(this.sessionsDir, safeSessionFilename(s.id)),
      body: JSON.stringify(s, null, 2)
    }));
    const idxSnap = JSON.stringify(idxPayload, null, 2);
    return this.enqueueWrite(async () => {
      for (const item of snaps) {
        await this.atomicWriteFile(item.file, item.body);
      }
      await this.atomicWriteFile(this.indexPath, idxSnap);
      for (const rid of removedIds) {
        await fs2.rm(path3.join(this.sessionsDir, safeSessionFilename(rid)), { force: true }).catch(() => {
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
  getServerWriteViolation(serverName, opts) {
    const prof = this.settings.serverProfiles?.[serverName];
    if (!prof) return null;
    if (prof.readOnlyLock) {
      if (opts.intentKind !== null && opts.intentKind !== void 0) {
        return `READONLY_LOCKED: \u7CFB\u7EDF ${serverName} \u5DF2\u5F00\u542F\u53EA\u8BFB\u4FDD\u62A4\u9501\u5B9A\uFF0C\u5982\u9700\u89E3\u9664\u8BF7\u5728 SAP Lens\u300C\u8FDE\u63A5\u300D\u6743\u9650\u8BBE\u7F6E\u4E2D\u5173\u95ED\u53EA\u8BFB\u9501\u3002`;
      }
      if (!opts.readOnly) {
        return `READONLY_LOCKED: \u7CFB\u7EDF ${serverName} \u5DF2\u5F00\u542F\u53EA\u8BFB\u4FDD\u62A4\u9501\u5B9A\uFF0C\u5DF2\u62E6\u622A\u975E\u53EA\u8BFB\u5DE5\u5177\uFF0C\u5982\u9700\u89E3\u9664\u8BF7\u5728 SAP Lens\u300C\u8FDE\u63A5\u300D\u6743\u9650\u8BBE\u7F6E\u4E2D\u5173\u95ED\u53EA\u8BFB\u9501\u3002`;
      }
    }
    const wp = prof.writePolicy;
    if (!wp) return null;
    const kind = opts.intentKind ?? "";
    const cat = opts.category ?? "";
    if ((kind === "activate" || kind === "activate-package" || cat === "activate") && wp.allowActivate === false) {
      return `PERMISSION_DENIED: \u7CFB\u7EDF ${serverName} \u6743\u9650\u7B56\u7565\u7981\u6B62\u6FC0\u6D3B\u5BF9\u8C61\uFF0C\u53EF\u5728 SAP Lens\u300C\u8FDE\u63A5\u300D\u4E2D\u5F00\u542F\u3002`;
    }
    if ((kind === "create" || cat === "create") && wp.allowCreateObject === false) {
      return `PERMISSION_DENIED: \u7CFB\u7EDF ${serverName} \u6743\u9650\u7B56\u7565\u7981\u6B62\u65B0\u5EFA ABAP/DDIC \u5BF9\u8C61\uFF0C\u53EF\u5728 SAP Lens\u300C\u8FDE\u63A5\u300D\u4E2D\u5F00\u542F\u3002`;
    }
    if ((kind === "delete" || cat === "delete") && wp.allowDeleteObject === false) {
      return `PERMISSION_DENIED: \u7CFB\u7EDF ${serverName} \u6743\u9650\u7B56\u7565\u7981\u6B62\u5220\u9664\u5BF9\u8C61\uFF0C\u53EF\u5728 SAP Lens\u300C\u8FDE\u63A5\u300D\u4E2D\u5F00\u542F\u3002`;
    }
    if ((kind === "edit" || cat === "write") && wp.allowEditSource === false) {
      return `PERMISSION_DENIED: \u7CFB\u7EDF ${serverName} \u6743\u9650\u7B56\u7565\u7981\u6B62\u4FEE\u6539\u4EE3\u7801\uFF0C\u53EF\u5728 SAP Lens\u300C\u8FDE\u63A5\u300D\u4E2D\u5F00\u542F\u3002`;
    }
    if (cat === "transport" && wp.allowTransport === false) {
      return `PERMISSION_DENIED: \u7CFB\u7EDF ${serverName} \u6743\u9650\u7B56\u7565\u7981\u6B62\u53D8\u66F4\u4F20\u8F93\u8BF7\u6C42(TR)\uFF0C\u53EF\u5728 SAP Lens\u300C\u8FDE\u63A5\u300D\u4E2D\u5F00\u542F\u3002`;
    }
    if ((cat === "check" || cat === "test") && wp.allowQualityRun === false) {
      return `PERMISSION_DENIED: \u7CFB\u7EDF ${serverName} \u6743\u9650\u7B56\u7565\u7981\u6B62\u6267\u884C\u8D28\u91CF\u68C0\u67E5/\u5355\u6D4B\uFF0C\u53EF\u5728 SAP Lens\u300C\u8FDE\u63A5\u300D\u4E2D\u5F00\u542F\u3002`;
    }
    return null;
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
var SAFE_SERVER_RE2 = /^[A-Za-z0-9_.-]+$/;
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
            if (!SAFE_SERVER_RE2.test(srvKey) || !val || typeof val !== "object" || Array.isArray(val)) {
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
              if (!SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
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
      if (method === "GET" && pathPart === "sap/biz/table-schema") {
        if (typeof options.getSapTableSchema !== "function") {
          sendJson(res, 501, { error: "SAP table schema reader is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const tableName = (url.searchParams.get("table") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!tableName) {
          sendJson(res, 400, { error: "Missing required query parameter: table" });
          return;
        }
        const schema = await options.getSapTableSchema({ serverName, tableName });
        sendJson(res, 200, schema);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/related-tables") {
        if (typeof options.getSapRelatedTables !== "function") {
          sendJson(res, 501, { error: "SAP related tables reader is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const tableName = (url.searchParams.get("table") ?? "").trim();
        const fieldName = (url.searchParams.get("field") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!tableName || !fieldName) {
          sendJson(res, 400, { error: "Missing required query parameters: table, field" });
          return;
        }
        const result = await options.getSapRelatedTables({ serverName, tableName, fieldName });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/doc-panorama") {
        if (typeof options.getSapDocumentPanorama !== "function") {
          sendJson(res, 501, { error: "SAP document panorama reader is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const rawType = (url.searchParams.get("type") ?? "PO").trim().toUpperCase();
        const docNumber = (url.searchParams.get("doc") ?? "").trim();
        const companyCode = (url.searchParams.get("bukrs") ?? "").trim() || void 0;
        const fiscalYear = (url.searchParams.get("gjahr") ?? "").trim() || void 0;
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (rawType !== "PO" && rawType !== "SO" && rawType !== "MATDOC" && rawType !== "FI") {
          sendJson(res, 400, { error: "Invalid query parameter: type must be PO | SO | MATDOC | FI" });
          return;
        }
        if (!docNumber) {
          sendJson(res, 400, { error: "Missing required query parameter: doc" });
          return;
        }
        const result = await options.getSapDocumentPanorama({
          serverName,
          docType: rawType,
          docNumber,
          ...companyCode ? { companyCode } : {},
          ...fiscalYear ? { fiscalYear } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/reverse-search") {
        if (typeof options.searchSapTablesByFieldText !== "function") {
          sendJson(res, 501, { error: "SAP reverse table search is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const keyword = (url.searchParams.get("q") ?? "").trim();
        const tablePrefix = (url.searchParams.get("prefix") ?? "").trim() || void 0;
        const rawLimit = Number(url.searchParams.get("limit"));
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!keyword) {
          sendJson(res, 400, { error: "Missing required query parameter: q" });
          return;
        }
        const result = await options.searchSapTablesByFieldText({
          serverName,
          keyword,
          ...tablePrefix ? { tablePrefix } : {},
          ...Number.isFinite(rawLimit) && rawLimit > 0 ? { limit: rawLimit } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/value-probe") {
        if (typeof options.probeSapValueAcrossTables !== "function") {
          sendJson(res, 501, { error: "SAP value probe is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverName = typeof body.serverName === "string" ? body.serverName.trim() : "";
        const value = typeof body.value === "string" ? body.value.trim() : "";
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing serverName" });
          return;
        }
        if (!value) {
          sendJson(res, 400, { error: "Missing required field: value" });
          return;
        }
        const tables = Array.isArray(body.tables) ? body.tables.filter((t) => typeof t === "string") : void 0;
        const result = await options.probeSapValueAcrossTables({
          serverName,
          value,
          ...tables && tables.length > 0 ? { tables } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/error-detective") {
        if (typeof options.investigateSapError !== "function") {
          sendJson(res, 501, { error: "SAP error detective is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverName = typeof body.serverName === "string" ? body.serverName.trim() : "";
        const messageInput = typeof body.messageInput === "string" ? body.messageInput.trim() : "";
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing serverName" });
          return;
        }
        if (!messageInput) {
          sendJson(res, 400, { error: "Missing required field: messageInput" });
          return;
        }
        const result = await options.investigateSapError({
          serverName,
          messageInput,
          ...typeof body.docNumber === "string" && body.docNumber.trim() ? { docNumber: body.docNumber.trim() } : {},
          ...typeof body.companyCode === "string" && body.companyCode.trim() ? { companyCode: body.companyCode.trim() } : {},
          ...typeof body.plant === "string" && body.plant.trim() ? { plant: body.plant.trim() } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/diag-context") {
        if (typeof options.getSapDiagContextOptions !== "function") {
          sendJson(res, 501, { error: "SAP diagnostic context is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing server" });
          return;
        }
        const result = await options.getSapDiagContextOptions({ serverName });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/program-texts") {
        if (typeof options.getSapProgramTexts !== "function") {
          sendJson(res, 501, { error: "SAP program texts endpoint is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const programName = (url.searchParams.get("program") ?? "").trim();
        const masterProgram = (url.searchParams.get("master") ?? "").trim() || void 0;
        const rawRefs = (url.searchParams.get("refs") ?? "").trim();
        const fieldRefs = rawRefs ? rawRefs.split(",").map((s) => s.trim()).filter(Boolean) : void 0;
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing server" });
          return;
        }
        if (!programName) {
          sendJson(res, 400, { error: "Missing required query parameter: program" });
          return;
        }
        const result = await options.getSapProgramTexts({
          serverName,
          programName,
          ...masterProgram ? { masterProgram } : {},
          ...fieldRefs && fieldRefs.length > 0 ? { fieldRefs } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/sandbox-options") {
        if (typeof options.getSapSandboxOptions !== "function") {
          sendJson(res, 501, { error: "SAP sandbox master options endpoint is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing server" });
          return;
        }
        const result = await options.getSapSandboxOptions({ serverName });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/sandbox-clone") {
        if (typeof options.cloneSapDocForSandbox !== "function") {
          sendJson(res, 501, { error: "SAP sandbox clone endpoint is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const kindRaw = (url.searchParams.get("kind") ?? "PO").trim().toUpperCase();
        const docNumber = (url.searchParams.get("doc") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing server" });
          return;
        }
        if (kindRaw !== "PO" && kindRaw !== "MAT" && kindRaw !== "PR") {
          sendJson(res, 400, { error: "Invalid clone kind (expected PO, MAT, or PR)" });
          return;
        }
        if (!docNumber) {
          sendJson(res, 400, { error: "Missing required query parameter: doc" });
          return;
        }
        const result = await options.cloneSapDocForSandbox({
          serverName,
          kind: kindRaw,
          docNumber
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/bapi-inspect") {
        if (typeof options.inspectSapBapi !== "function") {
          sendJson(res, 501, { error: "SAP BAPI inspect endpoint is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const functionName = (url.searchParams.get("name") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing server" });
          return;
        }
        if (!functionName) {
          sendJson(res, 400, { error: "Missing required query parameter: name" });
          return;
        }
        const result = await options.inspectSapBapi({ serverName, functionName });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/bapi-te-struct") {
        if (typeof options.getSapBapiTeStructure !== "function") {
          sendJson(res, 501, { error: "SAP BAPI TE structure endpoint is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const structureName = (url.searchParams.get("structure") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing server" });
          return;
        }
        if (!structureName) {
          sendJson(res, 400, { error: "Missing required query parameter: structure" });
          return;
        }
        const result = await options.getSapBapiTeStructure({ serverName, structureName });
        sendJson(res, 200, result);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/bapi-hydrate") {
        if (typeof options.hydrateSapBapiFromDoc !== "function") {
          sendJson(res, 501, { error: "SAP BAPI hydrate endpoint is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverName = typeof body.serverName === "string" ? body.serverName.trim() : "";
        const functionName = typeof body.functionName === "string" ? body.functionName.trim() : "";
        const docNumber = typeof body.docNumber === "string" ? body.docNumber.trim() : "";
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing serverName" });
          return;
        }
        if (!functionName || !docNumber) {
          sendJson(res, 400, { error: "Missing required fields: functionName, docNumber" });
          return;
        }
        const rawKind = typeof body.sourceKind === "string" ? body.sourceKind.trim().toUpperCase() : "";
        const validKinds = ["PO", "MATDOC", "PR", "MAT", "SO", "FI", "IV", "GENERIC"];
        const sourceKind = validKinds.includes(rawKind) ? rawKind : void 0;
        const result = await options.hydrateSapBapiFromDoc({
          serverName,
          functionName,
          docNumber,
          ...sourceKind ? { sourceKind } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/bapi-verify") {
        if (typeof options.verifySapBapi !== "function") {
          sendJson(res, 501, { error: "SAP BAPI verify endpoint is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverName = typeof body.serverName === "string" ? body.serverName.trim() : "";
        const functionName = typeof body.functionName === "string" ? body.functionName.trim() : "";
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing serverName" });
          return;
        }
        if (!functionName) {
          sendJson(res, 400, { error: "Missing required field: functionName" });
          return;
        }
        const modeRaw = typeof body.mode === "string" ? body.mode : "abap";
        const mode = modeRaw === "rfc" || modeRaw === "debug_rfc" ? modeRaw : "abap";
        const result = await options.verifySapBapi({
          serverName,
          functionName,
          ...body.params && typeof body.params === "object" && !Array.isArray(body.params) ? { params: body.params } : {},
          ...body.tables && typeof body.tables === "object" && !Array.isArray(body.tables) ? { tables: body.tables } : {},
          mode,
          ...typeof body.testRun === "boolean" ? { testRun: body.testRun } : {},
          ...typeof body.commit === "boolean" ? { commit: body.commit } : {},
          ...typeof body.verifyTable === "string" && body.verifyTable.trim() ? { verifyTable: body.verifyTable.trim() } : {},
          ...typeof body.verifyWhere === "string" && body.verifyWhere.trim() ? { verifyWhere: body.verifyWhere.trim() } : {},
          ...Array.isArray(body.extensionEntries) ? { extensionEntries: body.extensionEntries } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/flow-trace") {
        if (typeof options.traceSapAbapFlow !== "function") {
          sendJson(res, 501, { error: "SAP ABAP flow tracer is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverName = typeof body.serverName === "string" ? body.serverName.trim() : "";
        const sourceText = typeof body.sourceText === "string" ? body.sourceText : "";
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing serverName" });
          return;
        }
        if (!sourceText.trim()) {
          sendJson(res, 400, { error: "Missing required field: sourceText" });
          return;
        }
        const rawInputs = body.inputs && typeof body.inputs === "object" && !Array.isArray(body.inputs) ? Object.fromEntries(
          Object.entries(body.inputs).map(([k, v]) => [k, String(v ?? "")])
        ) : {};
        const result = await options.traceSapAbapFlow({
          serverName,
          objectName: typeof body.objectName === "string" && body.objectName.trim() ? body.objectName.trim() : "PROGRAM",
          ...typeof body.objectType === "string" && body.objectType.trim() ? { objectType: body.objectType.trim() } : {},
          sourceText,
          inputs: rawInputs,
          ...typeof body.entryUnitId === "string" && body.entryUnitId.trim() ? { entryUnitId: body.entryUnitId.trim() } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/missing-doc") {
        if (typeof options.diagnoseSapMissingDoc !== "function") {
          sendJson(res, 501, { error: "SAP missing-document funnel endpoint is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverName = typeof body.serverName === "string" ? body.serverName.trim() : "";
        const sourceText = typeof body.sourceText === "string" ? body.sourceText : "";
        const docValue = typeof body.docValue === "string" ? body.docValue.trim() : "";
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing serverName" });
          return;
        }
        if (!sourceText.trim() || !docValue) {
          sendJson(res, 400, { error: "Missing required fields: sourceText, docValue" });
          return;
        }
        const rawInputs = body.inputs && typeof body.inputs === "object" && !Array.isArray(body.inputs) ? Object.fromEntries(
          Object.entries(body.inputs).map(([k, v]) => [k, String(v ?? "")])
        ) : {};
        const result = await options.diagnoseSapMissingDoc({
          serverName,
          ...typeof body.objectName === "string" && body.objectName.trim() ? { objectName: body.objectName.trim() } : {},
          sourceText,
          docValue,
          inputs: rawInputs,
          ...typeof body.baseTable === "string" && body.baseTable.trim() ? { baseTable: body.baseTable.trim() } : {},
          ...typeof body.keyField === "string" && body.keyField.trim() ? { keyField: body.keyField.trim() } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/query") {
        if (typeof options.querySapTableData !== "function") {
          sendJson(res, 501, { error: "SAP business query is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverName = typeof body.serverName === "string" ? body.serverName.trim() : "";
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing serverName" });
          return;
        }
        const rawJoins = Array.isArray(body.joins) ? body.joins.filter(
          (j) => Boolean(j) && typeof j === "object" && typeof j.alias === "string" && typeof j.tableName === "string"
        ) : void 0;
        const result = await options.querySapTableData({
          serverName,
          ...typeof body.tableName === "string" ? { tableName: body.tableName } : {},
          ...rawJoins && rawJoins.length > 0 ? { joins: rawJoins } : {},
          ...typeof body.sql === "string" ? { sql: body.sql } : {},
          ...typeof body.whereClause === "string" ? { whereClause: body.whereClause } : {},
          ...Array.isArray(body.fields) ? { fields: body.fields.filter((f) => typeof f === "string") } : {},
          ...typeof body.maxRows === "number" ? { maxRows: body.maxRows } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/compare") {
        if (typeof options.compareSapTableData !== "function") {
          sendJson(res, 501, { error: "SAP cross-system compare is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverA = typeof body.serverA === "string" ? body.serverA.trim() : "";
        const serverB = typeof body.serverB === "string" ? body.serverB.trim() : "";
        const tableName = typeof body.tableName === "string" ? body.tableName.trim() : "";
        if (!serverA || !SAFE_SERVER_RE2.test(serverA) || !serverB || !SAFE_SERVER_RE2.test(serverB)) {
          sendJson(res, 400, { error: "Invalid or missing serverA / serverB" });
          return;
        }
        if (!tableName) {
          sendJson(res, 400, { error: "Missing required parameter: tableName" });
          return;
        }
        const result = await options.compareSapTableData({
          serverA,
          serverB,
          tableName,
          ...typeof body.whereClause === "string" ? { whereClause: body.whereClause } : {},
          ...Array.isArray(body.fields) ? { fields: body.fields.filter((f) => typeof f === "string") } : {},
          ...typeof body.maxRows === "number" ? { maxRows: body.maxRows } : {}
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/app-logs") {
        if (typeof options.listSapAppLogs !== "function") {
          sendJson(res, 501, { error: "SAP application log reader is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        const maxRaw = url.searchParams.get("limit");
        const maxParsed = maxRaw ? Number.parseInt(maxRaw, 10) : 20;
        const entries = await options.listSapAppLogs({
          serverName,
          object: (url.searchParams.get("object") ?? "").trim() || void 0,
          subObject: (url.searchParams.get("subObject") ?? "").trim() || void 0,
          program: (url.searchParams.get("program") ?? "").trim() || void 0,
          user: (url.searchParams.get("user") ?? "").trim() || void 0,
          since: (url.searchParams.get("since") ?? "").trim() || void 0,
          maxResults: Number.isFinite(maxParsed) ? maxParsed : 20
        });
        sendJson(res, 200, { entries });
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/jobs") {
        if (typeof options.listSapJobs !== "function") {
          sendJson(res, 501, { error: "SAP background job reader is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        const maxRaw = url.searchParams.get("limit");
        const maxParsed = maxRaw ? Number.parseInt(maxRaw, 10) : 20;
        const jobs = await options.listSapJobs({
          serverName,
          program: (url.searchParams.get("program") ?? "").trim() || void 0,
          user: (url.searchParams.get("user") ?? "").trim() || void 0,
          status: (url.searchParams.get("status") ?? "").trim() || void 0,
          since: (url.searchParams.get("since") ?? "").trim() || void 0,
          maxResults: Number.isFinite(maxParsed) ? maxParsed : 20
        });
        sendJson(res, 200, { jobs });
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/spool") {
        if (typeof options.readSapSpool !== "function") {
          sendJson(res, 501, { error: "SAP spool reader is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const spoolNumber = (url.searchParams.get("number") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!spoolNumber) {
          sendJson(res, 400, { error: "Missing required query parameter: number" });
          return;
        }
        const detail = await options.readSapSpool({ serverName, spoolNumber });
        sendJson(res, 200, detail);
        return;
      }
      if (method === "GET" && pathPart === "sap/biz/function-describe") {
        if (typeof options.describeSapFunction !== "function") {
          sendJson(res, 501, { error: "SAP function describe is not configured" });
          return;
        }
        const serverName = (url.searchParams.get("server") ?? "").trim();
        const functionName = (url.searchParams.get("name") ?? "").trim();
        if (!serverName || !SAFE_SERVER_RE2.test(serverName)) {
          sendJson(res, 400, { error: "Invalid or missing required query parameter: server" });
          return;
        }
        if (!functionName) {
          sendJson(res, 400, { error: "Missing required query parameter: name" });
          return;
        }
        const meta = await options.describeSapFunction({ serverName, functionName });
        sendJson(res, 200, meta);
        return;
      }
      if (method === "POST" && pathPart === "sap/biz/function-execute") {
        if (typeof options.executeSapFunction !== "function") {
          sendJson(res, 501, { error: "SAP function executor is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const serverName = typeof body.serverName === "string" ? body.serverName.trim() : "";
        const functionName = typeof body.functionName === "string" ? body.functionName.trim() : "";
        if (!serverName || !SAFE_SERVER_RE2.test(serverName) || !functionName) {
          sendJson(res, 400, { error: "Invalid or missing serverName / functionName" });
          return;
        }
        const mode = body.mode === "debug_rfc" || body.mode === "abap" ? body.mode : "rfc";
        const result = await options.executeSapFunction({
          serverName,
          functionName,
          params: body.params && typeof body.params === "object" && !Array.isArray(body.params) ? body.params : {},
          tables: body.tables && typeof body.tables === "object" && !Array.isArray(body.tables) ? body.tables : {},
          mode,
          testRun: body.testRun !== false,
          commit: Boolean(body.commit)
        });
        sendJson(res, 200, result);
        return;
      }
      if (method === "GET" && pathPart === "mcp/connections") {
        if (typeof options.listMcpConnections !== "function") {
          sendJson(res, 501, { error: "MCP connection manager is not configured" });
          return;
        }
        const list = await options.listMcpConnections();
        sendJson(res, 200, list);
        return;
      }
      if (method === "POST" && pathPart === "mcp/connections/upsert") {
        if (typeof options.upsertMcpConnection !== "function") {
          sendJson(res, 501, { error: "MCP connection manager is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const updated = await options.upsertMcpConnection(body);
        sendJson(res, 200, updated);
        return;
      }
      if (method === "POST" && pathPart === "mcp/connections/toggle") {
        if (typeof options.toggleMcpConnection !== "function") {
          sendJson(res, 501, { error: "MCP connection manager is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const id = typeof body.id === "string" ? body.id.trim() : "";
        if (!id) {
          sendJson(res, 400, { error: "Missing connection id" });
          return;
        }
        const updated = await options.toggleMcpConnection(id, Boolean(body.disabled));
        sendJson(res, 200, updated);
        return;
      }
      if (method === "POST" && pathPart === "mcp/connections/test") {
        if (typeof options.testMcpConnection !== "function") {
          sendJson(res, 501, { error: "MCP connection tester is not configured" });
          return;
        }
        let body = {};
        try {
          body = JSON.parse(await readBody(req) || "{}");
        } catch {
          sendJson(res, 400, { error: "Invalid JSON body" });
          return;
        }
        const resTest = await options.testMcpConnection({
          ...typeof body.id === "string" ? { id: body.id } : {},
          ...typeof body.serverName === "string" ? { serverName: body.serverName } : {},
          ...typeof body.sapUrl === "string" ? { sapUrl: body.sapUrl } : {},
          ...typeof body.sapUser === "string" ? { sapUser: body.sapUser } : {},
          ...typeof body.sapClient === "string" ? { sapClient: body.sapClient } : {},
          ...typeof body.sapLanguage === "string" ? { sapLanguage: body.sapLanguage } : {},
          ...typeof body.sapPassword === "string" ? { sapPassword: body.sapPassword } : {},
          ...typeof body.sapInsecure === "boolean" ? { sapInsecure: body.sapInsecure } : {}
        });
        sendJson(res, 200, resTest);
        return;
      }
      const mcpConnDeleteMatch = /^mcp\/connections\/([^/]+)$/.exec(pathPart);
      if (method === "DELETE" && mcpConnDeleteMatch) {
        if (typeof options.deleteMcpConnection !== "function") {
          sendJson(res, 501, { error: "MCP connection manager is not configured" });
          return;
        }
        const id = decodeURIComponent(mcpConnDeleteMatch[1]).trim();
        if (!id) {
          sendJson(res, 400, { error: "Missing connection id" });
          return;
        }
        const updated = await options.deleteMcpConnection(id);
        sendJson(res, 200, updated);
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
      const status = err && typeof err === "object" && "statusCode" in err && typeof err.statusCode === "number" ? err.statusCode : 500;
      sendJson(res, status, { error: err instanceof Error ? err.message : String(err) });
    }
  };
}

// src/shared/abap-flow-analyzer.ts
var SAP_TABLE_HINTS = {
  EKKO: "\u91C7\u8D2D\u8BA2\u5355\u62AC\u5934",
  EKPO: "\u91C7\u8D2D\u8BA2\u5355\u884C\u9879\u76EE",
  EKBE: "\u91C7\u8D2D\u8BA2\u5355\u5386\u53F2",
  EBAN: "\u91C7\u8D2D\u7533\u8BF7",
  MSEG: "\u7269\u6599\u51ED\u8BC1\u884C\u9879\u76EE",
  MKPF: "\u7269\u6599\u51ED\u8BC1\u62AC\u5934",
  MATDOC: "S/4 \u7269\u6599\u51ED\u8BC1",
  RBKP: "\u53D1\u7968\u51ED\u8BC1\u62AC\u5934",
  RSEG: "\u53D1\u7968\u51ED\u8BC1\u884C\u9879\u76EE",
  BKPF: "\u4F1A\u8BA1\u51ED\u8BC1\u62AC\u5934",
  BSEG: "\u4F1A\u8BA1\u51ED\u8BC1\u884C\u9879\u76EE",
  ACDOCA: "\u901A\u7528\u65E5\u8BB0\u8D26",
  VBAK: "\u9500\u552E\u8BA2\u5355\u62AC\u5934",
  VBAP: "\u9500\u552E\u8BA2\u5355\u884C\u9879\u76EE",
  LIKP: "\u4EA4\u8D27\u5355\u62AC\u5934",
  LIPS: "\u4EA4\u8D27\u5355\u884C\u9879\u76EE",
  VBRK: "\u5F00\u7968\u51ED\u8BC1\u62AC\u5934",
  VBRP: "\u5F00\u7968\u51ED\u8BC1\u884C\u9879\u76EE",
  MARA: "\u7269\u6599\u901A\u7528\u4E3B\u6570\u636E",
  MARC: "\u7269\u6599\u5DE5\u5382\u89C6\u56FE",
  MARD: "\u7269\u6599\u5E93\u5B58\u89C6\u56FE",
  MAKT: "\u7269\u6599\u77ED\u6587\u672C",
  MARM: "\u7269\u6599\u8BA1\u91CF\u5355\u4F4D",
  MBEW: "\u7269\u6599\u8BC4\u4F30\u89C6\u56FE",
  MVKE: "\u7269\u6599\u9500\u552E\u89C6\u56FE",
  MLAN: "\u7269\u6599\u7A0E\u52A1\u5206\u7C7B",
  QMAT: "\u7269\u6599\u68C0\u9A8C\u8BBE\u7F6E",
  MDMA: "\u7269\u6599 MRP \u8303\u56F4",
  MARV: "\u7269\u6599\u8D26\u671F\u63A7\u5236",
  LFA1: "\u4F9B\u5E94\u5546\u901A\u7528\u4E3B\u6570\u636E",
  LFB1: "\u4F9B\u5E94\u5546\u516C\u53F8\u4EE3\u7801\u89C6\u56FE",
  KNA1: "\u5BA2\u6237\u901A\u7528\u4E3B\u6570\u636E",
  KNB1: "\u5BA2\u6237\u516C\u53F8\u4EE3\u7801\u89C6\u56FE",
  T001: "\u516C\u53F8\u4EE3\u7801",
  T001B: "\u8D22\u52A1\u8FC7\u8D26\u671F\u95F4",
  T001W: "\u5DE5\u5382\u4E3B\u6570\u636E",
  T100: "\u7CFB\u7EDF\u6D88\u606F\u8868",
  WWWDATA: "SMW0 \u6A21\u677F\u5BF9\u8C61"
};
var SKIP_SQL_KEYWORDS = /* @__PURE__ */ new Set([
  "SINGLE",
  "DISTINCT",
  "INTO",
  "TABLE",
  "CORRESPONDING",
  "FIELDS",
  "OF",
  "WHERE",
  "CLIENT",
  "SPECIFIED",
  "BYPASSING",
  "BUFFER",
  "UP",
  "TO",
  "ROWS",
  "AS",
  "INNER",
  "LEFT",
  "OUTER",
  "RIGHT",
  "JOIN",
  "ON",
  "FOR",
  "ALL",
  "ENTRIES",
  "IN",
  "PACKAGE",
  "SIZE",
  "GROUP",
  "ORDER",
  "BY",
  "HAVING",
  "ENDSELECT",
  "SCREEN",
  "VALUES",
  "FROM",
  "SET",
  "LINE",
  "INDEX",
  "TRANSPORTING"
]);
var INTERNAL_VAR_PREFIX_RE = /^(?:[LGICEMRXP][TSWV]|WA|FS|ITAB|GTAB|LTAB|MTAB|RTAB|STAB|TAB|STR|ROW|REC|FLD|VAL|OUT|INP|TMP|S|T|W)_/i;
var UI_HELPER_UNIT_RE = /^(?:FRM_|F_)?(?:INIT_SCREEN|SET_SCREEN|MODIFY_SCREEN|SET_PF_STATUS|SET_STATUS|PF_STATUS|SET_TITLE|SET_HELP|F4_|APPEND_COL|BUILD_FIELDCAT|SET_FIELDCAT|FIELDCAT|SET_LAYOUT|REFRESH_DISPLAY|REFRESH_ALV|ADD_WARN|ADD_MSG|SET_MSG|ADD_OVF|CLR_X|CLEAR_|CONV_INPUT|FORMAT_|DOWNLOAD_EXCEL|DOWNLOAD_TEMPLATE|GET_FILENAME|SEL_FILE|SHOW_LOG|AT SELECTION-SCREEN)/i;
var UI_HELPER_FM_RE = /^(?:CONVERSION_EXIT_|F4IF_|DYNP_|POPUP_|SAPGUI_PROGRESS|GET_GLOBALS_FROM_SLVC|TB_LIMIT_WS_FILENAME|KD_GET_FILENAME|DOWNLOAD_WEB_OBJECT|GUI_DOWNLOAD|GUI_UPLOAD|WS_FILENAME|HELP_VALUES|ICON_CREATE|LVC_FIELDCATALOG|REUSE_ALV_FIELDCATALOG)/i;
function cleanMeaningfulComment(raw) {
  const cleaned = raw.replace(/^[*"]+\s*/, "").replace(/^&\s*/, "").replace(/^[-=─━*_+~#\s]+/, "").replace(/[-=─━*_+~#\s]+$/, "").trim();
  if (!cleaned) return null;
  if (/^[&*=─━\-_+~#\\/.\s]+$/.test(cleaned)) return null;
  if (/^(?:Form|Method|Function|Report|Include|Class|Text|Definitions?)\s+[A-Za-z0-9_\/~-]+$/i.test(cleaned)) {
    return null;
  }
  if (/^-->|^<--|^->|^<-/.test(cleaned)) return null;
  return cleaned.slice(0, 68);
}
function stripInlineComment(line) {
  let inSingle = false;
  let inTemplate = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inTemplate) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === "|" && !inSingle) {
      inTemplate = !inTemplate;
      continue;
    }
    if (ch === '"' && !inSingle && !inTemplate) {
      return {
        code: line.slice(0, i),
        inlineComment: cleanMeaningfulComment(line.slice(i + 1)) ?? void 0
      };
    }
  }
  return { code: line };
}
function splitAbapStatements(source) {
  const rawLines = source.split(/\r?\n/);
  const statements = [];
  let buf = "";
  let stmtStart = 0;
  let pendingComment = "";
  let currentComment = "";
  const flushStmt = (text, sLine, eLine, hint) => {
    const cleaned = text.replace(/\s+/g, " ").trim();
    if (!cleaned) return;
    statements.push({
      text: cleaned,
      startLine: sLine,
      endLine: eLine,
      ...hint ? { commentHint: hint } : {}
    });
  };
  for (let i = 0; i < rawLines.length; i += 1) {
    const lineNo = i + 1;
    const raw = rawLines[i];
    const trimmed = raw.trim();
    if (!trimmed) {
      if (!buf.trim()) pendingComment = "";
      continue;
    }
    if (raw.startsWith("*") || trimmed.startsWith('"')) {
      const meaningful = cleanMeaningfulComment(trimmed);
      if (meaningful) {
        pendingComment = meaningful;
      }
      continue;
    }
    const { code, inlineComment } = stripInlineComment(raw);
    if (!code.trim()) {
      if (inlineComment) pendingComment = inlineComment;
      continue;
    }
    let inSingle = false;
    let inTemplate = false;
    let segStart = 0;
    for (let j = 0; j < code.length; j += 1) {
      const ch = code[j];
      if (ch === "'" && !inTemplate) {
        inSingle = !inSingle;
        continue;
      }
      if (ch === "|" && !inSingle) {
        inTemplate = !inTemplate;
        continue;
      }
      if (ch === "." && !inSingle && !inTemplate) {
        const piece = code.slice(segStart, j);
        if (!buf.trim()) {
          stmtStart = lineNo;
          currentComment = pendingComment || inlineComment || "";
          pendingComment = "";
        }
        buf += " " + piece;
        flushStmt(buf, stmtStart, lineNo, currentComment || inlineComment);
        buf = "";
        currentComment = "";
        segStart = j + 1;
      }
    }
    const tail = code.slice(segStart);
    if (tail.trim()) {
      if (!buf.trim()) {
        stmtStart = lineNo;
        currentComment = pendingComment || inlineComment || "";
        pendingComment = "";
      }
      buf += " " + tail;
    }
  }
  if (buf.trim()) {
    flushStmt(buf, stmtStart || rawLines.length, rawLines.length, currentComment);
  }
  return statements;
}
function isLikelyInternalVar(name2) {
  const up = name2.toUpperCase();
  if (SKIP_SQL_KEYWORDS.has(up)) return true;
  if (up.startsWith("<") || up.startsWith("@") || up.includes("-") || up.includes("~")) return true;
  if (INTERNAL_VAR_PREFIX_RE.test(up)) return true;
  if (/^(?:SY|SCREEN|ME|SUPER|LO_|LR_|GO_|GR_|IV_|EV_|CV_|PV_|SV_|SO_|PO_)/i.test(up)) return true;
  return false;
}
function extractSelectTables(stmt) {
  const found = [];
  const seen = /* @__PURE__ */ new Set();
  const re = /\b(?:FROM|JOIN)\s+([A-Za-z_\/][A-Za-z0-9_\/]{1,29})\b/gi;
  let m;
  while ((m = re.exec(stmt)) !== null) {
    const tbl = m[1].toUpperCase();
    if (isLikelyInternalVar(tbl)) continue;
    if (!seen.has(tbl)) {
      seen.add(tbl);
      found.push(tbl);
    }
  }
  return found;
}
function extractWriteTable(stmt) {
  if (/\b(?:INTO\s+TABLE|INTO\s+DATA|INDEX\b|TRANSPORTING\b|ADJACENT\s+DUPLICATES|MODIFY\s+SCREEN|DELETE\s+SCREEN|INSERT\s+INITIAL\s+LINE|INSERT\s+LINES\s+OF|MODIFY\s+CURRENT\s+LINE|MODIFY\s+LINE)\b/i.test(
    stmt
  )) {
    return null;
  }
  let op = "";
  let candidate = "";
  const mInsert = /^INSERT\s+(?:INTO\s+)?([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\s+(?:FROM|VALUES|CLIENT)\b/i.exec(stmt);
  const mUpdate = /^UPDATE\s+([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\s+(?:SET|FROM|CLIENT)\b/i.exec(stmt);
  const mModify = /^MODIFY\s+([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\s+(?:FROM|CLIENT)\b/i.exec(stmt);
  const mDeleteFrom = /^DELETE\s+FROM\s+([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\b/i.exec(stmt);
  const mDeleteTab = /^DELETE\s+([A-Za-z_\/][A-Za-z0-9_\/]{2,29})\s+FROM\s+(?:TABLE\b|\S+)/i.exec(stmt);
  if (mInsert) {
    op = "INSERT";
    candidate = mInsert[1].toUpperCase();
  } else if (mUpdate) {
    op = "UPDATE";
    candidate = mUpdate[1].toUpperCase();
  } else if (mModify) {
    op = "MODIFY";
    candidate = mModify[1].toUpperCase();
  } else if (mDeleteFrom) {
    op = "DELETE";
    candidate = mDeleteFrom[1].toUpperCase();
  } else if (mDeleteTab) {
    op = "DELETE";
    candidate = mDeleteTab[1].toUpperCase();
  } else {
    return null;
  }
  if (isLikelyInternalVar(candidate)) return null;
  if (candidate === "REPORT" || candidate === "TEXTPOOL" || candidate === "MEMORY" || candidate === "DATASET") {
    return null;
  }
  return { op, table: candidate };
}
function extractErrorThrowInfo(stmt) {
  const m1 = /\bMESSAGE\s+([EAX])(\d{3})\(([^)]+)\)/i.exec(stmt);
  if (m1) {
    const cls = m1[3].trim().toUpperCase();
    return {
      code: `${cls} ${m1[2]}`,
      detail: `\u963B\u65AD\u62A5\u9519 (${m1[1].toUpperCase()}) \xB7 ${cls} ${m1[2]}`
    };
  }
  const m2 = /\bMESSAGE\s+ID\s+['"]?([^'"\s]+)['"]?\s+TYPE\s+['"]?([EAX])['"]?\s+NUMBER\s+['"]?(\d{3})['"]?/i.exec(stmt);
  if (m2) {
    const cls = m2[1].trim().toUpperCase();
    return {
      code: `${cls} ${m2[3]}`,
      detail: `\u963B\u65AD\u62A5\u9519 (${m2[2].toUpperCase()}) \xB7 ${cls} ${m2[3]}`
    };
  }
  const m3 = /\bMESSAGE\s+'([^']{1,60})'\s+TYPE\s+'([EAX])'/i.exec(stmt);
  if (m3) {
    return {
      code: `ERR(${m3[2].toUpperCase()})`,
      detail: m3[1]
    };
  }
  if (/^RAISE\s+EXCEPTION\b/i.test(stmt)) {
    const cls = /TYPE\s+([A-Za-z0-9_\/]+)/i.exec(stmt)?.[1]?.toUpperCase() ?? "EXCEPTION";
    return { code: cls, detail: `\u629B\u51FA\u7C7B\u5F02\u5E38 ${cls}` };
  }
  return null;
}
function summarizeWhere(stmt) {
  const m = /\bWHERE\s+(.+?)(?:\bINTO\b|\bGROUP\b|\bORDER\b|\bUP\s+TO\b|$)/i.exec(stmt);
  if (!m) return void 0;
  const cleaned = m[1].replace(/\s+/g, " ").trim();
  return cleaned.length > 52 ? `${cleaned.slice(0, 50)}\u2026` : cleaned;
}
function humanizeCondition(rawCond) {
  const c = rawCond.replace(/\s+/g, " ").trim();
  if (/^sy-subrc\s*(<>|NE)\s*0$/i.test(c)) return "\u67E5\u8868/\u8C03\u7528\u5931\u8D25 (sy-subrc <> 0)";
  if (/^sy-subrc\s*(=|EQ)\s*0$/i.test(c)) return "\u67E5\u8868/\u8C03\u7528\u6210\u529F (sy-subrc = 0)";
  const mInit = /^([A-Za-z0-9_\->~]+)\s+IS\s+INITIAL$/i.exec(c);
  if (mInit) return `${mInit[1]} \u4E3A\u7A7A`;
  const mNotInit = /^([A-Za-z0-9_\->~]+)\s+IS\s+NOT\s+INITIAL$/i.exec(c);
  if (mNotInit) return `${mNotInit[1]} \u975E\u7A7A`;
  return c.length > 54 ? `${c.slice(0, 52)}\u2026` : c;
}
function tableDisplaySubtitle(tbl) {
  if (SAP_TABLE_HINTS[tbl]) return SAP_TABLE_HINTS[tbl];
  if (/^(Z|Y)/i.test(tbl)) return "\u81EA\u5B9A\u4E49 Z* \u8868";
  return "SAP \u6570\u636E\u8868";
}
function isUiConditionNoise(cond) {
  const c = cond.trim();
  if (/\bscreen-/i.test(c)) return true;
  if (/^p_[a-z0-9_]+\s*=\s*(?:abap_true|'X'|abap_false|''|space)$/i.test(c)) return true;
  if (/^(?:lv_|gv_)?(?:col|row|idx|pos|line|flag|cnt|len|tabix|lines)\b/i.test(c)) return true;
  return false;
}
function analyzeAbapLogicFlow(sourceText, meta) {
  const rawLines = (sourceText || "").split(/\r?\n/);
  const stmts = splitAbapStatements(sourceText || "");
  const nodes = [];
  const edges = [];
  const units = [];
  const risks = [];
  const readTableNodes = /* @__PURE__ */ new Map();
  const writeTableNodes = /* @__PURE__ */ new Map();
  const bapiOutNodes = /* @__PURE__ */ new Map();
  const errorOutNodes = /* @__PURE__ */ new Map();
  let alvOutNode = null;
  const inputParams = [];
  const unitNameMap = /* @__PURE__ */ new Map();
  let preUnitIdx = 0;
  for (const st of stmts) {
    const mForm = /^FORM\s+([A-Za-z0-9_\/]+)/i.exec(st.text);
    if (mForm) {
      const uid = `unit-${++preUnitIdx}`;
      unitNameMap.set(mForm[1].toUpperCase(), uid);
      continue;
    }
    const mMeth = /^METHOD\s+([A-Za-z0-9_\/~]+)/i.exec(st.text);
    if (mMeth) {
      const uid = `unit-${++preUnitIdx}`;
      unitNameMap.set(mMeth[1].toUpperCase(), uid);
      const shortName = mMeth[1].includes("~") ? mMeth[1].split("~")[1] : mMeth[1];
      unitNameMap.set(shortName.toUpperCase(), uid);
      continue;
    }
    const mFunc = /^FUNCTION\s+([A-Za-z0-9_\/]+)/i.exec(st.text);
    if (mFunc) {
      const uid = `unit-${++preUnitIdx}`;
      unitNameMap.set(mFunc[1].toUpperCase(), uid);
    }
  }
  let seq = 0;
  const nextId = (prefix) => `${prefix}-${++seq}`;
  const activeUnitRef = { current: null };
  let lastCenterNodeId = null;
  let lastBranchNodeId = null;
  let depth = 0;
  let inLoopDepth = 0;
  const isBadiOrExit = /(?:BADI|EXIT_SAP|ZCL_.*BADI|^ZX[A-Z0-9_]+)/i.test(meta.objectName) || /\b(?:INTERFACE|METHOD)\s+IF_EX_[A-Z0-9_]+|\bENHANCEMENT\s+\d+\b/i.test(sourceText);
  const ensureMainUnit = (line) => {
    if (activeUnitRef.current) return activeUnitRef.current;
    const u = {
      id: "unit-main",
      name: meta.objectName || "MAIN",
      kind: "MAIN",
      category: "business",
      startLine: line,
      endLine: line,
      nodeCount: 0,
      coreNodeCount: 0,
      readTables: [],
      writeTables: [],
      bapiCalls: [],
      throws: [],
      callsUnits: []
    };
    units.push(u);
    activeUnitRef.current = u;
    const entryNode = {
      id: nextId("entry"),
      lane: "center",
      kind: "entry",
      title: `\u4E3B\u7A0B\u5E8F\u5165\u53E3 ${meta.objectName || "MAIN"}`,
      badge: meta.objectType || "PROG",
      unitId: u.id,
      depth: 0,
      startLine: line,
      endLine: line
    };
    nodes.push(entryNode);
    u.nodeCount += 1;
    u.coreNodeCount += 1;
    lastCenterNodeId = entryNode.id;
    return u;
  };
  const startNewUnit = (name2, kind, startLine, endLine, hint) => {
    const cleanUpper = name2.toUpperCase();
    const id = unitNameMap.get(cleanUpper) ?? nextId("unit");
    const u = {
      id,
      name: name2,
      kind,
      ...hint ? { comment: hint } : {},
      category: UI_HELPER_UNIT_RE.test(cleanUpper) ? "utility" : "business",
      startLine,
      endLine,
      nodeCount: 0,
      coreNodeCount: 0,
      readTables: [],
      writeTables: [],
      bapiCalls: [],
      throws: [],
      callsUnits: []
    };
    units.push(u);
    activeUnitRef.current = u;
    depth = 0;
    inLoopDepth = 0;
    lastBranchNodeId = null;
    const entryNode = {
      id: nextId("entry"),
      lane: "center",
      kind: "entry",
      title: `${kind === "EVENT" ? "" : `${kind} `}${name2}`.trim(),
      subtitle: hint,
      badge: kind,
      unitId: u.id,
      depth: 0,
      startLine,
      endLine
    };
    nodes.push(entryNode);
    u.nodeCount += 1;
    u.coreNodeCount += 1;
    lastCenterNodeId = entryNode.id;
  };
  const addUnique = (arr, val) => {
    if (val && !arr.includes(val)) arr.push(val);
  };
  const addCenterNode = (nodeData, edgeKind = "flow", edgeLabel, fromOverride) => {
    const unit = ensureMainUnit(nodeData.startLine);
    const node = {
      id: nextId(nodeData.kind),
      lane: "center",
      unitId: unit.id,
      depth,
      ...nodeData
    };
    nodes.push(node);
    unit.nodeCount += 1;
    if (!node.isNoise) unit.coreNodeCount += 1;
    unit.endLine = Math.max(unit.endLine, node.endLine);
    const src = fromOverride !== void 0 ? fromOverride : lastCenterNodeId;
    if (src) {
      edges.push({
        id: nextId("edge"),
        from: src,
        to: node.id,
        kind: edgeKind,
        ...edgeLabel ? { label: edgeLabel } : {}
      });
    }
    if (node.kind !== "throw") {
      lastCenterNodeId = node.id;
    }
    return node;
  };
  const ensureReadTable = (tbl, line) => {
    let existing = readTableNodes.get(tbl);
    if (!existing) {
      existing = {
        id: nextId("readtbl"),
        lane: "left",
        kind: "table_read",
        title: tbl,
        subtitle: tableDisplaySubtitle(tbl),
        badge: /^(Z|Y)/i.test(tbl) ? "Z\u8868" : "READ",
        startLine: line,
        endLine: line,
        tables: [tbl]
      };
      readTableNodes.set(tbl, existing);
      nodes.push(existing);
    }
    return existing;
  };
  const ensureWriteTable = (tbl, op, line) => {
    let existing = writeTableNodes.get(tbl);
    if (!existing) {
      existing = {
        id: nextId("writetbl"),
        lane: "right",
        kind: "table_write",
        title: tbl,
        subtitle: `${op} \xB7 ${tableDisplaySubtitle(tbl)}`,
        badge: op,
        startLine: line,
        endLine: line,
        tables: [tbl]
      };
      writeTableNodes.set(tbl, existing);
      nodes.push(existing);
    }
    return existing;
  };
  const ensureBapiOut = (fnName, line, badge, isNoise) => {
    let existing = bapiOutNodes.get(fnName);
    if (!existing) {
      existing = {
        id: nextId("bapiout"),
        lane: "right",
        kind: "bapi_out",
        title: fnName,
        subtitle: badge === "BAPI" ? "\u6807\u51C6\u4E1A\u52A1\u63A5\u53E3" : badge === "Z\u51FD\u6570" ? "\u81EA\u5B9A\u4E49\u51FD\u6570 / \u63A5\u53E3" : "\u5916\u90E8\u529F\u80FD\u6A21\u5757",
        badge,
        startLine: line,
        endLine: line,
        ...isNoise ? { isNoise: true } : {}
      };
      bapiOutNodes.set(fnName, existing);
      nodes.push(existing);
    }
    return existing;
  };
  const ensureErrorOut = (code, detail, line) => {
    let existing = errorOutNodes.get(code);
    if (!existing) {
      existing = {
        id: nextId("errout"),
        lane: "right",
        kind: "error_out",
        title: code,
        subtitle: detail,
        badge: "\u62A5\u9519\u62E6\u622A",
        messageCode: code,
        startLine: line,
        endLine: line
      };
      errorOutNodes.set(code, existing);
      nodes.push(existing);
    }
    return existing;
  };
  const stats = {
    readTables: 0,
    writeTables: 0,
    calls: 0,
    throws: 0,
    branches: 0,
    loops: 0,
    businessUnits: 0,
    utilityUnits: 0
  };
  for (const st of stmts) {
    const t = st.text;
    const mParam = /^PARAMETERS?\s*:?\s*([A-Za-z0-9_\/]+)/i.exec(t);
    if (mParam) {
      inputParams.push({ name: mParam[1].toUpperCase(), kind: "PARAM", line: st.startLine });
      continue;
    }
    const mSelOpt = /^SELECT-OPTIONS?\s*:?\s*([A-Za-z0-9_\/]+)/i.exec(t);
    if (mSelOpt) {
      inputParams.push({ name: mSelOpt[1].toUpperCase(), kind: "SELOPT", line: st.startLine });
      continue;
    }
    const mStartSel = /^(START-OF-SELECTION|AT\s+SELECTION-SCREEN|INITIALIZATION)\b/i.exec(t);
    if (mStartSel) {
      startNewUnit(mStartSel[1].toUpperCase().replace(/\s+/g, " "), "EVENT", st.startLine, st.endLine, st.commentHint);
      continue;
    }
    const mForm = /^FORM\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mForm) {
      startNewUnit(mForm[1].toUpperCase(), "FORM", st.startLine, st.endLine, st.commentHint);
      continue;
    }
    const mMethod = /^METHOD\s+([A-Za-z0-9_\/~]+)/i.exec(t);
    if (mMethod) {
      startNewUnit(mMethod[1].toUpperCase(), "METHOD", st.startLine, st.endLine, st.commentHint);
      continue;
    }
    const mFunc = /^FUNCTION\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mFunc) {
      startNewUnit(mFunc[1].toUpperCase(), "FUNCTION", st.startLine, st.endLine, st.commentHint);
      continue;
    }
    if (/^(ENDFORM|ENDMETHOD|ENDFUNCTION)\b/i.test(t)) {
      if (activeUnitRef.current) activeUnitRef.current.endLine = st.endLine;
      depth = 0;
      inLoopDepth = 0;
      lastBranchNodeId = null;
      continue;
    }
    if (/^(ENDIF|ENDCASE)\b/i.test(t)) {
      depth = Math.max(0, depth - 1);
      lastBranchNodeId = null;
      continue;
    }
    if (/^ENDLOOP\b/i.test(t)) {
      depth = Math.max(0, depth - 1);
      inLoopDepth = Math.max(0, inLoopDepth - 1);
      continue;
    }
    if (/^SELECT\b/i.test(t) && !/^SELECT-OPTIONS\b/i.test(t)) {
      const tables = extractSelectTables(t);
      if (tables.length > 0) {
        const whereTxt = summarizeWhere(t);
        const isSingle = /^SELECT\s+SINGLE\b/i.test(t);
        const inLoopWarn = inLoopDepth > 0;
        const qNode = addCenterNode({
          kind: "query",
          title: st.commentHint || `\u67E5\u8BE2 ${tables.join(" + ")}`,
          subtitle: whereTxt ? `WHERE ${whereTxt}` : isSingle ? "\u5355\u6761\u7CBE\u786E\u67E5\u8BE2" : "\u6279\u91CF\u8BFB\u53D6\u5185\u8868",
          badge: isSingle ? "SELECT 1" : "SELECT",
          startLine: st.startLine,
          endLine: st.endLine,
          codePreview: t.slice(0, 120),
          tables,
          ...inLoopWarn ? { riskHint: "\u5FAA\u73AF\u5185\u67E5\u5E93 (SELECT in LOOP)" } : {}
        });
        for (const tbl of tables) {
          const leftTbl = ensureReadTable(tbl, st.startLine);
          if (activeUnitRef.current) addUnique(activeUnitRef.current.readTables, tbl);
          edges.push({
            id: nextId("edge"),
            from: leftTbl.id,
            to: qNode.id,
            kind: "read"
          });
        }
        if (inLoopWarn) {
          risks.push({
            id: nextId("risk"),
            severity: "warn",
            title: `\u5FAA\u73AF\u5185\u67E5\u5E93\uFF1A${tables.join(", ")}`,
            detail: `\u7B2C ${st.startLine} \u884C\u5728 LOOP \u5FAA\u73AF\u4F53\u5185\u6267\u884C\u6570\u636E\u5E93 SELECT\uFF0C\u6570\u636E\u91CF\u5927\u65F6\u5B58\u5728\u6027\u80FD\u74F6\u9888\uFF0C\u5EFA\u8BAE\u6539\u4E3A FOR ALL ENTRIES IN \u6279\u91CF\u9884\u53D6\u3002`,
            line: st.startLine,
            nodeId: qNode.id,
            unitId: activeUnitRef.current?.id
          });
        }
      }
      continue;
    }
    const mReadTab = /^READ\s+TABLE\s+([A-Za-z0-9_\->~]+)\b.*?\bWITH\s+(?:TABLE\s+)?KEY\s+(.+)$/i.exec(t);
    if (mReadTab) {
      const tabName = mReadTab[1].toUpperCase();
      const isUiTab = /^(?:LT_|GT_)?(?:FCAT|FIELDCAT|SORT|FILTER|EVENTS|EXCL|TOOLBAR|SCREEN)/i.test(tabName);
      const keyClause = mReadTab[2].replace(/\b(?:BINARY\s+SEARCH|TRANSPORTING\b.*|COMPARING\b.*|INTO\b.*|ASSIGNING\b.*)$/i, "").trim();
      addCenterNode({
        kind: "query",
        title: st.commentHint || `\u5339\u914D\u5185\u8868 ${tabName}`,
        subtitle: keyClause ? `KEY ${keyClause.slice(0, 50)}` : `READ TABLE ${tabName}`,
        badge: "READ",
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...isUiTab ? { isNoise: true } : {}
      });
      continue;
    }
    const mLoop = /^LOOP\s+AT\s+([A-Za-z0-9_\->~]+)/i.exec(t);
    if (mLoop) {
      const targetVar = mLoop[1].toUpperCase();
      const isScreenLoop = targetVar === "SCREEN";
      if (!isScreenLoop) stats.loops += 1;
      addCenterNode({
        kind: "loop",
        title: st.commentHint || `\u904D\u5386 ${mLoop[1]}`,
        subtitle: t.length > 68 ? `${t.slice(0, 66)}\u2026` : t,
        badge: "LOOP",
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...isScreenLoop ? { isNoise: true } : {}
      });
      depth = Math.min(3, depth + 1);
      if (!isScreenLoop) inLoopDepth += 1;
      continue;
    }
    const mIf = /^(IF|ELSEIF)\s+(.+)/i.exec(t);
    if (mIf) {
      const isElseIf = mIf[1].toUpperCase() === "ELSEIF";
      const noisy = isUiConditionNoise(mIf[2]);
      if (!noisy) stats.branches += 1;
      const bNode = addCenterNode(
        {
          kind: "branch",
          title: st.commentHint || humanizeCondition(mIf[2]),
          subtitle: mIf[2].length > 58 ? `${mIf[2].slice(0, 56)}\u2026` : mIf[2],
          badge: mIf[1].toUpperCase(),
          startLine: st.startLine,
          endLine: st.endLine,
          codePreview: t.slice(0, 120),
          ...noisy ? { isNoise: true } : {}
        },
        isElseIf ? "branch_false" : "flow",
        isElseIf ? "\u5426\u5219\u82E5" : void 0
      );
      lastBranchNodeId = bNode.id;
      if (!isElseIf) depth = Math.min(3, depth + 1);
      continue;
    }
    const mCase = /^CASE\s+(.+)/i.exec(t);
    if (mCase) {
      const noisy = isUiConditionNoise(mCase[1]);
      if (!noisy) stats.branches += 1;
      const bNode = addCenterNode({
        kind: "branch",
        title: st.commentHint || `\u5206\u6D41\u5224\u65AD ${mCase[1]}`,
        subtitle: `CASE ${mCase[1]}`,
        badge: "CASE",
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...noisy ? { isNoise: true } : {}
      });
      lastBranchNodeId = bNode.id;
      depth = Math.min(3, depth + 1);
      continue;
    }
    const mCheck = /^CHECK\s+(.+)/i.exec(t);
    if (mCheck) {
      const noisy = isUiConditionNoise(mCheck[1]);
      if (!noisy) stats.branches += 1;
      const bNode = addCenterNode({
        kind: "branch",
        title: st.commentHint || `\u524D\u7F6E\u653E\u884C\uFF1A${humanizeCondition(mCheck[1])}`,
        subtitle: `\u4E0D\u6EE1\u8DB3\u5219\u8DF3\u8FC7\u540E\u7EED\u903B\u8F91`,
        badge: "CHECK",
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...noisy ? { isNoise: true } : {}
      });
      lastBranchNodeId = bNode.id;
      continue;
    }
    if (/^(MESSAGE|RAISE\s+EXCEPTION)\b/i.test(t)) {
      const msg = extractErrorThrowInfo(t);
      if (msg) {
        stats.throws += 1;
        if (activeUnitRef.current) addUnique(activeUnitRef.current.throws, msg.code);
        const fromId = lastBranchNodeId || lastCenterNodeId;
        const throwNode = addCenterNode(
          {
            kind: "throw",
            title: st.commentHint || `\u62E6\u622A\u62A5\u9519 ${msg.code}`,
            subtitle: msg.detail,
            badge: msg.code,
            messageCode: msg.code,
            startLine: st.startLine,
            endLine: st.endLine,
            codePreview: t.slice(0, 120)
          },
          "error",
          lastBranchNodeId ? "\u89E6\u53D1\u5F02\u5E38" : void 0,
          fromId
        );
        const errOut = ensureErrorOut(msg.code, st.commentHint || msg.detail, st.startLine);
        edges.push({
          id: nextId("edge"),
          from: throwNode.id,
          to: errOut.id,
          kind: "error"
        });
      }
      continue;
    }
    const mCallFn = /^CALL\s+FUNCTION\s+'([^']+)'/i.exec(t);
    if (mCallFn) {
      const fnName = mCallFn[1].toUpperCase();
      if (/^CONVERSION_EXIT_/.test(fnName) && !st.commentHint) {
        continue;
      }
      const isBapi = fnName.startsWith("BAPI_");
      const isAlv = fnName.includes("ALV_GRID") || fnName.includes("ALV_LIST");
      const isCustom = /^(Z|Y)/.test(fnName);
      const isUiHelperFm = !isBapi && !isAlv && !isCustom && UI_HELPER_FM_RE.test(fnName);
      const badge = isAlv ? "ALV" : isBapi ? "BAPI" : isCustom ? "Z\u51FD\u6570" : "FM";
      if (!isUiHelperFm) stats.calls += 1;
      const cNode = addCenterNode({
        kind: isAlv ? "output" : "call",
        title: st.commentHint || `\u8C03\u7528 ${fnName}`,
        subtitle: isBapi ? "\u6807\u51C6\u4E1A\u52A1 BAPI" : isAlv ? "\u5C55\u793A ALV \u62A5\u8868" : `CALL FUNCTION '${fnName}'`,
        badge,
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...isUiHelperFm ? { isNoise: true } : {}
      });
      if (isAlv) {
        if (activeUnitRef.current) activeUnitRef.current.hasAlv = true;
        if (!alvOutNode) {
          alvOutNode = {
            id: nextId("alvout"),
            lane: "right",
            kind: "alv_out",
            title: "ALV \u62A5\u8868\u8F93\u51FA",
            subtitle: fnName,
            badge: "OUTPUT",
            startLine: st.startLine,
            endLine: st.endLine
          };
          nodes.push(alvOutNode);
        }
        edges.push({ id: nextId("edge"), from: cNode.id, to: alvOutNode.id, kind: "call" });
      } else {
        if (activeUnitRef.current && !isUiHelperFm) {
          addUnique(activeUnitRef.current.bapiCalls, fnName);
        }
        const outNode = ensureBapiOut(fnName, st.startLine, badge, isUiHelperFm);
        edges.push({ id: nextId("edge"), from: cNode.id, to: outNode.id, kind: "call" });
      }
      continue;
    }
    const mPerf = /^PERFORM\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mPerf) {
      const formName = mPerf[1].toUpperCase();
      const targetUnitId = unitNameMap.get(formName);
      const noisy = UI_HELPER_UNIT_RE.test(formName);
      if (!noisy) stats.calls += 1;
      if (activeUnitRef.current && targetUnitId && targetUnitId !== activeUnitRef.current.id) {
        addUnique(activeUnitRef.current.callsUnits, targetUnitId);
      }
      addCenterNode({
        kind: "call",
        title: st.commentHint || `\u5B50\u4F8B\u7A0B ${formName}`,
        subtitle: targetUnitId ? "\u70B9\u51FB\u8FDB\u5165\u8BE5 FORM \u6D41\u7A0B" : `PERFORM ${formName}`,
        badge: "PERFORM",
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...targetUnitId ? { targetUnitId } : {},
        ...noisy ? { isNoise: true } : {}
      });
      continue;
    }
    if (/CL_SALV_TABLE\s*=>\s*FACTORY/i.test(t) || /SET_TABLE_FOR_FIRST_DISPLAY/i.test(t)) {
      if (activeUnitRef.current) activeUnitRef.current.hasAlv = true;
      const oNode = addCenterNode({
        kind: "output",
        title: st.commentHint || "\u5C55\u793A ALV \u5217\u8868\u7ED3\u679C",
        subtitle: "CL_SALV_TABLE / ALV Grid",
        badge: "ALV",
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120)
      });
      if (!alvOutNode) {
        alvOutNode = {
          id: nextId("alvout"),
          lane: "right",
          kind: "alv_out",
          title: "ALV \u62A5\u8868\u8F93\u51FA",
          subtitle: "\u4EA4\u4E92\u5F0F\u5217\u8868\u5C55\u793A",
          badge: "OUTPUT",
          startLine: st.startLine,
          endLine: st.endLine
        };
        nodes.push(alvOutNode);
      }
      edges.push({ id: nextId("edge"), from: oNode.id, to: alvOutNode.id, kind: "call" });
      continue;
    }
    const mIntMeth = /^(?:CALL\s+METHOD\s+)?(?:ME->)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/i.exec(t);
    if (mIntMeth) {
      const mUpper = mIntMeth[1].toUpperCase();
      const targetUnitId = unitNameMap.get(mUpper);
      if (targetUnitId && targetUnitId !== activeUnitRef.current?.id) {
        stats.calls += 1;
        if (activeUnitRef.current) addUnique(activeUnitRef.current.callsUnits, targetUnitId);
        addCenterNode({
          kind: "call",
          title: st.commentHint || `\u8C03\u7528\u65B9\u6CD5 ${mUpper}`,
          subtitle: "\u70B9\u51FB\u8FDB\u5165\u8BE5\u65B9\u6CD5\u6D41\u7A0B",
          badge: "METHOD",
          startLine: st.startLine,
          endLine: st.endLine,
          codePreview: t.slice(0, 120),
          targetUnitId
        });
        continue;
      }
    }
    if (/^(INSERT|UPDATE|MODIFY|DELETE)\b/i.test(t)) {
      const w = extractWriteTable(t);
      if (w) {
        if (activeUnitRef.current) addUnique(activeUnitRef.current.writeTables, w.table);
        const wNode = addCenterNode({
          kind: "write",
          title: st.commentHint || `${w.op} \u5199\u5165 ${w.table}`,
          subtitle: `\u843D\u5E93\u66F4\u65B0\u8868 ${w.table}`,
          badge: w.op,
          startLine: st.startLine,
          endLine: st.endLine,
          codePreview: t.slice(0, 120),
          tables: [w.table]
        });
        const rightTbl = ensureWriteTable(w.table, w.op, st.startLine);
        edges.push({
          id: nextId("edge"),
          from: wNode.id,
          to: rightTbl.id,
          kind: "write"
        });
      }
      continue;
    }
    if (/^(COMMIT|ROLLBACK)\s+WORK\b/i.test(t)) {
      const isCommit = /^COMMIT/i.test(t);
      const cNode = addCenterNode({
        kind: isCommit ? "write" : "throw",
        title: isCommit ? "\u63D0\u4EA4\u6570\u636E\u5E93\u4E8B\u52A1 (COMMIT WORK)" : "\u56DE\u6EDA\u6570\u636E\u5E93\u4E8B\u52A1 (ROLLBACK WORK)",
        subtitle: isCommit ? "\u6301\u4E45\u5316\u524D\u7F6E\u53D8\u66F4" : "\u5F02\u5E38\u56DE\u9000\u53D8\u66F4",
        badge: isCommit ? "COMMIT" : "ROLLBACK",
        startLine: st.startLine,
        endLine: st.endLine,
        codePreview: t.slice(0, 120),
        ...isCommit && isBadiOrExit ? { riskHint: "\u589E\u5F3A/BAdI \u4E2D\u663E\u5F0F COMMIT WORK" } : {}
      });
      if (isCommit && isBadiOrExit) {
        risks.push({
          id: nextId("risk"),
          severity: "err",
          title: "\u589E\u5F3A\u4E2D\u51FA\u73B0\u663E\u5F0F COMMIT WORK",
          detail: `\u7B2C ${st.startLine} \u884C\u5728 BAdI/\u589E\u5F3A\u5BF9\u8C61\u5185\u6267\u884C COMMIT WORK\uFF0C\u6781\u6613\u7834\u574F SAP \u6807\u51C6 LUW \u4E8B\u52A1\u4E00\u81F4\u6027\u5BFC\u81F4\u6570\u636E\u6495\u88C2\u3002`,
          line: st.startLine,
          nodeId: cNode.id,
          unitId: activeUnitRef.current?.id
        });
      }
      continue;
    }
  }
  for (const u of units) {
    const hasCoreWork = u.readTables.length > 0 || u.writeTables.length > 0 || u.bapiCalls.length > 0 || u.throws.length > 0 || Boolean(u.hasAlv) || u.callsUnits.length > 0;
    if (UI_HELPER_UNIT_RE.test(u.name) && u.readTables.length === 0 && u.writeTables.length === 0 && u.bapiCalls.length === 0) {
      u.category = "utility";
    } else if (!hasCoreWork) {
      u.category = "utility";
    } else {
      u.category = "business";
    }
  }
  if (inputParams.length > 0) {
    const paramNames = inputParams.slice(0, 6).map((p) => p.name).join(", ");
    const inpNode = {
      id: nextId("input"),
      lane: "left",
      kind: "input",
      title: `\u9009\u62E9\u5C4F\u5E55\u53C2\u6570 (${inputParams.length})`,
      subtitle: inputParams.length > 6 ? `${paramNames} \u7B49` : paramNames,
      badge: "INPUT",
      startLine: inputParams[0].line,
      endLine: inputParams[inputParams.length - 1].line
    };
    nodes.unshift(inpNode);
    const firstEntry = nodes.find((n) => n.lane === "center" && n.kind === "entry");
    if (firstEntry) {
      edges.push({
        id: nextId("edge"),
        from: inpNode.id,
        to: firstEntry.id,
        kind: "read"
      });
    }
  }
  stats.readTables = readTableNodes.size;
  stats.writeTables = writeTableNodes.size;
  stats.businessUnits = units.filter((u) => u.category === "business").length;
  stats.utilityUnits = units.filter((u) => u.category === "utility").length;
  return {
    objectName: meta.objectName,
    objectType: meta.objectType || "PROG",
    ...meta.serverName ? { serverName: meta.serverName } : {},
    ...meta.isDemo ? { isDemo: true } : {},
    totalLines: rawLines.length,
    units,
    nodes,
    edges,
    risks,
    stats
  };
}

// src/shared/sap-business-guards.ts
var SAFE_TABLE_NAME_RE = /^[A-Z0-9_/$~-]+$/;
var MAX_BUSINESS_QUERY_ROWS = 500;
var MAX_LARGE_TABLE_UNFILTERED_ROWS = 50;
var LARGE_TRANSACTION_TABLES = /* @__PURE__ */ new Set([
  "ACDOCA",
  "BSEG",
  "BKPF",
  "MSEG",
  "MKPF",
  "MATDOC",
  "VBAK",
  "VBAP",
  "EKKO",
  "EKPO",
  "LIPS",
  "LIKP",
  "VBRK",
  "VBRP",
  "GLPCA",
  "COEP",
  "FMIFIIT",
  "BALDAT",
  "CDHDR",
  "CDPOS"
]);
var FORBIDDEN_SQL_KEYWORD_RE = /\b(INSERT|UPDATE|DELETE|MODIFY|UPSERT|DROP|ALTER|CREATE|TRUNCATE|MERGE|COMMIT|ROLLBACK|EXEC|EXECUTE|GRANT|REVOKE|CALL)\b/i;
function stripSingleQuotedLiterals(sql) {
  return sql.replace(/'(?:''|[^'])*'/g, "''");
}
function validateReadOnlySelectSql(rawSql, opts = {}) {
  let trimmed = String(rawSql ?? "").trim();
  if (!trimmed) {
    throw new Error("SQL \u67E5\u8BE2\u8BED\u53E5\u4E0D\u80FD\u4E3A\u7A7A");
  }
  trimmed = trimmed.replace(/;+\s*$/, "").trim();
  if (!/^SELECT\s+/i.test(trimmed)) {
    throw new Error("\u4E1A\u52A1\u67E5\u8BE2\u4EC5\u5141\u8BB8\u53EA\u8BFB SELECT \u8BED\u53E5");
  }
  const scrubbed = stripSingleQuotedLiterals(trimmed);
  if (scrubbed.includes(";")) {
    throw new Error("\u7981\u6B62\u6267\u884C\u591A\u6761 SQL \u8BED\u53E5");
  }
  if (/--|\/\*/.test(scrubbed)) {
    throw new Error("\u4E1A\u52A1\u67E5\u8BE2\u4E0D\u652F\u6301 SQL \u6CE8\u91CA\u7B26\uFF08-- \u6216 /* */\uFF09");
  }
  const forbidden = FORBIDDEN_SQL_KEYWORD_RE.exec(scrubbed);
  if (forbidden) {
    throw new Error(`\u4E1A\u52A1\u67E5\u8BE2\u68C0\u6D4B\u5230\u975E\u53EA\u8BFB\u5173\u952E\u5B57\uFF1A${forbidden[1].toUpperCase()}`);
  }
  const fromMatch = /\bFROM\s+([A-Z0-9_/$~-]+)/i.exec(scrubbed);
  const detectedTable = (opts.tableName || fromMatch?.[1] || "").trim().toUpperCase() || void 0;
  const referencedTables = /* @__PURE__ */ new Set();
  if (detectedTable) referencedTables.add(detectedTable);
  const tableRefRe = /\b(?:FROM|JOIN)\s+([A-Z0-9_/$~-]+)/gi;
  let tblMatch;
  while ((tblMatch = tableRefRe.exec(scrubbed)) !== null) {
    const tbl = tblMatch[1]?.trim().toUpperCase();
    if (tbl) referencedTables.add(tbl);
  }
  const requestedMax = typeof opts.maxRows === "number" && Number.isFinite(opts.maxRows) ? Math.floor(opts.maxRows) : 100;
  const maxRows = Math.min(MAX_BUSINESS_QUERY_ROWS, Math.max(1, requestedMax));
  const hasWhere = /\bWHERE\b/i.test(scrubbed);
  const largeHit = Array.from(referencedTables).find((t) => LARGE_TRANSACTION_TABLES.has(t));
  if (largeHit && !hasWhere && maxRows > MAX_LARGE_TABLE_UNFILTERED_ROWS) {
    throw new Error(
      `\u5927\u8868 ${largeHit} \u672A\u8BBE\u7F6E WHERE \u6761\u4EF6\u65F6\u6700\u591A\u53EA\u5141\u8BB8\u67E5\u8BE2 ${MAX_LARGE_TABLE_UNFILTERED_ROWS} \u884C\uFF0C\u8BF7\u8865\u5145\u8FC7\u6EE4\u6761\u4EF6\u6216\u8C03\u5C0F\u884C\u6570`
    );
  }
  return {
    sql: trimmed,
    maxRows,
    ...detectedTable ? { tableName: detectedTable } : {}
  };
}
function isWriteExecutionBlocked(serverName, profile, systemInfo) {
  const srv = String(serverName ?? "").trim();
  if (!srv) {
    return { blocked: true, reason: "\u672A\u6307\u5B9A\u76EE\u6807 SAP \u7CFB\u7EDF" };
  }
  if (profile?.readOnlyLock) {
    return {
      blocked: true,
      reason: `\u7CFB\u7EDF ${srv} \u5DF2\u5F00\u542F\u300C\u53EA\u8BFB\u4FDD\u62A4\u9501\u300D\uFF0C\u7981\u6B62\u6267\u884C\u6D4B\u8BD5\u9020\u6570\u6216\u5199\u7C7B\u63A5\u53E3\u8C03\u7528`
    };
  }
  if (profile?.writePolicy?.allowBusinessExec === false) {
    return {
      blocked: true,
      reason: `\u7CFB\u7EDF ${srv} \u6743\u9650\u7B56\u7565\u5DF2\u5173\u95ED\u300C\u4E1A\u52A1\u9020\u6570/\u6267\u884C\u300D\uFF0C\u7981\u6B62\u6267\u884C\u5199\u7C7B\u63A5\u53E3\u8C03\u7528`
    };
  }
  if (profile?.envTag === "qas" || profile?.envTag === "prd") {
    return {
      blocked: true,
      reason: `\u7CFB\u7EDF ${srv} \u6807\u8BC6\u4E3A ${profile.envTag.toUpperCase()} \u73AF\u5883\uFF0C\u7981\u6B62\u6267\u884C\u5199\u7C7B\u9020\u6570\u8C03\u7528`
    };
  }
  if (/(?:^|[-_])(qas|prd|prod)(?:$|[-_])/i.test(srv)) {
    return {
      blocked: true,
      reason: `\u7CFB\u7EDF ${srv} \u5C5E\u4E8E QAS/PRD \u73AF\u5883\uFF0C\u5B89\u5168\u7B56\u7565\u7981\u6B62\u6267\u884C\u5199\u7C7B\u9020\u6570\u8C03\u7528`
    };
  }
  if (systemInfo?.sid && /^(Q|P)\d/i.test(systemInfo.sid) && profile?.envTag !== "dev" && !/(?:^|[-_])dev/i.test(srv)) {
    return {
      blocked: true,
      reason: `\u7CFB\u7EDF SID (${systemInfo.sid}) \u7591\u4F3C\u6D4B\u8BD5\u9A8C\u6536\u6216\u751F\u4EA7\u7CFB\u7EDF\uFF0C\u672A\u786E\u8BA4 DEV/\u6D4B\u8BD5\u6807\u8BC6\u524D\u7981\u6B62\u5199\u64CD\u4F5C`
    };
  }
  return { blocked: false };
}
var STANDARD_ALPHA_LENGTHS = {
  EBELN: 10,
  MATNR: 18,
  LIFNR: 10,
  LIFRE: 10,
  KUNNR: 10,
  KUNAG: 10,
  KUNRG: 10,
  VBELN: 10,
  VGBEL: 10,
  AUBEL: 10,
  VBELV: 10,
  MBLNR: 10,
  SMBLN: 10,
  BELNR: 10,
  AUFNR: 12,
  BANFN: 10,
  RSNUM: 10,
  KOSTL: 10,
  SAKNR: 10,
  HKONT: 10,
  EBELP: 5,
  POSNR: 6,
  ZEILE: 4,
  BUZEI: 3,
  RSPOS: 4
};
function padSapAlphaValue(rawVal, meta) {
  const trimmed = String(rawVal ?? "").trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return trimmed;
  const baseField = String(meta?.fieldName ?? "").trim().toUpperCase().replace(/^[A-Z0-9_]+~/, "");
  const isAlpha = meta?.convExit === "ALPHA" || meta?.convExit === "MATN1" || meta?.dataType === "NUMC" && (meta.length ?? 0) > 0 && (meta.length ?? 0) <= 20 || baseField in STANDARD_ALPHA_LENGTHS;
  if (!isAlpha) return trimmed;
  const targetLen = meta?.length && meta.length > 0 && meta.length <= 20 ? meta.length : STANDARD_ALPHA_LENGTHS[baseField] ?? 0;
  if (!targetLen || trimmed.length >= targetLen) return trimmed;
  return trimmed.padStart(targetLen, "0");
}

// src/shared/abap-flow-tracer.ts
var ALPHA_COLUMN_HINTS = {
  EBELN: { fieldName: "EBELN", length: 10 },
  LIFNR: { fieldName: "LIFNR", length: 10 },
  KUNNR: { fieldName: "KUNNR", length: 10 },
  MATNR: { fieldName: "MATNR", length: 18 },
  VBELN: { fieldName: "VBELN", length: 10 },
  BELNR: { fieldName: "BELNR", length: 10 },
  BANFN: { fieldName: "BANFN", length: 10 },
  AUFNR: { fieldName: "AUFNR", length: 12 },
  KOSTL: { fieldName: "KOSTL", length: 10 },
  HKONT: { fieldName: "HKONT", length: 10 }
};
function stripInlineAbapComment(line) {
  let inSingle = false;
  let inTpl = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inTpl) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === "|" && !inSingle) {
      inTpl = !inTpl;
      continue;
    }
    if (ch === '"' && !inSingle && !inTpl) {
      return { code: line.slice(0, i), comment: line.slice(i + 1).trim() || void 0 };
    }
  }
  return { code: line };
}
function splitTraceStatements(source) {
  const lines = (source || "").split(/\r?\n/);
  const out = [];
  let buf = "";
  let startLine = 0;
  const push = (rawText, sLine, eLine) => {
    const cleaned = rawText.replace(/\s+/g, " ").trim();
    if (!cleaned) return;
    out.push({ text: cleaned, startLine: sLine, endLine: eLine });
  };
  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || raw.startsWith("*") || trimmed.startsWith('"')) continue;
    const { code } = stripInlineAbapComment(raw);
    if (!code.trim()) continue;
    let inSingle = false;
    let inTpl = false;
    let segStart = 0;
    for (let j = 0; j < code.length; j += 1) {
      const ch = code[j];
      if (ch === "'" && !inTpl) {
        inSingle = !inSingle;
        continue;
      }
      if (ch === "|" && !inSingle) {
        inTpl = !inTpl;
        continue;
      }
      if (ch === "." && !inSingle && !inTpl) {
        const piece = code.slice(segStart, j);
        if (!buf.trim()) startLine = lineNo;
        buf += " " + piece;
        push(buf, startLine, lineNo);
        buf = "";
        segStart = j + 1;
      }
    }
    const tail = code.slice(segStart);
    if (tail.trim()) {
      if (!buf.trim()) startLine = lineNo;
      buf += " " + tail;
    }
  }
  if (buf.trim()) push(buf, startLine || lines.length, lines.length);
  return out;
}
function resolveEnvValue(token, env) {
  const raw = token.trim().replace(/^@/, "");
  if (!raw) return "";
  if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
    return raw.slice(1, -1).replace(/''/g, "'");
  }
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
    return raw;
  }
  const up = raw.toUpperCase();
  if (up === "ABAP_TRUE") return "X";
  if (up === "ABAP_FALSE" || up === "SPACE") return "";
  if (up === "SY-SUBRC") return String(env.sySubrc);
  if (up === "SY-DATUM") return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  if (up === "SY-LANGU") return "1";
  const mField = /^([A-Za-z0-9_<>]+)-([A-Za-z0-9_\/]+)$/.exec(up);
  if (mField) {
    const stName = mField[1];
    const fieldName = mField[2];
    const st = env.structs[stName];
    if (st && fieldName in st) return st[fieldName];
    if (st) {
      const k = Object.keys(st).find((kk) => kk.toUpperCase() === fieldName);
      if (k) return st[k];
    }
    return "";
  }
  if (up in env.tables) return env.tables[up];
  if (up in env.structs) return env.structs[up];
  if (up in env.ranges) return env.ranges[up];
  if (up in env.scalars) return env.scalars[up];
  return "";
}
function isValueInitial(val) {
  if (val === void 0 || val === null) return true;
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === "object") {
    const entries = Object.values(val);
    return entries.length === 0 || entries.every((v) => isValueInitial(v));
  }
  const s = String(val).trim();
  return s === "" || s === "0" || s === "0.00" || s === "00000000";
}
function splitTopLevelLogical(expr, keyword) {
  const parts = [];
  let depth = 0;
  let inSingle = false;
  let lastIdx = 0;
  const kwLen = keyword.length;
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === "(") {
      depth += 1;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) {
      const slice = expr.slice(i, i + kwLen).toUpperCase();
      const prevCh = i === 0 ? " " : expr[i - 1];
      const nextCh = i + kwLen >= expr.length ? " " : expr[i + kwLen];
      if (slice === keyword && /\s/.test(prevCh) && /\s/.test(nextCh)) {
        parts.push(expr.slice(lastIdx, i).trim());
        lastIdx = i + kwLen;
        i += kwLen - 1;
      }
    }
  }
  parts.push(expr.slice(lastIdx).trim());
  return parts.filter(Boolean);
}
function evaluateAbapCondition(rawExpr, env) {
  const expr = rawExpr.replace(/\s+/g, " ").trim();
  if (!expr) return { result: true, explanation: "\u7A7A\u6761\u4EF6\u9ED8\u8BA4\u901A\u8FC7" };
  if (expr.startsWith("(") && expr.endsWith(")")) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < expr.length - 1; i += 1) {
      if (expr[i] === "(") depth += 1;
      else if (expr[i] === ")") depth -= 1;
      if (depth === 0) {
        wrapsAll = false;
        break;
      }
    }
    if (wrapsAll) return evaluateAbapCondition(expr.slice(1, -1), env);
  }
  const orParts = splitTopLevelLogical(expr, "OR");
  if (orParts.length > 1) {
    const subs = orParts.map((p) => evaluateAbapCondition(p, env));
    const hit = subs.find((s) => s.result);
    return {
      result: Boolean(hit),
      explanation: hit ? hit.explanation : subs.map((s) => s.explanation).join("\uFF1B\u4E14 ")
    };
  }
  const andParts = splitTopLevelLogical(expr, "AND");
  if (andParts.length > 1) {
    const subs = andParts.map((p) => evaluateAbapCondition(p, env));
    const failed = subs.find((s) => !s.result);
    return {
      result: !failed,
      explanation: failed ? failed.explanation : subs.map((s) => s.explanation).join("\uFF1B\u4E14 ")
    };
  }
  if (/^NOT\s+/i.test(expr)) {
    const inner = evaluateAbapCondition(expr.replace(/^NOT\s+/i, ""), env);
    return {
      result: !inner.result,
      explanation: `\u53D6\u53CD(${inner.explanation}) \u2192 ${!inner.result ? "\u6210\u7ACB" : "\u4E0D\u6210\u7ACB"}`
    };
  }
  const mLineExists = /^LINE_EXISTS\s*\(\s*([A-Za-z0-9_]+)\s*\[\s*([A-Za-z0-9_]+)\s*=\s*'([^']*)'\s*\]\s*\)$/i.exec(expr);
  if (mLineExists) {
    const tbl = env.tables[mLineExists[1].toUpperCase()] ?? [];
    const col = mLineExists[2].toUpperCase();
    const expected = mLineExists[3].toUpperCase();
    const found = tbl.some((r) => String(r[col] ?? "").trim().toUpperCase() === expected);
    return {
      result: found,
      explanation: `${mLineExists[1]}[${col}='${expected}'] \u2192 ${found ? "\u5B58\u5728\u5339\u914D\u884C" : "\u65E0\u5339\u914D\u884C"}`
    };
  }
  const mNotInit = /^([A-Za-z0-9_\-<>]+)\s+IS\s+NOT\s+INITIAL$/i.exec(expr);
  if (mNotInit) {
    const v = resolveEnvValue(mNotInit[1], env);
    const res = !isValueInitial(v);
    const desc = Array.isArray(v) ? `${v.length} \u884C` : `'${String(v ?? "")}'`;
    return {
      result: res,
      explanation: `${mNotInit[1]} = ${desc} \u2192 ${res ? "\u975E\u7A7A(\u6210\u7ACB)" : "\u4E3A\u7A7A(\u4E0D\u6210\u7ACB)"}`
    };
  }
  const mInit = /^([A-Za-z0-9_\-<>]+)\s+IS\s+INITIAL$/i.exec(expr);
  if (mInit) {
    const v = resolveEnvValue(mInit[1], env);
    const res = isValueInitial(v);
    const desc = Array.isArray(v) ? `${v.length} \u884C` : `'${String(v ?? "")}'`;
    return {
      result: res,
      explanation: `${mInit[1]} = ${desc} \u2192 ${res ? "\u4E3A\u7A7A(\u6210\u7ACB)" : "\u975E\u7A7A(\u4E0D\u6210\u7ACB)"}`
    };
  }
  const mCmp = /^([A-Za-z0-9_\-<>@']+)\s*(=|<>|>=|<=|>|<|\bEQ\b|\bNE\b|\bGT\b|\bLT\b|\bGE\b|\bLE\b|\bCS\b|\bIN\b)\s*(.+)$/i.exec(
    expr
  );
  if (mCmp) {
    const leftExpr = mCmp[1].trim();
    const op = mCmp[2].toUpperCase();
    const rightExpr = mCmp[3].trim();
    const lv = resolveEnvValue(leftExpr, env);
    const rv = resolveEnvValue(rightExpr, env);
    const ls = String(lv ?? "").trim();
    const rs = String(rv ?? "").trim();
    let result = false;
    if (op === "=" || op === "EQ") {
      result = ls.toUpperCase() === rs.toUpperCase() || Number.isFinite(Number(ls)) && Number.isFinite(Number(rs)) && ls !== "" && rs !== "" && Number(ls) === Number(rs);
    } else if (op === "<>" || op === "NE") {
      result = !(ls.toUpperCase() === rs.toUpperCase() || Number.isFinite(Number(ls)) && Number.isFinite(Number(rs)) && ls !== "" && rs !== "" && Number(ls) === Number(rs));
    } else if (op === ">" || op === "GT") {
      result = Number(ls) > Number(rs);
    } else if (op === "<" || op === "LT") {
      result = Number(ls) < Number(rs);
    } else if (op === ">=" || op === "GE") {
      result = Number(ls) >= Number(rs);
    } else if (op === "<=" || op === "LE") {
      result = Number(ls) <= Number(rs);
    } else if (op === "CS") {
      result = ls.toUpperCase().includes(rs.toUpperCase());
    } else if (op === "IN") {
      const rangeArr = Array.isArray(rv) ? rv.map((x) => String(x).trim().toUpperCase()) : [];
      result = rangeArr.length === 0 || rangeArr.includes(ls.toUpperCase());
    }
    return {
      result,
      explanation: `${leftExpr}(${ls || "\u7A7A"}) ${op} ${rightExpr}(${rs || "\u7A7A"}) \u2192 ${result ? "\u6210\u7ACB" : "\u4E0D\u6210\u7ACB"}`
    };
  }
  return { result: false, explanation: `\u672A\u80FD\u9759\u6001\u6C42\u503C\u6761\u4EF6 ${expr}\uFF0C\u6309\u4E0D\u6210\u7ACB\u8DF3\u8FC7` };
}
function resolveTableRowsInEnv(tabNameRaw, env, fallbackRows = []) {
  const tabName = tabNameRaw.trim().toUpperCase();
  const direct = env.tables[tabName];
  if (direct && direct.length > 0) return direct;
  if (/^(GT_|LT_)/i.test(tabName)) {
    const alt = tabName.startsWith("GT_") ? `LT_${tabName.slice(3)}` : `GT_${tabName.slice(3)}`;
    if ((env.tables[alt]?.length ?? 0) > 0) return env.tables[alt];
  }
  if (direct) return direct;
  return fallbackRows;
}
function formatRowBriefLabel(row, rowIndex) {
  const prefKeys = ["EBELP", "POSNR", "MATNR", "MATKL", "EBELN", "VBELN", "BELNR", "LIFNR", "WERKS", "BUKRS"];
  const picked = [];
  for (const k of prefKeys) {
    const foundKey = Object.keys(row).find((rk) => rk.toUpperCase() === k);
    if (!foundKey) continue;
    let val = String(row[foundKey] ?? "").trim();
    if (!val) continue;
    if (/^\d{10,}$/.test(val)) val = val.replace(/^0+(?=\d)/, "");
    if (!picked.includes(val)) picked.push(val);
    if (picked.length >= 2) break;
  }
  return picked.length > 0 ? `\u884C${rowIndex + 1} \xB7 ${picked.join(" / ")}` : `\u7B2C ${rowIndex + 1} \u884C`;
}
function normalizeSapScalarCompare(v) {
  const s = String(v ?? "").trim().toUpperCase();
  if (/^0+\d+$/.test(s)) return s.replace(/^0+(?=\d)/, "");
  return s;
}
function normalizeSelectFieldList(rawFields) {
  const trimmed = rawFields.trim();
  if (trimmed === "*" || trimmed.includes(",")) {
    return trimmed.replace(/\s*,\s*/g, ", ");
  }
  if (/\bAS\b|\(/i.test(trimmed)) return trimmed;
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length > 1 && parts.every((p) => /^[A-Za-z0-9_~*]+$/.test(p))) {
    return parts.join(", ");
  }
  return trimmed;
}
function compileAbapSelectToOpenSql(stmt, env) {
  const clean = stmt.replace(/\s+/g, " ").trim();
  if (!/^SELECT\b/i.test(clean) || /^SELECT-OPTIONS\b/i.test(clean)) return null;
  const isSingle = /^SELECT\s+SINGLE\b/i.test(clean);
  let targetVar;
  let targetIsTable = !isSingle;
  const mIntoTable = /\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?TABLE\s+(?:@DATA\(([A-Za-z0-9_]+)\)|@?([A-Za-z0-9_]+))/i.exec(
    clean
  );
  const mIntoSingle = /\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?(?:@DATA\(([A-Za-z0-9_]+)\)|@?([A-Za-z0-9_]+))/i.exec(
    clean
  );
  if (mIntoTable) {
    targetVar = (mIntoTable[1] || mIntoTable[2] || "").toUpperCase();
    targetIsTable = true;
  } else if (mIntoSingle) {
    targetVar = (mIntoSingle[1] || mIntoSingle[2] || "").toUpperCase();
    targetIsTable = false;
  }
  const mFae = /\bFOR\s+ALL\s+ENTRIES\s+IN\s+@?([A-Za-z0-9_]+)\b/i.exec(clean);
  const faeDriver = mFae?.[1]?.toUpperCase();
  const faeDriverRows = faeDriver ? resolveTableRowsInEnv(faeDriver, env) : [];
  const mFrom = /\bFROM\s+(.+?)(?=\s+(?:INTO|WHERE|GROUP\s+BY|ORDER\s+BY|UP\s+TO|FOR\s+ALL\s+ENTRIES)\b|$)/i.exec(clean);
  if (!mFrom) return null;
  let fromClause = mFrom[1].trim();
  const mFields = /^SELECT\s+(?:SINGLE\s+|DISTINCT\s+)?(.+?)\s+FROM\b/i.exec(clean);
  const rawFields = (mFields?.[1] ?? "*").trim();
  const tables = [];
  const tRe = /\b(?:FROM|JOIN)\s+([A-Za-z_\/][A-Za-z0-9_\/]{1,29})\b/gi;
  let tm;
  while ((tm = tRe.exec(`FROM ${fromClause}`)) !== null) {
    const tbl = tm[1].toUpperCase();
    if (SAFE_TABLE_NAME_RE.test(tbl) && !tables.includes(tbl)) tables.push(tbl);
  }
  if (tables.length === 0) return null;
  if (faeDriver && faeDriverRows.length === 0) {
    return {
      sql: `/* FOR ALL ENTRIES IN ${faeDriver} (\u9A71\u52A8\u8868\u4E3A\u7A7A\uFF0C\u5DF2\u8DF3\u8FC7\u67E5\u8BE2) */`,
      tables,
      isSingle,
      targetVar,
      targetIsTable,
      faeDriver,
      emptyDriver: true,
      recommendedMaxRows: 0
    };
  }
  const escapeLit = (s) => `'${s.replace(/'/g, "''")}'`;
  const padForCol = (colToken, rawVal) => {
    const colName = colToken.includes("~") ? colToken.split("~")[1].toUpperCase() : colToken.toUpperCase();
    const hint = ALPHA_COLUMN_HINTS[colName];
    if (hint && /^\d+$/.test(rawVal)) {
      return padSapAlphaValue(rawVal, hint);
    }
    return rawVal;
  };
  fromClause = fromClause.replace(
    /([A-Za-z0-9_~]+)\s*=\s*@([A-Za-z0-9_\-]+)/gi,
    (_m, colTok, varName) => {
      const val = String(resolveEnvValue(varName, env) ?? "").trim();
      return `${colTok} = ${escapeLit(padForCol(colTok, val))}`;
    }
  );
  const mWhere = /\bWHERE\s+(.+?)(?=\s+(?:INTO\b|GROUP\s+BY\b|ORDER\s+BY\b|UP\s+TO\b)|$)/i.exec(clean);
  let boundWhere = "";
  if (mWhere) {
    const rawWhere = mWhere[1].trim();
    const clauses = splitTopLevelLogical(rawWhere, "AND");
    const kept = [];
    for (const cl of clauses) {
      const trimmedCl = cl.trim();
      const mIn = /^([A-Za-z0-9_~]+)\s+IN\s+@?([A-Za-z0-9_\-]+)$/i.exec(trimmedCl);
      if (mIn) {
        const colTok = mIn[1];
        const varName = mIn[2].toUpperCase();
        const rangeVals = env.ranges[varName] ?? (env.scalars[varName] ? [env.scalars[varName]] : []);
        const cleanVals = rangeVals.map((v) => v.trim()).filter(Boolean);
        if (cleanVals.length === 1) {
          kept.push(`${colTok} = ${escapeLit(padForCol(colTok, cleanVals[0]))}`);
        } else if (cleanVals.length > 1) {
          const list = cleanVals.map((v) => escapeLit(padForCol(colTok, v))).join(", ");
          kept.push(`${colTok} IN ( ${list} )`);
        }
        continue;
      }
      const mBin = /^([A-Za-z0-9_~]+)\s*(=|<>|>=|<=|>|<)\s*(.+)$/i.exec(trimmedCl);
      if (mBin) {
        const colTok = mBin[1];
        const op = mBin[2];
        const rhs = mBin[3].trim();
        const mFaeRef = /^@?([A-Za-z0-9_]+)-([A-Za-z0-9_\/]+)$/.exec(rhs);
        if (faeDriver && mFaeRef && op === "=") {
          const refTab = mFaeRef[1].toUpperCase();
          const refField = mFaeRef[2].toUpperCase();
          if (refTab === faeDriver || refTab.replace(/^[GL]T_/, "") === faeDriver.replace(/^[GL]T_/, "")) {
            const distinctVals = /* @__PURE__ */ new Set();
            for (const row of faeDriverRows.slice(0, 12)) {
              const fk = Object.keys(row).find((k) => k.toUpperCase() === refField);
              if (!fk) continue;
              const v = String(row[fk] ?? "").trim();
              if (v !== "") distinctVals.add(padForCol(colTok, v));
            }
            const vals = [...distinctVals];
            if (vals.length === 1) {
              kept.push(`${colTok} = ${escapeLit(vals[0])}`);
            } else if (vals.length > 1) {
              kept.push(`${colTok} IN ( ${vals.map((v) => escapeLit(v)).join(", ")} )`);
            }
            continue;
          }
        }
        if (rhs.startsWith("'") && rhs.endsWith("'")) {
          kept.push(`${colTok} ${op} ${rhs}`);
        } else if (/^@?[A-Za-z][A-Za-z0-9_\-]*$/.test(rhs)) {
          const val = String(resolveEnvValue(rhs, env) ?? "").trim();
          kept.push(`${colTok} ${op} ${escapeLit(padForCol(colTok, val))}`);
        } else {
          kept.push(trimmedCl);
        }
        continue;
      }
      kept.push(trimmedCl);
    }
    boundWhere = kept.join(" AND ");
  }
  const cleanFields = normalizeSelectFieldList(rawFields);
  const sql = `SELECT ${cleanFields} FROM ${fromClause}${boundWhere ? ` WHERE ${boundWhere}` : ""}`;
  const recommendedMaxRows = isSingle ? 1 : faeDriver ? 50 : 12;
  try {
    validateReadOnlySelectSql(sql, { maxRows: recommendedMaxRows });
  } catch {
    return null;
  }
  return {
    sql,
    tables,
    isSingle,
    targetVar,
    targetIsTable,
    ...faeDriver ? { faeDriver } : {},
    recommendedMaxRows
  };
}
function executeAbapReadTable(stmt, env) {
  const clean = stmt.replace(/\s+/g, " ").trim();
  const mRead = /^READ\s+TABLE\s+([A-Za-z0-9_]+)\s+(.+)$/i.exec(clean);
  if (mRead) {
    const tableName = mRead[1].toUpperCase();
    const rest = mRead[2];
    const rows = resolveTableRowsInEnv(tableName, env);
    let targetVar;
    const mInto = /\b(?:INTO|ASSIGNING)\s+(?:DATA\(([A-Za-z0-9_]+)\)|FIELD-SYMBOL\((<[A-Za-z0-9_]+>)\)|([A-Za-z0-9_<>]+))/i.exec(rest);
    if (mInto && !/\bTRANSPORTING\s+NO\s+FIELDS\b/i.test(rest)) {
      targetVar = (mInto[1] || mInto[2] || mInto[3] || "").toUpperCase();
    }
    const mIdx = /\bINDEX\s+([A-Za-z0-9_\-']+)/i.exec(rest);
    if (mIdx) {
      const idxNum = Number(resolveEnvValue(mIdx[1], env)) || 1;
      const hitRow = idxNum >= 1 ? rows[idxNum - 1] : void 0;
      env.sySubrc = hitRow ? 0 : 4;
      if (targetVar) env.structs[targetVar] = hitRow ? { ...hitRow } : {};
      return {
        tableName,
        targetVar,
        hit: Boolean(hitRow),
        matchedRow: hitRow,
        keySummary: `INDEX ${idxNum}`,
        tableRowCount: rows.length
      };
    }
    const mKey = /\bWITH\s+(?:TABLE\s+)?KEY\s+(.+)$/i.exec(rest);
    if (mKey) {
      const keyBody = mKey[1].replace(/\b(?:BINARY\s+SEARCH|TRANSPORTING\b.*|COMPARING\b.*|INTO\b.*|ASSIGNING\b.*)$/i, "").trim();
      const pairs = [...keyBody.matchAll(/([A-Za-z0-9_\/]+)\s*=\s*('[^']*'|[A-Za-z0-9_\-<>@]+)/g)];
      const criteria = pairs.map((p) => ({
        field: p[1].toUpperCase(),
        expected: String(resolveEnvValue(p[2], env) ?? "").trim()
      }));
      const matchedRow = criteria.length > 0 ? rows.find(
        (r) => criteria.every((c) => {
          const fk = Object.keys(r).find((k) => k.toUpperCase() === c.field);
          if (!fk) return false;
          return normalizeSapScalarCompare(r[fk]) === normalizeSapScalarCompare(c.expected);
        })
      ) : rows[0];
      env.sySubrc = matchedRow ? 0 : 4;
      if (targetVar) env.structs[targetVar] = matchedRow ? { ...matchedRow } : {};
      return {
        tableName,
        targetVar,
        hit: Boolean(matchedRow),
        matchedRow,
        keySummary: criteria.map((c) => `${c.field}=${c.expected || "\u7A7A"}`).join(", ") || "KEY",
        tableRowCount: rows.length
      };
    }
    return null;
  }
  const mExpr = /^(?:DATA\(([A-Za-z0-9_]+)\)|([A-Za-z0-9_<>]+))\s*=\s*(?:VALUE\s+#\(\s*)?([A-Za-z0-9_]+)\s*\[\s*([^\]]+)\s*\](?:\s+OPTIONAL\s*\))?$/i.exec(
    clean
  );
  if (mExpr) {
    const targetVar = (mExpr[1] || mExpr[2] || "").toUpperCase();
    const tableName = mExpr[3].toUpperCase();
    const keyBody = mExpr[4].trim();
    const rows = resolveTableRowsInEnv(tableName, env);
    const pairs = [...keyBody.matchAll(/([A-Za-z0-9_\/]+)\s*=\s*('[^']*'|[A-Za-z0-9_\-<>@]+)/g)];
    if (pairs.length === 0) return null;
    const criteria = pairs.map((p) => ({
      field: p[1].toUpperCase(),
      expected: String(resolveEnvValue(p[2], env) ?? "").trim()
    }));
    const matchedRow = rows.find(
      (r) => criteria.every((c) => {
        const fk = Object.keys(r).find((k) => k.toUpperCase() === c.field);
        if (!fk) return false;
        return normalizeSapScalarCompare(r[fk]) === normalizeSapScalarCompare(c.expected);
      })
    );
    env.sySubrc = matchedRow ? 0 : 4;
    env.structs[targetVar] = matchedRow ? { ...matchedRow } : {};
    return {
      tableName,
      targetVar,
      hit: Boolean(matchedRow),
      matchedRow,
      keySummary: criteria.map((c) => `${c.field}=${c.expected || "\u7A7A"}`).join(", "),
      tableRowCount: rows.length
    };
  }
  return null;
}
function parseProgramUnits(sourceText, graph) {
  const stmts = splitTraceStatements(sourceText);
  const unitByName = /* @__PURE__ */ new Map();
  for (const u of graph.units) {
    unitByName.set(u.name.toUpperCase(), { id: u.id, kind: u.kind });
  }
  const blocks = [];
  let cur = null;
  const ensureMain = () => {
    if (cur) return cur;
    const mainU = graph.units.find((u) => u.kind === "MAIN") ?? graph.units[0];
    cur = {
      unitId: mainU?.id ?? "unit-main",
      name: mainU?.name ?? graph.objectName,
      kind: mainU?.kind ?? "MAIN",
      formalParams: [],
      stmts: []
    };
    blocks.push(cur);
    return cur;
  };
  for (const st of stmts) {
    const t = st.text;
    const mStart = /^(START-OF-SELECTION|AT\s+SELECTION-SCREEN|INITIALIZATION)\b/i.exec(t);
    if (mStart) {
      const nm = mStart[1].toUpperCase().replace(/\s+/g, " ");
      const found = unitByName.get(nm);
      cur = {
        unitId: found?.id ?? `unit-${nm}`,
        name: nm,
        kind: "EVENT",
        formalParams: [],
        stmts: []
      };
      blocks.push(cur);
      continue;
    }
    const mForm = /^FORM\s+([A-Za-z0-9_\/]+)(.*)$/i.exec(t);
    if (mForm) {
      const nm = mForm[1].toUpperCase();
      const found = unitByName.get(nm);
      const rest = mForm[2] || "";
      const formalParams = [];
      const mUsing = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(rest);
      if (mUsing) {
        const tokens = mUsing[1].split(/\s+/);
        for (let i = 0; i < tokens.length; i += 1) {
          const tk = tokens[i].toUpperCase();
          if (tk === "USING" || tk === "CHANGING" || tk === "TABLES" || tk === "VALUE") continue;
          if (tk === "TYPE" || tk === "LIKE") {
            i += 1;
            continue;
          }
          const cleanName = tk.replace(/^[()]+|[()]+$/g, "");
          if (/^[A-Z_][A-Z0-9_]*$/.test(cleanName)) {
            formalParams.push(cleanName);
          }
        }
      }
      cur = {
        unitId: found?.id ?? `unit-${nm}`,
        name: nm,
        kind: "FORM",
        formalParams,
        stmts: []
      };
      blocks.push(cur);
      continue;
    }
    const mFunc = /^FUNCTION\s+([A-Za-z0-9_\/]+)/i.exec(t);
    if (mFunc) {
      const nm = mFunc[1].toUpperCase();
      const found = unitByName.get(nm);
      cur = {
        unitId: found?.id ?? `unit-${nm}`,
        name: nm,
        kind: "FUNCTION",
        formalParams: [],
        stmts: []
      };
      blocks.push(cur);
      continue;
    }
    const mMeth = /^METHOD\s+([A-Za-z0-9_\/~]+)/i.exec(t);
    if (mMeth) {
      const nm = mMeth[1].toUpperCase();
      const found = unitByName.get(nm);
      cur = {
        unitId: found?.id ?? `unit-${nm}`,
        name: nm,
        kind: "METHOD",
        formalParams: [],
        stmts: []
      };
      blocks.push(cur);
      continue;
    }
    if (/^(ENDFORM|ENDMETHOD|ENDFUNCTION)\b/i.test(t)) {
      cur = null;
      continue;
    }
    if (/^(REPORT|INCLUDE|TABLES|TYPES|DATA|CONSTANTS|PARAMETERS|SELECT-OPTIONS|SELECTION-SCREEN|FIELD-SYMBOLS)\b/i.test(t)) {
      continue;
    }
    ensureMain().stmts.push(st);
  }
  return blocks;
}
function findGraphNodeForLine(graph, unitId, line, preferredKind) {
  const candidates = graph.nodes.filter(
    (n) => n.lane === "center" && n.unitId === unitId && line >= n.startLine && line <= n.endLine
  );
  if (preferredKind) {
    const exact = candidates.find((n) => n.kind === preferredKind);
    if (exact) return exact;
  }
  return candidates[0];
}
function resolveMessageWithVars(stmt, env) {
  const mWith = /\bWITH\s+(.+)$/i.exec(stmt);
  const codeMatch = /\bMESSAGE\s+([EAX])(\d{3})\(([^)]+)\)/i.exec(stmt) || /\bMESSAGE\s+ID\s+'?([^'\s]+)'?\s+TYPE\s+'?([EAX])'?\s+NUMBER\s+'?(\d{3})'?/i.exec(stmt);
  let base = "\u963B\u65AD\u62A5\u9519";
  if (codeMatch) {
    if (stmt.toUpperCase().includes(" ID ")) {
      base = `${codeMatch[1].toUpperCase()} ${codeMatch[3]}`;
    } else {
      base = `${codeMatch[3].toUpperCase()} ${codeMatch[2]}`;
    }
  } else {
    const mLit = /\bMESSAGE\s+'([^']+)'/i.exec(stmt);
    if (mLit) base = mLit[1];
  }
  if (!mWith) return base;
  const args = mWith[1].split(/\s+/).slice(0, 4).map((tok) => {
    const v = resolveEnvValue(tok, env);
    return String(v ?? "").trim() || tok;
  });
  return `${base} (${args.join(" / ")})`;
}
async function traceAbapLogicFlow(sourceText, graph, options) {
  const startedAt = Date.now();
  const maxQueries = options.maxQueries ?? 20;
  const maxSteps = options.maxSteps ?? 90;
  const maxLoopRows = Math.min(8, Math.max(1, options.maxLoopRows ?? 6));
  const cleanInputs = {};
  for (const [k, v] of Object.entries(options.inputs ?? {})) {
    cleanInputs[k.trim().toUpperCase()] = String(v ?? "").trim();
  }
  const unitBlocks = parseProgramUnits(sourceText, graph);
  const blockByName = /* @__PURE__ */ new Map();
  const blockById = /* @__PURE__ */ new Map();
  for (const b of unitBlocks) {
    blockByName.set(b.name.toUpperCase(), b);
    blockById.set(b.unitId, b);
  }
  const startBlock = (options.entryUnitId && options.entryUnitId !== "ALL" ? blockById.get(options.entryUnitId) : void 0) || unitBlocks.find((b) => b.name === "START-OF-SELECTION") || unitBlocks.find((b) => b.kind === "FUNCTION" || b.kind === "METHOD" || b.kind === "MAIN") || unitBlocks[0];
  const sqlCache = /* @__PURE__ */ new Map();
  let totalDistinctQueries = 0;
  const cachedQuerySql = async (sql, maxRows) => {
    const key = `${maxRows}::${sql}`;
    const hit = sqlCache.get(key);
    if (hit) return hit;
    if (totalDistinctQueries >= maxQueries) {
      return { rows: [], error: `\u5DF2\u8FBE\u5355\u6B21\u67E5\u8BE2\u4E0A\u9650 (${maxQueries})` };
    }
    totalDistinctQueries += 1;
    try {
      const qr = await options.querySql(sql, maxRows);
      sqlCache.set(key, qr);
      return qr;
    } catch (err) {
      const res = { rows: [], error: err instanceof Error ? err.message : String(err) };
      sqlCache.set(key, res);
      return res;
    }
  };
  const runSinglePass = async (targetLoopRowIndex) => {
    const env = {
      scalars: {},
      ranges: {},
      tables: {},
      structs: {},
      sySubrc: 0
    };
    for (const [ku, sv] of Object.entries(cleanInputs)) {
      if (ku.startsWith("S_")) {
        env.ranges[ku] = sv ? sv.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean) : [];
        env.scalars[ku] = env.ranges[ku][0] ?? "";
      } else {
        env.scalars[ku] = sv;
      }
    }
    const nodeResults = {};
    const unitStatuses = {};
    const hitTableSet = /* @__PURE__ */ new Set();
    const hitOutputSet = /* @__PURE__ */ new Set();
    const steps = [];
    let stepCount = 0;
    let blocked = false;
    let blockedLine;
    let blockedMessage;
    let blockedNodeId;
    let blockedUnitId;
    let lastPopulatedTableRows = [];
    let primaryLoop;
    const markNode = (res) => {
      const prev = nodeResults[res.nodeId];
      if (prev && prev.status === "blocked") return;
      nodeResults[res.nodeId] = res;
    };
    const snapshotScalars = () => {
      const snap = { "SY-SUBRC": String(env.sySubrc) };
      for (const [k, v] of Object.entries(env.scalars)) {
        if (v) snap[k] = v;
      }
      for (const [stName, stVal] of Object.entries(env.structs)) {
        for (const [fk, fv] of Object.entries(stVal).slice(0, 6)) {
          const s = String(fv ?? "").trim();
          if (s) snap[`${stName}-${fk}`] = s;
        }
      }
      return snap;
    };
    const executeUnit = async (block, callDepth) => {
      if (callDepth > 6 || blocked || stepCount >= maxSteps) return;
      if (!unitStatuses[block.unitId]) {
        unitStatuses[block.unitId] = "hit";
      }
      const entryNode = graph.nodes.find((n) => n.unitId === block.unitId && n.kind === "entry");
      if (entryNode) {
        markNode({ nodeId: entryNode.id, status: "hit", badgeText: "\u5DF2\u8FDB\u5165" });
      }
      const stack = [];
      const isActive = () => !blocked && (stack.length === 0 || stack[stack.length - 1].branchActive);
      for (const st of block.stmts) {
        if (stepCount >= maxSteps) break;
        const t = st.text;
        if (/^ENDIF\b/i.test(t)) {
          if (stack.length > 0 && stack[stack.length - 1].kind === "IF") stack.pop();
          continue;
        }
        if (/^ENDLOOP\b/i.test(t)) {
          if (stack.length > 0 && stack[stack.length - 1].kind === "LOOP") stack.pop();
          continue;
        }
        if (/^ENDCASE\b/i.test(t)) {
          if (stack.length > 0 && stack[stack.length - 1].kind === "CASE") stack.pop();
          continue;
        }
        if (/^ELSEIF\s+(.+)/i.test(t)) {
          const top = stack[stack.length - 1];
          const expr = t.replace(/^ELSEIF\s+/i, "").trim();
          const bNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "branch");
          if (top && top.kind === "IF") {
            if (!top.parentActive || top.branchTaken || blocked) {
              top.branchActive = false;
              if (bNode) markNode({ nodeId: bNode.id, status: "skipped", badgeText: "\u8DF3\u8FC7" });
            } else {
              const ev = evaluateAbapCondition(expr, env);
              top.branchActive = ev.result;
              if (ev.result) top.branchTaken = true;
              if (bNode) {
                markNode({
                  nodeId: bNode.id,
                  status: ev.result ? "hit" : "skipped",
                  badgeText: ev.result ? "\u6210\u7ACB" : "\u4E0D\u6210\u7ACB",
                  detail: ev.explanation,
                  conditionResult: ev.result
                });
              }
              steps.push({
                seq: ++stepCount,
                nodeId: bNode?.id,
                unitId: block.unitId,
                unitName: block.name,
                line: st.startLine,
                kind: "branch",
                status: ev.result ? "hit" : "skipped",
                title: `ELSEIF ${expr.slice(0, 36)}`,
                detail: ev.explanation
              });
            }
          }
          continue;
        }
        if (/^ELSE\b/i.test(t)) {
          const top = stack[stack.length - 1];
          if (top && top.kind === "IF") {
            top.branchActive = top.parentActive && !top.branchTaken && !blocked;
            if (top.branchActive) top.branchTaken = true;
          }
          continue;
        }
        if (/^WHEN\s+(.+)/i.test(t)) {
          const top = stack[stack.length - 1];
          const whenTarget = t.replace(/^WHEN\s+/i, "").trim();
          if (top && top.kind === "CASE") {
            if (!top.parentActive || top.branchTaken || blocked) {
              top.branchActive = false;
            } else if (/^OTHERS$/i.test(whenTarget)) {
              top.branchActive = true;
              top.branchTaken = true;
            } else {
              const expected = String(resolveEnvValue(whenTarget, env) ?? "").trim().toUpperCase();
              const matched = expected === (top.caseVal ?? "").toUpperCase();
              top.branchActive = matched;
              if (matched) top.branchTaken = true;
            }
          }
          continue;
        }
        if (!isActive()) {
          const skippedNode = findGraphNodeForLine(graph, block.unitId, st.startLine);
          if (skippedNode && !nodeResults[skippedNode.id]) {
            markNode({ nodeId: skippedNode.id, status: "skipped", badgeText: "\u672A\u8D70\u5230" });
          }
          if (/^IF\s+/i.test(t)) {
            stack.push({ kind: "IF", parentActive: false, branchActive: false, branchTaken: true });
          } else if (/^LOOP\s+/i.test(t)) {
            stack.push({ kind: "LOOP", parentActive: false, branchActive: false, branchTaken: true });
          } else if (/^CASE\s+/i.test(t)) {
            stack.push({ kind: "CASE", parentActive: false, branchActive: false, branchTaken: true });
          }
          continue;
        }
        if (/^IF\s+(.+)/i.test(t)) {
          const expr = t.replace(/^IF\s+/i, "").trim();
          const ev = evaluateAbapCondition(expr, env);
          const bNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "branch");
          stack.push({
            kind: "IF",
            parentActive: true,
            branchActive: ev.result,
            branchTaken: ev.result
          });
          if (bNode) {
            markNode({
              nodeId: bNode.id,
              status: "hit",
              badgeText: ev.result ? "\u6210\u7ACB" : "\u4E0D\u6210\u7ACB",
              detail: ev.explanation,
              conditionResult: ev.result,
              variablesSnapshot: snapshotScalars()
            });
          }
          steps.push({
            seq: ++stepCount,
            nodeId: bNode?.id,
            unitId: block.unitId,
            unitName: block.name,
            line: st.startLine,
            kind: "branch",
            status: "hit",
            title: `\u5224\u65AD ${expr.slice(0, 38)}`,
            detail: ev.explanation
          });
          continue;
        }
        if (/^CASE\s+(.+)/i.test(t)) {
          const expr = t.replace(/^CASE\s+/i, "").trim();
          const val = String(resolveEnvValue(expr, env) ?? "").trim();
          const bNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "branch");
          stack.push({
            kind: "CASE",
            parentActive: true,
            branchActive: false,
            branchTaken: false,
            caseVal: val
          });
          if (bNode) {
            markNode({
              nodeId: bNode.id,
              status: "hit",
              badgeText: val ? `\u503C = ${val}` : "\u7A7A\u503C",
              detail: `${expr} \u5F53\u524D\u503C = '${val}'`
            });
          }
          continue;
        }
        if (/^CHECK\s+(.+)/i.test(t)) {
          const expr = t.replace(/^CHECK\s+/i, "").trim();
          const ev = evaluateAbapCondition(expr, env);
          const bNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "branch");
          if (bNode) {
            markNode({
              nodeId: bNode.id,
              status: ev.result ? "hit" : "skipped",
              badgeText: ev.result ? "\u653E\u884C" : "\u62E6\u622A\u8DF3\u8FC7",
              detail: ev.explanation,
              conditionResult: ev.result
            });
          }
          steps.push({
            seq: ++stepCount,
            nodeId: bNode?.id,
            unitId: block.unitId,
            unitName: block.name,
            line: st.startLine,
            kind: "branch",
            status: ev.result ? "hit" : "skipped",
            title: `CHECK ${expr.slice(0, 34)}`,
            detail: ev.explanation
          });
          if (!ev.result) return;
          continue;
        }
        if (/^SELECT\b/i.test(t) && !/^SELECT-OPTIONS\b/i.test(t)) {
          const compiled = compileAbapSelectToOpenSql(t, env);
          const qNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "query");
          if (compiled) {
            compiled.tables.forEach((tb) => hitTableSet.add(tb));
            if (compiled.emptyDriver) {
              env.sySubrc = 4;
              if (compiled.targetVar && compiled.targetIsTable) env.tables[compiled.targetVar] = [];
              if (qNode) {
                markNode({
                  nodeId: qNode.id,
                  status: "hit",
                  badgeText: "\u9A71\u52A8\u8868\u4E3A\u7A7A",
                  detail: `FOR ALL ENTRIES IN ${compiled.faeDriver} \u9A71\u52A8\u8868\u4E3A\u7A7A\uFF0C\u5DF2\u5B89\u5168\u963B\u6B62\u5168\u8868\u626B\u63CF (sy-subrc = 4)`,
                  rowCount: 0
                });
              }
              steps.push({
                seq: ++stepCount,
                nodeId: qNode?.id,
                unitId: block.unitId,
                unitName: block.name,
                line: st.startLine,
                kind: "query",
                status: "hit",
                title: `FAE \u8BFB ${compiled.tables.join(" + ")} (\u9A71\u52A8\u8868\u4E3A\u7A7A)`,
                detail: `\u8DF3\u8FC7\u65E0\u6761\u4EF6\u5168\u8868\u67E5\u8BE2`
              });
              continue;
            }
            const qr = await cachedQuerySql(compiled.sql, compiled.recommendedMaxRows);
            const rows = qr.rows ?? [];
            const queryErr = qr.error;
            env.sySubrc = rows.length > 0 ? 0 : 4;
            if (compiled.targetVar) {
              if (compiled.targetIsTable) {
                env.tables[compiled.targetVar] = rows;
                if (rows.length > 0 && lastPopulatedTableRows.length === 0) {
                  lastPopulatedTableRows = rows;
                }
              } else {
                env.structs[compiled.targetVar] = rows[0] ? { ...rows[0] } : {};
              }
            }
            const badge = queryErr ? "\u67E5\u8BE2\u53D7\u9650" : rows.length > 0 ? `\u547D\u4E2D ${rows.length} \u884C` : "\u67E5\u7A7A 0 \u884C";
            const prefix = compiled.faeDriver ? `FAE(${compiled.faeDriver}) ` : "";
            if (qNode) {
              markNode({
                nodeId: qNode.id,
                status: "hit",
                badgeText: badge,
                detail: queryErr ? `\u67E5\u8BE2\u51FA\u9519: ${queryErr}` : rows.length > 0 ? `${prefix}\u67E5\u8868 ${compiled.tables.join(" + ")} \u547D\u4E2D ${rows.length} \u884C (sy-subrc = 0)` : `${prefix}\u67E5\u8868 ${compiled.tables.join(" + ")} \u65E0\u8BB0\u5F55 (sy-subrc = 4)`,
                sql: compiled.sql,
                rowCount: rows.length,
                sampleRows: rows.slice(0, 6)
              });
            }
            steps.push({
              seq: ++stepCount,
              nodeId: qNode?.id,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: "query",
              status: "hit",
              title: `${prefix}\u8BFB ${compiled.tables.join(" + ")} (${badge})`,
              detail: compiled.sql
            });
          }
          continue;
        }
        if (/^READ\s+TABLE\b/i.test(t)) {
          const rt = executeAbapReadTable(t, env);
          if (rt) {
            const rNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "query");
            const badge = rt.hit ? "\u5185\u8868\u547D\u4E2D" : "\u672A\u547D\u4E2D (subrc=4)";
            if (rNode) {
              markNode({
                nodeId: rNode.id,
                status: "hit",
                badgeText: badge,
                detail: rt.hit ? `READ TABLE ${rt.tableName} (${rt.keySummary}) \u547D\u4E2D (sy-subrc = 0)` : `READ TABLE ${rt.tableName} (${rt.keySummary}) \u5728 ${rt.tableRowCount} \u884C\u4E2D\u672A\u627E\u5230\u5339\u914D (sy-subrc = 4)`,
                rowCount: rt.hit ? 1 : 0,
                ...rt.matchedRow ? { sampleRows: [rt.matchedRow] } : {},
                variablesSnapshot: snapshotScalars()
              });
            }
            steps.push({
              seq: ++stepCount,
              nodeId: rNode?.id,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: "query",
              status: "hit",
              title: `\u8BFB\u5185\u8868 ${rt.tableName} (${rt.hit ? "\u547D\u4E2D" : "\u672A\u547D\u4E2D"})`,
              detail: `${rt.keySummary} \u2192 sy-subrc = ${env.sySubrc}`
            });
          }
          continue;
        }
        const mLoop = /^LOOP\s+AT\s+([A-Za-z0-9_]+)(?:\s+(?:INTO|ASSIGNING)\s+(?:DATA\(([A-Za-z0-9_]+)\)|FIELD-SYMBOL\((<[A-Za-z0-9_]+>)\)|([A-Za-z0-9_<>]+)))?/i.exec(
          t
        );
        if (mLoop) {
          const tabName = mLoop[1].toUpperCase();
          if (tabName === "SCREEN") {
            stack.push({ kind: "LOOP", parentActive: true, branchActive: false, branchTaken: true });
            continue;
          }
          const rows = resolveTableRowsInEnv(tabName, env, lastPopulatedTableRows);
          if (!primaryLoop && rows.length > 1) {
            primaryLoop = { tableName: tabName, rows };
          }
          const pickIdx = primaryLoop && primaryLoop.tableName === tabName ? Math.min(targetLoopRowIndex, Math.max(0, rows.length - 1)) : 0;
          const waName = (mLoop[2] || mLoop[3] || mLoop[4] || "").toUpperCase();
          const lNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "loop");
          const entered = rows.length > 0;
          const activeRow = entered ? rows[pickIdx] : void 0;
          if (activeRow && waName) {
            env.structs[waName] = { ...activeRow };
          }
          stack.push({
            kind: "LOOP",
            parentActive: true,
            branchActive: entered,
            branchTaken: entered
          });
          if (lNode) {
            markNode({
              nodeId: lNode.id,
              status: entered ? "hit" : "skipped",
              badgeText: entered ? `\u7B2C ${pickIdx + 1}/${rows.length} \u884C` : "\u7A7A\u8868 0 \u884C",
              detail: activeRow ? `\u4EE3\u5165 ${tabName} \u7B2C ${pickIdx + 1} \u884C (${formatRowBriefLabel(activeRow, pickIdx)}) \u88C5\u5165 ${waName || "\u5DE5\u4F5C\u533A"}` : `${tabName} \u4E3A\u7A7A\u8868\uFF0C\u5FAA\u73AF\u4F53\u4E0D\u4F1A\u6267\u884C`,
              rowCount: rows.length,
              sampleRows: activeRow ? [activeRow] : void 0
            });
          }
          steps.push({
            seq: ++stepCount,
            nodeId: lNode?.id,
            unitId: block.unitId,
            unitName: block.name,
            line: st.startLine,
            kind: "loop",
            status: entered ? "hit" : "skipped",
            title: `LOOP ${tabName} (${pickIdx + 1}/${rows.length})`,
            detail: activeRow ? formatRowBriefLabel(activeRow, pickIdx) : "\u5185\u8868\u4E3A\u7A7A\uFF0C\u8DF3\u8FC7\u5FAA\u73AF\u4F53"
          });
          continue;
        }
        if (/^(MESSAGE|RAISE\s+EXCEPTION)\b/i.test(t)) {
          const isBlocking = /\bMESSAGE\s+[EAX]\d{3}\(/i.test(t) || /\bMESSAGE\s+ID\s+\S+\s+TYPE\s+'?[EAX]'?/i.test(t) || /\bMESSAGE\s+'[^']+'\s+TYPE\s+'[EAX]'/i.test(t) || /^RAISE\s+EXCEPTION\b/i.test(t);
          if (isBlocking) {
            const resolvedMsg = resolveMessageWithVars(t, env);
            const errNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "throw");
            blocked = true;
            blockedLine = st.startLine;
            blockedMessage = resolvedMsg;
            blockedNodeId = errNode?.id;
            blockedUnitId = block.unitId;
            unitStatuses[block.unitId] = "blocked";
            if (errNode?.messageCode) hitOutputSet.add(errNode.messageCode);
            if (errNode) {
              markNode({
                nodeId: errNode.id,
                status: "blocked",
                badgeText: "\u963B\u65AD\u505C\u5728\u6B64\u5904",
                detail: resolvedMsg,
                resolvedMessage: resolvedMsg,
                variablesSnapshot: snapshotScalars()
              });
            }
            steps.push({
              seq: ++stepCount,
              nodeId: errNode?.id,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: "throw",
              status: "blocked",
              title: `\u89E6\u53D1\u62A5\u9519 ${resolvedMsg}`,
              detail: `\u7B2C ${st.startLine} \u884C\u963B\u65AD\u6267\u884C`
            });
            return;
          }
          continue;
        }
        const mPerf = /^PERFORM\s+([A-Za-z0-9_\/]+)(.*)$/i.exec(t);
        if (mPerf) {
          const targetName = mPerf[1].toUpperCase();
          const rest = mPerf[2] || "";
          const targetBlock = blockByName.get(targetName);
          const cNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "call");
          if (cNode) {
            markNode({
              nodeId: cNode.id,
              status: "hit",
              badgeText: targetBlock ? "\u5DF2\u8DDF\u8FDB" : "\u5DF2\u89E6\u8FBE",
              detail: `\u6267\u884C\u5B50\u4F8B\u7A0B ${targetName}`
            });
          }
          if (targetBlock) {
            const mUsing = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(rest);
            const savedScalars = {};
            if (mUsing && targetBlock.formalParams.length > 0) {
              const actuals = mUsing[1].replace(/\bCHANGING\b/gi, " ").trim().split(/\s+/).filter(Boolean);
              targetBlock.formalParams.forEach((fp, idx) => {
                if (actuals[idx]) {
                  savedScalars[fp] = env.scalars[fp];
                  env.scalars[fp] = String(resolveEnvValue(actuals[idx], env) ?? "").trim();
                }
              });
            }
            await executeUnit(targetBlock, callDepth + 1);
            for (const [fp, prev] of Object.entries(savedScalars)) {
              if (prev === void 0) delete env.scalars[fp];
              else env.scalars[fp] = prev;
            }
            if (blocked) {
              if (cNode) {
                markNode({
                  nodeId: cNode.id,
                  status: "blocked",
                  badgeText: "\u5185\u90E8\u963B\u65AD",
                  detail: `${targetName} \u5185\u89E6\u53D1 ${blockedMessage}`
                });
              }
              return;
            }
          }
          continue;
        }
        const mCallFn = /^CALL\s+FUNCTION\s+'([^']+)'/i.exec(t);
        if (mCallFn) {
          const fnName = mCallFn[1].toUpperCase();
          const cNode = findGraphNodeForLine(graph, block.unitId, st.startLine);
          hitOutputSet.add(fnName);
          env.sySubrc = 0;
          if (cNode) {
            markNode({
              nodeId: cNode.id,
              status: "simulated",
              badgeText: "\u89E6\u8FBE(\u4E0D\u5199\u5E93)",
              detail: `\u6A21\u62DF\u89E6\u8FBE ${fnName}\uFF0C\u53EA\u8BFB\u6A21\u5F0F\u5DF2\u8DF3\u8FC7\u5B9E\u9645\u5199\u5165`,
              variablesSnapshot: snapshotScalars()
            });
          }
          steps.push({
            seq: ++stepCount,
            nodeId: cNode?.id,
            unitId: block.unitId,
            unitName: block.name,
            line: st.startLine,
            kind: "call",
            status: "simulated",
            title: `\u62DF\u8C03\u7528 ${fnName}`,
            detail: "\u53EA\u8BFB\u6A21\u5F0F\uFF0C\u8DF3\u8FC7\u771F\u5B9E\u63A5\u53E3\u8C03\u7528\u4E0E\u5199\u5E93"
          });
          continue;
        }
        if (/^(?:INSERT|UPDATE|MODIFY|DELETE)\b/i.test(t)) {
          const wNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "write");
          if (wNode) {
            wNode.tables?.forEach((tb) => hitOutputSet.add(tb));
            markNode({
              nodeId: wNode.id,
              status: "simulated",
              badgeText: "\u89E6\u8FBE(\u4E0D\u5199\u5E93)",
              detail: `\u6A21\u62DF\u89E6\u8FBE\u5199\u5E93\u8BED\u53E5\uFF0C\u53EA\u8BFB\u6A21\u5F0F\u672A\u5B9E\u9645\u843D\u76D8`,
              variablesSnapshot: snapshotScalars()
            });
            steps.push({
              seq: ++stepCount,
              nodeId: wNode.id,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: "write",
              status: "simulated",
              title: wNode.title,
              detail: "\u53EA\u8BFB\u6A21\u5F0F\uFF0C\u4E0D\u6267\u884C\u5199\u5E93"
            });
          }
          continue;
        }
        if (/cl_salv_table=>factory|->display\s*\(/i.test(t)) {
          const oNode = findGraphNodeForLine(graph, block.unitId, st.startLine, "output");
          hitOutputSet.add("ALV \u62A5\u8868\u8F93\u51FA");
          if (oNode) {
            markNode({
              nodeId: oNode.id,
              status: "hit",
              badgeText: "\u89E6\u8FBE\u8F93\u51FA",
              detail: "\u6D41\u7A0B\u5230\u8FBE ALV \u62A5\u8868\u5C55\u793A"
            });
          }
          continue;
        }
        if (/\[[^\]]+=[^\]]+\]/.test(t)) {
          const exprRes = executeAbapReadTable(t, env);
          if (exprRes) {
            steps.push({
              seq: ++stepCount,
              unitId: block.unitId,
              unitName: block.name,
              line: st.startLine,
              kind: "query",
              status: "hit",
              title: `\u67E5\u5185\u8868 ${exprRes.tableName} (${exprRes.hit ? "\u547D\u4E2D" : "\u672A\u547D\u4E2D"})`,
              detail: `${exprRes.keySummary} \u2192 sy-subrc = ${env.sySubrc}`
            });
            continue;
          }
        }
        const mAssign = /^([A-Za-z0-9_\-]+)\s*=\s*([^.]+)$/.exec(t);
        if (mAssign && !/\b(?:SELECT|IF|LOOP|CASE|CALL)\b/i.test(mAssign[1])) {
          const lhs = mAssign[1].toUpperCase();
          const rhsVal = resolveEnvValue(mAssign[2].trim(), env);
          if (Array.isArray(rhsVal)) {
            env.tables[lhs] = rhsVal;
          } else if (!lhs.includes("-")) {
            env.scalars[lhs] = String(rhsVal ?? "").trim();
          }
        }
      }
    };
    if (startBlock) {
      await executeUnit(startBlock, 0);
    }
    for (const u of graph.units) {
      if (!unitStatuses[u.id]) unitStatuses[u.id] = "skipped";
    }
    for (const n of graph.nodes) {
      if (n.lane === "center" && !nodeResults[n.id]) {
        nodeResults[n.id] = { nodeId: n.id, status: "skipped", badgeText: "\u672A\u8D70\u5230" };
      }
    }
    return {
      nodeResults,
      unitStatuses,
      hitTableNames: [...hitTableSet],
      hitOutputNames: [...hitOutputSet],
      steps,
      blocked,
      blockedLine,
      blockedMessage,
      blockedNodeId,
      blockedUnitId,
      primaryLoop
    };
  };
  const pass0 = await runSinglePass(0);
  let loopIterations;
  let loopTotalRows;
  let activePass = pass0;
  let activeIterationIndex = 0;
  if (pass0.primaryLoop && pass0.primaryLoop.rows.length > 1) {
    const loopTab = pass0.primaryLoop.tableName;
    const allLoopRows = pass0.primaryLoop.rows;
    loopTotalRows = allLoopRows.length;
    const scanCount = Math.min(allLoopRows.length, maxLoopRows);
    const passes = [pass0];
    for (let idx = 1; idx < scanCount; idx += 1) {
      passes.push(await runSinglePass(idx));
    }
    loopIterations = passes.map((p, idx) => {
      const rowData = allLoopRows[idx] ?? {};
      const label = formatRowBriefLabel(rowData, idx);
      const iterHeadline = p.blocked ? `${label} \u505C\u5728\u7B2C ${p.blockedLine} \u884C\uFF1A${p.blockedMessage}` : `${label} \u5168\u7A0B\u901A\u8FC7 (${p.steps.length} \u6B65)`;
      return {
        rowIndex: idx,
        tableName: loopTab,
        label,
        outcome: p.blocked ? "blocked" : "completed",
        headline: iterHeadline,
        rowData,
        ...p.blockedLine !== void 0 ? { blockedLine: p.blockedLine } : {},
        ...p.blockedMessage ? { blockedMessage: p.blockedMessage } : {},
        ...p.blockedNodeId ? { blockedNodeId: p.blockedNodeId } : {},
        ...p.blockedUnitId ? { blockedUnitId: p.blockedUnitId } : {},
        nodeResults: p.nodeResults,
        unitStatuses: p.unitStatuses,
        hitTableNames: p.hitTableNames,
        hitOutputNames: p.hitOutputNames,
        steps: p.steps
      };
    });
    const firstBlockedIdx = passes.findIndex((p) => p.blocked);
    activeIterationIndex = firstBlockedIdx >= 0 ? firstBlockedIdx : 0;
    activePass = passes[activeIterationIndex];
  }
  const outcome = activePass.blocked ? "blocked" : activePass.steps.length > 0 ? "completed" : "partial";
  let headline;
  if (loopIterations && loopIterations.length > 1) {
    const blockedCount = loopIterations.filter((it) => it.outcome === "blocked").length;
    const okCount = loopIterations.length - blockedCount;
    headline = blockedCount > 0 ? `\u5171\u68C0\u67E5 ${loopIterations.length}/${loopTotalRows} \u884C\uFF1A${okCount} \u884C\u901A\u8FC7\uFF0C${blockedCount} \u884C\u963B\u65AD\uFF08\u5F53\u524D\u7B2C ${activeIterationIndex + 1} \u884C\uFF1A${activePass.blockedMessage}\uFF09` : `\u5171\u68C0\u67E5 ${loopIterations.length}/${loopTotalRows} \u884C\uFF1A\u5168\u90E8\u901A\u8FC7\uFF08\u53EA\u8BFB\u91C7\u6837 ${totalDistinctQueries} \u6B21\u67E5\u8BE2\uFF09`;
  } else {
    headline = activePass.blocked ? `\u505C\u5728\u7B2C ${activePass.blockedLine} \u884C\uFF1A${activePass.blockedMessage}` : totalDistinctQueries > 0 ? `\u5168\u7A0B\u901A\u8FC7 \xB7 \u5171\u6267\u884C ${activePass.steps.length} \u6B65\u3001\u53EA\u8BFB\u91C7\u6837 ${totalDistinctQueries} \u6B21\u67E5\u8BE2` : `\u5DF2\u5B8C\u6210\u6A21\u62DF\u8FD0\u884C \xB7 \u5171\u547D\u4E2D ${activePass.steps.length} \u6B65`;
  }
  return {
    objectName: graph.objectName,
    ...options.serverName ? { serverName: options.serverName } : {},
    ...options.isDemo ? { isDemo: true } : {},
    outcome,
    headline,
    inputsUsed: cleanInputs,
    queriesExecuted: totalDistinctQueries,
    ...activePass.blockedLine !== void 0 ? { blockedLine: activePass.blockedLine } : {},
    ...activePass.blockedMessage ? { blockedMessage: activePass.blockedMessage } : {},
    ...activePass.blockedNodeId ? { blockedNodeId: activePass.blockedNodeId } : {},
    ...activePass.blockedUnitId ? { blockedUnitId: activePass.blockedUnitId } : {},
    nodeResults: activePass.nodeResults,
    unitStatuses: activePass.unitStatuses,
    hitTableNames: activePass.hitTableNames,
    hitOutputNames: activePass.hitOutputNames,
    steps: activePass.steps,
    ...loopTotalRows !== void 0 ? { loopTotalRows } : {},
    ...loopIterations ? { activeIterationIndex, loopIterations } : {},
    durationMs: Date.now() - startedAt,
    tracedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// src/shared/abap-missing-doc-analyzer.ts
var KNOWN_TABLE_DOC_KEYS = {
  EKKO: { keyField: "EBELN", label: "\u91C7\u8D2D\u8BA2\u5355\u53F7", rank: 100 },
  EKPO: { keyField: "EBELN", label: "\u91C7\u8D2D\u8BA2\u5355\u53F7", rank: 95 },
  EKBE: { keyField: "EBELN", label: "\u91C7\u8D2D\u8BA2\u5355\u53F7", rank: 90 },
  EBAN: { keyField: "BANFN", label: "\u91C7\u8D2D\u7533\u8BF7\u53F7", rank: 98 },
  VBAK: { keyField: "VBELN", label: "\u9500\u552E\u8BA2\u5355\u53F7", rank: 100 },
  VBAP: { keyField: "VBELN", label: "\u9500\u552E\u8BA2\u5355\u53F7", rank: 95 },
  LIKP: { keyField: "VBELN", label: "\u4EA4\u8D27\u5355\u53F7", rank: 98 },
  LIPS: { keyField: "VBELN", label: "\u4EA4\u8D27\u5355\u53F7", rank: 94 },
  VBRK: { keyField: "VBELN", label: "\u5F00\u7968\u51ED\u8BC1\u53F7", rank: 98 },
  VBRP: { keyField: "VBELN", label: "\u5F00\u7968\u51ED\u8BC1\u53F7", rank: 94 },
  MKPF: { keyField: "MBLNR", label: "\u7269\u6599\u51ED\u8BC1\u53F7", rank: 98 },
  MSEG: { keyField: "MBLNR", label: "\u7269\u6599\u51ED\u8BC1\u53F7", rank: 95 },
  MATDOC: { keyField: "MBLNR", label: "\u7269\u6599\u51ED\u8BC1\u53F7", rank: 98 },
  BKPF: { keyField: "BELNR", label: "\u4F1A\u8BA1\u51ED\u8BC1\u53F7", rank: 100 },
  BSEG: { keyField: "BELNR", label: "\u4F1A\u8BA1\u51ED\u8BC1\u53F7", rank: 95 },
  ACDOCA: { keyField: "BELNR", label: "\u4F1A\u8BA1\u51ED\u8BC1\u53F7", rank: 98 },
  RBKP: { keyField: "BELNR", label: "\u53D1\u7968\u51ED\u8BC1\u53F7", rank: 98 },
  RSEG: { keyField: "BELNR", label: "\u53D1\u7968\u51ED\u8BC1\u53F7", rank: 94 },
  AUFK: { keyField: "AUFNR", label: "\u8BA2\u5355\u53F7", rank: 96 },
  AFKO: { keyField: "AUFNR", label: "\u751F\u4EA7\u8BA2\u5355\u53F7", rank: 96 },
  MARA: { keyField: "MATNR", label: "\u7269\u6599\u53F7", rank: 92 },
  MARC: { keyField: "MATNR", label: "\u7269\u6599\u53F7", rank: 90 },
  MARD: { keyField: "MATNR", label: "\u7269\u6599\u53F7", rank: 88 },
  LFA1: { keyField: "LIFNR", label: "\u4F9B\u5E94\u5546\u7F16\u53F7", rank: 88 },
  LFB1: { keyField: "LIFNR", label: "\u4F9B\u5E94\u5546\u7F16\u53F7", rank: 86 },
  KNA1: { keyField: "KUNNR", label: "\u5BA2\u6237\u7F16\u53F7", rank: 88 },
  KNB1: { keyField: "KUNNR", label: "\u5BA2\u6237\u7F16\u53F7", rank: 86 }
};
var CONFIG_OR_TEXT_TABLE_RE = /^(?:T\d{3}[A-Z0-9]*|DD\d{2}[A-Z0-9]*|MAKT|T100|TCUR[A-Z]*|USR\d+|AGR_[A-Z0-9_]+|WWWDATA|TRDIR)$/i;
var ALPHA_KEY_LENGTHS = {
  EBELN: { fieldName: "EBELN", length: 10 },
  BANFN: { fieldName: "BANFN", length: 10 },
  VBELN: { fieldName: "VBELN", length: 10 },
  MBLNR: { fieldName: "MBLNR", length: 10 },
  BELNR: { fieldName: "BELNR", length: 10 },
  AUFNR: { fieldName: "AUFNR", length: 12 },
  MATNR: { fieldName: "MATNR", length: 18 },
  LIFNR: { fieldName: "LIFNR", length: 10 },
  KUNNR: { fieldName: "KUNNR", length: 10 },
  KOSTL: { fieldName: "KOSTL", length: 10 },
  HKONT: { fieldName: "HKONT", length: 10 }
};
function stripComment(line) {
  let inSingle = false;
  let inTpl = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inTpl) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === "|" && !inSingle) {
      inTpl = !inTpl;
      continue;
    }
    if (ch === '"' && !inSingle && !inTpl) return line.slice(0, i);
  }
  return line;
}
function splitStatements(sourceText) {
  const lines = (sourceText || "").split(/\r?\n/);
  const out = [];
  let buf = "";
  let startLine = 0;
  const flush = (txt, s, e) => {
    const cleaned = txt.replace(/\s+/g, " ").trim();
    if (cleaned) out.push({ text: cleaned, startLine: s, endLine: e });
  };
  for (let i = 0; i < lines.length; i += 1) {
    const ln = i + 1;
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || raw.startsWith("*") || trimmed.startsWith('"')) continue;
    const code = stripComment(raw);
    if (!code.trim()) continue;
    let inSingle = false;
    let inTpl = false;
    let segStart = 0;
    for (let j = 0; j < code.length; j += 1) {
      const ch = code[j];
      if (ch === "'" && !inTpl) {
        inSingle = !inSingle;
        continue;
      }
      if (ch === "|" && !inSingle) {
        inTpl = !inTpl;
        continue;
      }
      if (ch === "." && !inSingle && !inTpl) {
        const piece = code.slice(segStart, j);
        if (!buf.trim()) startLine = ln;
        buf += " " + piece;
        flush(buf, startLine, ln);
        buf = "";
        segStart = j + 1;
      }
    }
    const tail = code.slice(segStart);
    if (tail.trim()) {
      if (!buf.trim()) startLine = ln;
      buf += " " + tail;
    }
  }
  if (buf.trim()) flush(buf, startLine || lines.length, lines.length);
  return out;
}
function splitLogicalTopLevel(expr, kw) {
  const parts = [];
  let depth = 0;
  let inSingle = false;
  let last = 0;
  const kwLen = kw.length;
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === "'") {
      inSingle = !inSingle;
      continue;
    }
    if (inSingle) continue;
    if (ch === "(") {
      depth += 1;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) {
      const sub = expr.slice(i, i + kwLen).toUpperCase();
      const prev = i === 0 ? " " : expr[i - 1];
      const next = i + kwLen >= expr.length ? " " : expr[i + kwLen];
      if (sub === kw && /\s/.test(prev) && /\s/.test(next)) {
        parts.push(expr.slice(last, i).trim());
        last = i + kwLen;
        i += kwLen - 1;
      }
    }
  }
  parts.push(expr.slice(last).trim());
  return parts.filter(Boolean);
}
function padForKey(fieldName, rawVal) {
  const trimmed = rawVal.trim();
  const hint = ALPHA_KEY_LENGTHS[fieldName.toUpperCase()];
  if (hint && /^\d+$/.test(trimmed)) {
    return padSapAlphaValue(trimmed, hint);
  }
  return trimmed;
}
function normalizeCompareVal(v) {
  const s = String(v ?? "").trim().toUpperCase();
  if (/^0+\d+$/.test(s)) return s.replace(/^0+(?=\d)/, "");
  return s;
}
function parseDriverSelect(st) {
  const clean = st.text;
  if (!/^SELECT\b/i.test(clean) || /^SELECT-OPTIONS\b/i.test(clean)) return null;
  const isSingle = /^SELECT\s+SINGLE\b/i.test(clean);
  const hasFae = /\bFOR\s+ALL\s+ENTRIES\s+IN\b/i.test(clean);
  const mFrom = /\bFROM\s+(.+?)(?=\s+(?:INTO|WHERE|GROUP\s+BY|ORDER\s+BY|UP\s+TO|FOR\s+ALL\s+ENTRIES)\b|$)/i.exec(clean);
  if (!mFrom) return null;
  const fromChunk = mFrom[1].trim();
  const mBase = /^([A-Za-z_\/][A-Za-z0-9_\/]{1,29})(?:\s+AS\s+([A-Za-z0-9_]+))?/i.exec(fromChunk);
  if (!mBase) return null;
  const baseTable = mBase[1].toUpperCase();
  if (!SAFE_TABLE_NAME_RE.test(baseTable)) return null;
  const baseAlias = mBase[2]?.toUpperCase();
  const joins = [];
  const joinRegex = /\b(INNER|LEFT(?:\s+OUTER)?)\s+JOIN\s+([A-Za-z_\/][A-Za-z0-9_\/]{1,29})(?:\s+AS\s+([A-Za-z0-9_]+))?\s+ON\s+(.+?)(?=\s+(?:INNER|LEFT(?:\s+OUTER)?)\s+JOIN\b|$)/gi;
  let jm;
  while ((jm = joinRegex.exec(fromChunk)) !== null) {
    const jt = jm[1].toUpperCase().startsWith("LEFT") ? "LEFT" : "INNER";
    const jTable = jm[2].toUpperCase();
    const jAlias = jm[3]?.toUpperCase();
    if (SAFE_TABLE_NAME_RE.test(jTable)) {
      joins.push({
        joinType: jt,
        table: jTable,
        ...jAlias ? { alias: jAlias } : {},
        onClause: jm[4].trim()
      });
    }
  }
  const mWhere = /\bWHERE\s+(.+?)(?=\s+(?:INTO\b|GROUP\s+BY\b|ORDER\s+BY\b|UP\s+TO\b)|$)/i.exec(clean);
  const whereClause = mWhere?.[1]?.trim();
  const mInto = /\bINTO\s+(?:CORRESPONDING\s+FIELDS\s+OF\s+)?(?:TABLE\s+)?(?:@DATA\(([A-Za-z0-9_]+)\)|@?([A-Za-z0-9_]+))/i.exec(
    clean
  );
  const targetVar = (mInto?.[1] || mInto?.[2] || "").toUpperCase() || void 0;
  const suggestedFields = [];
  const pushSuggested = (f) => {
    const fu = f.trim().toUpperCase();
    if (fu && SAFE_TABLE_NAME_RE.test(fu) && !suggestedFields.includes(fu)) {
      suggestedFields.push(fu);
    }
  };
  let inferredKeyField = KNOWN_TABLE_DOC_KEYS[baseTable]?.keyField || "";
  if (inferredKeyField) pushSuggested(inferredKeyField);
  if (whereClause) {
    const atomic = splitLogicalTopLevel(whereClause, "AND");
    for (const cl of atomic) {
      const mCol = /^([A-Za-z0-9_~]+)\s*(?:=|<>|>=|<=|>|<|\bEQ\b|\bNE\b|\bIN\b|\bIS\b)/i.exec(cl.trim());
      if (!mCol) continue;
      const colTok = mCol[1].toUpperCase();
      if (colTok.includes("~")) {
        const [al, fld] = colTok.split("~");
        if (!baseAlias || al === baseAlias || al === baseTable) {
          pushSuggested(fld);
        }
      } else {
        pushSuggested(colTok);
      }
    }
    if (!inferredKeyField) {
      const mSelOpt = /([A-Za-z0-9_~]+)\s+IN\s+@?s_[a-z0-9_]+/i.exec(whereClause);
      if (mSelOpt) {
        const tok = mSelOpt[1].toUpperCase();
        const [al, fld] = tok.includes("~") ? tok.split("~") : ["", tok];
        if (!al || !baseAlias || al === baseAlias || al === baseTable) {
          inferredKeyField = fld;
          pushSuggested(fld);
        }
      }
    }
    if (!inferredKeyField && suggestedFields.length > 0) {
      inferredKeyField = suggestedFields[0];
    }
  }
  let priority = KNOWN_TABLE_DOC_KEYS[baseTable]?.rank ?? (/^(Z|Y)/i.test(baseTable) ? 85 : 50);
  if (!isSingle) priority += 30;
  if (!hasFae) priority += 20;
  if (CONFIG_OR_TEXT_TABLE_RE.test(baseTable)) priority -= 70;
  return {
    stmt: st,
    baseTable,
    ...baseAlias ? { baseAlias } : {},
    joins,
    ...whereClause ? { whereClause } : {},
    ...targetVar ? { targetVar } : {},
    inferredKeyField,
    suggestedFields,
    priority
  };
}
function detectMissingDocTargets(sourceText) {
  const stmts = splitStatements(sourceText);
  const parsed = [];
  for (const st of stmts) {
    const p = parseDriverSelect(st);
    if (p) parsed.push(p);
  }
  parsed.sort((a, b) => b.priority - a.priority || a.stmt.startLine - b.stmt.startLine);
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const p of parsed) {
    if (seen.has(p.baseTable)) continue;
    seen.add(p.baseTable);
    const knownLabel = KNOWN_TABLE_DOC_KEYS[p.baseTable]?.label;
    out.push({
      baseTable: p.baseTable,
      keyField: p.inferredKeyField,
      label: knownLabel ? `${p.baseTable} (${knownLabel})` : p.baseTable,
      selectLine: p.stmt.startLine,
      ...p.suggestedFields.length > 0 ? { suggestedFields: p.suggestedFields } : {}
    });
    if (out.length >= 6) break;
  }
  return out;
}
function getFieldFromCombinedRow(row, colExpr) {
  const clean = colExpr.trim().toUpperCase();
  if (clean in row) return row[clean];
  const bare = clean.includes("~") ? clean.split("~")[1] : clean.includes("-") ? clean.split("-")[1] : clean;
  if (bare in row) return row[bare];
  const matchedKey = Object.keys(row).find((k) => k.toUpperCase() === bare || k.toUpperCase().endsWith(`~${bare}`));
  return matchedKey ? row[matchedKey] : "";
}
function resolveExpectedRhs(rhsRaw, inputs, ranges, sampleRow) {
  const rhs = rhsRaw.trim();
  if (rhs.startsWith("'") && rhs.endsWith("'")) {
    const v = rhs.slice(1, -1).replace(/''/g, "'");
    return { kind: "literal", value: v, display: v === "" ? "'' (\u7A7A)" : `'${v}'` };
  }
  const cleanVar = rhs.replace(/^@/, "").toUpperCase();
  if (cleanVar === "ABAP_TRUE") return { kind: "literal", value: "X", display: "'X'" };
  if (cleanVar === "ABAP_FALSE" || cleanVar === "SPACE") return { kind: "literal", value: "", display: "'' (\u7A7A)" };
  if (cleanVar === "SY-DATUM") {
    const d = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
    return { kind: "literal", value: d, display: `'${d}' (sy-datum)` };
  }
  if (cleanVar in ranges) {
    const rv = ranges[cleanVar];
    return {
      kind: "range",
      value: rv[0] ?? "",
      rangeValues: rv,
      display: rv.length === 0 ? `${cleanVar} (\u672A\u9650\u5236)` : `${cleanVar} [${rv.join(", ")}]`
    };
  }
  if (cleanVar in inputs) {
    const iv = inputs[cleanVar];
    return {
      kind: "param",
      value: iv,
      display: `${cleanVar} = '${iv}'`
    };
  }
  if (sampleRow && (cleanVar.includes("-") || cleanVar.includes("~"))) {
    const fv = String(getFieldFromCombinedRow(sampleRow, cleanVar) ?? "").trim();
    return { kind: "field", value: fv, display: `${cleanVar} ('${fv}')` };
  }
  if (/^-?\d+(?:\.\d+)?$/.test(rhs)) {
    return { kind: "literal", value: rhs, display: rhs };
  }
  return { kind: "param", value: "", display: `${cleanVar} (\u672A\u4F20\u503C)` };
}
function evaluateRowAgainstAtomicClause(clause, row, inputs, ranges) {
  const c = clause.trim().replace(/^\(+|\)+$/g, "").trim();
  const orSubs = splitLogicalTopLevel(c, "OR");
  if (orSubs.length > 1) {
    const evals = orSubs.map((s) => evaluateRowAgainstAtomicClause(s, row, inputs, ranges));
    const hit = evals.find((e) => e.matched);
    return {
      matched: Boolean(hit),
      columnExpr: evals[0].columnExpr,
      operator: "OR",
      expectedDisplay: orSubs.join(" OR "),
      actualVal: evals[0].actualVal
    };
  }
  const mNotInit = /^([A-Za-z0-9_~\-]+)\s+IS\s+NOT\s+INITIAL$/i.exec(c);
  if (mNotInit) {
    const actual = String(getFieldFromCombinedRow(row, mNotInit[1]) ?? "").trim();
    const ok = actual !== "" && actual !== "0" && actual !== "00000000";
    return {
      matched: ok,
      columnExpr: mNotInit[1],
      operator: "IS NOT INITIAL",
      expectedDisplay: "\u975E\u7A7A",
      actualVal: actual === "" ? "'' (\u7A7A)" : `'${actual}'`
    };
  }
  const mInit = /^([A-Za-z0-9_~\-]+)\s+IS\s+INITIAL$/i.exec(c);
  if (mInit) {
    const actual = String(getFieldFromCombinedRow(row, mInit[1]) ?? "").trim();
    const ok = actual === "" || actual === "0" || actual === "00000000";
    return {
      matched: ok,
      columnExpr: mInit[1],
      operator: "IS INITIAL",
      expectedDisplay: "\u4E3A\u7A7A",
      actualVal: actual === "" ? "'' (\u7A7A)" : `'${actual}'`
    };
  }
  const mInList = /^([A-Za-z0-9_~\-]+)\s+(NOT\s+)?IN\s*\(([^)]+)\)$/i.exec(c);
  if (mInList) {
    const col = mInList[1];
    const isNot = Boolean(mInList[2]);
    const listVals = [...mInList[3].matchAll(/'([^']*)'/g)].map((m) => m[1]);
    const actual = String(getFieldFromCombinedRow(row, col) ?? "").trim();
    const inSet = listVals.some((lv) => normalizeCompareVal(lv) === normalizeCompareVal(actual));
    const matched = isNot ? !inSet : inSet;
    return {
      matched,
      columnExpr: col,
      operator: isNot ? "NOT IN" : "IN",
      expectedDisplay: `(${listVals.map((v) => `'${v}'`).join(", ")})`,
      actualVal: actual === "" ? "'' (\u7A7A)" : `'${actual}'`
    };
  }
  const mInRange = /^([A-Za-z0-9_~\-]+)\s+IN\s+@?([A-Za-z0-9_]+)$/i.exec(c);
  if (mInRange) {
    const col = mInRange[1];
    const rangeName = mInRange[2].toUpperCase();
    const rVals = ranges[rangeName] ?? (inputs[rangeName] ? [inputs[rangeName]] : []);
    const cleanVals = rVals.map((v) => v.trim()).filter(Boolean);
    const actual = String(getFieldFromCombinedRow(row, col) ?? "").trim();
    if (cleanVals.length === 0) {
      return {
        matched: true,
        columnExpr: col,
        operator: "IN",
        expectedDisplay: `${rangeName} (\u7A7A=\u4E0D\u9650\u5236)`,
        actualVal: actual === "" ? "'' (\u7A7A)" : `'${actual}'`
      };
    }
    const matched = cleanVals.some((v) => normalizeCompareVal(v) === normalizeCompareVal(actual));
    return {
      matched,
      columnExpr: col,
      operator: "IN",
      expectedDisplay: `${rangeName} [${cleanVals.join(", ")}]`,
      actualVal: actual === "" ? "'' (\u7A7A)" : `'${actual}'`
    };
  }
  const mBin = /^([A-Za-z0-9_~\-]+)\s*(=|<>|>=|<=|>|<|\bEQ\b|\bNE\b|\bGT\b|\bLT\b|\bGE\b|\bLE\b)\s*(.+)$/i.exec(c);
  if (mBin) {
    const col = mBin[1];
    const op = mBin[2].toUpperCase();
    const rhsInfo = resolveExpectedRhs(mBin[3], inputs, ranges, row);
    const actual = String(getFieldFromCombinedRow(row, col) ?? "").trim();
    const normA = normalizeCompareVal(actual);
    const normE = normalizeCompareVal(rhsInfo.value);
    let matched = true;
    if (op === "=" || op === "EQ") matched = normA === normE;
    else if (op === "<>" || op === "NE") matched = normA !== normE;
    else if (op === ">" || op === "GT") matched = Number(actual) > Number(rhsInfo.value);
    else if (op === "<" || op === "LT") matched = Number(actual) < Number(rhsInfo.value);
    else if (op === ">=" || op === "GE") matched = Number(actual) >= Number(rhsInfo.value);
    else if (op === "<=" || op === "LE") matched = Number(actual) <= Number(rhsInfo.value);
    return {
      matched,
      columnExpr: col,
      operator: op,
      expectedDisplay: rhsInfo.display,
      actualVal: actual === "" ? "'' (\u7A7A)" : `'${actual}'`
    };
  }
  return {
    matched: true,
    columnExpr: c.slice(0, 28),
    operator: "EXPR",
    expectedDisplay: c,
    actualVal: "-",
    note: "\u590D\u6742\u8868\u8FBE\u5F0F\u672A\u62E6\u622A"
  };
}
function mergeRowWithAlias(target, src, alias, overwriteBare = false) {
  const next = { ...target };
  for (const [k, v] of Object.entries(src)) {
    const ku = k.toUpperCase();
    if (alias) next[`${alias.toUpperCase()}~${ku}`] = v;
    if (overwriteBare || !(ku in next)) next[ku] = v;
  }
  return next;
}
function cleanSampleRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (k.includes("~") || k === "MANDT" || k === "CLIENT") continue;
    out[k] = v;
    if (Object.keys(out).length >= 10) break;
  }
  return out;
}
async function diagnoseAbapMissingDoc(sourceText, options) {
  const startedAt = Date.now();
  const objectName = options.objectName?.trim() || "PROGRAM";
  const rawDoc = String(options.docValue ?? "").trim().toUpperCase();
  if (!rawDoc) {
    throw new Error("\u8BF7\u8F93\u5165\u8981\u6392\u67E5\u7684\u5355\u53F7\u6216\u4E3B\u952E\u503C");
  }
  if (/[';]/.test(rawDoc)) {
    throw new Error("\u5355\u53F7\u4E2D\u4E0D\u80FD\u5305\u542B\u5355\u5F15\u53F7\u6216\u5206\u53F7");
  }
  const stmts = splitStatements(sourceText);
  const allDriverSelects = stmts.map(parseDriverSelect).filter((x) => x !== null);
  allDriverSelects.sort((a, b) => b.priority - a.priority || a.stmt.startLine - b.stmt.startLine);
  const candidates = detectMissingDocTargets(sourceText);
  if (allDriverSelects.length === 0) {
    return {
      objectName,
      ...options.serverName ? { serverName: options.serverName } : {},
      ...options.isDemo ? { isDemo: true } : {},
      docValue: rawDoc,
      paddedDocValue: rawDoc,
      baseTable: options.baseTable || "-",
      keyField: options.keyField || "-",
      verdict: "no_select_found",
      headline: "\u5F53\u524D\u6E90\u7801\u4E2D\u672A\u68C0\u6D4B\u5230\u53EF\u6392\u67E5\u7684 SELECT \u6570\u636E\u67E5\u8BE2\u8BED\u53E5",
      explanation: "\u82E5\u5F53\u524D\u67E5\u770B\u7684\u662F TOP/SEL \u5B9A\u4E49\u6587\u4EF6\uFF0C\u8BF7\u5148\u5207\u6362\u5230\u300C\u5408\u5E76\u903B\u8F91\u300D\u6216\u5305\u542B\u67E5\u8BE2\u7684 F01 \u6587\u4EF6\u3002",
      candidates: [],
      stages: [],
      queriesExecuted: 0,
      durationMs: Date.now() - startedAt,
      diagnosedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  const chosenDriver = (options.baseTable ? allDriverSelects.find((d) => d.baseTable === options.baseTable.trim().toUpperCase()) : void 0) ?? allDriverSelects[0];
  const baseTable = (options.baseTable?.trim() || chosenDriver.baseTable).toUpperCase();
  const keyField = (options.keyField?.trim() || chosenDriver.inferredKeyField).toUpperCase();
  if (!keyField || !SAFE_TABLE_NAME_RE.test(keyField)) {
    throw new Error(`\u672A\u80FD\u81EA\u52A8\u63A8\u65AD\u4E3B\u8868 ${baseTable} \u7684\u6838\u5BF9\u5B57\u6BB5\uFF0C\u8BF7\u5728\u300C\u5B57\u6BB5\u300D\u6846\u4E2D\u586B\u5165\u8981\u6392\u67E5\u7684\u5B57\u6BB5\u540D`);
  }
  const paddedDoc = padForKey(keyField, rawDoc);
  const cleanInputs = {};
  const ranges = {};
  for (const [k, v] of Object.entries(options.inputs ?? {})) {
    const ku = k.trim().toUpperCase();
    const sv = String(v ?? "").trim();
    cleanInputs[ku] = sv;
    if (ku.startsWith("S_")) {
      ranges[ku] = sv ? sv.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean) : [];
    }
  }
  let queriesExecuted = 0;
  const runReadSql = async (sql, maxRows = 10) => {
    validateReadOnlySelectSql(sql, { maxRows });
    queriesExecuted += 1;
    return options.querySql(sql, maxRows);
  };
  const stages = [];
  let seq = 0;
  let eliminatedStageId;
  let eliminatedLine;
  let eliminationHeadline = "";
  let eliminationExplanation = "";
  const escDoc = paddedDoc.replace(/'/g, "''");
  const baseWhere = `${keyField} = '${escDoc}'`;
  const baseRes = await runReadSql(`SELECT * FROM ${baseTable} WHERE ${baseWhere}`, 10);
  const baseRows = baseRes.rows ?? [];
  const stage1Id = `stage-${++seq}`;
  if (baseRows.length === 0) {
    eliminatedStageId = stage1Id;
    eliminatedLine = chosenDriver.stmt.startLine;
    eliminationHeadline = `\u5728\u7B2C 1 \u5173\u6DD8\u6C70\uFF1A\u4E3B\u8868 ${baseTable} \u4E2D\u4E0D\u5B58\u5728 ${keyField} = '${paddedDoc}'`;
    eliminationExplanation = `\u76F4\u63A5\u67E5\u8BE2\u4E3B\u8868 ${baseTable} \u8FD4\u56DE 0 \u884C\u3002\u8BF7\u786E\u8BA4\u5355\u53F7\u62FC\u5199\u3001\u5F53\u524D\u8FDE\u63A5\u7CFB\u7EDF (${options.serverName || "\u5F53\u524D\u73AF\u5883"}) \u6216 Client \u662F\u5426\u6B63\u786E\u3002`;
    stages.push({
      id: stage1Id,
      seq,
      kind: "base_table",
      title: `\u4E3B\u8868\u5B58\u5728\u6027\u6838\u5BF9 \xB7 ${baseTable}`,
      tableName: baseTable,
      whereHint: baseWhere,
      startLine: chosenDriver.stmt.startLine,
      endLine: chosenDriver.stmt.endLine,
      status: "eliminated",
      survivingCount: 0,
      summary: `${baseTable} \u4E2D\u67E5\u65E0 ${keyField} = '${paddedDoc}' (0 \u884C)`
    });
    return {
      objectName,
      ...options.serverName ? { serverName: options.serverName } : {},
      ...options.isDemo ? { isDemo: true } : {},
      docValue: rawDoc,
      paddedDocValue: paddedDoc,
      baseTable,
      keyField,
      verdict: "eliminated",
      headline: eliminationHeadline,
      explanation: eliminationExplanation,
      eliminatedStageId,
      eliminatedLine,
      candidates,
      stages,
      queriesExecuted,
      durationMs: Date.now() - startedAt,
      diagnosedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  stages.push({
    id: stage1Id,
    seq,
    kind: "base_table",
    title: `\u4E3B\u8868\u5B58\u5728\u6027\u6838\u5BF9 \xB7 ${baseTable}`,
    tableName: baseTable,
    whereHint: baseWhere,
    startLine: chosenDriver.stmt.startLine,
    endLine: chosenDriver.stmt.endLine,
    status: "pass",
    survivingCount: baseRows.length,
    summary: `\u4E3B\u8868\u5B58\u5728\u8BB0\u5F55\uFF0C\u547D\u4E2D ${baseRows.length} \u884C (${keyField} = '${paddedDoc}')`,
    sampleRow: cleanSampleRow(baseRows[0])
  });
  let combinedRows = baseRows.map(
    (r) => mergeRowWithAlias({}, r, chosenDriver.baseAlias, true)
  );
  for (const j of chosenDriver.joins) {
    const jStageId = `stage-${++seq}`;
    const onClauses = splitLogicalTopLevel(j.onClause, "AND");
    const boundWh = [];
    for (const oc of onClauses) {
      const mEq = /^([A-Za-z0-9_~]+)\s*=\s*([A-Za-z0-9_~@']+)$/i.exec(oc.trim());
      if (!mEq) continue;
      const lhs = mEq[1];
      const rhs = mEq[2];
      const jPrefix = j.alias ? `${j.alias.toUpperCase()}~` : `${j.table}~`;
      const lhsIsJoin = lhs.toUpperCase().startsWith(jPrefix) || !lhs.includes("~") && rhs.includes("~");
      const rhsIsJoin = rhs.toUpperCase().startsWith(jPrefix);
      if (lhsIsJoin && !rhsIsJoin) {
        const jCol = lhs.includes("~") ? lhs.split("~")[1] : lhs;
        const val = rhs.startsWith("'") ? rhs.slice(1, -1) : rhs.startsWith("@") ? cleanInputs[rhs.slice(1).toUpperCase()] ?? "" : String(getFieldFromCombinedRow(combinedRows[0], rhs) ?? "").trim();
        boundWh.push(`${jCol} = '${padForKey(jCol, val).replace(/'/g, "''")}'`);
      } else if (rhsIsJoin && !lhsIsJoin) {
        const jCol = rhs.includes("~") ? rhs.split("~")[1] : rhs;
        const val = lhs.startsWith("'") ? lhs.slice(1, -1) : lhs.startsWith("@") ? cleanInputs[lhs.slice(1).toUpperCase()] ?? "" : String(getFieldFromCombinedRow(combinedRows[0], lhs) ?? "").trim();
        boundWh.push(`${jCol} = '${padForKey(jCol, val).replace(/'/g, "''")}'`);
      }
    }
    const jWhere = boundWh.length > 0 ? boundWh.join(" AND ") : baseWhere;
    const jRes = await runReadSql(`SELECT * FROM ${j.table} WHERE ${jWhere}`, 15);
    const jRows = jRes.rows ?? [];
    if (jRows.length === 0 && j.joinType === "INNER") {
      if (!eliminatedStageId) {
        eliminatedStageId = jStageId;
        eliminatedLine = chosenDriver.stmt.startLine;
        eliminationHeadline = `\u5728\u7B2C ${seq} \u5173\u6DD8\u6C70\uFF1AINNER JOIN ${j.table} \u65E0\u5339\u914D\u5173\u8054\u8BB0\u5F55`;
        eliminationExplanation = `\u4E3B\u8868 ${baseTable} \u5B58\u5728\u8BE5\u5355\u636E\uFF0C\u4F46\u5173\u8054\u8868 ${j.table} \u6309\u6761\u4EF6 (${jWhere}) \u67E5\u51FA 0 \u884C\uFF0CINNER JOIN \u5BFC\u81F4\u6574\u5355\u88AB\u4E22\u5F03\u3002`;
      }
      stages.push({
        id: jStageId,
        seq,
        kind: "join_table",
        title: `\u5173\u8054\u8868\u8FDE\u63A5 \xB7 INNER JOIN ${j.table}`,
        tableName: j.table,
        whereHint: jWhere,
        startLine: chosenDriver.stmt.startLine,
        endLine: chosenDriver.stmt.endLine,
        status: "eliminated",
        survivingCount: 0,
        summary: `\u5173\u8054\u8868 ${j.table} (${jWhere}) \u65E0\u8BB0\u5F55\uFF0CINNER JOIN \u5728\u6B64\u65AD\u5F00`
      });
    } else if (jRows.length === 0 && j.joinType === "LEFT") {
      stages.push({
        id: jStageId,
        seq,
        kind: "join_table",
        title: `\u5173\u8054\u8868\u8FDE\u63A5 \xB7 LEFT JOIN ${j.table}`,
        tableName: j.table,
        whereHint: jWhere,
        startLine: chosenDriver.stmt.startLine,
        endLine: chosenDriver.stmt.endLine,
        status: "pass",
        survivingCount: combinedRows.length,
        summary: `${j.table} \u65E0\u5173\u8054\u884C\uFF08LEFT JOIN \u4FDD\u7559\u4E3B\u8868\u884C\uFF0C\u53F3\u8868\u5B57\u6BB5\u7F6E\u7A7A\uFF09`
      });
    } else {
      const expanded = [];
      for (const baseR of combinedRows.slice(0, 3)) {
        for (const jr of jRows) {
          expanded.push(mergeRowWithAlias(baseR, jr, j.alias, false));
        }
      }
      combinedRows = expanded;
      stages.push({
        id: jStageId,
        seq,
        kind: "join_table",
        title: `\u5173\u8054\u8868\u8FDE\u63A5 \xB7 ${j.joinType} JOIN ${j.table}`,
        tableName: j.table,
        whereHint: jWhere,
        startLine: chosenDriver.stmt.startLine,
        endLine: chosenDriver.stmt.endLine,
        status: "pass",
        survivingCount: jRows.length,
        summary: `${j.table} \u547D\u4E2D ${jRows.length} \u884C\u5173\u8054\u8BB0\u5F55`,
        sampleRow: cleanSampleRow(jRows[0])
      });
    }
  }
  let survivingAfterWhere = combinedRows;
  if (chosenDriver.whereClause) {
    const wStageId = `stage-${++seq}`;
    if (eliminatedStageId) {
      stages.push({
        id: wStageId,
        seq,
        kind: "where_audit",
        title: `SELECT WHERE \u6761\u4EF6\u9010\u9879\u6838\u5BF9`,
        startLine: chosenDriver.stmt.startLine,
        endLine: chosenDriver.stmt.endLine,
        status: "skipped",
        summary: "\u524D\u5E8F\u5173\u8054\u8868\u5DF2\u65E0\u8BB0\u5F55\uFF0C\u8DF3\u8FC7 WHERE \u6838\u5BF9"
      });
    } else {
      const atomicClauses = splitLogicalTopLevel(chosenDriver.whereClause, "AND");
      const predicates = [];
      for (const cl of atomicClauses) {
        const rowEvals = combinedRows.map((r) => evaluateRowAgainstAtomicClause(cl, r, cleanInputs, ranges));
        const anyMatched = rowEvals.some((e) => e.matched);
        const distinctActuals = [...new Set(rowEvals.map((e) => e.actualVal))];
        predicates.push({
          rawClause: cl,
          columnExpr: rowEvals[0].columnExpr,
          operator: rowEvals[0].operator,
          expectedDisplay: rowEvals[0].expectedDisplay,
          actualDisplay: distinctActuals.slice(0, 3).join(" / "),
          matched: anyMatched,
          ...rowEvals[0].note ? { note: rowEvals[0].note } : {}
        });
      }
      survivingAfterWhere = combinedRows.filter(
        (r) => atomicClauses.every((cl) => evaluateRowAgainstAtomicClause(cl, r, cleanInputs, ranges).matched)
      );
      const failedPreds = predicates.filter((p) => !p.matched);
      if (failedPreds.length > 0 || survivingAfterWhere.length === 0) {
        eliminatedStageId = wStageId;
        eliminatedLine = chosenDriver.stmt.startLine;
        if (failedPreds.length > 0) {
          const firstF = failedPreds[0];
          eliminationHeadline = `\u5728\u7B2C ${seq} \u5173\uFF08L${chosenDriver.stmt.startLine} SELECT WHERE\uFF09\u88AB\u8FC7\u6EE4\uFF1A${firstF.columnExpr} \u5B9E\u5E93\u503C\u4E3A ${firstF.actualDisplay}\uFF0C\u4E0D\u6EE1\u8DB3 ${firstF.operator} ${firstF.expectedDisplay}`;
          eliminationExplanation = failedPreds.length > 1 ? `\u5171\u53D1\u73B0 ${failedPreds.length} \u4E2A WHERE \u6761\u4EF6\u4E0D\u5339\u914D\uFF1A${failedPreds.map((f) => `${f.columnExpr} (\u5B9E\u5E93 ${f.actualDisplay} vs \u8981\u6C42 ${f.expectedDisplay})`).join("\uFF1B")}\u3002` : `\u6761\u4EF6\u300C${firstF.rawClause}\u300D\u8981\u6C42 ${firstF.expectedDisplay}\uFF0C\u4F46\u8BE5\u5355\u5B9E\u5E93\u5F53\u524D\u503C\u4E3A ${firstF.actualDisplay}\u3002`;
        } else {
          eliminationHeadline = `\u5728\u7B2C ${seq} \u5173\uFF08L${chosenDriver.stmt.startLine} SELECT WHERE\uFF09\u88AB\u8FC7\u6EE4\uFF1A\u591A\u884C\u660E\u7EC6\u65E0\u540C\u4E00\u884C\u540C\u65F6\u6EE1\u8DB3\u5168\u90E8\u6761\u4EF6`;
          eliminationExplanation = `\u5355\u72EC\u770B\u6BCF\u4E2A\u6761\u4EF6\u867D\u6709\u90E8\u5206\u884C\u6EE1\u8DB3\uFF0C\u4F46\u6CA1\u6709\u4EFB\u4F55\u540C\u4E00\u6761\u660E\u7EC6\u884C\u540C\u65F6\u6EE1\u8DB3\u5168\u90E8 ${atomicClauses.length} \u4E2A WHERE \u6761\u4EF6\u3002`;
        }
        stages.push({
          id: wStageId,
          seq,
          kind: "where_audit",
          title: `SELECT WHERE \u6761\u4EF6\u9010\u9879\u6838\u5BF9`,
          startLine: chosenDriver.stmt.startLine,
          endLine: chosenDriver.stmt.endLine,
          status: "eliminated",
          survivingCount: 0,
          summary: failedPreds.length > 0 ? `${failedPreds.length} \u9879\u6761\u4EF6\u4E0D\u5339\u914D\uFF08${failedPreds.map((f) => f.columnExpr).join(", ")}\uFF09` : "\u6CA1\u6709\u4EFB\u4F55\u5355\u884C\u540C\u65F6\u6EE1\u8DB3\u5168\u90E8\u7EC4\u5408\u6761\u4EF6",
          predicates
        });
      } else {
        stages.push({
          id: wStageId,
          seq,
          kind: "where_audit",
          title: `SELECT WHERE \u6761\u4EF6\u9010\u9879\u6838\u5BF9`,
          startLine: chosenDriver.stmt.startLine,
          endLine: chosenDriver.stmt.endLine,
          status: "pass",
          survivingCount: survivingAfterWhere.length,
          summary: `\u5168\u90E8 ${predicates.length} \u9879 WHERE \u6761\u4EF6\u5747\u5339\u914D\uFF0C\u5B58\u6D3B ${survivingAfterWhere.length} \u884C`,
          predicates
        });
      }
    }
  }
  const probeRows = survivingAfterWhere.length > 0 ? survivingAfterWhere : combinedRows;
  if (probeRows.length > 0) {
    const formParamBindings = /* @__PURE__ */ new Map();
    const formDefs = /* @__PURE__ */ new Map();
    for (const st of stmts) {
      const mForm = /^FORM\s+([A-Za-z0-9_\/]+)\s+(.+)$/i.exec(st.text);
      if (mForm) {
        const mUsing = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(mForm[2]);
        if (mUsing) {
          const toks = mUsing[1].split(/\s+/);
          const fParams = [];
          for (let i = 0; i < toks.length; i += 1) {
            const tk = toks[i].toUpperCase();
            if (tk === "USING" || tk === "CHANGING" || tk === "VALUE") continue;
            if (tk === "TYPE" || tk === "LIKE") {
              i += 1;
              continue;
            }
            const clean = tk.replace(/^[()]+|[()]+$/g, "");
            if (/^[A-Z_][A-Z0-9_]*$/.test(clean)) fParams.push(clean);
          }
          formDefs.set(mForm[1].toUpperCase(), fParams);
        }
      }
    }
    for (const st of stmts) {
      const mPerf = /^PERFORM\s+([A-Za-z0-9_\/]+)\s+(.+)$/i.exec(st.text);
      if (mPerf) {
        const fParams = formDefs.get(mPerf[1].toUpperCase());
        const mUsing = /\b(?:USING|CHANGING)\s+(.+)$/i.exec(mPerf[2]);
        if (fParams && mUsing) {
          const actuals = mUsing[1].replace(/\bCHANGING\b/gi, " ").trim().split(/\s+/).filter(Boolean);
          fParams.forEach((fp, idx) => {
            if (actuals[idx]) formParamBindings.set(fp, actuals[idx]);
          });
        }
      }
    }
    for (let idx = 0; idx < stmts.length; idx += 1) {
      const st = stmts[idx];
      if (st.startLine === chosenDriver.stmt.startLine) continue;
      const t = st.text;
      const mDelWhere = /^DELETE\s+([A-Za-z0-9_]+)\s+WHERE\s+(.+)$/i.exec(t);
      if (mDelWhere && !/^FROM$/i.test(mDelWhere[1]) && !/SCREEN|FCAT|FIELDCAT/i.test(mDelWhere[1])) {
        const delCond = mDelWhere[2].trim();
        const delClauses = splitLogicalTopLevel(delCond, "AND");
        const keptRows = probeRows.filter(
          (r) => !delClauses.every((cl) => evaluateRowAgainstAtomicClause(cl, r, cleanInputs, ranges).matched)
        );
        const allDeleted = keptRows.length === 0;
        const pStageId = `stage-${++seq}`;
        const status = allDeleted ? eliminatedStageId ? "post_warning" : "eliminated" : "pass";
        if (allDeleted && !eliminatedStageId) {
          eliminatedStageId = pStageId;
          eliminatedLine = st.startLine;
          eliminationHeadline = `\u5728\u7B2C ${seq} \u5173\uFF08L${st.startLine} DELETE WHERE\uFF09\u88AB\u5254\u9664\uFF1A\u6EE1\u8DB3\u5220\u9664\u6761\u4EF6\u300C${delCond}\u300D`;
          eliminationExplanation = `\u5355\u636E\u867D\u7136\u80FD\u88AB SELECT \u67E5\u51FA\uFF0C\u4F46\u5728\u7B2C ${st.startLine} \u884C\u88AB\u8BED\u53E5\u300C${t}\u300D\u4ECE\u7ED3\u679C\u5185\u8868\u4E2D\u5220\u9664\u3002`;
        }
        stages.push({
          id: pStageId,
          seq,
          kind: "post_filter",
          title: `\u5185\u8868\u6E05\u7406 \xB7 DELETE ${mDelWhere[1].toUpperCase()} WHERE`,
          startLine: st.startLine,
          endLine: st.endLine,
          status,
          survivingCount: keptRows.length,
          summary: allDeleted ? `\u547D\u4E2D\u5220\u9664\u6761\u4EF6 (${delCond})\uFF0C\u8BB0\u5F55\u5728\u6B64\u88AB\u5254\u9664` : `\u672A\u547D\u4E2D\u5220\u9664\u6761\u4EF6 (${delCond})\uFF0C\u4FDD\u7559 ${keptRows.length} \u884C`
        });
        continue;
      }
      const mCheck = /^CHECK\s+(.+)$/i.exec(t);
      if (mCheck && !/\bscreen-|p_r\d\b/i.test(mCheck[1])) {
        const chkCond = mCheck[1].trim();
        const chkClauses = splitLogicalTopLevel(chkCond, "AND");
        const predicates = chkClauses.map((cl) => {
          const ev = evaluateRowAgainstAtomicClause(cl, probeRows[0], cleanInputs, ranges);
          return {
            rawClause: cl,
            columnExpr: ev.columnExpr,
            operator: ev.operator,
            expectedDisplay: ev.expectedDisplay,
            actualDisplay: ev.actualVal,
            matched: ev.matched
          };
        });
        const passed = predicates.every((p) => p.matched);
        const pStageId = `stage-${++seq}`;
        const status = !passed ? eliminatedStageId ? "post_warning" : "eliminated" : "pass";
        if (!passed && !eliminatedStageId) {
          const f0 = predicates.find((p) => !p.matched);
          eliminatedStageId = pStageId;
          eliminatedLine = st.startLine;
          eliminationHeadline = `\u5728\u7B2C ${seq} \u5173\uFF08L${st.startLine} CHECK\uFF09\u88AB\u8DF3\u8FC7\uFF1A${f0.columnExpr} \u5B9E\u5E93\u503C\u4E3A ${f0.actualDisplay}\uFF0C\u4E0D\u6EE1\u8DB3 ${f0.expectedDisplay}`;
          eliminationExplanation = `\u5355\u636E\u901A\u8FC7\u4E86\u4E3B\u67E5\u8BE2\uFF0C\u4F46\u5728\u7B2C ${st.startLine} \u884C\u300CCHECK ${chkCond}\u300D\u4E0D\u6EE1\u8DB3\u88AB\u76F4\u63A5\u8DF3\u8FC7\u3002`;
        }
        stages.push({
          id: pStageId,
          seq,
          kind: "post_filter",
          title: `\u540E\u7F6E\u653E\u884C\u6761\u4EF6 \xB7 CHECK`,
          startLine: st.startLine,
          endLine: st.endLine,
          status,
          survivingCount: passed ? probeRows.length : 0,
          summary: passed ? `\u6EE1\u8DB3 CHECK (${chkCond})` : `\u4E0D\u6EE1\u8DB3 CHECK (${chkCond})\uFF0C\u8BB0\u5F55\u88AB\u8DF3\u8FC7`,
          predicates
        });
        continue;
      }
      if (/^SELECT\b/i.test(t) && !/^SELECT-OPTIONS\b/i.test(t)) {
        const nextStmt = stmts[idx + 1]?.text ?? "";
        const nextNextStmt = stmts[idx + 2]?.text ?? "";
        const isRejectionGuard = /^IF\s+sy-subrc\s*(?:<>|NE)\s*0\b/i.test(nextStmt) && /\b(?:MESSAGE\s+[EAX]\d{3}|MESSAGE\b.*\bTYPE\s+'?[EAX]'?|RAISE\s+EXCEPTION|(?:CONTINUE|DELETE|EXIT|RETURN)\b)/i.test(
          `${nextStmt} ${nextNextStmt}`
        );
        const subParsed = parseDriverSelect(st);
        if (isRejectionGuard && subParsed && queriesExecuted < 12) {
          const resolveSubToken = (rawTok) => {
            const clean = rawTok.trim().replace(/^@/, "");
            if (clean.startsWith("'") && clean.endsWith("'")) return clean.slice(1, -1);
            const up = clean.toUpperCase();
            if (up in cleanInputs) return cleanInputs[up];
            const mappedActual = formParamBindings.get(up);
            if (mappedActual) {
              const mUp = mappedActual.toUpperCase();
              if (mUp in cleanInputs) return cleanInputs[mUp];
              return String(getFieldFromCombinedRow(probeRows[0], mappedActual) ?? "").trim();
            }
            return String(getFieldFromCombinedRow(probeRows[0], clean) ?? "").trim();
          };
          const mFromSub = /\bFROM\s+(.+?)(?=\s+(?:INTO|WHERE|GROUP\s+BY|ORDER\s+BY|UP\s+TO|FOR\s+ALL\s+ENTRIES)\b|$)/i.exec(t);
          if (mFromSub && subParsed.whereClause) {
            const boundFrom = mFromSub[1].replace(
              /([A-Za-z0-9_~]+)\s*=\s*@?([A-Za-z0-9_\-]+)/gi,
              (full, lhs, rhs) => {
                if (rhs.includes("~")) return full;
                const col = lhs.includes("~") ? lhs.split("~")[1] : lhs;
                const v = padForKey(col, resolveSubToken(rhs)).replace(/'/g, "''");
                return `${lhs} = '${v}'`;
              }
            );
            const subWhParts = splitLogicalTopLevel(subParsed.whereClause, "AND").map((cl) => {
              const mEq = /^([A-Za-z0-9_~]+)\s*=\s*(.+)$/.exec(cl.trim());
              if (!mEq) return cl.trim();
              const lhs = mEq[1];
              const col = lhs.includes("~") ? lhs.split("~")[1] : lhs;
              const v = padForKey(col, resolveSubToken(mEq[2])).replace(/'/g, "''");
              return `${lhs} = '${v}'`;
            });
            const subWhereSql = subWhParts.join(" AND ");
            const subSql = `SELECT * FROM ${boundFrom} WHERE ${subWhereSql}`;
            try {
              const subRes = await runReadSql(subSql, 3);
              const subRows = subRes.rows ?? [];
              const mExtraInit = /\bOR\s+[A-Za-z0-9_]+-([A-Za-z0-9_]+)\s+IS\s+INITIAL\b/i.exec(nextStmt);
              const extraField = mExtraInit?.[1]?.toUpperCase();
              const extraEmpty = subRows.length > 0 && Boolean(extraField && String(getFieldFromCombinedRow(subRows[0], extraField) ?? "").trim() === "");
              const failedSub = subRows.length === 0 || extraEmpty;
              const pStageId = `stage-${++seq}`;
              const status = failedSub ? eliminatedStageId ? "post_warning" : "eliminated" : "pass";
              const failDetail = subRows.length === 0 ? `\u5173\u8054\u6838\u5BF9\u8868 ${subParsed.baseTable} (${subWhereSql}) \u67E5\u65E0\u8BB0\u5F55 (0 \u884C)` : `\u5173\u8054\u8868 ${subParsed.baseTable} \u867D\u6709\u8BB0\u5F55\uFF0C\u4F46\u5173\u952E\u5B57\u6BB5 ${extraField} \u4E3A\u7A7A`;
              if (failedSub && !eliminatedStageId) {
                eliminatedStageId = pStageId;
                eliminatedLine = stmts[idx + 1]?.startLine ?? st.startLine;
                eliminationHeadline = `\u5728\u7B2C ${seq} \u5173\uFF08L${eliminatedLine} \u5173\u8054\u6821\u9A8C ${subParsed.baseTable}\uFF09\u88AB\u62E6\u622A\uFF1A${failDetail}`;
                eliminationExplanation = `\u5355\u636E\u5DF2\u901A\u8FC7\u4E3B\u67E5\u8BE2\u8FDB\u5165\u540E\u7EED\u5904\u7406\uFF0C\u4F46\u5728\u6821\u9A8C\u8868 ${subParsed.baseTable} \u65F6\u4E0D\u6EE1\u8DB3\u6761\u4EF6\uFF08${nextNextStmt}\uFF09\u3002`;
              }
              stages.push({
                id: pStageId,
                seq,
                kind: "post_filter",
                title: `\u540E\u7F6E\u5173\u8054\u8868\u6821\u9A8C \xB7 ${subParsed.baseTable}`,
                tableName: subParsed.baseTable,
                whereHint: subWhereSql,
                startLine: st.startLine,
                endLine: stmts[idx + 2]?.endLine ?? st.endLine,
                status,
                survivingCount: failedSub ? 0 : probeRows.length,
                summary: failedSub ? failDetail : `\u5173\u8054\u6821\u9A8C\u8868 ${subParsed.baseTable} \u6838\u5BF9\u901A\u8FC7`,
                ...subRows[0] ? { sampleRow: cleanSampleRow(subRows[0]) } : {}
              });
            } catch {
            }
          }
        }
      }
      const mAuth = /^AUTHORITY-CHECK\s+OBJECT\s+'([^']+)'(.*)$/i.exec(t);
      if (mAuth) {
        const authObj = mAuth[1].toUpperCase();
        const idPairs = [...(mAuth[2] || "").matchAll(/\bID\s+'([^']+)'\s+FIELD\s+([A-Za-z0-9_\-'@]+)/gi)].map((m) => {
          const idName = m[1].toUpperCase();
          const fTok = m[2];
          const val = fTok.startsWith("'") ? fTok.slice(1, -1) : cleanInputs[fTok.toUpperCase()] || String(getFieldFromCombinedRow(probeRows[0], fTok) ?? "").trim() || fTok;
          return `${idName}='${val}'`;
        });
        stages.push({
          id: `stage-${++seq}`,
          seq,
          kind: "auth_hint",
          title: `\u6743\u9650\u5BF9\u8C61\u68C0\u67E5 \xB7 ${authObj}`,
          startLine: st.startLine,
          endLine: st.endLine,
          status: "hint",
          summary: `\u82E5\u4EC5\u7279\u5B9A\u7528\u6237\u770B\u4E0D\u5230\u8BE5\u5355\uFF0C\u8BF7\u7528 SU53 \u6838\u5BF9\u6743\u9650\u5BF9\u8C61 ${authObj} (${idPairs.join(", ") || "\u7EC4\u7EC7\u6743\u9650"})`
        });
      }
    }
  }
  if (eliminatedStageId) {
    const postWarnings = stages.filter((s) => s.status === "post_warning");
    const extraWarnNote = postWarnings.length > 0 ? `\uFF08\u53E6\u6CE8\uFF1A\u7A7F\u900F\u9884\u5224\u53D1\u73B0\u540E\u7EED\u8FD8\u6709 ${postWarnings.length} \u5904\u5173\u5361\u4E5F\u4F1A\u62E6\u622A\u8BE5\u5355\uFF1A${postWarnings.map((w) => w.title).join("\u3001")}\uFF09` : "";
    return {
      objectName,
      ...options.serverName ? { serverName: options.serverName } : {},
      ...options.isDemo ? { isDemo: true } : {},
      docValue: rawDoc,
      paddedDocValue: paddedDoc,
      baseTable,
      keyField,
      verdict: "eliminated",
      headline: eliminationHeadline,
      explanation: `${eliminationExplanation}${extraWarnNote}`,
      eliminatedStageId,
      eliminatedLine,
      candidates,
      stages,
      queriesExecuted,
      durationMs: Date.now() - startedAt,
      diagnosedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  return {
    objectName,
    ...options.serverName ? { serverName: options.serverName } : {},
    ...options.isDemo ? { isDemo: true } : {},
    docValue: rawDoc,
    paddedDocValue: paddedDoc,
    baseTable,
    keyField,
    verdict: "passed_all",
    headline: `\u5355\u636E ${paddedDoc} \u901A\u8FC7\u5168\u90E8 ${stages.filter((s) => s.status === "pass").length} \u9053\u6570\u636E\u8FC7\u6EE4\u5173\u5361`,
    explanation: `\u5B9E\u5E93\u6838\u9A8C\u8868\u660E\u8BE5\u5355\u5728\u4E3B\u8868\u3001\u5173\u8054\u8868\u3001SELECT WHERE \u53CA\u540E\u7EED\u4EE3\u7801\u8FC7\u6EE4\u4E2D\u5747\u672A\u88AB\u5254\u9664\u3002\u82E5\u754C\u9762\u4ECD\u672A\u770B\u89C1\uFF0C\u8BF7\u68C0\u67E5 ALV \u5E03\u5C40\u9ED8\u8BA4\u8FC7\u6EE4\u5668\u6216\u7279\u5B9A\u8D26\u53F7\u6743\u9650\u3002`,
    candidates,
    stages,
    queriesExecuted,
    durationMs: Date.now() - startedAt,
    diagnosedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// src/shared/sap-bapi-verifier.ts
var BAPI_VERIFY_RULES = [
  { pattern: /^BAPI_PO_/i, tableName: "EKKO", keyField: "EBELN", docType: "PO", hint: "\u91C7\u8D2D\u8BA2\u5355\u62AC\u5934 (EKKO)" },
  { pattern: /^BAPI_GOODSMVT_/i, tableName: "MKPF", keyField: "MBLNR", docType: "MATDOC", hint: "\u7269\u6599\u51ED\u8BC1\u62AC\u5934 (MKPF)" },
  { pattern: /^BAPI_MATERIAL_SAVE/i, tableName: "MARA", keyField: "MATNR", hint: "\u7269\u6599\u901A\u7528\u4E3B\u6570\u636E (MARA)" },
  { pattern: /^BAPI_PR_/i, tableName: "EBAN", keyField: "BANFN", hint: "\u91C7\u8D2D\u7533\u8BF7 (EBAN)" },
  { pattern: /^BAPI_SALESORDER_/i, tableName: "VBAK", keyField: "VBELN", docType: "SO", hint: "\u9500\u552E\u8BA2\u5355\u62AC\u5934 (VBAK)" },
  { pattern: /^BAPI_CUSTOMERORDER_/i, tableName: "VBAK", keyField: "VBELN", docType: "SO", hint: "\u9500\u552E\u8BA2\u5355\u62AC\u5934 (VBAK)" },
  { pattern: /^BAPI_ACC_DOCUMENT_/i, tableName: "BKPF", keyField: "BELNR", docType: "FI", hint: "\u4F1A\u8BA1\u51ED\u8BC1\u62AC\u5934 (BKPF)" },
  { pattern: /^BAPI_INCOMINGINVOICE_/i, tableName: "RBKP", keyField: "BELNR", hint: "\u53D1\u7968\u51ED\u8BC1\u62AC\u5934 (RBKP)" },
  { pattern: /^BAPI_OUTB_DELIVERY_/i, tableName: "LIKP", keyField: "VBELN", hint: "\u4EA4\u8D27\u5355\u62AC\u5934 (LIKP)" },
  { pattern: /^BAPI_PRODORD_/i, tableName: "AFKO", keyField: "AUFNR", hint: "\u751F\u4EA7\u8BA2\u5355\u62AC\u5934 (AFKO)" },
  { pattern: /^BAPI_BUPA_/i, tableName: "BUT000", keyField: "PARTNER", hint: "\u4E1A\u52A1\u4F19\u4F34\u4E3B\u6570\u636E (BUT000)" },
  { pattern: /^BAPI_COSTCENTER_/i, tableName: "CSKS", keyField: "KOSTL", hint: "\u6210\u672C\u4E2D\u5FC3\u4E3B\u6570\u636E (CSKS)" }
];
var ALPHA_FIELD_HINTS = {
  VENDOR: { fieldName: "LIFNR", length: 10 },
  LIFNR: { fieldName: "LIFNR", length: 10 },
  CUSTOMER: { fieldName: "KUNNR", length: 10 },
  KUNNR: { fieldName: "KUNNR", length: 10 },
  MATERIAL: { fieldName: "MATNR", length: 18 },
  MATNR: { fieldName: "MATNR", length: 18 },
  PURCHASEORDER: { fieldName: "EBELN", length: 10 },
  PO_NUMBER: { fieldName: "EBELN", length: 10 },
  EBELN: { fieldName: "EBELN", length: 10 },
  COSTCENTER: { fieldName: "KOSTL", length: 10 },
  KOSTL: { fieldName: "KOSTL", length: 10 },
  SALESDOCUMENT: { fieldName: "VBELN", length: 10 },
  VBELN: { fieldName: "VBELN", length: 10 }
};
var ROW_KEY_CANDIDATES = ["PO_ITEM", "PREQ_ITEM", "ITM_NUMBER", "ITEMNO_ACC", "PLANT", "STGE_LOC", "DELIV_ITEM"];
var BAPI_TE_STRUCT_RULES = [
  {
    pattern: /^BAPI_PO_/i,
    candidates: [
      { structure: "BAPI_TE_MEPOHEADER", xStructure: "BAPI_TE_MEPOHEADERX", label: "PO \u62AC\u5934\u589E\u5F3A (CI_EKKODB)", keyFields: ["PO_NUMBER"] },
      { structure: "BAPI_TE_MEPOITEM", xStructure: "BAPI_TE_MEPOITEMX", label: "PO \u884C\u9879\u76EE\u589E\u5F3A (CI_EKPODB)", keyFields: ["PO_ITEM"] },
      { structure: "BAPI_TE_MEPOACCOUNTING", xStructure: "BAPI_TE_MEPOACCOUNTINGX", label: "PO \u79D1\u76EE\u5206\u914D\u589E\u5F3A", keyFields: ["PO_ITEM", "SERIAL_NO"] }
    ]
  },
  {
    pattern: /^BAPI_PR_/i,
    candidates: [
      { structure: "BAPI_TE_MEREQITEM", xStructure: "BAPI_TE_MEREQITEMX", label: "PR \u884C\u9879\u76EE\u589E\u5F3A (CI_EBANDB)", keyFields: ["PREQ_ITEM"] },
      { structure: "BAPI_TE_MEREQACCOUNT", xStructure: "BAPI_TE_MEREQACCOUNTX", label: "PR \u79D1\u76EE\u5206\u914D\u589E\u5F3A", keyFields: ["PREQ_ITEM", "SERIAL_NO"] }
    ]
  },
  {
    pattern: /^BAPI_MATERIAL_SAVE/i,
    candidates: [
      { structure: "BAPI_TE_MARA", xStructure: "BAPI_TE_MARAX", label: "\u7269\u6599\u57FA\u672C\u89C6\u56FE\u589E\u5F3A (MARA)", keyFields: ["MATERIAL"] },
      { structure: "BAPI_TE_MARC", xStructure: "BAPI_TE_MARCX", label: "\u7269\u6599\u5DE5\u5382\u89C6\u56FE\u589E\u5F3A (MARC)", keyFields: ["MATERIAL", "PLANT"] },
      { structure: "BAPI_TE_MARD", xStructure: "BAPI_TE_MARDX", label: "\u7269\u6599\u5E93\u5B58\u5730\u70B9\u589E\u5F3A (MARD)", keyFields: ["MATERIAL", "PLANT", "STGE_LOC"] },
      { structure: "BAPI_TE_MVKE", xStructure: "BAPI_TE_MVKEX", label: "\u7269\u6599\u9500\u552E\u89C6\u56FE\u589E\u5F3A (MVKE)", keyFields: ["MATERIAL", "SALES_ORG", "DISTR_CHAN"] }
    ]
  },
  {
    pattern: /^BAPI_(?:SALESORDER|CUSTOMERORDER)_/i,
    candidates: [
      { structure: "BAPI_TE_VBAK", xStructure: "BAPI_TE_VBAKX", label: "\u9500\u552E\u8BA2\u5355\u62AC\u5934\u589E\u5F3A (VBAK)", keyFields: ["VBELN"] },
      { structure: "BAPI_TE_VBAP", xStructure: "BAPI_TE_VBAPX", label: "\u9500\u552E\u8BA2\u5355\u884C\u9879\u76EE\u589E\u5F3A (VBAP)", keyFields: ["VBELN", "POSNR"] }
    ]
  },
  {
    pattern: /^BAPI_GOODSMVT_/i,
    candidates: [
      { structure: "BAPI_TE_XMKPF", label: "\u7269\u6599\u51ED\u8BC1\u62AC\u5934\u589E\u5F3A (MKPF)", keyFields: [] },
      { structure: "BAPI_TE_XMSEG", label: "\u7269\u6599\u51ED\u8BC1\u884C\u589E\u5F3A (MSEG)", keyFields: ["MATDOC_ITM"] }
    ]
  },
  {
    pattern: /^BAPI_INCOMINGINVOICE_/i,
    candidates: [
      { structure: "BAPI_TE_INCOMINGINVOICE", label: "\u91C7\u8D2D\u53D1\u7968\u62AC\u5934\u589E\u5F3A (RBKP)", keyFields: [] }
    ]
  },
  {
    pattern: /^BAPI_ACC_DOCUMENT_/i,
    candidates: [
      { structure: "ZEXT_ACC_DOC", label: "\u4F1A\u8BA1\u51ED\u8BC1\u81EA\u5B9A\u4E49\u589E\u5F3A\u7ED3\u6784", keyFields: ["POSNR"] }
    ]
  }
];
var BAPI_HYDRATE_RULES = [
  {
    pattern: /^BAPI_PO_/i,
    spec: { kind: "PO", label: "\u53C2\u7167\u91C7\u8D2D\u8BA2\u5355", placeholder: "\u91C7\u8D2D\u8BA2\u5355\u53F7", tableName: "EKKO", keyField: "EBELN" }
  },
  {
    pattern: /^BAPI_GOODSMVT_/i,
    spec: { kind: "MATDOC", label: "\u53C2\u7167\u5355\u636E", placeholder: "\u91C7\u8D2D\u8BA2\u5355\u53F7 / \u7269\u6599\u51ED\u8BC1\u53F7", tableName: "EKKO", keyField: "EBELN" }
  },
  {
    pattern: /^BAPI_PR_/i,
    spec: { kind: "PR", label: "\u53C2\u7167\u91C7\u8D2D\u7533\u8BF7", placeholder: "\u91C7\u8D2D\u7533\u8BF7\u53F7", tableName: "EBAN", keyField: "BANFN" }
  },
  {
    pattern: /^BAPI_MATERIAL_SAVE/i,
    spec: { kind: "MAT", label: "\u53C2\u7167\u7269\u6599", placeholder: "\u7269\u6599\u53F7", tableName: "MARA", keyField: "MATNR" }
  },
  {
    pattern: /^BAPI_(?:SALESORDER|CUSTOMERORDER)_/i,
    spec: { kind: "SO", label: "\u53C2\u7167\u9500\u552E\u8BA2\u5355", placeholder: "\u9500\u552E\u8BA2\u5355\u53F7", tableName: "VBAK", keyField: "VBELN" }
  },
  {
    pattern: /^BAPI_ACC_DOCUMENT_/i,
    spec: { kind: "FI", label: "\u53C2\u7167\u4F1A\u8BA1\u51ED\u8BC1", placeholder: "\u4F1A\u8BA1\u51ED\u8BC1\u53F7", tableName: "BKPF", keyField: "BELNR" }
  },
  {
    pattern: /^BAPI_INCOMINGINVOICE_/i,
    spec: { kind: "IV", label: "\u53C2\u7167\u5355\u636E", placeholder: "\u53D1\u7968\u53F7 / \u91C7\u8D2D\u8BA2\u5355\u53F7", tableName: "RBKP", keyField: "BELNR" }
  }
];
function suggestTeStructuresForBapi(functionName) {
  const fn = functionName.trim().toUpperCase();
  for (const r of BAPI_TE_STRUCT_RULES) {
    if (r.pattern.test(fn)) return r.candidates;
  }
  return [];
}
function suggestHydrateSpecForBapi(functionName) {
  const fn = functionName.trim().toUpperCase();
  for (const r of BAPI_HYDRATE_RULES) {
    if (r.pattern.test(fn)) return r.spec;
  }
  return void 0;
}
function isCustomExtensionField(fieldName) {
  const f = fieldName.trim().toUpperCase();
  return /^(ZZ|YY|Z_|Y_|\/[A-Z0-9]+\/)/.test(f);
}
function suggestVerifyTargetForBapi(functionName) {
  const fn = functionName.trim().toUpperCase();
  for (const r of BAPI_VERIFY_RULES) {
    if (r.pattern.test(fn)) {
      return {
        tableName: r.tableName,
        keyField: r.keyField,
        ...r.docType ? { docType: r.docType } : {},
        hint: r.hint
      };
    }
  }
  return void 0;
}
function detectBapiXPairs(params) {
  const byName = /* @__PURE__ */ new Map();
  for (const p of params) {
    byName.set(p.name.trim().toUpperCase(), p);
  }
  const pairs = [];
  const seen = /* @__PURE__ */ new Set();
  for (const p of params) {
    const name2 = p.name.trim().toUpperCase();
    if (p.paramType !== "I" && p.paramType !== "T") continue;
    if (name2.endsWith("X")) continue;
    const xCandidate = `${name2}X`;
    const match = byName.get(xCandidate);
    if (match && (match.paramType === "I" || match.paramType === "T") && !seen.has(name2)) {
      seen.add(name2);
      pairs.push({
        dataParam: name2,
        xParam: xCandidate,
        paramType: p.paramType === "T" ? "T" : "I"
      });
    }
  }
  return pairs;
}
function analyzeBapiSignatureMeta(functionName, params) {
  const fn = functionName.trim().toUpperCase();
  const isBapi = fn.startsWith("BAPI_");
  const supportsTestRun = params.some((p) => p.name.toUpperCase() === "TESTRUN" || p.name.toUpperCase() === "TEST_RUN");
  const isReadOnlyBapi = /(?:GETDETAIL|GETLIST|GETSTATUS|GETITEMS|GET_DETAIL|CHECK|EXISTENCE|SIMULATE|READ)/i.test(fn);
  const requiresCommit = isBapi && !isReadOnlyBapi && !/^BAPI_TRANSACTION_/i.test(fn);
  const supportsExtensionIn = params.some(
    (p) => p.name.toUpperCase() === "EXTENSIONIN" || p.name.toUpperCase() === "EXTENSION2" || (p.structure || "").toUpperCase() === "BAPIPAREX"
  );
  const retParam = params.find((p) => p.name.toUpperCase() === "RETURN") || params.find((p) => /RETURN/i.test(p.name) && (p.paramType === "T" || p.paramType === "E")) || params.find((p) => /BAPIRET/i.test(p.structure || ""));
  const exportDocParams = params.filter(
    (p) => p.paramType === "E" && /(?:ORDER|DOCUMENT|NUMBER|KEY|BELNR|EBELN|MBLNR|VBELN|MATNR|BANFN|PARTNER)/i.test(p.name)
  ).map((p) => p.name.toUpperCase());
  const teStructCandidates = supportsExtensionIn ? suggestTeStructuresForBapi(fn) : [];
  const hydrateSupported = suggestHydrateSpecForBapi(fn);
  return {
    isBapi,
    supportsTestRun,
    requiresCommit,
    supportsExtensionIn,
    ...retParam ? { returnParam: retParam.name.toUpperCase(), returnParamType: retParam.paramType === "E" ? "E" : "T" } : {},
    exportDocParams,
    xPairs: detectBapiXPairs(params),
    ...teStructCandidates.length > 0 ? { teStructCandidates } : {},
    ...hydrateSupported ? { hydrateSupported } : {},
    suggestedVerify: suggestVerifyTargetForBapi(fn)
  };
}
function autoSyncXFlags(params, tables, xPairs) {
  const nextParams = { ...params };
  const nextTables = { ...tables };
  let fixedCount = 0;
  for (const pair of xPairs) {
    if (pair.paramType === "I") {
      const dataVal = nextParams[pair.dataParam];
      if (!dataVal || typeof dataVal !== "object" || Array.isArray(dataVal)) continue;
      const dataObj = dataVal;
      const curX = nextParams[pair.xParam] && typeof nextParams[pair.xParam] === "object" && !Array.isArray(nextParams[pair.xParam]) ? { ...nextParams[pair.xParam] } : {};
      for (const [k, v] of Object.entries(dataObj)) {
        if (v === void 0 || v === null || String(v).trim() === "") continue;
        const fk = k.toUpperCase();
        if (curX[fk] !== "X" && curX[k] !== "X") {
          curX[fk] = "X";
          fixedCount += 1;
        }
      }
      if (Object.keys(curX).length > 0) {
        nextParams[pair.xParam] = curX;
      }
    } else {
      const rows = nextTables[pair.dataParam];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const curXRows = Array.isArray(nextTables[pair.xParam]) ? nextTables[pair.xParam] : [];
      const syncedRows = rows.map((row, idx) => {
        const curX = curXRows[idx] ? { ...curXRows[idx] } : {};
        for (const [k, v] of Object.entries(row)) {
          if (v === void 0 || v === null || String(v).trim() === "") continue;
          const fk = k.toUpperCase();
          if (ROW_KEY_CANDIDATES.includes(fk)) {
            if (curX[fk] !== v) {
              curX[fk] = v;
              fixedCount += 1;
            }
            const keyFlag = `${fk}X`;
            if (curX[keyFlag] !== "X" && (fk === "PO_ITEM" || fk === "PREQ_ITEM")) {
              curX[keyFlag] = "X";
              fixedCount += 1;
            }
          } else if (curX[fk] !== "X" && curX[k] !== "X") {
            curX[fk] = "X";
            fixedCount += 1;
          }
        }
        return curX;
      });
      nextTables[pair.xParam] = syncedRows;
    }
  }
  return { params: nextParams, tables: nextTables, fixedCount };
}
function runBapiPreflightCheck(input) {
  const issues = [];
  const fn = input.functionName.trim().toUpperCase();
  const xPairs = input.inspect?.xPairs ?? [];
  const requiresCommit = input.inspect?.requiresCommit ?? (fn.startsWith("BAPI_") && !/(?:GET|READ|CHECK|LIST)/i.test(fn));
  let seq = 0;
  const push = (item) => {
    issues.push({ id: `pf-${++seq}`, ...item });
  };
  for (const p of input.inspect?.params ?? []) {
    if (p.paramType === "I" && !p.optional) {
      const pname = p.name.toUpperCase();
      const hasVal = Object.keys(input.params).some(
        (k) => k.toUpperCase() === pname && input.params[k] !== void 0 && String(input.params[k]).trim() !== ""
      );
      if (!hasVal) {
        push({
          severity: "err",
          code: "MISSING_REQUIRED",
          title: `\u7F3A\u5C11\u5FC5\u4F20\u53C2\u6570 ${pname}`,
          detail: `${fn} \u5B9A\u4E49\u4E86\u5FC5\u4F20\u8F93\u5165\u53C2\u6570 ${pname}${p.structure ? ` (${p.structure})` : ""}\uFF0C\u672A\u4F20\u5165\u53EF\u80FD\u5BFC\u81F4\u8C03\u7528\u76F4\u63A5\u62A5\u9519\u3002`,
          paramName: pname
        });
      }
    }
  }
  for (const pair of xPairs) {
    if (pair.paramType === "I") {
      const dataVal = input.params[pair.dataParam];
      if (!dataVal || typeof dataVal !== "object" || Array.isArray(dataVal)) continue;
      const dataObj = dataVal;
      const xVal = input.params[pair.xParam];
      const xObj = xVal && typeof xVal === "object" && !Array.isArray(xVal) ? xVal : {};
      const missingFields = [];
      for (const [k, v] of Object.entries(dataObj)) {
        if (v === void 0 || v === null || String(v).trim() === "") continue;
        const fk = k.toUpperCase();
        if (xObj[fk] !== "X" && xObj[k] !== "X") {
          missingFields.push(fk);
        }
      }
      if (missingFields.length > 0) {
        push({
          severity: "err",
          code: "MISSING_X_FLAG",
          title: `\u6F0F\u4F20\u66F4\u65B0\u6807\u8BB0 ${pair.xParam} (${missingFields.slice(0, 4).join(", ")})`,
          detail: `\u4F60\u4F20\u5165\u4E86 ${pair.dataParam} \u7684\u5B57\u6BB5 ${missingFields.join("\u3001")}\uFF0C\u4F46\u914D\u5957\u66F4\u65B0\u7ED3\u6784 ${pair.xParam} \u672A\u7F6E 'X'\uFF0CSAP BAPI \u4F1A\u8FD4\u56DE\u6210\u529F\u5374\u9759\u9ED8\u5FFD\u7565\u8FD9\u4E9B\u4FEE\u6539\u3002`,
          paramName: pair.xParam,
          fieldName: missingFields[0],
          autoFixable: true
        });
      }
    } else {
      const rows = input.tables[pair.dataParam];
      if (!Array.isArray(rows) || rows.length === 0) continue;
      const xRows = Array.isArray(input.tables[pair.xParam]) ? input.tables[pair.xParam] : [];
      if (xRows.length < rows.length) {
        push({
          severity: "err",
          code: "MISSING_X_FLAG",
          title: `\u8868\u53C2 ${pair.dataParam} \u7F3A\u5C11\u914D\u5957 ${pair.xParam} \u6807\u8BB0\u884C`,
          detail: `${pair.dataParam} \u6709 ${rows.length} \u884C\u6570\u636E\uFF0C\u4F46 ${pair.xParam} \u4EC5 ${xRows.length} \u884C\uFF0CBAPI \u5C06\u5FFD\u7565\u672A\u6807\u8BB0\u7684\u884C\u9879\u76EE\u53D8\u66F4\u3002`,
          paramName: pair.xParam,
          autoFixable: true
        });
      } else {
        const missingRowFields = [];
        rows.forEach((row, idx) => {
          const xRow = xRows[idx] ?? {};
          for (const [k, v] of Object.entries(row)) {
            if (v === void 0 || v === null || String(v).trim() === "") continue;
            const fk = k.toUpperCase();
            if (ROW_KEY_CANDIDATES.includes(fk)) {
              if ((fk === "PO_ITEM" || fk === "PREQ_ITEM") && xRow[`${fk}X`] !== "X") {
                missingRowFields.push(`${fk}X`);
              }
            } else if (xRow[fk] !== "X" && xRow[k] !== "X") {
              missingRowFields.push(fk);
            }
          }
        });
        if (missingRowFields.length > 0) {
          const uniq = [...new Set(missingRowFields)];
          push({
            severity: "err",
            code: "MISSING_ROW_KEY_X",
            title: `\u8868\u53C2 ${pair.xParam} \u6F0F\u6807\u5B57\u6BB5 (${uniq.slice(0, 4).join(", ")})`,
            detail: `\u884C\u9879\u76EE\u8868 ${pair.dataParam} \u4FEE\u6539\u4E86 ${uniq.join("\u3001")}\uFF0C\u4F46 ${pair.xParam} \u4E2D\u5BF9\u5E94\u6807\u8BB0\u672A\u7F6E 'X'\u3002`,
            paramName: pair.xParam,
            autoFixable: true
          });
        }
      }
    }
  }
  if (input.testRun) {
    push({
      severity: "warn",
      code: "TESTRUN_ACTIVE",
      title: "\u5F53\u524D\u5904\u4E8E\u6A21\u62DF\u8BD5\u8DD1 (TESTRUN = X)",
      detail: "\u6A21\u62DF\u6A21\u5F0F\u4E0B BAPI \u4EC5\u6267\u884C\u4E1A\u52A1\u6821\u9A8C\uFF0C\u4E0D\u4F1A\u771F\u6B63\u5199\u5165 SAP \u6570\u636E\u5E93\u3002"
    });
  } else if (requiresCommit && !input.commit) {
    push({
      severity: "err",
      code: "MISSING_COMMIT",
      title: "\u672A\u542F\u7528 BAPI_TRANSACTION_COMMIT",
      detail: `${fn} \u5C5E\u4E8E\u5199\u5E93 BAPI\uFF0C\u672A\u6267\u884C BAPI_TRANSACTION_COMMIT (WAIT = 'X') \u4F1A\u5BFC\u81F4\u6267\u884C\u770B\u4F3C\u6210\u529F\u4F46\u6570\u636E\u5E93\u9690\u5F0F\u56DE\u6EDA\u3002`
    });
  } else if (requiresCommit && input.commit && input.mode !== "abap") {
    push({
      severity: "warn",
      code: "STATELESS_RFC_NO_COMMIT",
      title: "\u65E0\u72B6\u6001 RFC \u6A21\u5F0F\u4E0D\u4F1A\u5728\u540C\u4E00\u4E8B\u52A1\u5185\u6267\u884C COMMIT",
      detail: "\u72EC\u7ACB RFC \u5355\u6B21\u8C03\u7528\u7ED3\u675F\u540E\u8FDE\u63A5\u5373\u91CA\u653E\uFF0C\u65E0\u6CD5\u5728\u540C\u4E00 LUW \u5185\u8FFD\u52A0 BAPI_TRANSACTION_COMMIT\uFF1B\u9A8C\u8BC1\u771F\u5B9E\u843D\u5E93\u8BF7\u4F7F\u7528\u300C\u540C LUW \u4E8B\u52A1 (ABAP)\u300D\u6A21\u5F0F\u3002"
    });
  }
  const checkAlphaObj = (container, obj) => {
    for (const [k, v] of Object.entries(obj)) {
      const raw = String(v ?? "").trim();
      if (!raw || !/^\d+$/.test(raw)) continue;
      const hint = ALPHA_FIELD_HINTS[k.toUpperCase()];
      if (hint && raw.length < hint.length) {
        push({
          severity: "warn",
          code: "UNPADDED_ALPHA",
          title: `${container}.${k.toUpperCase()} \u672A\u8865\u9F50 ${hint.length} \u4F4D\u524D\u5BFC\u96F6`,
          detail: `\u5F53\u524D\u503C '${raw}' \u957F\u5EA6\u4E0D\u8DB3 ${hint.length} \u4F4D\uFF0C\u90E8\u5206 BAPI \u4E0D\u4F1A\u81EA\u52A8\u505A ALPHA \u8F6C\u6362\uFF0C\u53EF\u80FD\u5BFC\u81F4\u67E5\u65E0\u4E3B\u6570\u636E\u6216\u9759\u9ED8\u8DF3\u8FC7\u3002`,
          paramName: container,
          fieldName: k.toUpperCase(),
          autoFixable: true
        });
      }
    }
  };
  for (const [k, v] of Object.entries(input.params)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      checkAlphaObj(k, v);
    } else {
      checkAlphaObj("IMPORT", { [k]: v });
    }
  }
  for (const [tk, rows] of Object.entries(input.tables)) {
    if (rows[0]) checkAlphaObj(tk, rows[0]);
  }
  const extRows = input.tables.EXTENSIONIN ?? input.tables.EXTENSION2;
  if (Array.isArray(extRows) && extRows.length > 0) {
    const structSet = new Set(
      extRows.map((r) => String(r.STRUCTURE ?? "").trim().toUpperCase()).filter(Boolean)
    );
    for (const st of structSet) {
      if (st.startsWith("BAPI_TE_") && !st.endsWith("X") && !/^BAPI_TE_(?:XMKPF|XMSEG|INCOMINGINVOICE)$/i.test(st)) {
        const expectedX = `${st}X`;
        if (!structSet.has(expectedX)) {
          push({
            severity: "err",
            code: "EXTENSIONIN_MISSING_X",
            title: `EXTENSIONIN \u7F3A\u5C11\u914D\u5957 ${expectedX} \u6807\u8BB0\u884C`,
            detail: `\u4F60\u4F20\u5165\u4E86\u81EA\u5B9A\u4E49\u589E\u5F3A\u7ED3\u6784 ${st}\uFF0C\u4F46 EXTENSIONIN \u4E2D\u672A\u5305\u542B\u5BF9\u5E94\u7684 ${expectedX}\uFF0CSAP \u4F1A\u9759\u9ED8\u5FFD\u7565\u6240\u6709 Z \u5B57\u6BB5\u5199\u5165\u3002`,
            paramName: "EXTENSIONIN",
            fieldName: expectedX,
            autoFixable: true
          });
        }
      }
    }
    for (const r of extRows) {
      for (const vp of ["VALUEPART1", "VALUEPART2", "VALUEPART3", "VALUEPART4"]) {
        const s = String(r[vp] ?? "");
        if (s.length > 240) {
          push({
            severity: "err",
            code: "EXTENSIONIN_OVERFLOW",
            title: `EXTENSIONIN.${vp} \u8D85\u51FA 240 \u5B57\u7B26\u9650\u5236 (${s.length})`,
            detail: `SAP BAPIPAREX \u6BCF\u4E2A VALUEPART \u6BB5\u56FA\u5B9A\u4E3A 240 \u5B57\u7B26\uFF0C\u8D85\u957F\u5C06\u88AB\u622A\u65AD\u5BFC\u81F4\u540E\u7EED\u81EA\u5B9A\u4E49\u5B57\u6BB5\u5168\u90E8\u9519\u4F4D\u3002`,
            paramName: "EXTENSIONIN",
            fieldName: vp
          });
        }
      }
    }
  }
  return issues;
}
function mapHydratedDocToBapiPayload(input) {
  const fn = input.functionName.trim().toUpperCase();
  const h = input.headerRow ?? {};
  const items = input.itemRows ?? [];
  const str = (v) => String(v ?? "").trim();
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  const extensionEntries = [];
  const extractCustomExt = (structure, xStructure, keyMap, row) => {
    const teFields = input.teStructFields?.[structure] ?? [];
    const customVals = {};
    for (const [k, v] of Object.entries(row)) {
      const ku = k.trim().toUpperCase();
      const sv = str(v);
      if (!sv || !isCustomExtensionField(ku)) continue;
      if (teFields.length === 0 || teFields.some((f) => f.fieldName.toUpperCase() === ku)) {
        customVals[ku] = sv;
      }
    }
    if (Object.keys(customVals).length > 0) {
      extensionEntries.push({
        id: `ext-hyd-${extensionEntries.length + 1}`,
        structure,
        ...xStructure ? { xStructure } : {},
        autoX: Boolean(xStructure),
        values: { ...keyMap, ...customVals }
      });
    }
  };
  if (fn.startsWith("BAPI_PO_")) {
    const ebeln = padSapAlphaValue(str(h.EBELN) || input.docNumber, { fieldName: "EBELN" });
    const headerObj = {};
    if (str(h.BUKRS)) headerObj.COMP_CODE = str(h.BUKRS);
    if (str(h.BSART)) headerObj.DOC_TYPE = str(h.BSART);
    if (str(h.LIFNR)) headerObj.VENDOR = padSapAlphaValue(str(h.LIFNR), { fieldName: "LIFNR" });
    if (str(h.EKORG)) headerObj.PURCH_ORG = str(h.EKORG);
    if (str(h.EKGRP)) headerObj.PUR_GROUP = str(h.EKGRP);
    if (str(h.WAERS)) headerObj.CURRENCY = str(h.WAERS);
    if (str(h.ZTERM)) headerObj.PMNTTRMS = str(h.ZTERM);
    if (str(h.UNSEZ)) headerObj.OUR_REF = str(h.UNSEZ);
    const poItems = items.map((r, idx) => {
      const itemNo = padSapAlphaValue(str(r.EBELP) || String((idx + 1) * 10), { fieldName: "EBELP", length: 5 });
      const row = { PO_ITEM: itemNo };
      if (str(r.MATNR)) row.MATERIAL = padSapAlphaValue(str(r.MATNR), { fieldName: "MATNR" });
      if (str(r.WERKS)) row.PLANT = str(r.WERKS);
      if (str(r.LGORT)) row.STGE_LOC = str(r.LGORT);
      if (str(r.MENGE)) row.QUANTITY = str(r.MENGE);
      if (str(r.MEINS)) row.PO_UNIT = str(r.MEINS);
      if (str(r.NETPR)) row.NET_PRICE = str(r.NETPR);
      return row;
    });
    extractCustomExt("BAPI_TE_MEPOHEADER", "BAPI_TE_MEPOHEADERX", { PO_NUMBER: fn.includes("CHANGE") ? ebeln : "" }, h);
    items.slice(0, 3).forEach((r, idx) => {
      const itemNo = padSapAlphaValue(str(r.EBELP) || String((idx + 1) * 10), { fieldName: "EBELP", length: 5 });
      extractCustomExt("BAPI_TE_MEPOITEM", "BAPI_TE_MEPOITEMX", { PO_ITEM: itemNo }, r);
    });
    if (fn === "BAPI_PO_RELEASE") {
      return {
        summary: `\u5DF2\u53C2\u7167\u91C7\u8D2D\u8BA2\u5355 ${ebeln} \u586B\u5145\u5BA1\u6279\u53C2\u6570`,
        params: { PURCHASEORDER: ebeln, PO_REL_CODE: str(h.FRGCO) || "01" },
        tables: {},
        extensionEntries: [],
        verifyTable: "EKKO",
        verifyWhere: `EBELN = '${ebeln}'`
      };
    }
    const isChange = fn.includes("CHANGE");
    const rawParams = isChange ? { PURCHASEORDER: ebeln, POHEADER: headerObj } : { POHEADER: headerObj };
    const rawTables = poItems.length > 0 ? { POITEM: poItems } : {};
    const synced = autoSyncXFlags(rawParams, rawTables, [
      { dataParam: "POHEADER", xParam: "POHEADERX", paramType: "I" },
      { dataParam: "POITEM", xParam: "POITEMX", paramType: "T" }
    ]);
    return {
      summary: `\u5DF2\u53C2\u7167\u91C7\u8D2D\u8BA2\u5355 ${ebeln} \u586B\u5145\u62AC\u5934 ${Object.keys(headerObj).length} \u5B57\u6BB5\u3001${poItems.length} \u884C\u9879\u76EE${extensionEntries.length > 0 ? `\u3001${extensionEntries.length} \u6761\u589E\u5F3A\u5B57\u6BB5` : ""}`,
      params: synced.params,
      tables: synced.tables,
      extensionEntries,
      verifyTable: "EKKO",
      verifyWhere: isChange ? `EBELN = '${ebeln}'` : ""
    };
  }
  if (fn.startsWith("BAPI_GOODSMVT_")) {
    const isFromMatDoc = Boolean(str(h.MBLNR));
    if (isFromMatDoc) {
      const mblnr = str(h.MBLNR);
      const gmItems2 = items.map((r) => ({
        MATERIAL: padSapAlphaValue(str(r.MATNR), { fieldName: "MATNR" }),
        PLANT: str(r.WERKS),
        STGE_LOC: str(r.LGORT),
        MOVE_TYPE: str(r.BWART) || "101",
        ENTRY_QNT: str(r.ERFMG) || str(r.MENGE) || "1",
        ENTRY_UOM: str(r.ERFME) || str(r.MEINS) || "EA",
        ...str(r.EBELN) ? { PO_NUMBER: padSapAlphaValue(str(r.EBELN), { fieldName: "EBELN" }), MVT_IND: "B" } : {},
        ...str(r.EBELP) ? { PO_ITEM: padSapAlphaValue(str(r.EBELP), { fieldName: "EBELP", length: 5 }) } : {}
      }));
      const bwart = gmItems2[0]?.MOVE_TYPE || "101";
      const gmCode = bwart.startsWith("1") ? "01" : bwart.startsWith("2") ? "03" : bwart.startsWith("3") ? "04" : "05";
      return {
        summary: `\u5DF2\u4ECE\u7269\u6599\u51ED\u8BC1 ${mblnr} \u514B\u9686 ${gmItems2.length} \u884C\u79FB\u52A8\u660E\u7EC6 (\u79FB\u52A8\u7C7B\u578B ${bwart})`,
        params: {
          GOODSMVT_HEADER: { PSTNG_DATE: today, DOC_DATE: today, HEADER_TXT: `REF ${mblnr}` },
          GOODSMVT_CODE: { GM_CODE: gmCode }
        },
        tables: { GOODSMVT_ITEM: gmItems2 },
        extensionEntries,
        verifyTable: "MKPF",
        verifyWhere: ""
      };
    }
    const ebeln = padSapAlphaValue(str(h.EBELN) || input.docNumber, { fieldName: "EBELN" });
    const gmItems = items.map((r, idx) => ({
      MATERIAL: padSapAlphaValue(str(r.MATNR), { fieldName: "MATNR" }),
      PLANT: str(r.WERKS),
      STGE_LOC: str(r.LGORT),
      MOVE_TYPE: "101",
      MVT_IND: "B",
      PO_NUMBER: ebeln,
      PO_ITEM: padSapAlphaValue(str(r.EBELP) || String((idx + 1) * 10), { fieldName: "EBELP", length: 5 }),
      ENTRY_QNT: str(r.MENGE) || "1",
      ENTRY_UOM: str(r.MEINS) || "EA"
    }));
    return {
      summary: `\u5DF2\u53C2\u7167\u91C7\u8D2D\u8BA2\u5355 ${ebeln} \u751F\u6210 ${gmItems.length} \u884C 101 \u6536\u8D27\u5165\u53C2`,
      params: {
        GOODSMVT_HEADER: { PSTNG_DATE: today, DOC_DATE: today, REF_DOC_NO: ebeln },
        GOODSMVT_CODE: { GM_CODE: "01" }
      },
      tables: { GOODSMVT_ITEM: gmItems },
      extensionEntries,
      verifyTable: "MKPF",
      verifyWhere: ""
    };
  }
  if (fn.startsWith("BAPI_PR_")) {
    const first = items[0] ?? h;
    const banfn = padSapAlphaValue(str(first.BANFN) || input.docNumber, { fieldName: "BANFN" });
    const prHeader = { PR_TYPE: str(first.BSART) || "NB" };
    const prItems = items.map((r, idx) => ({
      PREQ_ITEM: padSapAlphaValue(str(r.BNFPO) || String((idx + 1) * 10), { fieldName: "BNFPO", length: 5 }),
      MATERIAL: padSapAlphaValue(str(r.MATNR), { fieldName: "MATNR" }),
      PLANT: str(r.WERKS),
      STORE_LOC: str(r.LGORT),
      PUR_GROUP: str(r.EKGRP),
      QUANTITY: str(r.MENGE) || "1",
      UNIT: str(r.MEINS) || "EA",
      DELIV_DATE: str(r.LFDAT) || today,
      ...str(r.PREIS) ? { PREQ_PRICE: str(r.PREIS) } : {}
    }));
    const isChange = fn.includes("CHANGE");
    const synced = autoSyncXFlags(
      isChange ? { NUMBER: banfn, PRHEADER: prHeader } : { PRHEADER: prHeader },
      { PRITEM: prItems },
      [
        { dataParam: "PRHEADER", xParam: "PRHEADERX", paramType: "I" },
        { dataParam: "PRITEM", xParam: "PRITEMX", paramType: "T" }
      ]
    );
    return {
      summary: `\u5DF2\u53C2\u7167\u91C7\u8D2D\u7533\u8BF7 ${banfn} \u586B\u5145 ${prItems.length} \u884C\u660E\u7EC6`,
      params: synced.params,
      tables: synced.tables,
      extensionEntries,
      verifyTable: "EBAN",
      verifyWhere: isChange ? `BANFN = '${banfn}'` : ""
    };
  }
  if (fn.startsWith("BAPI_MATERIAL_SAVE")) {
    const matnr = padSapAlphaValue(str(h.MATNR) || input.docNumber, { fieldName: "MATNR" });
    const makt = input.extraRows?.MAKT?.[0] ?? {};
    const marc = input.extraRows?.MARC?.[0] ?? {};
    const mard = input.extraRows?.MARD?.[0] ?? {};
    const headData = {
      MATERIAL: matnr,
      IND_SECTOR: str(h.MBRSH) || "M",
      MATL_TYPE: str(h.MTART) || "ROH",
      BASIC_VIEW: "X",
      ...str(marc.WERKS) ? { PURCHASE_VIEW: "X", MRP_VIEW: "X" } : {},
      ...str(mard.LGORT) ? { STORAGE_VIEW: "X" } : {}
    };
    const clientData = {};
    if (str(h.MEINS)) clientData.BASE_UOM = str(h.MEINS);
    if (str(h.MATKL)) clientData.MATL_GROUP = str(h.MATKL);
    const params = { HEADDATA: headData, CLIENTDATA: clientData };
    const xPairs = [{ dataParam: "CLIENTDATA", xParam: "CLIENTDATAX", paramType: "I" }];
    if (str(marc.WERKS)) {
      params.PLANTDATA = {
        PLANT: str(marc.WERKS),
        ...str(marc.DISMM) ? { MRP_TYPE: str(marc.DISMM) } : {},
        ...str(marc.EKGRP) ? { PUR_GROUP: str(marc.EKGRP) } : {}
      };
      xPairs.push({ dataParam: "PLANTDATA", xParam: "PLANTDATAX", paramType: "I" });
    }
    if (str(mard.WERKS) && str(mard.LGORT)) {
      params.STORAGELOCATIONDATA = { PLANT: str(mard.WERKS), STGE_LOC: str(mard.LGORT) };
      xPairs.push({ dataParam: "STORAGELOCATIONDATA", xParam: "STORAGELOCATIONDATAX", paramType: "I" });
    }
    extractCustomExt("BAPI_TE_MARA", "BAPI_TE_MARAX", { MATERIAL: matnr }, h);
    const synced = autoSyncXFlags(params, {}, xPairs);
    const tables = str(makt.MAKTX) ? { MATERIALDESCRIPTION: [{ LANGU: "1", MATL_DESC: str(makt.MAKTX) }] } : {};
    return {
      summary: `\u5DF2\u53C2\u7167\u7269\u6599 ${matnr} \u586B\u5145\u57FA\u672C\u89C6\u56FE${str(marc.WERKS) ? `\u3001\u5DE5\u5382 ${str(marc.WERKS)}` : ""}${str(mard.LGORT) ? `\u3001\u5E93\u4F4D ${str(mard.LGORT)}` : ""}`,
      params: synced.params,
      tables,
      extensionEntries,
      verifyTable: "MARA",
      verifyWhere: `MATNR = '${matnr}'`
    };
  }
  if (/^BAPI_(?:SALESORDER|CUSTOMERORDER)_/i.test(fn)) {
    const vbeln = padSapAlphaValue(str(h.VBELN) || input.docNumber, { fieldName: "VBELN" });
    const isChange = fn.includes("CHANGE");
    const orderHeader = {};
    if (str(h.AUART) && !isChange) orderHeader.DOC_TYPE = str(h.AUART);
    if (str(h.VKORG)) orderHeader.SALES_ORG = str(h.VKORG);
    if (str(h.VTWEG)) orderHeader.DISTR_CHAN = str(h.VTWEG);
    if (str(h.SPART)) orderHeader.DIVISION = str(h.SPART);
    if (str(h.BSTNK)) orderHeader.PURCH_NO_C = str(h.BSTNK);
    const itemKey = isChange ? "ORDER_ITEM_IN" : "ORDER_ITEMS_IN";
    const itemXKey = isChange ? "ORDER_ITEM_INX" : "ORDER_ITEMS_INX";
    const soItems = items.map((r, idx) => ({
      ITM_NUMBER: padSapAlphaValue(str(r.POSNR) || String((idx + 1) * 10), { fieldName: "POSNR", length: 6 }),
      MATERIAL: padSapAlphaValue(str(r.MATNR), { fieldName: "MATNR" }),
      ...str(r.WERKS) ? { PLANT: str(r.WERKS) } : {},
      ...str(r.KWMENG) ? { TARGET_QTY: str(r.KWMENG) } : {}
    }));
    const params = isChange ? {
      SALESDOCUMENT: vbeln,
      ORDER_HEADER_IN: orderHeader,
      ORDER_HEADER_INX: { UPDATEFLAG: "U" }
    } : {
      ORDER_HEADER_IN: orderHeader,
      ORDER_HEADER_INX: { UPDATEFLAG: "I" }
    };
    const tables = {
      [itemKey]: soItems,
      [itemXKey]: soItems.map((it) => ({
        ITM_NUMBER: it.ITM_NUMBER,
        UPDATEFLAG: isChange ? "U" : "I",
        ...it.MATERIAL ? { MATERIAL: "X" } : {},
        ...it.PLANT ? { PLANT: "X" } : {},
        ...it.TARGET_QTY ? { TARGET_QTY: "X" } : {}
      }))
    };
    if (!isChange && str(h.KUNNR)) {
      tables.ORDER_PARTNERS = [
        { PARTN_ROLE: "AG", PARTN_NUMB: padSapAlphaValue(str(h.KUNNR), { fieldName: "KUNNR" }) }
      ];
    }
    extractCustomExt("BAPI_TE_VBAK", "BAPI_TE_VBAKX", { VBELN: isChange ? vbeln : "" }, h);
    const synced = autoSyncXFlags(params, tables, [
      { dataParam: "ORDER_HEADER_IN", xParam: "ORDER_HEADER_INX", paramType: "I" }
    ]);
    return {
      summary: `\u5DF2\u53C2\u7167\u9500\u552E\u8BA2\u5355 ${vbeln} \u586B\u5145\u62AC\u5934\u4E0E ${soItems.length} \u884C\u9879\u76EE`,
      params: synced.params,
      tables: synced.tables,
      extensionEntries,
      verifyTable: "VBAK",
      verifyWhere: isChange ? `VBELN = '${vbeln}'` : ""
    };
  }
  if (fn.startsWith("BAPI_ACC_DOCUMENT_")) {
    const belnr = padSapAlphaValue(str(h.BELNR) || input.docNumber, { fieldName: "BELNR" });
    const docHeader = {
      BUS_ACT: "RFBU",
      USERNAME: "SAP_LENS",
      COMP_CODE: str(h.BUKRS),
      DOC_TYPE: str(h.BLART) || "SA",
      DOC_DATE: str(h.BLDAT) || today,
      PSTNG_DATE: str(h.BUDAT) || today,
      ...str(h.XBLNR) ? { REF_DOC_NO: str(h.XBLNR) } : {},
      ...str(h.BKTXT) ? { HEADER_TXT: str(h.BKTXT) } : {}
    };
    const waers = str(h.WAERS) || "CNY";
    const glItems = [];
    const currItems = [];
    items.forEach((r, idx) => {
      const itemNo = String(idx + 1).padStart(10, "0");
      const amtRaw = Number(str(r.WRBTR).replace(/,/g, "")) || 0;
      const signedAmt = str(r.SHKZG).toUpperCase() === "H" ? -Math.abs(amtRaw) : Math.abs(amtRaw);
      glItems.push({
        ITEMNO_ACC: itemNo,
        GL_ACCOUNT: padSapAlphaValue(str(r.HKONT), { fieldName: "HKONT", length: 10 }),
        ...str(r.KOSTL) ? { COSTCENTER: padSapAlphaValue(str(r.KOSTL), { fieldName: "KOSTL" }) } : {},
        ...str(r.MWSKZ) ? { TAX_CODE: str(r.MWSKZ) } : {},
        ...str(r.SGTXT) ? { ITEM_TEXT: str(r.SGTXT) } : {}
      });
      currItems.push({
        ITEMNO_ACC: itemNo,
        CURRENCY: waers,
        AMT_DOCCUR: signedAmt.toFixed(2)
      });
    });
    return {
      summary: `\u5DF2\u53C2\u7167\u4F1A\u8BA1\u51ED\u8BC1 ${belnr} \u586B\u5145\u62AC\u5934\u4E0E ${glItems.length} \u884C\u5206\u5F55`,
      params: { DOCUMENTHEADER: docHeader },
      tables: { ACCOUNTGL: glItems, CURRENCYAMOUNT: currItems },
      extensionEntries,
      verifyTable: "BKPF",
      verifyWhere: ""
    };
  }
  if (fn.startsWith("BAPI_INCOMINGINVOICE_")) {
    const isRbkp = Boolean(str(h.BELNR));
    const docId = str(h.BELNR) || str(h.EBELN) || input.docNumber;
    const itemData = items.map((r, idx) => ({
      INVOICE_DOC_ITEM: String(idx + 1).padStart(6, "0"),
      PO_NUMBER: padSapAlphaValue(str(r.EBELN) || str(h.EBELN), { fieldName: "EBELN" }),
      PO_ITEM: padSapAlphaValue(str(r.EBELP) || String((idx + 1) * 10), { fieldName: "EBELP", length: 5 }),
      ITEM_AMOUNT: str(r.WRBTR) || str(r.NETPR) || "100.00",
      QUANTITY: str(r.MENGE) || "1",
      PO_UNIT: str(r.BSTME) || str(r.MEINS) || "EA",
      ...str(r.MWSKZ) ? { TAX_CODE: str(r.MWSKZ) } : {}
    }));
    return {
      summary: `\u5DF2\u53C2\u7167${isRbkp ? "\u91C7\u8D2D\u53D1\u7968" : "\u91C7\u8D2D\u8BA2\u5355"} ${docId} \u586B\u5145 ${itemData.length} \u884C\u660E\u7EC6`,
      params: {
        HEADERDATA: {
          INVOICE_IND: "X",
          DOC_TYPE: str(h.BLART) || "RE",
          DOC_DATE: today,
          PSTNG_DATE: today,
          COMP_CODE: str(h.BUKRS),
          CURRENCY: str(h.WAERS) || "CNY",
          GROSS_AMOUNT: str(h.RMWWR) || itemData[0]?.ITEM_AMOUNT || "100.00"
        }
      },
      tables: { ITEMDATA: itemData },
      extensionEntries,
      verifyTable: "RBKP",
      verifyWhere: ""
    };
  }
  return {
    summary: `\u5DF2\u4ECE\u5355\u636E ${input.docNumber} \u63D0\u53D6 ${Object.keys(h).length} \u4E2A\u5B57\u6BB5`,
    params: { ...h },
    tables: items.length > 0 ? { ITEMS: items } : {},
    extensionEntries
  };
}
function diffDbSnapshots(tableName, whereClause, beforeRows, afterRows, fieldLabelMap = {}) {
  const beforeCount = beforeRows.length;
  const afterCount = afterRows.length;
  const rowDelta = afterCount - beforeCount;
  const beforeSample = beforeRows[0];
  const afterSample = afterRows[0];
  const fieldDiffs = [];
  if (beforeSample && afterSample) {
    const allKeys = /* @__PURE__ */ new Set([...Object.keys(beforeSample), ...Object.keys(afterSample)]);
    for (const k of allKeys) {
      if (k === "MANDT" || k === "CLIENT") continue;
      const bVal = String(beforeSample[k] ?? "").trim();
      const aVal = String(afterSample[k] ?? "").trim();
      if (bVal !== aVal) {
        fieldDiffs.push({
          field: k,
          ...fieldLabelMap[k] ? { label: fieldLabelMap[k] } : {},
          before: bVal || "(\u7A7A)",
          after: aVal || "(\u7A7A)"
        });
      }
    }
  }
  const changed = rowDelta !== 0 || fieldDiffs.length > 0;
  return {
    tableName,
    whereClause,
    beforeCount,
    afterCount,
    rowDelta,
    fieldDiffs,
    ...beforeSample ? { beforeSample } : {},
    ...afterSample ? { afterSample } : {},
    changed
  };
}
function synthesizeBapiVerdict(input) {
  const errors = input.returnMessages.filter((m) => m.type === "E" || m.type === "A" || m.type === "X");
  const warnings = input.returnMessages.filter((m) => m.type === "W");
  const noChangeMsg = input.returnMessages.find(
    (m) => /未做任何更改|没有更改|无任何修改|no data changed|no changes made|not changed/i.test(m.message)
  );
  if (errors.length > 0) {
    const first = errors[0];
    const codeStr = first.id && first.number ? `${first.id} ${first.number} \xB7 ` : "";
    return {
      status: "bapi_error",
      headline: `BAPI \u62E6\u622A\u62A5\u9519\uFF1A${codeStr}${first.message}`,
      explanation: `\u5171\u8FD4\u56DE ${errors.length} \u6761\u9519\u8BEF\u6D88\u606F${warnings.length > 0 ? `\u3001${warnings.length} \u6761\u8B66\u544A` : ""}\uFF0C\u4E8B\u52A1\u672A\u63D0\u4EA4\u3002`,
      suspectedReasons: errors.slice(0, 3).map((e) => `[${e.type}] ${e.id ? `${e.id} ${e.number ?? ""}: ` : ""}${e.message}`),
      suggestedFix: "\u67E5\u770B\u4E0B\u65B9 RETURN \u6D88\u606F\u660E\u7EC6\uFF0C\u53EF\u70B9\u51FB\u62A5\u9519\u884C\u4E00\u952E\u8FDB\u5165\u300C\u5F02\u5E38\u8BCA\u65AD\u300D\u8FFD\u67E5\u629B\u9519\u6E90\u7801\u6216\u6838\u5BF9\u5FC5\u586B\u5165\u53C2\u3002"
    };
  }
  if (input.testRun) {
    return {
      status: "testrun_ok",
      headline: `${input.functionName} \u6A21\u62DF\u6821\u9A8C\u901A\u8FC7\uFF08\u672A\u5199\u5E93\uFF09`,
      explanation: warnings.length > 0 ? `TESTRUN \u6A21\u5F0F\u4E0B\u65E0\u963B\u65AD\u9519\u8BEF\uFF0C\u5B58\u5728 ${warnings.length} \u6761\u8B66\u544A\u63D0\u793A\uFF0C\u6570\u636E\u5E93\u4FDD\u6301\u4E0D\u53D8\u3002` : "TESTRUN \u6A21\u5F0F\u4E0B\u6240\u6709\u4E1A\u52A1\u89C4\u5219\u6821\u9A8C\u901A\u8FC7\uFF0C\u6570\u636E\u5E93\u4FDD\u6301\u4E0D\u53D8\u3002",
      suspectedReasons: [],
      suggestedFix: "\u5982\u9700\u9A8C\u8BC1\u771F\u5B9E\u843D\u5E93\uFF0C\u8BF7\u5207\u6362\u4E3A\u300C\u6B63\u5F0F + COMMIT\u300D\u5E76\u914D\u7F6E\u4E0B\u65B9\u843D\u5E93\u9A8C\u771F\u8868\u540E\u6267\u884C\u3002"
    };
  }
  if (input.sm13Failures.length > 0) {
    const f0 = input.sm13Failures[0];
    return {
      status: "silent_failure",
      headline: `\u5047\u6210\u529F\u8B66\u62A5\uFF1ABAPI \u8FD4\u56DE\u6B63\u5E38\uFF0C\u4F46 SM13 \u5F02\u6B65\u66F4\u65B0\u4EFB\u52A1\u5931\u8D25\u56DE\u6EDA`,
      explanation: `\u4E3B\u8C03\u7528\u672A\u62A5 E/A \u9519\u8BEF\uFF0C\u4F46\u5728 VBHDR \u6355\u83B7\u5230\u5931\u8D25\u66F4\u65B0\u4EFB\u52A1\uFF08${f0.vbkey}${f0.program ? ` \xB7 ${f0.program}` : ""}\uFF09\uFF0C\u6570\u636E\u5B9E\u9645\u672A\u843D\u76D8\u3002`,
      suspectedReasons: [
        `SM13 \u66F4\u65B0\u4EFB\u52A1\u5F02\u5E38\uFF1A${f0.errText || f0.program || f0.vbkey}`,
        ...input.dbProof && !input.dbProof.changed ? [`\u5B9E\u5E93\u6838\u67E5\u8868 ${input.dbProof.tableName} \u65E0\u6570\u636E\u53D8\u5316`] : []
      ],
      suggestedFix: "\u5728 SAP \u4E8B\u52A1\u7801 SM13 \u6216 ST22 \u67E5\u770B\u8BE5\u5F02\u6B65\u66F4\u65B0\u4EFB\u52A1\u7684\u8BE6\u7EC6\u5F02\u5E38\u6808\uFF08\u5E38\u89C1\u539F\u56E0\uFF1A\u81EA\u5B9A\u4E49\u66F4\u65B0\u589E\u5F3A Dump \u6216\u9501\u8868\u51B2\u7A81\uFF09\u3002"
    };
  }
  if (input.dbProof && !input.dbProof.error && input.dbProof.changed) {
    const diffSummary = input.dbProof.rowDelta > 0 ? `\u8868 ${input.dbProof.tableName} \u65B0\u589E ${input.dbProof.rowDelta} \u6761\u8BB0\u5F55` : input.dbProof.fieldDiffs.length > 0 ? `\u8868 ${input.dbProof.tableName} \u5B9E\u6D4B\u53D8\u66F4 ${input.dbProof.fieldDiffs.length} \u4E2A\u5B57\u6BB5\uFF08${input.dbProof.fieldDiffs.slice(0, 3).map((d) => `${d.field}: ${d.before} \u2192 ${d.after}`).join("\uFF0C")}\uFF09` : `\u8868 ${input.dbProof.tableName} \u8BB0\u5F55\u6570\u53D8\u5316 ${input.dbProof.beforeCount} \u2192 ${input.dbProof.afterCount}`;
    return {
      status: "verified_write",
      headline: `\u771F\u6210\u529F\uFF08\u5DF2\u8BC1\u5B9E\u843D\u5E93\uFF09\uFF1A${diffSummary}`,
      explanation: `BAPI \u8C03\u7528\u65E0\u62A5\u9519\u4E14\u5B9E\u5E93 Before/After \u6838\u9A8C\u5DF2\u6293\u5230\u771F\u5B9E\u843D\u76D8\u53D8\u66F4${input.createdDoc ? `\uFF08\u5355\u53F7 ${input.createdDoc.docNumber}\uFF09` : ""}\u3002`,
      suspectedReasons: [],
      suggestedFix: "\u9A8C\u8BC1\u7ED3\u8BBA\u53EF\u9760\uFF0C\u53EF\u76F4\u63A5\u70B9\u51FB\u300CABAP \u4EE3\u7801\u300D\u590D\u5236\u89C4\u8303\u8C03\u7528\u6A21\u677F\u7528\u4E8E\u6B63\u5F0F\u5F00\u53D1\u3002",
      ...input.createdDoc ? { createdDoc: input.createdDoc } : {}
    };
  }
  if (input.dbProof && !input.dbProof.error && !input.dbProof.changed || noChangeMsg) {
    const reasons = [];
    const missingX = input.preflightIssues.filter(
      (i) => i.code === "MISSING_X_FLAG" || i.code === "MISSING_ROW_KEY_X"
    );
    const missingCommit = input.preflightIssues.find((i) => i.code === "MISSING_COMMIT");
    const statelessRfc = input.preflightIssues.find((i) => i.code === "STATELESS_RFC_NO_COMMIT");
    const unpaddedAlpha = input.preflightIssues.filter((i) => i.code === "UNPADDED_ALPHA");
    if (missingX.length > 0) {
      reasons.push(...missingX.map((i) => `${i.title}\uFF08SAP BAPI \u4F1A\u9759\u9ED8\u5FFD\u7565\u672A\u5728 *X \u6807\u8BB0\u7684\u5B57\u6BB5\uFF09`));
    }
    if (missingCommit) {
      reasons.push("\u672A\u6267\u884C BAPI_TRANSACTION_COMMIT\uFF0CSAP \u5728\u8C03\u7528\u7ED3\u675F\u540E\u81EA\u52A8\u56DE\u6EDA\u4E86\u4E8B\u52A1");
    }
    if (statelessRfc) {
      reasons.push("\u5F53\u524D\u4F7F\u7528\u4E86\u65E0\u72B6\u6001 RFC \u6A21\u5F0F\uFF0C\u5355\u6B21\u8C03\u7528\u65E0\u6CD5\u5728\u540C\u4E00 LUW \u5185\u6267\u884C BAPI_TRANSACTION_COMMIT");
    }
    if (unpaddedAlpha.length > 0) {
      reasons.push(...unpaddedAlpha.map((i) => `${i.title}\uFF08\u672A\u8865\u524D\u5BFC\u96F6\u5BFC\u81F4\u672A\u5339\u914D\u76EE\u6807\u8BB0\u5F55\uFF09`));
    }
    if (noChangeMsg) {
      reasons.push(`BAPI \u8FD4\u56DE\u63D0\u793A\uFF1A\u300C${noChangeMsg.message}\u300D`);
    }
    if (reasons.length === 0) {
      reasons.push("\u4F20\u5165\u5B57\u6BB5\u503C\u4E0E\u6570\u636E\u5E93\u539F\u503C\u76F8\u540C\uFF0C\u6216\u5B57\u6BB5\u88AB\u81EA\u5B9A\u4E49\u589E\u5F3A / \u5C4F\u5E55\u53D8\u5F0F\u5C4F\u853D\uFF0C\u6216\u76EE\u6807\u843D\u5E93\u8868/WHERE \u6761\u4EF6\u4E0E\u5B9E\u9645\u5199\u5165\u5BF9\u8C61\u4E0D\u4E00\u81F4");
    }
    const fixHint = missingX.length > 0 ? "\u70B9\u51FB\u4E0A\u65B9\u300C\u4E00\u952E\u8865\u9F50 *X \u6807\u8BB0\u300D\u8865\u5168\u914D\u5957\u66F4\u65B0\u6807\u5FD7\u540E\u91CD\u65B0\u9A8C\u771F\u3002" : missingCommit || statelessRfc ? "\u5207\u6362\u4E3A\u300C\u540C LUW \u4E8B\u52A1 (ABAP)\u300D\u5E76\u52FE\u9009\u300C\u81EA\u52A8 COMMIT (WAIT)\u300D\u540E\u91CD\u65B0\u9A8C\u771F\u3002" : "\u6838\u5BF9\u5165\u53C2\u5B57\u6BB5\u662F\u5426\u786E\u5B9E\u4E0D\u540C\u4E8E\u539F\u5E93\u503C\uFF0C\u5E76\u786E\u8BA4\u9A8C\u771F\u8868\u4E0E WHERE \u6761\u4EF6\u6307\u5411\u6B63\u786E\u5355\u636E\u3002";
    return {
      status: "silent_failure",
      headline: input.dbProof ? `\u5047\u6210\u529F\u8B66\u62A5\uFF1ABAPI \u8FD4\u56DE\u6B63\u5E38\uFF0C\u4F46\u8868 ${input.dbProof.tableName} \u65E0\u4EFB\u4F55\u843D\u5E93\u53D8\u5316` : `\u5047\u6210\u529F\u8B66\u62A5\uFF1ABAPI \u8FD4\u56DE\u6B63\u5E38\u4F46\u63D0\u793A\u672A\u4EA7\u751F\u5B9E\u9645\u53D8\u66F4`,
      explanation: input.dbProof ? `\u6267\u884C\u524D\u540E\u8868 ${input.dbProof.tableName}\uFF08${input.dbProof.whereClause}\uFF09\u8BB0\u5F55\u6570\u5747\u4E3A ${input.dbProof.afterCount} \u6761\u4E14\u6240\u6709\u5B57\u6BB5\u503C\u5B8C\u5168\u672A\u53D8\u3002` : "BAPI \u672A\u62A5 E/A \u9519\u8BEF\uFF0C\u4F46\u6570\u636E\u5E93\u672A\u53D1\u751F\u9884\u671F\u5199\u5165\u3002",
      suspectedReasons: reasons,
      suggestedFix: fixHint
    };
  }
  return {
    status: "executed_unverified",
    headline: `${input.functionName} \u6267\u884C\u5B8C\u6210\uFF08\u672A\u914D\u7F6E\u5B9E\u5E93\u9A8C\u771F\u8868\uFF09`,
    explanation: `BAPI \u672A\u8FD4\u56DE\u963B\u65AD\u9519\u8BEF${input.createdDoc ? `\uFF0C\u8BC6\u522B\u5230\u8FD4\u56DE\u5355\u53F7 ${input.createdDoc.docNumber}` : ""}\uFF1B\u4F46\u5C1A\u672A\u8FDB\u884C Before/After \u5B9E\u5E93\u6838\u5BF9\u3002`,
    suspectedReasons: input.preflightIssues.map((i) => i.title),
    suggestedFix: "\u5EFA\u8BAE\u5728\u5DE6\u4FA7\u586B\u5199\u300C\u843D\u5E93\u9A8C\u771F\u8868 + WHERE \u6761\u4EF6\u300D\u518D\u6267\u884C\u4E00\u6B21\uFF0C\u786E\u8BA4\u6570\u636E\u771F\u6B63\u5199\u5165\u6570\u636E\u5E93\u3002",
    ...input.createdDoc ? { createdDoc: input.createdDoc } : {}
  };
}
function generateProductionAbapBapiCode(input) {
  const fn = input.functionName.trim().toUpperCase();
  const typeMap = /* @__PURE__ */ new Map();
  for (const p of input.inspect?.params ?? []) {
    if (p.structure) typeMap.set(p.name.toUpperCase(), p.structure.toLowerCase());
  }
  const declLines = [
    `*&---------------------------------------------------------------------*`,
    `*& BAPI \u9A8C\u8BC1\u901A\u8FC7\u8C03\u7528\u6A21\u677F\uFF1A${fn}`,
    `*&---------------------------------------------------------------------*`
  ];
  const exportingArgs = [];
  const tableArgs = [];
  for (const [rawKey, val] of Object.entries(input.params)) {
    const pName = rawKey.trim().toUpperCase();
    if (val === void 0 || val === null) continue;
    if (typeof val === "object" && !Array.isArray(val)) {
      const ddType = typeMap.get(pName) || "bapimepoheader";
      const vName = `ls_${pName.toLowerCase().slice(0, 22)}`;
      const entries = Object.entries(val).filter(
        ([, fv]) => fv !== void 0 && fv !== null && String(fv).trim() !== ""
      );
      if (entries.length === 0) continue;
      declLines.push(`DATA(${vName}) = VALUE ${ddType}(`);
      entries.forEach(([fk, fv], idx) => {
        const suffix = idx === entries.length - 1 ? " )." : "";
        const lit = `'${String(fv).replace(/'/g, "''")}'`;
        declLines.push(`  ${fk.toLowerCase().padEnd(18)} = ${lit}${suffix}`);
      });
      exportingArgs.push(`    ${pName.padEnd(20)} = ${vName}`);
    } else if (String(val).trim() !== "") {
      const lit = `'${String(val).replace(/'/g, "''")}'`;
      exportingArgs.push(`    ${pName.padEnd(20)} = ${lit}`);
    }
  }
  if (input.testRun && !Object.keys(input.params).some((k) => k.toUpperCase() === "TESTRUN")) {
    exportingArgs.push(`    ${"TESTRUN".padEnd(20)} = 'X'`);
  }
  const hasStructuredExt = Boolean(input.extensionEntries && input.extensionEntries.length > 0);
  if (hasStructuredExt) {
    declLines.push(`DATA lt_extensionin TYPE STANDARD TABLE OF bapiparex.`);
    declLines.push(`DATA ls_extensionin TYPE bapiparex.`);
    input.extensionEntries.forEach((ext, idx) => {
      const st = ext.structure.trim().toLowerCase();
      const suffix = idx === 0 ? "" : `_${idx + 1}`;
      const teVar = `ls_te${suffix}`;
      const nonEmpty = Object.entries(ext.values).filter(([, v]) => String(v ?? "").trim() !== "");
      if (nonEmpty.length === 0) return;
      declLines.push(`DATA(${teVar}) = VALUE ${st}(`);
      nonEmpty.forEach(([fk, fv], i) => {
        const end = i === nonEmpty.length - 1 ? " )." : "";
        declLines.push(`  ${fk.toLowerCase().padEnd(18)} = '${String(fv).replace(/'/g, "''")}'${end}`);
      });
      declLines.push(
        `CLEAR ls_extensionin.`,
        `ls_extensionin-structure = '${ext.structure.trim().toUpperCase()}'.`,
        `cl_abap_container_utilities=>fill_container_c( EXPORTING im_value = ${teVar} IMPORTING ex_container = ls_extensionin+30 ).`,
        `APPEND ls_extensionin TO lt_extensionin.`
      );
      if (ext.autoX && ext.xStructure) {
        const xVar = `ls_tex${suffix}`;
        declLines.push(`DATA(${xVar}) = VALUE ${ext.xStructure.trim().toLowerCase()}(`);
        nonEmpty.forEach(([fk, fv], i) => {
          const end = i === nonEmpty.length - 1 ? " )." : "";
          const isKey = /^(PO_NUMBER|PO_ITEM|PREQ_ITEM|MATERIAL|PLANT|STGE_LOC|VBELN|POSNR|SERIAL_NO)$/i.test(fk);
          const vLit = isKey ? `'${String(fv).replace(/'/g, "''")}'` : `'X'`;
          declLines.push(`  ${fk.toLowerCase().padEnd(18)} = ${vLit}${end}`);
        });
        declLines.push(
          `CLEAR ls_extensionin.`,
          `ls_extensionin-structure = '${ext.xStructure.trim().toUpperCase()}'.`,
          `cl_abap_container_utilities=>fill_container_c( EXPORTING im_value = ${xVar} IMPORTING ex_container = ls_extensionin+30 ).`,
          `APPEND ls_extensionin TO lt_extensionin.`
        );
      }
    });
    tableArgs.push(`    ${"EXTENSIONIN".padEnd(20)} = lt_extensionin`);
  }
  for (const [rawKey, rows] of Object.entries(input.tables)) {
    const tName = rawKey.trim().toUpperCase();
    if (hasStructuredExt && (tName === "EXTENSIONIN" || tName === "EXTENSION2")) continue;
    if (!Array.isArray(rows) || rows.length === 0) continue;
    const ddType = typeMap.get(tName) || "bapimepoitem";
    const tVar = `lt_${tName.toLowerCase().slice(0, 22)}`;
    declLines.push(`DATA ${tVar} TYPE STANDARD TABLE OF ${ddType}.`);
    declLines.push(`${tVar} = VALUE #(`);
    for (const r of rows) {
      const entries = Object.entries(r).filter(([, fv]) => fv !== void 0 && fv !== null && String(fv).trim() !== "");
      if (entries.length === 0) continue;
      const body = entries.map(([fk, fv]) => `${fk.toLowerCase()} = '${String(fv).replace(/'/g, "''")}'`).join(" ");
      declLines.push(`  ( ${body} )`);
    }
    declLines.push(").");
    tableArgs.push(`    ${tName.padEnd(20)} = ${tVar}`);
  }
  const retParam = input.inspect?.returnParam || "RETURN";
  const retIsExport = input.inspect?.returnParamType === "E";
  const retVar = retIsExport ? "ls_return" : "lt_return";
  if (retIsExport) {
    declLines.push(`DATA ${retVar} TYPE bapiret2.`);
  } else {
    declLines.push(`DATA ${retVar} TYPE STANDARD TABLE OF bapiret2.`);
    if (!tableArgs.some((l) => l.trim().startsWith(`${retParam} `))) {
      tableArgs.push(`    ${retParam.padEnd(20)} = ${retVar}`);
    }
  }
  const callLines = ["", `CALL FUNCTION '${fn}'`];
  if (exportingArgs.length > 0) {
    callLines.push("  EXPORTING", ...exportingArgs);
  }
  if (retIsExport) {
    callLines.push("  IMPORTING", `    ${retParam.padEnd(20)} = ${retVar}`);
  }
  if (tableArgs.length > 0) {
    callLines.push("  TABLES", ...tableArgs);
  }
  callLines[callLines.length - 1] += ".";
  const commitLines = [""];
  if (!input.testRun && (input.commit || input.inspect?.requiresCommit)) {
    if (retIsExport) {
      commitLines.push(`IF ${retVar}-type NA 'EAX'.`);
    } else {
      commitLines.push(`IF NOT line_exists( ${retVar}[ type = 'E' ] ) AND NOT line_exists( ${retVar}[ type = 'A' ] ).`);
    }
    commitLines.push(
      `  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT'`,
      `    EXPORTING`,
      `      wait = abap_true.`,
      `ELSE.`,
      `  CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.`,
      `ENDIF.`
    );
  }
  return [...declLines, ...callLines, ...commitLines].join("\n");
}

// src/shared/sap-sandbox-compiler.ts
function extractCreatedDocFromResult(res, scenario) {
  const hay = [
    ...res.returnMessages.map((m) => m.message),
    res.rawText
  ].join("\n");
  const tryMatch = (re, docType) => {
    const m = re.exec(hay);
    return m?.[1] ? { docType, docNumber: m[1].trim() } : null;
  };
  if (scenario === "po_create" || res.functionName === "BAPI_PO_CREATE1") {
    return tryMatch(/"EXPPURCHASEORDER"\s*:\s*"(\d{8,12})"/i, "PO") || tryMatch(/(?:采购订单|PO|Purchase\s*Order)\s*[:：#]?\s*(\d{8,12})/i, "PO");
  }
  if (scenario === "goods_mvt" || res.functionName === "BAPI_GOODSMVT_CREATE") {
    return tryMatch(/"MATERIALDOCUMENT"\s*:\s*"(\d{8,12})"/i, "MATDOC") || tryMatch(/(?:物料凭证|Material\s*Document)\s*[:：#]?\s*(\d{8,12})/i, "MATDOC");
  }
  return null;
}

// src/shared/sap-error-detective-helpers.ts
var SKIP_SQL_WORDS = /* @__PURE__ */ new Set([
  "SINGLE",
  "DISTINCT",
  "INTO",
  "TABLE",
  "CORRESPONDING",
  "FIELDS",
  "OF",
  "WHERE",
  "CLIENT",
  "SPECIFIED",
  "BYPASSING",
  "BUFFER",
  "UP",
  "TO",
  "ROWS",
  "AS",
  "INNER",
  "LEFT",
  "OUTER",
  "JOIN",
  "ON",
  "FOR",
  "ALL",
  "ENTRIES",
  "IN",
  "PACKAGE",
  "SIZE"
]);
function parseSapErrorInput(rawInput) {
  const text = String(rawInput ?? "").trim();
  if (!text) return {};
  let arbgb;
  let msgnr;
  let remainder = text;
  const spacedMatch = /(?:^|[\s:：(\[【])([A-Z0-9_\/]{2,20})[\s\-\/(]+(\d{3})(?:[)\]】]?)(?=\s|$|[:：,，。;；])/i.exec(text);
  if (spacedMatch) {
    const candClass = spacedMatch[1].toUpperCase();
    if (!/^\d{4,}$/.test(candClass)) {
      arbgb = candClass;
      msgnr = spacedMatch[2];
      remainder = (text.slice(0, spacedMatch.index) + " " + text.slice(spacedMatch.index + spacedMatch[0].length)).trim();
    }
  }
  if (!arbgb) {
    const compactMatch = /(?:^|[\s:：(\[【])([A-Z][A-Z0-9_]{1,15}?)(\d{3})(?=\s|$|[:：,，。;；)\]】])/i.exec(text);
    if (compactMatch) {
      arbgb = compactMatch[1].toUpperCase();
      msgnr = compactMatch[2];
      remainder = (text.slice(0, compactMatch.index) + " " + text.slice(compactMatch.index + compactMatch[0].length)).trim();
    }
  }
  const docMatch = /\b(\d{8,12})\b/.exec(text);
  const inferredDoc = docMatch ? docMatch[1] : void 0;
  const compMatch = /(?:公司代码|BUKRS)\s*[:：=]?\s*([A-Z0-9]{4})\b/i.exec(text);
  const inferredCompany = compMatch ? compMatch[1].toUpperCase() : void 0;
  const cleanedKeyword = remainder.replace(/^[\s:：\-–—]+/, "").replace(/[\s:：\-–—]+$/, "").trim();
  return {
    ...arbgb ? { arbgb } : {},
    ...msgnr ? { msgnr } : {},
    ...cleanedKeyword ? { keyword: cleanedKeyword } : {},
    ...inferredDoc ? { inferredDoc } : {},
    ...inferredCompany ? { inferredCompany } : {}
  };
}
function extractThrowContextFromAbapSource(source, arbgb, msgnr) {
  if (!source || !source.trim()) return null;
  const lines = source.split(/\r?\n/);
  const cls = arbgb?.trim().toUpperCase();
  const num = msgnr?.trim();
  let hitIdx = -1;
  if (cls && num) {
    const shortRe = new RegExp(`\\bMESSAGE\\s+[EWASI]${num}\\s*\\(\\s*${cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\)`, "i");
    const longIdRe = new RegExp(`\\bMESSAGE\\s+ID\\s+['"]${cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['"]`, "i");
    const numRe = new RegExp(`\\bNUMBER\\s+['"]?${num}['"]?`, "i");
    for (let i = 0; i < lines.length; i += 1) {
      const l = lines[i];
      if (/^\s*[*"]/.test(l)) continue;
      if (shortRe.test(l)) {
        hitIdx = i;
        break;
      }
      if (longIdRe.test(l)) {
        const windowText = lines.slice(i, Math.min(lines.length, i + 4)).join(" ");
        if (numRe.test(windowText)) {
          hitIdx = i;
          break;
        }
      }
    }
  }
  if (hitIdx < 0 && (cls || num)) {
    const fallbackRe = cls ? new RegExp(`\\bMESSAGE\\b.*\\b${cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i") : new RegExp(`\\bMESSAGE\\s+[EWASI]${num}\\b`, "i");
    for (let i = 0; i < lines.length; i += 1) {
      if (/^\s*[*"]/.test(lines[i])) continue;
      if (fallbackRe.test(lines[i])) {
        hitIdx = i;
        break;
      }
    }
  }
  if (hitIdx < 0) return null;
  const startIdx = Math.max(0, hitIdx - 16);
  const endIdx = Math.min(lines.length - 1, hitIdx + 5);
  const snippet = lines.slice(startIdx, endIdx + 1).join("\n");
  const scanStart = Math.max(0, hitIdx - 45);
  const preLines = lines.slice(scanStart, hitIdx);
  let conditionSummary;
  for (let i = preLines.length - 1; i >= 0; i -= 1) {
    const trimmed = preLines[i].trim();
    if (/^\s*[*"]/.test(trimmed)) continue;
    if (/^(IF|ELSEIF|CHECK|WHEN)\b/i.test(trimmed)) {
      conditionSummary = trimmed.replace(/\.\s*$/, "");
      break;
    }
  }
  const tablesSet = /* @__PURE__ */ new Set();
  const joinedPre = preLines.filter((l) => !/^\s*[*"]/.test(l)).join(" ");
  const fromRe = /\bFROM\s+([A-Z][A-Z0-9_\/]{2,29})\b/gi;
  let m;
  while ((m = fromRe.exec(joinedPre)) !== null) {
    const tbl = m[1].toUpperCase();
    if (!SKIP_SQL_WORDS.has(tbl)) {
      tablesSet.add(tbl);
    }
  }
  const joinRe = /\bJOIN\s+([A-Z][A-Z0-9_\/]{2,29})\b/gi;
  while ((m = joinRe.exec(joinedPre)) !== null) {
    const tbl = m[1].toUpperCase();
    if (!SKIP_SQL_WORDS.has(tbl)) {
      tablesSet.add(tbl);
    }
  }
  return {
    highlightLine: hitIdx + 1,
    startLine: startIdx + 1,
    snippet,
    ...conditionSummary ? { conditionSummary } : {},
    referencedTables: Array.from(tablesSet).slice(0, 6)
  };
}

// src/shared/sap-table-relations.ts
var SAFE_ALIAS_RE = /^T[1-9]\d?$/i;
var PREFERRED_PREVIEW_FIELDS = [
  "NAME1",
  "NAME2",
  "MAKTX",
  "TXZ01",
  "ARKTX",
  "BUTXT",
  "LANDX",
  "LANDX50",
  "NATIO",
  "KTEXT",
  "LTEXT",
  "MCTXT",
  "BEZEI",
  "WGBEZ",
  "TXT50",
  "TXT20",
  "ORT01",
  "STRAS",
  "EBELP",
  "POSNR",
  "ZEILE",
  "BUZEI",
  "RSPOS",
  "MATNR",
  "WERKS",
  "LGORT",
  "BWART",
  "MENGE",
  "MEINS",
  "KWMENG",
  "BDMNG",
  "ENMNG",
  "NETPR",
  "NETWR",
  "DMBTR",
  "WRBTR",
  "WAERS",
  "BUDAT",
  "BLDAT",
  "BSART",
  "AUART",
  "BLART",
  "LIFNR",
  "KUNNR",
  "BUKRS",
  "EBELN",
  "VBELN",
  "MBLNR",
  "BELNR",
  "AUFNR",
  "RSNUM",
  "GJAHR",
  "MJAHR",
  "KOSTL",
  "PRCTR",
  "HKONT",
  "SAKNR",
  "SHKZG",
  "BWTAR",
  "BKLAS",
  "STPRS",
  "VERPR",
  "LABST",
  "MTART",
  "MATKL",
  "ERNAM",
  "ERDAT"
];
var PREFERRED_PREVIEW_RANK = new Map(PREFERRED_PREVIEW_FIELDS.map((f, idx) => [f, idx]));
function normId(raw) {
  return String(raw ?? "").trim().toUpperCase();
}
function assertSafeIdent(raw, label) {
  const upper = normId(raw);
  if (!upper || !SAFE_TABLE_NAME_RE.test(upper)) {
    throw new Error(`${label} "${raw}" \u4E0D\u5408\u6CD5`);
  }
  return upper;
}
function buildJoinSelectSql(params) {
  const baseTable = assertSafeIdent(params.baseTable, "\u4E3B\u8868\u8868\u540D");
  const baseAlias = normId(params.baseAlias ?? "T1");
  if (!SAFE_ALIAS_RE.test(baseAlias)) {
    throw new Error(`\u4E3B\u8868\u522B\u540D "${baseAlias}" \u4E0D\u5408\u6CD5`);
  }
  const aliasTables = { [baseAlias]: baseTable };
  const joinSqlParts = [];
  for (const j of params.joins) {
    const alias = normId(j.alias);
    if (!SAFE_ALIAS_RE.test(alias) || aliasTables[alias]) {
      throw new Error(`\u5173\u8054\u8868\u522B\u540D "${j.alias}" \u91CD\u590D\u6216\u4E0D\u5408\u6CD5`);
    }
    const tbl = assertSafeIdent(j.tableName, "\u5173\u8054\u8868\u8868\u540D");
    const joinKw = j.joinType === "LEFT" ? "LEFT JOIN" : "INNER JOIN";
    const cleanPairs = (j.onPairs ?? []).filter(
      (p) => p.leftAlias?.trim() && p.leftField?.trim() && p.rightField?.trim()
    );
    if (cleanPairs.length === 0) {
      throw new Error(`\u5173\u8054\u8868 ${tbl} (${alias}) \u81F3\u5C11\u9700\u8981\u914D\u7F6E\u4E00\u7EC4 ON \u5173\u8054\u5B57\u6BB5`);
    }
    const onExpr = cleanPairs.map((p) => {
      const lAlias = normId(p.leftAlias);
      if (!aliasTables[lAlias]) {
        throw new Error(`\u5173\u8054\u6761\u4EF6\u5F15\u7528\u4E86\u5C1A\u672A\u5F15\u5165\u7684\u522B\u540D "${lAlias}"`);
      }
      const lField = assertSafeIdent(p.leftField, "\u5DE6\u8868\u5173\u8054\u5B57\u6BB5").replace(/^[A-Z0-9_]+~/, "");
      const rField = assertSafeIdent(p.rightField, "\u53F3\u8868\u5173\u8054\u5B57\u6BB5").replace(/^[A-Z0-9_]+~/, "");
      return `${lAlias}~${lField} = ${alias}~${rField}`;
    }).join(" AND ");
    aliasTables[alias] = tbl;
    joinSqlParts.push(`${joinKw} ${tbl} AS ${alias} ON ${onExpr}`);
  }
  const rawRequested = (params.selectFields ?? []).map((f) => normId(f)).filter((f) => f && SAFE_TABLE_NAME_RE.test(f));
  const resolvedItems = [];
  const usedOutputNames = /* @__PURE__ */ new Set();
  const seenSourceKeys = /* @__PURE__ */ new Set();
  const pushSelectItem = (alias, fieldName) => {
    const cleanField = fieldName.replace(/^[A-Z0-9_]+~/, "");
    if (!cleanField || cleanField === "*" || !aliasTables[alias]) return;
    const srcKey = `${alias}~${cleanField}`;
    if (seenSourceKeys.has(srcKey)) return;
    seenSourceKeys.add(srcKey);
    let outputName = cleanField;
    if (usedOutputNames.has(outputName)) {
      outputName = `${alias}_${cleanField}`;
    }
    let suffix = 2;
    while (usedOutputNames.has(outputName)) {
      outputName = `${alias}_${cleanField}_${suffix}`;
      suffix += 1;
    }
    usedOutputNames.add(outputName);
    resolvedItems.push({
      outputName,
      alias,
      tableName: aliasTables[alias],
      fieldName: cleanField
    });
  };
  if (rawRequested.length > 0) {
    for (const item of rawRequested) {
      if (item.includes("~")) {
        const [a, f] = item.split("~", 2);
        pushSelectItem(a, f);
      } else {
        pushSelectItem(baseAlias, item);
      }
    }
  } else if (params.defaultColumnsByAlias) {
    for (const alias of Object.keys(aliasTables)) {
      for (const col of params.defaultColumnsByAlias[alias] ?? []) {
        pushSelectItem(alias, col);
      }
    }
  }
  const selectClause = resolvedItems.length > 0 ? resolvedItems.map(
    (it) => it.outputName === it.fieldName ? `${it.alias}~${it.fieldName}` : `${it.alias}~${it.fieldName} AS ${it.outputName}`
  ).join(", ") : `${baseAlias}~*`;
  const whereRaw = params.whereClause?.trim();
  const sql = `SELECT ${selectClause} FROM ${baseTable} AS ${baseAlias}${joinSqlParts.length > 0 ? ` ${joinSqlParts.join(" ")}` : ""}${whereRaw ? ` WHERE ${whereRaw}` : ""}`;
  return { sql, aliasTables, selectedColumns: resolvedItems };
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
  addToPath: function addToPath(path6, added, removed, oldPosInc, options) {
    var last = path6.lastComponent;
    if (last && !options.oneChangePerToken && last.added === added && last.removed === removed) {
      return {
        oldPos: path6.oldPos + oldPosInc,
        lastComponent: {
          count: last.count + 1,
          added,
          removed,
          previousComponent: last.previousComponent
        }
      };
    } else {
      return {
        oldPos: path6.oldPos + oldPosInc,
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

// src/host/sap-business.ts
function normalizeTableName(raw) {
  const upper = String(raw ?? "").trim().toUpperCase();
  if (!upper || !SAFE_TABLE_NAME_RE.test(upper)) {
    throw new Error("\u8868\u540D\u6216\u5BF9\u8C61\u540D\u4E0D\u5408\u6CD5\uFF0C\u4EC5\u5141\u8BB8\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u6216\u659C\u6760");
  }
  return upper;
}
function parseSqlJsonPayload(rawText) {
  const parsed = parseJsonFlexible(rawText);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`SAP \u67E5\u8BE2\u8FD4\u56DE\u4E86\u975E JSON \u7ED3\u679C\uFF1A${rawText.slice(0, 220)}`);
  }
  const rec = parsed;
  const rawCols = Array.isArray(rec.Columns) ? rec.Columns : Array.isArray(rec.columns) ? rec.columns : [];
  const rawRows = Array.isArray(rec.Rows) ? rec.Rows : Array.isArray(rec.rows) ? rec.rows : Array.isArray(rec.data) ? rec.data : [];
  const columns = [];
  for (const col of rawCols) {
    if (!col || typeof col !== "object") continue;
    const c = col;
    const name2 = String(c.Name ?? c.name ?? c.fieldname ?? "").trim().toUpperCase();
    if (!name2) continue;
    const desc = String(c.Description ?? c.description ?? c.label ?? "").trim();
    const type = String(c.Type ?? c.type ?? "").trim();
    const isKey = Boolean(c.IsKey ?? c.isKey ?? c.key);
    columns.push({
      name: name2,
      ...desc && desc.toUpperCase() !== name2 ? { label: desc } : {},
      ...type ? { type } : {},
      ...isKey ? { isKey } : {}
    });
  }
  const rows = [];
  for (const r of rawRows) {
    if (!r || typeof r !== "object" || Array.isArray(r)) continue;
    const norm = {};
    for (const [k, v] of Object.entries(r)) {
      norm[k.toUpperCase()] = v;
    }
    rows.push(norm);
  }
  if (columns.length === 0 && rows.length > 0) {
    for (const k of Object.keys(rows[0])) {
      columns.push({ name: k });
    }
  }
  return { columns, rows };
}
async function runSqlRows(ctx, serverName, sqlQuery, maxRows = 100) {
  const srv = serverName.trim();
  const limit = Math.min(MAX_BUSINESS_QUERY_ROWS, Math.max(1, Math.floor(maxRows)));
  let out = null;
  let callError;
  if (hasMcpTool(ctx, `mcp__${srv}__RunQuery`)) {
    const res = await invokeReadToolResult(ctx, srv, "RunQuery", {
      sql_query: sqlQuery,
      max_rows: limit
    });
    out = res.output;
    callError = res.error;
  } else if (hasMcpTool(ctx, `mcp__${srv}__SAP`)) {
    const res = await invokeReadToolResult(ctx, srv, "SAP", {
      action: "query",
      target: "SQL",
      params: { sql_query: sqlQuery, max_rows: limit }
    });
    out = res.output;
    callError = res.error;
  } else {
    throw new Error(`\u7CFB\u7EDF ${srv} \u672A\u6302\u8F7D RunQuery \u6216 SAP \u5DE5\u5177`);
  }
  if (out === null) throw new Error(callError || `${srv} SQL \u67E5\u8BE2\u5931\u8D25\u6216\u8D85\u65F6`);
  const err = detectToolOutputError(void 0, out);
  if (err) throw new Error(err);
  return parseSqlJsonPayload(out);
}
var SKIP_DOMAIN_FIXED_VALUE_LOOKUPS = /* @__PURE__ */ new Set([
  "MANDT",
  "CHAR1",
  "CHAR2",
  "CHAR4",
  "CHAR10",
  "DATUM",
  "UZEIT",
  "UNAME",
  "SPRAS",
  "LANG"
]);
async function fetchTcurxMap(ctx, serverName) {
  const res = await runSqlRows(ctx, serverName, "SELECT currkey, currdec FROM tcurx", 200).catch(() => ({
    columns: [],
    rows: []
  }));
  const map = {};
  for (const r of res.rows) {
    const key = String(r.CURRKEY ?? "").trim().toUpperCase();
    const dec = Number(r.CURRDEC);
    if (key && Number.isFinite(dec) && dec !== 2) {
      map[key] = dec;
    }
  }
  return map;
}
async function getSapTableSchema(ctx, query) {
  const serverName = query.serverName.trim();
  const tableName = normalizeTableName(query.tableName);
  const [tabDescRes, fieldsRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT ddtext FROM dd02t WHERE tabname = '${tableName}' AND ddlanguage = @sy-langu AND as4local = 'A'`,
      5
    ).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(
      ctx,
      serverName,
      `SELECT a~fieldname, a~keyflag, a~rollname, a~domname, a~datatype, a~leng, a~position, b~ddtext FROM dd03l AS a LEFT JOIN dd04t AS b ON b~rollname = a~rollname AND b~ddlanguage = @sy-langu AND b~as4local = 'A' WHERE a~tabname = '${tableName}' AND a~as4local = 'A' ORDER BY a~position`,
      500
    )
  ]);
  const tableDescRaw = tabDescRes.rows[0]?.DDTEXT;
  const description = typeof tableDescRaw === "string" && tableDescRaw.trim() ? tableDescRaw.trim() : void 0;
  const uniqueDomains = Array.from(
    new Set(
      fieldsRes.rows.map((row) => String(row.DOMNAME ?? "").trim().toUpperCase()).filter((d) => d && SAFE_TABLE_NAME_RE.test(d) && !SKIP_DOMAIN_FIXED_VALUE_LOOKUPS.has(d))
    )
  ).slice(0, 45);
  const convExitByDomain = /* @__PURE__ */ new Map();
  const fixedValuesByDomain = /* @__PURE__ */ new Map();
  if (uniqueDomains.length > 0) {
    const inClause = uniqueDomains.map((d) => `'${d}'`).join(", ");
    const [dd01Res, dd07Res] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT domname, convexit FROM dd01l WHERE domname IN (${inClause}) AND as4local = 'A' AND convexit <> ''`,
        100
      ).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(
        ctx,
        serverName,
        `SELECT domname, domvalue_l, ddtext FROM dd07t WHERE domname IN (${inClause}) AND ddlanguage = @sy-langu AND as4local = 'A' AND domvalue_l <> ''`,
        500
      ).catch(() => ({ columns: [], rows: [] }))
    ]);
    for (const r of dd01Res.rows) {
      const dom = String(r.DOMNAME ?? "").trim().toUpperCase();
      const conv = String(r.CONVEXIT ?? "").trim().toUpperCase();
      if (dom && conv) convExitByDomain.set(dom, conv);
    }
    for (const r of dd07Res.rows) {
      const dom = String(r.DOMNAME ?? "").trim().toUpperCase();
      const val = String(r.DOMVALUE_L ?? "").trim();
      const txt = typeof r.DDTEXT === "string" && r.DDTEXT.trim() ? r.DDTEXT.trim() : "";
      if (!dom || !val || !txt) continue;
      const bucket = fixedValuesByDomain.get(dom) ?? {};
      if (Object.keys(bucket).length < 40) {
        bucket[val] = txt;
        fixedValuesByDomain.set(dom, bucket);
      }
    }
  }
  const fields = [];
  const seen = /* @__PURE__ */ new Set();
  for (const row of fieldsRes.rows) {
    const fieldName = String(row.FIELDNAME ?? "").trim().toUpperCase();
    if (!fieldName || fieldName.startsWith(".") || seen.has(fieldName)) continue;
    seen.add(fieldName);
    const isKey = String(row.KEYFLAG ?? "").trim().toUpperCase() === "X";
    const dataElement = String(row.ROLLNAME ?? "").trim().toUpperCase() || void 0;
    const domainName = String(row.DOMNAME ?? "").trim().toUpperCase() || void 0;
    const convExit = domainName ? convExitByDomain.get(domainName) : void 0;
    const fixedValues = domainName ? fixedValuesByDomain.get(domainName) : void 0;
    const dataType = String(row.DATATYPE ?? "").trim().toUpperCase() || void 0;
    const lenNum = Number(row.LENG);
    const posNum = Number(row.POSITION);
    const ddtext = typeof row.DDTEXT === "string" && row.DDTEXT.trim() ? row.DDTEXT.trim() : void 0;
    fields.push({
      fieldName,
      isKey,
      ...dataElement ? { dataElement } : {},
      ...domainName ? { domainName } : {},
      ...convExit ? { convExit } : {},
      ...fixedValues && Object.keys(fixedValues).length > 0 ? { fixedValues } : {},
      ...dataType ? { dataType } : {},
      ...Number.isFinite(lenNum) && lenNum > 0 ? { length: lenNum } : {},
      ...ddtext ? { description: ddtext } : {},
      position: Number.isFinite(posNum) ? posNum : fields.length + 1
    });
  }
  return {
    serverName,
    tableName,
    ...description ? { description } : {},
    fields,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
var SKIP_SAME_ELEMENT_NAMES = /* @__PURE__ */ new Set([
  "XFELD",
  "FLAG",
  "CHAR1",
  "CHAR2",
  "CHAR4",
  "CHAR10",
  "DATUM",
  "UZEIT",
  "SYDATUM",
  "UNAME",
  "SYUNAME",
  "SPRAS",
  "LANGU",
  "MANDT",
  "CLIENT",
  "AEDAT",
  "ERDAT",
  "ERNAM",
  "AENAM"
]);
async function getSapRelatedTables(ctx, query) {
  const serverName = query.serverName.trim();
  const tableName = normalizeTableName(query.tableName);
  const fieldName = normalizeTableName(query.fieldName).replace(/^[A-Z0-9_]+~/, "");
  const elemRes = await runSqlRows(
    ctx,
    serverName,
    `SELECT rollname FROM dd03l WHERE tabname = '${tableName}' AND fieldname = '${fieldName}' AND as4local = 'A'`,
    5
  ).catch(() => ({ columns: [], rows: [] }));
  const dataElement = String(elemRes.rows[0]?.ROLLNAME ?? "").trim().toUpperCase() || void 0;
  const searchByElement = Boolean(dataElement && !SKIP_SAME_ELEMENT_NAMES.has(dataElement));
  const [fkRes, elemTablesRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT a~checktable AS tabname, b~ddtext FROM dd08l AS a LEFT JOIN dd02t AS b ON b~tabname = a~checktable AND b~ddlanguage = @sy-langu AND b~as4local = 'A' WHERE a~tabname = '${tableName}' AND a~fieldname = '${fieldName}' AND a~as4local = 'A'`,
      20
    ).catch(() => ({ columns: [], rows: [] })),
    searchByElement ? runSqlRows(
      ctx,
      serverName,
      `SELECT a~tabname, a~fieldname, a~keyflag, c~ddtext FROM dd03l AS a INNER JOIN dd02l AS b ON b~tabname = a~tabname AND b~as4local = 'A' AND b~tabclass = 'TRANSP' LEFT JOIN dd02t AS c ON c~tabname = a~tabname AND c~ddlanguage = @sy-langu AND c~as4local = 'A' WHERE a~rollname = '${dataElement}' AND a~as4local = 'A' ORDER BY a~keyflag DESC, a~tabname`,
      120
    ).catch(() => ({ columns: [], rows: [] })) : Promise.resolve({ columns: [], rows: [] })
  ]);
  const seen = /* @__PURE__ */ new Set();
  const items = [];
  for (const r of fkRes.rows) {
    const t = String(r.TABNAME ?? "").trim().toUpperCase();
    if (!t || t === tableName || t === "*" || seen.has(t)) continue;
    seen.add(t);
    const desc = typeof r.DDTEXT === "string" && r.DDTEXT.trim() ? r.DDTEXT.trim() : void 0;
    items.push({
      tableName: t,
      ...desc ? { description: desc } : {},
      fieldName,
      isKey: true,
      relation: "fk"
    });
  }
  for (const r of elemTablesRes.rows) {
    const t = String(r.TABNAME ?? "").trim().toUpperCase();
    if (!t || t === tableName || seen.has(t)) continue;
    seen.add(t);
    const fn = String(r.FIELDNAME ?? "").trim().toUpperCase() || fieldName;
    const desc = typeof r.DDTEXT === "string" && r.DDTEXT.trim() ? r.DDTEXT.trim() : void 0;
    items.push({
      tableName: t,
      ...desc ? { description: desc } : {},
      fieldName: fn,
      isKey: String(r.KEYFLAG ?? "").trim().toUpperCase() === "X",
      relation: "same_element"
    });
  }
  const rankTable = (item) => {
    if (item.relation === "fk") return 0;
    if (/^(Z|Y)/.test(item.tableName)) return 1;
    const isNoisy = item.tableName.startsWith("/") || /^(CNV_|ISSR_|RSDHA_|HRFPM_|PPH_)/.test(item.tableName) || /DUMMY$/.test(item.tableName);
    if (!isNoisy) return item.isKey ? 2 : 3;
    return 4;
  };
  items.sort((a, b) => {
    const ra = rankTable(a);
    const rb = rankTable(b);
    if (ra !== rb) return ra - rb;
    if (a.isKey !== b.isKey) return a.isKey ? -1 : 1;
    return a.tableName.localeCompare(b.tableName);
  });
  return {
    serverName,
    tableName,
    fieldName,
    ...dataElement ? { dataElement } : {},
    items: items.slice(0, 50)
  };
}
async function querySapTableData(ctx, query) {
  const serverName = query.serverName.trim();
  let rawSql = query.sql?.trim() || "";
  let explicitTable = query.tableName ? normalizeTableName(query.tableName) : void 0;
  const joinList = Array.isArray(query.joins) ? query.joins.filter((j) => j.tableName?.trim()) : [];
  let joinSelectedCols = [];
  const loadedSchemas = /* @__PURE__ */ new Map();
  if (!rawSql) {
    if (!explicitTable) {
      throw new Error("\u8BF7\u63D0\u4F9B\u8981\u67E5\u8BE2\u7684\u8868\u540D\u6216 SELECT \u8BED\u53E5");
    }
    if (joinList.length > 0) {
      const tableSet = [explicitTable, ...joinList.map((j) => normalizeTableName(j.tableName))];
      const schemas = await Promise.all(
        Array.from(new Set(tableSet)).map(
          (t) => getSapTableSchema(ctx, { serverName, tableName: t }).catch(() => null)
        )
      );
      for (const s of schemas) {
        if (s) loadedSchemas.set(s.tableName, s);
      }
      const defaultColumnsByAlias = {};
      const baseSchema = loadedSchemas.get(explicitTable);
      if (baseSchema) {
        defaultColumnsByAlias.T1 = baseSchema.fields.filter((f) => f.fieldName !== "MANDT" && f.fieldName !== "CLIENT").slice(0, 6).map((f) => f.fieldName);
      }
      for (const j of joinList) {
        const tbl = normalizeTableName(j.tableName);
        const s = loadedSchemas.get(tbl);
        if (s) {
          defaultColumnsByAlias[j.alias.trim().toUpperCase()] = s.fields.filter((f) => f.fieldName !== "MANDT" && f.fieldName !== "CLIENT").slice(0, 6).map((f) => f.fieldName);
        }
      }
      const built = buildJoinSelectSql({
        baseTable: explicitTable,
        baseAlias: "T1",
        joins: joinList,
        selectFields: query.fields,
        whereClause: query.whereClause,
        defaultColumnsByAlias
      });
      rawSql = built.sql;
      joinSelectedCols = built.selectedColumns;
    } else {
      const fieldList = (query.fields ?? []).map((f) => f.trim().toUpperCase()).filter((f) => f && SAFE_TABLE_NAME_RE.test(f));
      const selectClause = fieldList.length > 0 ? fieldList.join(", ") : "*";
      const whereRaw = query.whereClause?.trim();
      rawSql = `SELECT ${selectClause} FROM ${explicitTable}${whereRaw ? ` WHERE ${whereRaw}` : ""}`;
    }
  }
  const validated = validateReadOnlySelectSql(rawSql, {
    ...explicitTable ? { tableName: explicitTable } : {},
    maxRows: query.maxRows
  });
  explicitTable = validated.tableName || explicitTable;
  const [dataRes, primarySchema] = await Promise.all([
    runSqlRows(ctx, serverName, validated.sql, validated.maxRows),
    explicitTable && !loadedSchemas.has(explicitTable) ? getSapTableSchema(ctx, { serverName, tableName: explicitTable }).catch(() => null) : Promise.resolve(loadedSchemas.get(explicitTable ?? "") ?? null)
  ]);
  if (primarySchema) {
    loadedSchemas.set(primarySchema.tableName, primarySchema);
  }
  const fieldMapByTable = /* @__PURE__ */ new Map();
  for (const [tbl, s] of loadedSchemas.entries()) {
    const m = /* @__PURE__ */ new Map();
    for (const f of s.fields) m.set(f.fieldName, f);
    fieldMapByTable.set(tbl, m);
  }
  const joinColByOutput = new Map(joinSelectedCols.map((c) => [c.outputName, c]));
  const enrichedColumns = dataRes.columns.map((col) => {
    const jMeta = joinColByOutput.get(col.name);
    if (jMeta) {
      const meta2 = fieldMapByTable.get(jMeta.tableName)?.get(jMeta.fieldName);
      const label2 = meta2?.description || col.label;
      return {
        ...col,
        ...label2 ? { label: label2 } : {},
        ...meta2?.isKey ? { isKey: true } : {},
        ...meta2?.domainName ? { domainName: meta2.domainName } : {},
        ...meta2?.convExit ? { convExit: meta2.convExit } : {},
        ...meta2?.fixedValues ? { fixedValues: meta2.fixedValues } : {},
        ...meta2?.dataType && !col.type ? { type: meta2.dataType } : {},
        sourceTable: jMeta.tableName,
        sourceAlias: jMeta.alias,
        sourceField: jMeta.fieldName
      };
    }
    const meta = primarySchema ? fieldMapByTable.get(primarySchema.tableName)?.get(col.name) : void 0;
    const label = meta?.description || col.label;
    return {
      ...col,
      ...label ? { label } : {},
      ...meta?.isKey ? { isKey: true } : {},
      ...meta?.domainName ? { domainName: meta.domainName } : {},
      ...meta?.convExit ? { convExit: meta.convExit } : {},
      ...meta?.fixedValues ? { fixedValues: meta.fixedValues } : {},
      ...meta?.dataType && !col.type ? { type: meta.dataType } : {},
      ...explicitTable ? { sourceTable: explicitTable } : {}
    };
  });
  const hasCurrField = dataRes.rows.length > 0 && enrichedColumns.some(
    (c) => c.type === "CURR" || /^(WAERS|WAERK|HWAER|NETPR|NETWR|WRBTR|DMBTR|DMBE2|BRTWR)$/i.test(c.sourceField || c.name)
  );
  const currencyDecimals = hasCurrField ? await fetchTcurxMap(ctx, serverName) : void 0;
  return {
    serverName,
    ...explicitTable ? { tableName: explicitTable } : {},
    sql: validated.sql,
    columns: enrichedColumns,
    rows: dataRes.rows,
    rowCount: dataRes.rows.length,
    truncated: dataRes.rows.length >= validated.maxRows,
    ...currencyDecimals && Object.keys(currencyDecimals).length > 0 ? { currencyDecimals } : {},
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function compareSapTableData(ctx, query) {
  const serverA = query.serverA.trim();
  const serverB = query.serverB.trim();
  const tableName = normalizeTableName(query.tableName);
  const maxRows = Math.min(300, Math.max(1, Math.floor(query.maxRows ?? 150)));
  const schemaA = await getSapTableSchema(ctx, { serverName: serverA, tableName }).catch(() => null);
  const schema = schemaA && schemaA.fields.length > 0 ? schemaA : await getSapTableSchema(ctx, { serverName: serverB, tableName }).catch(() => null);
  const selectedCols = (query.fields ?? []).map((f) => f.trim().toUpperCase()).filter((f) => f && SAFE_TABLE_NAME_RE.test(f));
  const keyFieldsFromSchema = schema?.fields.filter((f) => f.isKey && f.fieldName !== "MANDT" && f.fieldName !== "CLIENT").map((f) => f.fieldName) ?? [];
  const selectCols = selectedCols.length > 0 ? Array.from(/* @__PURE__ */ new Set([...keyFieldsFromSchema, ...selectedCols])).join(", ") : "*";
  const whereRaw = query.whereClause?.trim();
  const rawSql = `SELECT ${selectCols} FROM ${tableName}${whereRaw ? ` WHERE ${whereRaw}` : ""}`;
  const validated = validateReadOnlySelectSql(rawSql, { tableName, maxRows });
  const [resA, resB] = await Promise.all([
    runSqlRows(ctx, serverA, validated.sql, validated.maxRows),
    runSqlRows(ctx, serverB, validated.sql, validated.maxRows)
  ]);
  const fieldLabelMap = /* @__PURE__ */ new Map();
  const keySet = new Set(keyFieldsFromSchema);
  if (schema) {
    for (const f of schema.fields) {
      if (f.description) fieldLabelMap.set(f.fieldName, f.description);
    }
  }
  const colNamesSet = /* @__PURE__ */ new Set();
  const columns = [];
  for (const col of [...resA.columns, ...resB.columns]) {
    if (col.name === "MANDT" || col.name === "CLIENT" || colNamesSet.has(col.name)) continue;
    colNamesSet.add(col.name);
    columns.push({
      name: col.name,
      ...fieldLabelMap.get(col.name) ? { label: fieldLabelMap.get(col.name) } : {},
      ...keySet.has(col.name) ? { isKey: true } : {}
    });
  }
  const keyFields = keyFieldsFromSchema.length > 0 ? keyFieldsFromSchema : columns.slice(0, 1).map((c) => c.name);
  const buildRowKey = (row, idx) => {
    if (keyFields.length === 0) {
      return { keyId: `#${idx + 1}`, keyDisplay: `#${idx + 1}`, keyValues: {} };
    }
    const keyValues = {};
    const parts = [];
    for (const kf of keyFields) {
      const val = row[kf] === null || row[kf] === void 0 ? "" : String(row[kf]).trim();
      keyValues[kf] = val;
      parts.push(`${kf}=${val}`);
    }
    const keyDisplay = parts.join(" \xB7 ");
    return { keyId: parts.join(""), keyDisplay, keyValues };
  };
  const mapA = /* @__PURE__ */ new Map();
  resA.rows.forEach((row, idx) => {
    const info = buildRowKey(row, idx);
    if (!mapA.has(info.keyId)) {
      mapA.set(info.keyId, { row, keyDisplay: info.keyDisplay, keyValues: info.keyValues });
    }
  });
  const mapB = /* @__PURE__ */ new Map();
  resB.rows.forEach((row, idx) => {
    const info = buildRowKey(row, idx);
    if (!mapB.has(info.keyId)) {
      mapB.set(info.keyId, { row, keyDisplay: info.keyDisplay, keyValues: info.keyValues });
    }
  });
  const allKeyIds = Array.from(/* @__PURE__ */ new Set([...mapA.keys(), ...mapB.keys()]));
  const rows = [];
  let onlyA = 0;
  let onlyB = 0;
  let diff2 = 0;
  let same = 0;
  for (const keyId of allKeyIds) {
    const a = mapA.get(keyId);
    const b = mapB.get(keyId);
    if (a && !b) {
      onlyA += 1;
      rows.push({
        keyDisplay: a.keyDisplay,
        keyValues: a.keyValues,
        status: "onlyA",
        rowA: a.row
      });
    } else if (!a && b) {
      onlyB += 1;
      rows.push({
        keyDisplay: b.keyDisplay,
        keyValues: b.keyValues,
        status: "onlyB",
        rowB: b.row
      });
    } else if (a && b) {
      const diffs = [];
      for (const col of columns) {
        const va = a.row[col.name] === null || a.row[col.name] === void 0 ? "" : String(a.row[col.name]).trim();
        const vb = b.row[col.name] === null || b.row[col.name] === void 0 ? "" : String(b.row[col.name]).trim();
        if (va !== vb) {
          diffs.push({
            field: col.name,
            ...col.label ? { label: col.label } : {},
            valueA: va,
            valueB: vb
          });
        }
      }
      if (diffs.length > 0) {
        diff2 += 1;
        rows.push({
          keyDisplay: a.keyDisplay,
          keyValues: a.keyValues,
          status: "diff",
          rowA: a.row,
          rowB: b.row,
          diffs
        });
      } else {
        same += 1;
        rows.push({
          keyDisplay: a.keyDisplay,
          keyValues: a.keyValues,
          status: "same",
          rowA: a.row,
          rowB: b.row
        });
      }
    }
  }
  return {
    serverA,
    serverB,
    tableName,
    keyFields,
    columns,
    rows,
    summary: {
      onlyA,
      onlyB,
      diff: diff2,
      same,
      totalA: resA.rows.length,
      totalB: resB.rows.length
    },
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function listSapAppLogs(ctx, query) {
  const srv = query.serverName.trim();
  const maxResults = Math.min(50, Math.max(1, Math.floor(query.maxResults ?? 20)));
  if (!hasMcpTool(ctx, `mcp__${srv}__SAP`)) {
    throw new Error(`\u7CFB\u7EDF ${srv} \u672A\u6302\u8F7D SAP \u5DE5\u5177\uFF08application_log \u9700 hyperfocused SAP \u5DE5\u5177\uFF09`);
  }
  const params = {
    type: "application_log",
    max_results: maxResults,
    messages: true,
    ...query.object?.trim() ? { object: query.object.trim().toUpperCase() } : {},
    ...query.subObject?.trim() ? { subobject: query.subObject.trim().toUpperCase() } : {},
    ...query.program?.trim() ? { program: query.program.trim().toUpperCase() } : {},
    ...query.user?.trim() ? { user: query.user.trim().toUpperCase() } : {},
    ...query.since?.trim() ? { since: query.since.trim() } : {}
  };
  const res = await invokeReadToolResult(ctx, srv, "SAP", { action: "analyze", params });
  if (res.output === null) throw new Error(res.error || `${srv} \u8BFB\u53D6 SLG1 \u5E94\u7528\u65E5\u5FD7\u5931\u8D25`);
  const err = detectToolOutputError(void 0, res.output);
  if (err) throw new Error(err);
  const parsed = parseJsonFlexible(res.output);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
  const rawEntries = parsed.entries;
  if (!Array.isArray(rawEntries)) return [];
  const entries = [];
  for (const item of rawEntries) {
    if (!item || typeof item !== "object") continue;
    const rec = item;
    const rawMsgs = Array.isArray(rec.messages) ? rec.messages : [];
    const messages = rawMsgs.filter((m) => Boolean(m && typeof m === "object")).map((m) => ({
      ...typeof m.number === "string" ? { number: m.number } : {},
      ...typeof m.type === "string" ? { type: m.type } : {},
      ...typeof m.id === "string" ? { id: m.id } : {},
      ...typeof m.no === "string" ? { no: m.no } : {},
      text: String(m.text ?? m.v1 ?? "").trim(),
      ...typeof m.timestamp === "string" ? { timestamp: m.timestamp } : {}
    }));
    entries.push({
      logNumber: String(rec.logNumber ?? rec.lognumber ?? "").trim(),
      ...typeof rec.object === "string" && rec.object.trim() ? { object: rec.object.trim() } : {},
      ...typeof rec.subObject === "string" && rec.subObject.trim() ? { subObject: rec.subObject.trim() } : {},
      ...typeof rec.program === "string" && rec.program.trim() ? { program: rec.program.trim() } : {},
      ...typeof rec.user === "string" && rec.user.trim() ? { user: rec.user.trim() } : {},
      ...typeof rec.at === "string" && rec.at.trim() ? { at: rec.at.trim() } : {},
      messageCount: typeof rec.messageCount === "number" ? rec.messageCount : messages.length,
      messages
    });
  }
  return entries;
}
async function listSapJobs(ctx, query) {
  const srv = query.serverName.trim();
  const maxResults = Math.min(50, Math.max(1, Math.floor(query.maxResults ?? 20)));
  if (!hasMcpTool(ctx, `mcp__${srv}__SAP`)) {
    throw new Error(`\u7CFB\u7EDF ${srv} \u672A\u6302\u8F7D SAP \u5DE5\u5177\uFF08job_list \u9700 hyperfocused SAP \u5DE5\u5177\uFF09`);
  }
  const params = {
    type: "job_list",
    max_results: maxResults,
    ...query.program?.trim() ? { program: query.program.trim().toUpperCase() } : {},
    ...query.user?.trim() ? { user: query.user.trim().toUpperCase() } : {},
    ...query.status?.trim() ? { status: query.status.trim().toUpperCase() } : {},
    ...query.since?.trim() ? { since: query.since.trim() } : {}
  };
  const res = await invokeReadToolResult(ctx, srv, "SAP", { action: "analyze", params });
  if (res.output === null) throw new Error(res.error || `${srv} \u8BFB\u53D6 SM37 \u540E\u53F0\u4F5C\u4E1A\u5931\u8D25`);
  const err = detectToolOutputError(void 0, res.output);
  if (err) throw new Error(err);
  const parsed = parseJsonFlexible(res.output);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
  const rawJobs = parsed.jobs;
  if (!Array.isArray(rawJobs)) return [];
  const jobs = [];
  for (const j of rawJobs) {
    if (!j || typeof j !== "object") continue;
    const rec = j;
    const rawSteps = Array.isArray(rec.steps) ? rec.steps : [];
    const steps = rawSteps.filter((s) => Boolean(s && typeof s === "object")).map((s, idx) => ({
      step: typeof s.step === "number" ? s.step : idx + 1,
      ...typeof s.program === "string" && s.program.trim() ? { program: s.program.trim() } : {},
      ...typeof s.variant === "string" && s.variant.trim() ? { variant: s.variant.trim() } : {},
      ...typeof s.user === "string" && s.user.trim() ? { user: s.user.trim() } : {},
      ...typeof s.status === "string" && s.status.trim() ? { status: s.status.trim() } : {},
      ...s.spool !== void 0 && s.spool !== null && String(s.spool).trim() ? { spoolNumber: String(s.spool).trim() } : s.listident !== void 0 && s.listident !== null && String(s.listident).trim() ? { spoolNumber: String(s.listident).trim() } : {}
    }));
    jobs.push({
      name: String(rec.name ?? "").trim(),
      count: String(rec.count ?? "").trim(),
      status: String(rec.status ?? "").trim(),
      ...typeof rec.statusText === "string" && rec.statusText.trim() ? { statusText: rec.statusText.trim() } : {},
      ...typeof rec.user === "string" && rec.user.trim() ? { user: rec.user.trim() } : {},
      ...typeof rec.server === "string" && rec.server.trim() ? { server: rec.server.trim() } : {},
      ...typeof rec.started === "string" && rec.started.trim() ? { started: rec.started.trim() } : {},
      ...typeof rec.ended === "string" && rec.ended.trim() ? { ended: rec.ended.trim() } : {},
      ...typeof rec.duration === "string" && rec.duration.trim() ? { duration: rec.duration.trim() } : {},
      steps
    });
  }
  return jobs;
}
async function readSapSpool(ctx, query) {
  const srv = query.serverName.trim();
  const numStr = query.spoolNumber.trim();
  const num = Number.parseInt(numStr, 10);
  if (!Number.isFinite(num) || num <= 0) throw new Error("Spool \u7F16\u53F7\u4E0D\u5408\u6CD5");
  if (!hasMcpTool(ctx, `mcp__${srv}__SAP`)) {
    throw new Error(`\u7CFB\u7EDF ${srv} \u672A\u6302\u8F7D SAP \u5DE5\u5177\uFF08spool_read \u9700 hyperfocused SAP \u5DE5\u5177\uFF09`);
  }
  const res = await invokeReadToolResult(ctx, srv, "SAP", {
    action: "analyze",
    params: { type: "spool_read", number: num }
  });
  if (res.output === null) throw new Error(res.error || `${srv} \u8BFB\u53D6 Spool ${numStr} \u5931\u8D25`);
  const err = detectToolOutputError(void 0, res.output);
  if (err) throw new Error(err);
  return { spoolNumber: numStr, rawText: res.output };
}
async function describeSapFunction(ctx, query) {
  const serverName = query.serverName.trim();
  const functionName = normalizeTableName(query.functionName);
  const [titleRes, paramRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT stext FROM tftit WHERE funcname = '${functionName}' AND spras = @sy-langu`,
      5
    ).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(
      ctx,
      serverName,
      `SELECT parameter, paramtype, structure, defaultval, optional FROM fupararef WHERE funcname = '${functionName}' AND r3state = 'A' ORDER BY paramtype, pposition`,
      200
    )
  ]);
  const descriptionRaw = titleRes.rows[0]?.STEXT;
  const description = typeof descriptionRaw === "string" && descriptionRaw.trim() ? descriptionRaw.trim() : void 0;
  const params = [];
  for (const row of paramRes.rows) {
    const name2 = String(row.PARAMETER ?? "").trim().toUpperCase();
    if (!name2) continue;
    const paramType = String(row.PARAMTYPE ?? "I").trim().toUpperCase();
    const structure = String(row.STRUCTURE ?? "").trim().toUpperCase() || void 0;
    const defaultVal = String(row.DEFAULTVAL ?? "").trim() || void 0;
    const optional = String(row.OPTIONAL ?? "").trim().toUpperCase() === "X";
    params.push({
      name: name2,
      paramType,
      ...structure ? { structure } : {},
      ...defaultVal ? { defaultVal } : {},
      optional
    });
  }
  return {
    serverName,
    functionName,
    ...description ? { description } : {},
    params,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function extractReturnMessages(payload) {
  const out = [];
  if (!payload || typeof payload !== "object") return out;
  const rec = payload;
  const candidates = rec.RETURN ?? rec.ET_RETURN ?? rec.T_RETURN ?? rec.return ?? (Array.isArray(payload) ? payload : null);
  const list = Array.isArray(candidates) ? candidates : candidates && typeof candidates === "object" ? [candidates] : [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item;
    const msg = String(r.MESSAGE ?? r.message ?? r.TEXT ?? r.text ?? "").trim();
    if (!msg) continue;
    out.push({
      ...typeof (r.TYPE ?? r.type) === "string" ? { type: String(r.TYPE ?? r.type).trim().toUpperCase() } : {},
      ...typeof (r.ID ?? r.id) === "string" ? { id: String(r.ID ?? r.id).trim() } : {},
      ...typeof (r.NUMBER ?? r.number) === "string" ? { number: String(r.NUMBER ?? r.number).trim() } : {},
      message: msg
    });
  }
  return out;
}
var ForbiddenBusinessWriteError = class extends Error {
  statusCode = 403;
};
function toAbapQuotedLiteral(val) {
  const s = val === null || val === void 0 ? "" : String(val);
  return `'${s.replace(/'/g, "''")}'`;
}
function buildAbapCallSnippet(functionName, args, tables, paramTypes, commit, testRun, paramKinds) {
  const lines = [];
  const bindings = [];
  const exportingLines = [];
  const importingLines = [];
  const tableLines = [];
  for (const [paramNameRaw, val] of Object.entries(args)) {
    const pName = paramNameRaw.trim().toUpperCase();
    if (!SAFE_TABLE_NAME_RE.test(pName)) continue;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const ddType = paramTypes.get(pName) || pName;
      const varName = `ls_${pName.toLowerCase().slice(0, 20)}`;
      lines.push(`DATA ${varName} TYPE ${ddType}.`);
      for (const [kRaw, fv] of Object.entries(val)) {
        const fk = kRaw.trim().toUpperCase();
        if (!SAFE_TABLE_NAME_RE.test(fk)) continue;
        lines.push(`ASSIGN COMPONENT '${fk}' OF STRUCTURE ${varName} TO FIELD-SYMBOL(<fs_${pName.toLowerCase()}_${fk.toLowerCase()}>).`);
        lines.push(`IF sy-subrc = 0. <fs_${pName.toLowerCase()}_${fk.toLowerCase()}> = ${toAbapQuotedLiteral(fv)}. ENDIF.`);
      }
      exportingLines.push(`    ${pName} = ${varName}`);
    } else if (val !== void 0) {
      exportingLines.push(`    ${pName} = ${toAbapQuotedLiteral(val)}`);
    }
  }
  for (const [tNameRaw, rows] of Object.entries(tables)) {
    const tName = tNameRaw.trim().toUpperCase();
    if (!SAFE_TABLE_NAME_RE.test(tName) || !Array.isArray(rows)) continue;
    const ddType = paramTypes.get(tName) || (tName === "RETURN" ? "bapiret2" : tName);
    const tblVar = `lt_${tName.toLowerCase().slice(0, 20)}`;
    const rowVar = `ls_${tName.toLowerCase().slice(0, 20)}`;
    lines.push(`DATA ${tblVar} TYPE STANDARD TABLE OF ${ddType}.`);
    lines.push(`DATA ${rowVar} LIKE LINE OF ${tblVar}.`);
    for (const r of rows) {
      lines.push(`CLEAR ${rowVar}.`);
      for (const [kRaw, fv] of Object.entries(r)) {
        const fk = kRaw.trim().toUpperCase();
        if (!SAFE_TABLE_NAME_RE.test(fk)) continue;
        lines.push(`ASSIGN COMPONENT '${fk}' OF STRUCTURE ${rowVar} TO FIELD-SYMBOL(<ft_${tName.toLowerCase()}_${fk.toLowerCase()}>).`);
        lines.push(`IF sy-subrc = 0. <ft_${tName.toLowerCase()}_${fk.toLowerCase()}> = ${toAbapQuotedLiteral(fv)}. ENDIF.`);
      }
      lines.push(`APPEND ${rowVar} TO ${tblVar}.`);
    }
    tableLines.push(`    ${tName} = ${tblVar}`);
    if (tName === "RETURN" || bindings.length === 0) {
      bindings.unshift(tblVar);
    }
  }
  const hasKnownMeta = Boolean(paramKinds && paramKinds.size > 0);
  const supportsTestRun = !hasKnownMeta || paramKinds.has("TESTRUN");
  if (testRun && supportsTestRun && !Object.keys(args).some((k) => k.toUpperCase() === "TESTRUN")) {
    exportingLines.push(`    TESTRUN = 'X'`);
  }
  const retKind = paramKinds?.get("RETURN");
  const hasReturnParam = retKind === "E" || retKind === "T" || !hasKnownMeta && (paramTypes.has("RETURN") || functionName.startsWith("BAPI_"));
  const alreadyBoundReturn = tableLines.some((l) => l.trim().startsWith("RETURN "));
  if (hasReturnParam && !alreadyBoundReturn) {
    const retType = paramTypes.get("RETURN") || "bapiret2";
    if (retKind === "E") {
      lines.push(`DATA ls_return TYPE ${retType}.`);
      importingLines.push("    RETURN = ls_return");
      bindings.unshift("ls_return");
    } else {
      lines.push(`DATA lt_return TYPE STANDARD TABLE OF ${retType}.`);
      tableLines.push("    RETURN = lt_return");
      bindings.unshift("lt_return");
    }
  }
  const callParts = [`CALL FUNCTION '${functionName}'`];
  if (exportingLines.length > 0) {
    callParts.push("  EXPORTING", ...exportingLines);
  }
  if (importingLines.length > 0) {
    callParts.push("  IMPORTING", ...importingLines);
  }
  if (tableLines.length > 0) {
    callParts.push("  TABLES", ...tableLines);
  }
  callParts.push("  EXCEPTIONS", "    OTHERS = 1.");
  lines.push(...callParts);
  if (commit && !testRun) {
    if (bindings[0] === "ls_return") {
      lines.push(
        "IF sy-subrc = 0 AND ls_return-type NA 'EAX'.",
        "  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' EXPORTING wait = 'X'.",
        "ELSE.",
        "  CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.",
        "ENDIF."
      );
    } else if (bindings[0] === "lt_return") {
      lines.push(
        "IF sy-subrc = 0 AND NOT line_exists( lt_return[ type = 'E' ] ) AND NOT line_exists( lt_return[ type = 'A' ] ).",
        "  CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' EXPORTING wait = 'X'.",
        "ELSE.",
        "  CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.",
        "ENDIF."
      );
    } else {
      lines.push("IF sy-subrc = 0. CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' EXPORTING wait = 'X'. ENDIF.");
    }
  }
  if (bindings.length > 0) {
    lines.push(`RETURN_VALUE( ${bindings[0]} ).`);
  } else {
    lines.push("RETURN_VALUE( sy-subrc ).");
  }
  return lines.join("\n");
}
async function executeSapFunction(ctx, store, input) {
  const serverName = input.serverName.trim();
  const functionName = normalizeTableName(input.functionName);
  const mode = input.mode ?? "rfc";
  const testRun = input.testRun !== false;
  const commit = Boolean(input.commit) && !testRun;
  const summary = await store.getStateSummary();
  const guard = isWriteExecutionBlocked(
    serverName,
    summary.settings?.serverProfiles?.[serverName],
    summary.serverInfos?.[serverName]
  );
  if (guard.blocked) {
    throw new ForbiddenBusinessWriteError(guard.reason || "\u5F53\u524D\u7CFB\u7EDF\u7981\u6B62\u6267\u884C\u6D4B\u8BD5\u9020\u6570\u8C03\u7528");
  }
  const argsPayload = {
    ...input.params ?? {},
    ...input.tables ?? {}
  };
  if (testRun && argsPayload.TESTRUN === void 0) {
    argsPayload.TESTRUN = "X";
  }
  const startedAt = Date.now();
  let res;
  if (mode === "abap") {
    if (!hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D SAP \u5DE5\u5177`);
    }
    const paramTypes = /* @__PURE__ */ new Map();
    const paramKinds = /* @__PURE__ */ new Map();
    const meta = await describeSapFunction(ctx, { serverName, functionName }).catch(() => null);
    if (meta) {
      for (const p of meta.params) {
        const pn = p.name.trim().toUpperCase();
        if (p.structure) paramTypes.set(pn, p.structure);
        paramKinds.set(pn, p.paramType);
      }
    }
    const snippet = buildAbapCallSnippet(
      functionName,
      input.params ?? {},
      input.tables ?? {},
      paramTypes,
      commit,
      testRun,
      paramKinds
    );
    res = await invokeReadToolResult(
      ctx,
      serverName,
      "SAP",
      { action: "analyze", params: { type: "execute_abap", code: snippet, timeout: 60 } },
      6e4
    );
  } else if (mode === "debug_rfc") {
    if (hasMcpTool(ctx, `mcp__${serverName}__CallRFC`)) {
      res = await invokeReadToolResult(
        ctx,
        serverName,
        "CallRFC",
        { function: functionName, params: JSON.stringify(argsPayload) },
        45e3
      );
    } else if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      res = await invokeReadToolResult(
        ctx,
        serverName,
        "SAP",
        { action: "debug", target: "CALL_RFC", params: { function: functionName, params: JSON.stringify(argsPayload) } },
        45e3
      );
    } else {
      throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D CallRFC / SAP \u5DE5\u5177`);
    }
  } else {
    if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      res = await invokeReadToolResult(
        ctx,
        serverName,
        "SAP",
        { action: "rfc", target: functionName, params: { op: "call", args: argsPayload } },
        45e3
      );
    } else if (hasMcpTool(ctx, `mcp__${serverName}__CallRFC`)) {
      res = await invokeReadToolResult(
        ctx,
        serverName,
        "CallRFC",
        { function: functionName, params: JSON.stringify(argsPayload) },
        45e3
      );
    } else {
      throw new Error(`\u7CFB\u7EDF ${serverName} \u672A\u6302\u8F7D SAP / CallRFC \u5DE5\u5177`);
    }
  }
  const durationMs = Date.now() - startedAt;
  if (res.output === null) {
    throw new Error(res.error || `${serverName} \u6267\u884C ${functionName} \u5931\u8D25`);
  }
  const err = detectToolOutputError(void 0, res.output);
  if (err) {
    throw new Error(err);
  }
  const parsed = parseJsonFlexible(res.output);
  const returnMessages = extractReturnMessages(parsed);
  const hasErrorMsg = returnMessages.some((m) => m.type === "E" || m.type === "A" || m.type === "X");
  return {
    serverName,
    functionName,
    mode,
    testRun,
    committed: commit && !hasErrorMsg,
    success: !hasErrorMsg,
    durationMs,
    ...parsed !== null ? { result: parsed } : {},
    returnMessages,
    rawText: res.output,
    executedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function toNum(v) {
  const n = Number(String(v ?? "").trim().replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}
function colsFromNames(names) {
  return names.map((c) => ({
    name: c.name,
    ...c.label ? { label: c.label } : {},
    ...c.isKey ? { isKey: true } : {},
    ...c.fixedValues ? { fixedValues: c.fixedValues } : {}
  }));
}
var VGABE_LABELS = {
  "1": "\u6536\u8D27",
  "2": "\u53D1\u7968\u63A5\u6536",
  "3": "\u540E\u7EED\u501F/\u8D37",
  "4": "\u9884\u4ED8\u6B3E",
  "6": "\u53D1\u8D27 (STO)",
  "9": "\u670D\u52A1\u5F55\u5165"
};
var SHKZG_LABELS = {
  S: "\u501F\u65B9",
  H: "\u8D37\u65B9"
};
async function getSapDocumentPanorama(ctx, query) {
  const serverName = query.serverName.trim();
  const docType = query.docType;
  const rawDoc = String(query.docNumber ?? "").trim().toUpperCase();
  if (!rawDoc || !SAFE_TABLE_NAME_RE.test(rawDoc)) {
    throw new Error("\u8BF7\u8F93\u5165\u6709\u6548\u7684\u4E1A\u52A1\u5355\u636E\u53F7\uFF08\u4EC5\u652F\u6301\u5B57\u6BCD\u3001\u6570\u5B57\u53CA\u5E38\u89C1\u7F16\u53F7\u7B26\u53F7\uFF09");
  }
  const cleanBukrs = query.companyCode?.trim().toUpperCase();
  const cleanGjahr = query.fiscalYear?.trim();
  if (cleanBukrs && !SAFE_TABLE_NAME_RE.test(cleanBukrs)) {
    throw new Error("\u516C\u53F8\u4EE3\u7801\u683C\u5F0F\u4E0D\u5408\u6CD5");
  }
  if (cleanGjahr && !/^\d{4}$/.test(cleanGjahr)) {
    throw new Error("\u4F1A\u8BA1\u5E74\u5EA6\u5FC5\u987B\u4E3A 4 \u4F4D\u6570\u5B57");
  }
  const fieldForType = docType === "PO" ? "EBELN" : docType === "SO" ? "VBELN" : docType === "MATDOC" ? "MBLNR" : "BELNR";
  const docNumber = padSapAlphaValue(rawDoc, { fieldName: fieldForType });
  const escDoc = docNumber.replace(/'/g, "''");
  if (docType === "PO") {
    const [ekkoRes, ekpoRes, ekbeRes, rsegRes, tcurx2] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT a~ebeln, a~bukrs, a~bstyp, a~bsart, a~aedat, a~ernam, a~lifnr, b~name1, a~ekorg, a~ekgrp, a~waers, a~loekz, a~frgke, a~frgrl, a~procstat FROM ekko AS a LEFT JOIN lfa1 AS b ON b~lifnr = a~lifnr WHERE a~ebeln = '${escDoc}'`,
        5
      ),
      runSqlRows(
        ctx,
        serverName,
        `SELECT ebelp, matnr, txz01, werks, lgort, menge, meins, netpr, netwr, loekz, elikz, erekz, banfn FROM ekpo WHERE ebeln = '${escDoc}' ORDER BY ebelp`,
        200
      ).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(
        ctx,
        serverName,
        `SELECT ebelp, vgabe, gjahr, belnr, buzei, bwart, budat, menge, wrbtr, waers, shkzg FROM ekbe WHERE ebeln = '${escDoc}' ORDER BY budat, belnr`,
        300
      ).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(
        ctx,
        serverName,
        `SELECT belnr, gjahr, buzei, ebelp, matnr, menge, wrbtr, waers, shkzg FROM rseg WHERE ebeln = '${escDoc}' ORDER BY gjahr, belnr`,
        200
      ).catch(() => ({ columns: [], rows: [] })),
      fetchTcurxMap(ctx, serverName)
    ]);
    const head2 = ekkoRes.rows[0];
    if (!head2) {
      throw new Error(`\u7CFB\u7EDF ${serverName} \u4E2D\u672A\u627E\u5230\u91C7\u8D2D\u8BA2\u5355 ${docNumber}`);
    }
    const awkeys = Array.from(
      /* @__PURE__ */ new Set([
        ...ekbeRes.rows.map((r) => `${String(r.BELNR ?? "").trim()}${String(r.GJAHR ?? "").trim()}`).filter((k) => k.length >= 14),
        ...rsegRes.rows.map((r) => `${String(r.BELNR ?? "").trim()}${String(r.GJAHR ?? "").trim()}`).filter((k) => k.length >= 14)
      ])
    ).slice(0, 30);
    const bkpfRes2 = awkeys.length > 0 ? await runSqlRows(
      ctx,
      serverName,
      `SELECT bukrs, belnr, gjahr, blart, budat, bldat, xblnr, awkey, stblg FROM bkpf WHERE awkey IN (${awkeys.map((k) => `'${k}'`).join(", ")}) ORDER BY budat, belnr`,
      100
    ).catch(() => ({ columns: [], rows: [] })) : { columns: [], rows: [] };
    const activeItems = ekpoRes.rows.filter((r) => String(r.LOEKZ ?? "").trim() === "");
    const deletedItems = ekpoRes.rows.filter((r) => String(r.LOEKZ ?? "").trim() !== "");
    const orderedQty = activeItems.reduce((s, r) => s + toNum(r.MENGE), 0);
    const grQty = ekbeRes.rows.filter((r) => String(r.VGABE ?? "").trim() === "1").reduce((s, r) => s + (String(r.SHKZG ?? "").trim() === "H" ? -toNum(r.MENGE) : toNum(r.MENGE)), 0);
    const irQty = ekbeRes.rows.filter((r) => String(r.VGABE ?? "").trim() === "2").reduce((s, r) => s + (String(r.SHKZG ?? "").trim() === "H" ? -toNum(r.MENGE) : toNum(r.MENGE)), 0);
    const blockers2 = [];
    if (String(head2.LOEKZ ?? "").trim()) {
      blockers2.push({ severity: "err", title: "\u91C7\u8D2D\u8BA2\u5355\u62AC\u5934\u5DF2\u6807\u8BB0\u5220\u9664/\u51BB\u7ED3", detail: `EKKO-LOEKZ = ${head2.LOEKZ}`, stageTable: "EKKO" });
    }
    if (String(head2.FRGRL ?? "").trim().toUpperCase() === "X") {
      blockers2.push({
        severity: "err",
        title: "\u8BA2\u5355\u4ECD\u5904\u4E8E\u5BA1\u6279\u51BB\u7ED3/\u672A\u5B8C\u5168\u4E0B\u8FBE\u72B6\u6001",
        detail: `EKKO-FRGRL = X\uFF08\u4E0B\u8FBE\u6307\u793A\u7B26 FRGKE = ${head2.FRGKE ?? "-"}\uFF09\uFF0C\u5C06\u65E0\u6CD5\u6536\u8D27\u6216\u53D1\u7968\u6821\u9A8C`,
        stageTable: "EKKO"
      });
    }
    if (deletedItems.length > 0) {
      blockers2.push({
        severity: "warn",
        title: `\u5B58\u5728 ${deletedItems.length} \u6761\u5DF2\u5220\u9664/\u51BB\u7ED3\u884C\u9879\u76EE`,
        detail: `\u884C\u53F7\uFF1A${deletedItems.map((d) => String(d.EBELP ?? "")).join(", ")}`,
        stageTable: "EKPO"
      });
    }
    if (activeItems.length > 0 && grQty === 0) {
      blockers2.push({ severity: "warn", title: "\u5C1A\u672A\u53D1\u751F\u6536\u8D27\u8FC7\u8D26", detail: "EKBE \u4E2D\u6682\u65E0 VGABE = 1 \u7684\u6536\u8D27\u8BB0\u5F55", stageTable: "EKBE" });
    }
    if (grQty > irQty) {
      blockers2.push({
        severity: "warn",
        title: "\u5B58\u5728\u5DF2\u6536\u8D27\u5C1A\u672A\u5B8C\u6210\u53D1\u7968\u6821\u9A8C\uFF08GR/IR \u5F85\u6E05\uFF09",
        detail: `\u51C0\u6536\u8D27\u6570\u91CF ${grQty}\uFF0C\u5DF2\u5F00\u7968\u6570\u91CF ${irQty}\uFF0C\u5DEE\u989D ${Number((grQty - irQty).toFixed(3))}`,
        stageTable: "EKBE"
      });
    }
    if (irQty > grQty && grQty > 0) {
      blockers2.push({
        severity: "warn",
        title: "\u5F00\u7968\u6570\u91CF\u5927\u4E8E\u6536\u8D27\u6570\u91CF",
        detail: `\u5DF2\u5F00\u7968 ${irQty} > \u51C0\u6536\u8D27 ${grQty}\uFF0C\u8BF7\u6838\u5BF9\u8D85\u5F00\u6216\u9000\u8D27\u8BB0\u5F55`,
        stageTable: "RSEG"
      });
    }
    if (ekbeRes.rows.length > 0 && bkpfRes2.rows.length === 0) {
      blockers2.push({ severity: "warn", title: "\u672A\u5728 BKPF \u68C0\u7D22\u5230\u5BF9\u5E94\u8D22\u52A1\u51ED\u8BC1", detail: "\u8BF7\u68C0\u67E5\u51ED\u8BC1\u662F\u5426\u4E3A\u65E0\u4EF7\u503C\u79FB\u52A8\u6216\u8DE8\u516C\u53F8/\u5E74\u4EFD", stageTable: "BKPF" });
    }
    if (blockers2.length === 0) {
      blockers2.push({ severity: "ok", title: "\u5355\u636E\u5168\u94FE\u8DEF\u72B6\u6001\u5065\u5EB7", detail: "\u5BA1\u6279\u3001\u6536\u8D27\u3001\u53D1\u7968\u6821\u9A8C\u4E0E\u8D22\u52A1\u8FC7\u8D26\u6570\u91CF\u95ED\u73AF\u4E00\u81F4" });
    }
    const overallStatus = blockers2.some((b) => b.severity === "err") ? "err" : blockers2.some((b) => b.severity === "warn") ? "warn" : "ok";
    const stages = [
      {
        id: "po-head",
        title: "1. \u91C7\u8D2D\u8BA2\u5355\u62AC\u5934 & \u4F9B\u5E94\u5546",
        tableName: "EKKO",
        status: String(head2.FRGRL ?? "").trim() === "X" || String(head2.LOEKZ ?? "").trim() ? "err" : "ok",
        summary: `\u7C7B\u578B ${head2.BSART ?? "-"} \xB7 \u4F9B\u5E94\u5546 ${head2.LIFNR ?? ""} ${head2.NAME1 ?? ""}`.trim(),
        columns: colsFromNames([
          { name: "EBELN", label: "\u91C7\u8D2D\u8BA2\u5355", isKey: true },
          { name: "BSART", label: "\u8BA2\u5355\u7C7B\u578B" },
          { name: "BUKRS", label: "\u516C\u53F8\u4EE3\u7801" },
          { name: "LIFNR", label: "\u4F9B\u5E94\u5546" },
          { name: "NAME1", label: "\u4F9B\u5E94\u5546\u540D\u79F0" },
          { name: "AEDAT", label: "\u521B\u5EFA\u65E5\u671F" },
          { name: "FRGRL", label: "\u5BA1\u6279\u672A\u4E0B\u8FBE" },
          { name: "LOEKZ", label: "\u5220\u9664\u6807\u8BC6" }
        ]),
        rows: [head2],
        whereHint: `ebeln = '${escDoc}'`
      },
      {
        id: "po-items",
        title: "2. \u8BA2\u5355\u884C\u9879\u76EE\u660E\u7EC6",
        tableName: "EKPO",
        status: ekpoRes.rows.length === 0 ? "empty" : deletedItems.length > 0 ? "warn" : "ok",
        summary: `\u5171 ${ekpoRes.rows.length} \u884C\uFF08\u6709\u6548 ${activeItems.length} \u884C\uFF09\uFF0C\u5408\u8BA1\u8BA2\u8D2D ${orderedQty}`,
        columns: colsFromNames([
          { name: "EBELP", label: "\u884C\u53F7", isKey: true },
          { name: "MATNR", label: "\u7269\u6599" },
          { name: "TXZ01", label: "\u77ED\u6587\u672C" },
          { name: "WERKS", label: "\u5DE5\u5382" },
          { name: "MENGE", label: "\u8BA2\u8D2D\u6570\u91CF" },
          { name: "MEINS", label: "\u5355\u4F4D" },
          { name: "NETWR", label: "\u51C0\u503C" },
          { name: "ELIKZ", label: "\u4EA4\u8D27\u5B8C\u6210" },
          { name: "EREKZ", label: "\u6700\u7EC8\u53D1\u7968" },
          { name: "LOEKZ", label: "\u5220\u9664" }
        ]),
        rows: ekpoRes.rows,
        whereHint: `ebeln = '${escDoc}'`
      },
      {
        id: "po-history",
        title: "3. \u6536\u8D27 / \u53D1\u7968\u5386\u53F2",
        tableName: "EKBE",
        status: ekbeRes.rows.length === 0 ? "empty" : grQty !== irQty ? "warn" : "ok",
        summary: `${ekbeRes.rows.length} \u6761\u5386\u53F2\u8BB0\u5F55 \xB7 \u51C0\u6536\u8D27 ${grQty} / \u51C0\u53D1\u7968 ${irQty}`,
        columns: colsFromNames([
          { name: "VGABE", label: "\u4EA4\u6613\u7C7B\u578B", fixedValues: VGABE_LABELS },
          { name: "BELNR", label: "\u51ED\u8BC1\u7F16\u53F7", isKey: true },
          { name: "GJAHR", label: "\u5E74\u5EA6", isKey: true },
          { name: "EBELP", label: "\u884C\u53F7" },
          { name: "BWART", label: "\u79FB\u52A8\u7C7B\u578B" },
          { name: "BUDAT", label: "\u8FC7\u8D26\u65E5\u671F" },
          { name: "MENGE", label: "\u6570\u91CF" },
          { name: "WRBTR", label: "\u91D1\u989D" },
          { name: "WAERS", label: "\u5E01\u522B" },
          { name: "SHKZG", label: "\u501F/\u8D37", fixedValues: SHKZG_LABELS }
        ]),
        rows: ekbeRes.rows,
        whereHint: `ebeln = '${escDoc}'`
      },
      {
        id: "po-invoice",
        title: "4. \u540E\u52E4\u53D1\u7968\u884C",
        tableName: "RSEG",
        status: rsegRes.rows.length === 0 ? "empty" : "ok",
        summary: `${rsegRes.rows.length} \u6761 MIRO \u53D1\u7968\u884C`,
        columns: colsFromNames([
          { name: "BELNR", label: "\u53D1\u7968\u53F7", isKey: true },
          { name: "GJAHR", label: "\u5E74\u5EA6", isKey: true },
          { name: "BUZEI", label: "\u884C\u53F7", isKey: true },
          { name: "EBELP", label: "\u91C7\u8D2D\u884C" },
          { name: "MATNR", label: "\u7269\u6599" },
          { name: "MENGE", label: "\u5F00\u7968\u6570\u91CF" },
          { name: "WRBTR", label: "\u91D1\u989D" },
          { name: "WAERS", label: "\u5E01\u522B" },
          { name: "SHKZG", label: "\u501F/\u8D37", fixedValues: SHKZG_LABELS }
        ]),
        rows: rsegRes.rows,
        whereHint: `ebeln = '${escDoc}'`
      },
      {
        id: "po-fi",
        title: "5. \u4F1A\u8BA1\u51ED\u8BC1\u62AC\u5934",
        tableName: "BKPF",
        status: bkpfRes2.rows.length === 0 ? "empty" : "ok",
        summary: `${bkpfRes2.rows.length} \u5F20\u5173\u8054\u8D22\u52A1\u4F1A\u8BA1\u51ED\u8BC1`,
        columns: colsFromNames([
          { name: "BUKRS", label: "\u516C\u53F8\u4EE3\u7801", isKey: true },
          { name: "BELNR", label: "\u4F1A\u8BA1\u51ED\u8BC1\u53F7", isKey: true },
          { name: "GJAHR", label: "\u5E74\u5EA6", isKey: true },
          { name: "BLART", label: "\u51ED\u8BC1\u7C7B\u578B" },
          { name: "BUDAT", label: "\u8FC7\u8D26\u65E5\u671F" },
          { name: "AWKEY", label: "\u53C2\u8003\u5BF9\u8C61\u952E\u503C" },
          { name: "STBLG", label: "\u51B2\u9500\u51ED\u8BC1" }
        ]),
        rows: bkpfRes2.rows,
        whereHint: awkeys.length > 0 ? `awkey IN (${awkeys.map((k) => `'${k}'`).join(", ")})` : void 0
      }
    ];
    return {
      serverName,
      docType,
      docNumber,
      title: `\u91C7\u8D2D\u8BA2\u5355 ${docNumber}`,
      subtitle: `${head2.BUKRS ?? ""} \xB7 ${head2.LIFNR ?? ""} ${head2.NAME1 ?? ""}`.trim(),
      overallStatus,
      metrics: [
        { label: "\u8BA2\u5355\u884C\u6570", value: `${activeItems.length} \u6709\u6548 / ${ekpoRes.rows.length} \u603B` },
        { label: "\u8BA2\u8D2D\u603B\u6570", value: String(Number(orderedQty.toFixed(3))) },
        { label: "\u51C0\u6536\u8D27\u91CF", value: String(Number(grQty.toFixed(3))), tone: grQty > 0 ? "ok" : "warn" },
        {
          label: "\u5DF2\u5F00\u7968\u91CF",
          value: String(Number(irQty.toFixed(3))),
          tone: irQty === grQty && grQty > 0 ? "ok" : grQty > irQty ? "warn" : "neutral"
        },
        { label: "\u8D22\u52A1\u51ED\u8BC1", value: `${bkpfRes2.rows.length} \u5F20`, tone: bkpfRes2.rows.length > 0 ? "ok" : "neutral" }
      ],
      blockers: blockers2,
      stages,
      ...Object.keys(tcurx2).length > 0 ? { currencyDecimals: tcurx2 } : {},
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  if (docType === "SO") {
    const [vbakRes, vbapRes, vbfaRes, tcurx2] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT a~vbeln, a~auart, a~vkorg, a~vtweg, a~kunnr, b~name1, a~audat, a~netwr, a~waerk, a~lifsk, a~faksk FROM vbak AS a LEFT JOIN kna1 AS b ON b~kunnr = a~kunnr WHERE a~vbeln = '${escDoc}'`,
        5
      ),
      runSqlRows(
        ctx,
        serverName,
        `SELECT posnr, matnr, arktx, werks, kwmeng, vrkme, netwr, waerk, abgru FROM vbap WHERE vbeln = '${escDoc}' ORDER BY posnr`,
        200
      ).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(
        ctx,
        serverName,
        `SELECT posnv, vbeln, posnn, vbtyp_n, rfmng, meins, erdat FROM vbfa WHERE vbelv = '${escDoc}' ORDER BY erdat, vbeln`,
        200
      ).catch(() => ({ columns: [], rows: [] })),
      fetchTcurxMap(ctx, serverName)
    ]);
    const head2 = vbakRes.rows[0];
    if (!head2) {
      throw new Error(`\u7CFB\u7EDF ${serverName} \u4E2D\u672A\u627E\u5230\u9500\u552E\u8BA2\u5355 ${docNumber}`);
    }
    const deliveryIds = Array.from(
      new Set(
        vbfaRes.rows.filter((r) => String(r.VBTYP_N ?? "").trim() === "J").map((r) => String(r.VBELN ?? "").trim()).filter(Boolean)
      )
    ).slice(0, 25);
    const billingIds = Array.from(
      new Set(
        vbfaRes.rows.filter((r) => ["M", "N", "O", "P"].includes(String(r.VBTYP_N ?? "").trim())).map((r) => String(r.VBELN ?? "").trim()).filter(Boolean)
      )
    ).slice(0, 25);
    const [likpRes, vbrkRes] = await Promise.all([
      deliveryIds.length > 0 ? runSqlRows(
        ctx,
        serverName,
        `SELECT vbeln, lfart, vstel, wadat_ist, wbstk FROM likp WHERE vbeln IN (${deliveryIds.map((d) => `'${d}'`).join(", ")})`,
        50
      ).catch(() => ({ columns: [], rows: [] })) : Promise.resolve({ columns: [], rows: [] }),
      billingIds.length > 0 ? runSqlRows(
        ctx,
        serverName,
        `SELECT vbeln, fkart, fkdat, netwr, waerk, rfbsk, belnr, gjahr FROM vbrk WHERE vbeln IN (${billingIds.map((d) => `'${d}'`).join(", ")})`,
        50
      ).catch(() => ({ columns: [], rows: [] })) : Promise.resolve({ columns: [], rows: [] })
    ]);
    const orderQty = vbapRes.rows.filter((r) => !String(r.ABGRU ?? "").trim()).reduce((s, r) => s + toNum(r.KWMENG), 0);
    const blockers2 = [];
    if (String(head2.LIFSK ?? "").trim()) {
      blockers2.push({ severity: "err", title: "\u9500\u552E\u8BA2\u5355\u5DF2\u8BBE\u7F6E\u4EA4\u8D27\u51BB\u7ED3", detail: `VBAK-LIFSK = ${head2.LIFSK}`, stageTable: "VBAK" });
    }
    if (String(head2.FAKSK ?? "").trim()) {
      blockers2.push({ severity: "err", title: "\u9500\u552E\u8BA2\u5355\u5DF2\u8BBE\u7F6E\u5F00\u7968\u51BB\u7ED3", detail: `VBAK-FAKSK = ${head2.FAKSK}`, stageTable: "VBAK" });
    }
    const rejectedCount = vbapRes.rows.filter((r) => String(r.ABGRU ?? "").trim()).length;
    if (rejectedCount > 0) {
      blockers2.push({ severity: "warn", title: `\u6709 ${rejectedCount} \u6761\u884C\u9879\u76EE\u5DF2\u8BBE\u62D2\u7EDD\u539F\u56E0 (ABGRU)`, detail: "\u5DF2\u62D2\u7EDD\u884C\u4E0D\u53C2\u4E0E\u4EA4\u8D27\u4E0E\u5F00\u7968", stageTable: "VBAP" });
    }
    const unpostedBills = vbrkRes.rows.filter((r) => {
      const st = String(r.RFBSK ?? "").trim();
      return st && st !== "C";
    });
    if (unpostedBills.length > 0) {
      blockers2.push({
        severity: "err",
        title: `\u6709 ${unpostedBills.length} \u5F20\u9500\u552E\u53D1\u7968\u672A\u8FC7\u8D26\u5230\u8D22\u52A1 (VFX3)`,
        detail: `\u53D1\u7968\u53F7\uFF1A${unpostedBills.map((u) => `${u.VBELN}(${u.RFBSK})`).join(", ")}`,
        stageTable: "VBRK"
      });
    }
    if (blockers2.length === 0) {
      blockers2.push({ severity: "ok", title: "\u672A\u68C0\u6D4B\u5230\u51BB\u7ED3\u6216\u8FC7\u8D26\u5361\u70B9", detail: "\u9500\u552E\u62AC\u5934\u3001\u5355\u636E\u6D41\u4E0E\u53D1\u7968\u72B6\u6001\u6B63\u5E38" });
    }
    return {
      serverName,
      docType,
      docNumber,
      title: `\u9500\u552E\u8BA2\u5355 ${docNumber}`,
      subtitle: `${head2.VKORG ?? ""} \xB7 ${head2.KUNNR ?? ""} ${head2.NAME1 ?? ""}`.trim(),
      overallStatus: blockers2.some((b) => b.severity === "err") ? "err" : blockers2.some((b) => b.severity === "warn") ? "warn" : "ok",
      metrics: [
        { label: "\u8BA2\u5355\u884C\u6570", value: String(vbapRes.rows.length) },
        { label: "\u6709\u6548\u8BA2\u8D2D\u6570", value: String(Number(orderQty.toFixed(3))) },
        { label: "\u4EA4\u8D27\u5355", value: `${likpRes.rows.length} \u5F20` },
        { label: "\u5F00\u7968\u53D1\u7968", value: `${vbrkRes.rows.length} \u5F20`, tone: unpostedBills.length > 0 ? "err" : "ok" }
      ],
      blockers: blockers2,
      stages: [
        {
          id: "so-head",
          title: "1. \u9500\u552E\u8BA2\u5355\u62AC\u5934 & \u5BA2\u6237",
          tableName: "VBAK",
          status: head2.LIFSK || head2.FAKSK ? "err" : "ok",
          summary: `${head2.AUART ?? ""} \xB7 ${head2.KUNNR ?? ""} ${head2.NAME1 ?? ""}`.trim(),
          columns: colsFromNames([
            { name: "VBELN", label: "\u9500\u552E\u8BA2\u5355", isKey: true },
            { name: "AUART", label: "\u5355\u636E\u7C7B\u578B" },
            { name: "VKORG", label: "\u9500\u552E\u7EC4\u7EC7" },
            { name: "KUNNR", label: "\u552E\u8FBE\u65B9" },
            { name: "NAME1", label: "\u5BA2\u6237\u540D\u79F0" },
            { name: "NETWR", label: "\u51C0\u503C" },
            { name: "WAERK", label: "\u5E01\u522B" },
            { name: "LIFSK", label: "\u4EA4\u8D27\u51BB\u7ED3" },
            { name: "FAKSK", label: "\u5F00\u7968\u51BB\u7ED3" }
          ]),
          rows: [head2],
          whereHint: `vbeln = '${escDoc}'`
        },
        {
          id: "so-items",
          title: "2. \u9500\u552E\u8BA2\u5355\u884C\u9879\u76EE",
          tableName: "VBAP",
          status: vbapRes.rows.length === 0 ? "empty" : rejectedCount > 0 ? "warn" : "ok",
          summary: `${vbapRes.rows.length} \u884C \xB7 \u6709\u6548\u6570\u91CF ${orderQty}`,
          columns: colsFromNames([
            { name: "POSNR", label: "\u884C\u53F7", isKey: true },
            { name: "MATNR", label: "\u7269\u6599" },
            { name: "ARKTX", label: "\u63CF\u8FF0" },
            { name: "WERKS", label: "\u5DE5\u5382" },
            { name: "KWMENG", label: "\u6570\u91CF" },
            { name: "VRKME", label: "\u5355\u4F4D" },
            { name: "NETWR", label: "\u51C0\u503C" },
            { name: "ABGRU", label: "\u62D2\u7EDD\u539F\u56E0" }
          ]),
          rows: vbapRes.rows,
          whereHint: `vbeln = '${escDoc}'`
        },
        {
          id: "so-deliv",
          title: "3. \u4E0B\u6E38\u4EA4\u8D27\u5355",
          tableName: "LIKP",
          status: likpRes.rows.length === 0 ? "empty" : "ok",
          summary: `${likpRes.rows.length} \u5F20\u5173\u8054\u4EA4\u8D27\u5355`,
          columns: colsFromNames([
            { name: "VBELN", label: "\u4EA4\u8D27\u5355\u53F7", isKey: true },
            { name: "LFART", label: "\u4EA4\u8D27\u7C7B\u578B" },
            { name: "VSTEL", label: "\u88C5\u8FD0\u70B9" },
            { name: "WADAT_IST", label: "\u5B9E\u9645\u53D1\u8D27\u65E5" }
          ]),
          rows: likpRes.rows,
          whereHint: deliveryIds.length > 0 ? `vbeln IN (${deliveryIds.map((d) => `'${d}'`).join(", ")})` : void 0
        },
        {
          id: "so-bill",
          title: "4. \u9500\u552E\u5F00\u7968 & \u8FC7\u8D26\u72B6\u6001",
          tableName: "VBRK",
          status: vbrkRes.rows.length === 0 ? "empty" : unpostedBills.length > 0 ? "err" : "ok",
          summary: `${vbrkRes.rows.length} \u5F20\u5F00\u7968\u51ED\u8BC1`,
          columns: colsFromNames([
            { name: "VBELN", label: "\u53D1\u7968\u53F7", isKey: true },
            { name: "FKART", label: "\u5F00\u7968\u7C7B\u578B" },
            { name: "FKDAT", label: "\u5F00\u7968\u65E5\u671F" },
            { name: "NETWR", label: "\u91D1\u989D" },
            { name: "WAERK", label: "\u5E01\u522B" },
            { name: "RFBSK", label: "\u8FC7\u8D26\u72B6\u6001" },
            { name: "BELNR", label: "\u4F1A\u8BA1\u51ED\u8BC1" }
          ]),
          rows: vbrkRes.rows,
          whereHint: billingIds.length > 0 ? `vbeln IN (${billingIds.map((d) => `'${d}'`).join(", ")})` : void 0
        }
      ],
      ...Object.keys(tcurx2).length > 0 ? { currencyDecimals: tcurx2 } : {},
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  if (docType === "MATDOC") {
    const yearClause = cleanGjahr ? ` AND mjahr = '${cleanGjahr}'` : "";
    const [mkpfRes, msegRes, tcurx2] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT mblnr, mjahr, blart, budat, bldat, xblnr, usnam, tcode2 FROM mkpf WHERE mblnr = '${escDoc}'${yearClause} ORDER BY mjahr DESCENDING`,
        10
      ),
      runSqlRows(
        ctx,
        serverName,
        `SELECT zeile, bwart, matnr, werks, lgort, charg, menge, meins, dmbtr, waers, shkzg, ebeln, ebelp, aufnr, smbln FROM mseg WHERE mblnr = '${escDoc}'${yearClause} ORDER BY mjahr DESCENDING, zeile`,
        200
      ).catch(() => ({ columns: [], rows: [] })),
      fetchTcurxMap(ctx, serverName)
    ]);
    const head2 = mkpfRes.rows[0];
    if (!head2) {
      throw new Error(`\u7CFB\u7EDF ${serverName} \u4E2D\u672A\u627E\u5230\u7269\u6599\u51ED\u8BC1 ${docNumber}`);
    }
    const mjahr = String(head2.MJAHR ?? cleanGjahr ?? "").trim();
    const awkey = mjahr ? `${docNumber}${mjahr}` : "";
    const bkpfRes2 = awkey ? await runSqlRows(
      ctx,
      serverName,
      `SELECT bukrs, belnr, gjahr, blart, budat, awkey, stblg FROM bkpf WHERE awkey = '${awkey}'`,
      20
    ).catch(() => ({ columns: [], rows: [] })) : { columns: [], rows: [] };
    const reversedRows = msegRes.rows.filter((r) => String(r.SMBLN ?? "").trim() !== "");
    const blockers2 = [];
    if (reversedRows.length > 0) {
      blockers2.push({ severity: "warn", title: `\u5305\u542B ${reversedRows.length} \u6761\u51B2\u9500\u5173\u8054\u79FB\u52A8\u884C`, detail: "MBLNR \u4E2D SMBLN \u975E\u7A7A", stageTable: "MSEG" });
    }
    if (bkpfRes2.rows.length === 0) {
      blockers2.push({ severity: "warn", title: "\u672A\u5173\u8054\u5230\u4F1A\u8BA1\u51ED\u8BC1 (BKPF)", detail: "\u53EF\u80FD\u662F\u4E0D\u5F71\u54CD\u603B\u8D26\u7684\u5E93\u5185\u8F6C\u50A8/\u975E\u8BC4\u4F30\u79FB\u52A8", stageTable: "BKPF" });
    } else {
      blockers2.push({ severity: "ok", title: "\u7269\u6599\u79FB\u52A8\u4E0E\u8D22\u52A1\u51ED\u8BC1\u5DF2\u5BF9\u5E94", detail: `BKPF \u5171\u547D\u4E2D ${bkpfRes2.rows.length} \u5F20\u51ED\u8BC1` });
    }
    return {
      serverName,
      docType,
      docNumber,
      title: `\u7269\u6599\u51ED\u8BC1 ${docNumber}${mjahr ? ` / ${mjahr}` : ""}`,
      subtitle: `\u8BB0\u8D26\u65E5\u671F ${head2.BUDAT ?? "-"} \xB7 \u5236\u5355 ${head2.USNAM ?? "-"} (${head2.TCODE2 ?? ""})`,
      overallStatus: blockers2.some((b) => b.severity === "warn") ? "warn" : "ok",
      metrics: [
        { label: "\u79FB\u52A8\u884C\u6570", value: String(msegRes.rows.length) },
        { label: "\u8FC7\u8D26\u65E5\u671F", value: String(head2.BUDAT ?? "-") },
        { label: "\u5173\u8054\u4F1A\u8BA1\u51ED\u8BC1", value: `${bkpfRes2.rows.length} \u5F20`, tone: bkpfRes2.rows.length > 0 ? "ok" : "neutral" }
      ],
      blockers: blockers2,
      stages: [
        {
          id: "md-head",
          title: "1. \u7269\u6599\u51ED\u8BC1\u62AC\u5934",
          tableName: "MKPF",
          status: "ok",
          summary: `${head2.MBLNR} (${head2.MJAHR}) \xB7 \u8FC7\u8D26 ${head2.BUDAT ?? "-"}`,
          columns: colsFromNames([
            { name: "MBLNR", label: "\u7269\u6599\u51ED\u8BC1", isKey: true },
            { name: "MJAHR", label: "\u5E74\u5EA6", isKey: true },
            { name: "BUDAT", label: "\u8FC7\u8D26\u65E5\u671F" },
            { name: "BLART", label: "\u51ED\u8BC1\u7C7B\u578B" },
            { name: "XBLNR", label: "\u53C2\u8003\u5355\u53F7" },
            { name: "USNAM", label: "\u7528\u6237\u540D" },
            { name: "TCODE2", label: "\u4E8B\u52A1\u4EE3\u7801" }
          ]),
          rows: mkpfRes.rows,
          whereHint: `mblnr = '${escDoc}'${yearClause}`
        },
        {
          id: "md-items",
          title: "2. \u7269\u6599\u79FB\u52A8\u884C\u9879\u76EE",
          tableName: "MSEG",
          status: msegRes.rows.length === 0 ? "empty" : "ok",
          summary: `${msegRes.rows.length} \u6761\u5E93\u5B58\u79FB\u52A8\u660E\u7EC6`,
          columns: colsFromNames([
            { name: "ZEILE", label: "\u884C\u53F7", isKey: true },
            { name: "BWART", label: "\u79FB\u52A8\u7C7B\u578B" },
            { name: "MATNR", label: "\u7269\u6599" },
            { name: "WERKS", label: "\u5DE5\u5382" },
            { name: "LGORT", label: "\u5E93\u4F4D" },
            { name: "MENGE", label: "\u6570\u91CF" },
            { name: "MEINS", label: "\u5355\u4F4D" },
            { name: "DMBTR", label: "\u672C\u5E01\u91D1\u989D" },
            { name: "WAERS", label: "\u5E01\u522B" },
            { name: "SHKZG", label: "\u501F/\u8D37", fixedValues: SHKZG_LABELS },
            { name: "EBELN", label: "\u91C7\u8D2D\u8BA2\u5355" },
            { name: "AUFNR", label: "\u751F\u4EA7\u8BA2\u5355" }
          ]),
          rows: msegRes.rows,
          whereHint: `mblnr = '${escDoc}'${yearClause}`
        },
        {
          id: "md-fi",
          title: "3. \u5BF9\u5E94\u4F1A\u8BA1\u51ED\u8BC1",
          tableName: "BKPF",
          status: bkpfRes2.rows.length === 0 ? "empty" : "ok",
          summary: `${bkpfRes2.rows.length} \u5F20\u5173\u8054\u8D22\u52A1\u51ED\u8BC1 (AWKEY = ${awkey || "-"})`,
          columns: colsFromNames([
            { name: "BUKRS", label: "\u516C\u53F8\u4EE3\u7801", isKey: true },
            { name: "BELNR", label: "\u4F1A\u8BA1\u51ED\u8BC1\u53F7", isKey: true },
            { name: "GJAHR", label: "\u5E74\u5EA6", isKey: true },
            { name: "BLART", label: "\u51ED\u8BC1\u7C7B\u578B" },
            { name: "BUDAT", label: "\u8FC7\u8D26\u65E5\u671F" },
            { name: "AWKEY", label: "\u53C2\u8003\u5BF9\u8C61\u952E\u503C" },
            { name: "STBLG", label: "\u51B2\u9500\u51ED\u8BC1" }
          ]),
          rows: bkpfRes2.rows,
          whereHint: awkey ? `awkey = '${awkey}'` : void 0
        }
      ],
      ...Object.keys(tcurx2).length > 0 ? { currencyDecimals: tcurx2 } : {},
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  const bukrsClause = cleanBukrs ? ` AND bukrs = '${cleanBukrs.replace(/'/g, "''")}'` : "";
  const gjahrClause = cleanGjahr ? ` AND gjahr = '${cleanGjahr}'` : "";
  const [bkpfRes, tcurx] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT bukrs, belnr, gjahr, blart, budat, bldat, waers, usnam, tcode, awtyp, awkey, stblg, xblnr FROM bkpf WHERE belnr = '${escDoc}'${bukrsClause}${gjahrClause} ORDER BY gjahr DESCENDING, bukrs`,
      10
    ),
    fetchTcurxMap(ctx, serverName)
  ]);
  const head = bkpfRes.rows[0];
  if (!head) {
    throw new Error(`\u7CFB\u7EDF ${serverName} \u4E2D\u672A\u627E\u5230\u4F1A\u8BA1\u51ED\u8BC1 ${docNumber}`);
  }
  const hitBukrs = String(head.BUKRS ?? cleanBukrs ?? "").trim();
  const hitGjahr = String(head.GJAHR ?? cleanGjahr ?? "").trim();
  const bsegRes = await runSqlRows(
    ctx,
    serverName,
    `SELECT buzei, bschl, koart, shkzg, hkont, lifnr, kunnr, wrbtr, dmbtr, sgtxt, ebeln, ebelp, aufnr FROM bseg WHERE bukrs = '${hitBukrs}' AND belnr = '${escDoc}' AND gjahr = '${hitGjahr}' ORDER BY buzei`,
    200
  ).catch(() => ({ columns: [], rows: [] }));
  const blockers = [];
  if (String(head.STBLG ?? "").trim()) {
    blockers.push({
      severity: "warn",
      title: `\u8BE5\u51ED\u8BC1\u5DF2\u88AB\u51B2\u9500\uFF08\u51B2\u9500\u51ED\u8BC1 ${head.STBLG}\uFF09`,
      detail: `BKPF-STBLG = ${head.STBLG}`,
      stageTable: "BKPF"
    });
  } else {
    blockers.push({ severity: "ok", title: "\u8D22\u52A1\u51ED\u8BC1\u5DF2\u6B63\u5E38\u8FC7\u8D26", detail: `\u6765\u6E90\u5BF9\u8C61 ${head.AWTYP ?? "-"} \xB7 AWKEY = ${head.AWKEY ?? "-"}` });
  }
  return {
    serverName,
    docType,
    docNumber,
    title: `\u4F1A\u8BA1\u51ED\u8BC1 ${docNumber} (${hitBukrs}/${hitGjahr})`,
    subtitle: `\u7C7B\u578B ${head.BLART ?? "-"} \xB7 \u8FC7\u8D26 ${head.BUDAT ?? "-"} \xB7 \u4E8B\u52A1\u7801 ${head.TCODE ?? "-"}`,
    overallStatus: blockers.some((b) => b.severity === "warn") ? "warn" : "ok",
    metrics: [
      { label: "\u516C\u53F8/\u5E74\u5EA6", value: `${hitBukrs} / ${hitGjahr}` },
      { label: "\u5206\u5F55\u884C\u6570", value: String(bsegRes.rows.length) },
      { label: "\u5E01\u522B", value: String(head.WAERS ?? "-") },
      { label: "\u51B2\u9500\u72B6\u6001", value: head.STBLG ? `\u5DF2\u51B2\u9500 (${head.STBLG})` : "\u6B63\u5E38", tone: head.STBLG ? "warn" : "ok" }
    ],
    blockers,
    stages: [
      {
        id: "fi-head",
        title: "1. \u4F1A\u8BA1\u51ED\u8BC1\u62AC\u5934",
        tableName: "BKPF",
        status: head.STBLG ? "warn" : "ok",
        summary: `${head.BLART ?? ""} \xB7 \u6765\u6E90 ${head.AWTYP ?? "-"} (${head.AWKEY ?? "-"})`,
        columns: colsFromNames([
          { name: "BUKRS", label: "\u516C\u53F8\u4EE3\u7801", isKey: true },
          { name: "BELNR", label: "\u4F1A\u8BA1\u51ED\u8BC1\u53F7", isKey: true },
          { name: "GJAHR", label: "\u5E74\u5EA6", isKey: true },
          { name: "BLART", label: "\u51ED\u8BC1\u7C7B\u578B" },
          { name: "BUDAT", label: "\u8FC7\u8D26\u65E5\u671F" },
          { name: "WAERS", label: "\u5E01\u522B" },
          { name: "AWTYP", label: "\u53C2\u8003\u4E8B\u52A1" },
          { name: "AWKEY", label: "\u53C2\u8003\u952E\u503C" },
          { name: "STBLG", label: "\u51B2\u9500\u51ED\u8BC1" }
        ]),
        rows: bkpfRes.rows,
        whereHint: `bukrs = '${hitBukrs}' AND belnr = '${escDoc}' AND gjahr = '${hitGjahr}'`
      },
      {
        id: "fi-lines",
        title: "2. \u51ED\u8BC1\u501F\u8D37\u5206\u5F55",
        tableName: "BSEG",
        status: bsegRes.rows.length === 0 ? "empty" : "ok",
        summary: `${bsegRes.rows.length} \u6761\u5206\u5F55\u884C`,
        columns: colsFromNames([
          { name: "BUZEI", label: "\u884C\u53F7", isKey: true },
          { name: "BSCHL", label: "\u8BB0\u8D26\u7801" },
          { name: "SHKZG", label: "\u501F/\u8D37", fixedValues: SHKZG_LABELS },
          { name: "HKONT", label: "\u603B\u8D26\u79D1\u76EE" },
          { name: "LIFNR", label: "\u4F9B\u5E94\u5546" },
          { name: "KUNNR", label: "\u5BA2\u6237" },
          { name: "WRBTR", label: "\u51ED\u8BC1\u91D1\u989D" },
          { name: "DMBTR", label: "\u672C\u5E01\u91D1\u989D" },
          { name: "SGTXT", label: "\u6458\u8981" },
          { name: "EBELN", label: "\u91C7\u8D2D\u8BA2\u5355" }
        ]),
        rows: bsegRes.rows,
        whereHint: `bukrs = '${hitBukrs}' AND belnr = '${escDoc}' AND gjahr = '${hitGjahr}'`
      }
    ],
    ...Object.keys(tcurx).length > 0 ? { currencyDecimals: tcurx } : {},
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
var DEFAULT_VALUE_PROBE_TABLES = [
  "EKKO",
  "EKPO",
  "EKBE",
  "MKPF",
  "MSEG",
  "RSEG",
  "VBAK",
  "VBAP",
  "LIKP",
  "VBRK",
  "BKPF",
  "BSEG",
  "MARA",
  "LFA1",
  "KNA1",
  "AUFK"
];
var PROBE_PREFERRED_FIELDS = [
  "EBELN",
  "VBELN",
  "MBLNR",
  "BELNR",
  "MATNR",
  "LIFNR",
  "KUNNR",
  "AUFNR",
  "BANFN",
  "RSNUM",
  "AWKEY",
  "XBLNR",
  "VGBEL",
  "AUBEL",
  "BUKRS",
  "WERKS"
];
async function searchSapTablesByFieldText(ctx, query) {
  const serverName = query.serverName.trim();
  const keyword = String(query.keyword ?? "").trim();
  if (keyword.length < 2) {
    throw new Error("\u8BF7\u8F93\u5165\u81F3\u5C11 2 \u4E2A\u5B57\u7B26\u7684\u4E2D\u6587\u6216\u82F1\u6587\u5173\u952E\u5B57");
  }
  const escKw = keyword.replace(/'/g, "''").replace(/\*/g, "%");
  const likeKw = escKw.includes("%") ? escKw : `%${escKw}%`;
  const limit = Math.min(60, Math.max(5, Math.floor(query.limit ?? 35)));
  let tabFilter = "";
  const rawPrefix = String(query.tablePrefix ?? "").trim().toUpperCase().replace(/\*/g, "%");
  if (rawPrefix) {
    if (!/^[A-Z0-9_/$%~-]+$/.test(rawPrefix)) {
      throw new Error("\u8868\u540D\u524D\u7F00\u4EC5\u652F\u6301\u5B57\u6BCD\u3001\u6570\u5B57\u3001\u4E0B\u5212\u7EBF\u3001\u659C\u6760\u6216\u901A\u914D\u7B26 *");
    }
    const likePrefix = rawPrefix.includes("%") ? rawPrefix : `${rawPrefix}%`;
    tabFilter = ` AND l~tabname LIKE '${likePrefix}'`;
  }
  const [tabHitsRes, fieldHitsRes] = await Promise.all([
    runSqlRows(
      ctx,
      serverName,
      `SELECT l~tabname, t~ddtext AS tabdesc FROM dd02l AS l INNER JOIN dd02t AS t ON t~tabname = l~tabname AND t~ddlanguage = @sy-langu AND t~as4local = 'A' WHERE l~as4local = 'A' AND l~tabclass = 'TRANSP' AND t~ddtext LIKE '${likeKw}'${tabFilter}`,
      limit
    ).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(
      ctx,
      serverName,
      `SELECT a~tabname, a~fieldname, a~keyflag, a~rollname, b~ddtext AS fielddesc, t~ddtext AS tabdesc FROM dd04t AS b INNER JOIN dd03l AS a ON a~rollname = b~rollname AND a~as4local = 'A' INNER JOIN dd02l AS l ON l~tabname = a~tabname AND l~as4local = 'A' AND l~tabclass = 'TRANSP' LEFT JOIN dd02t AS t ON t~tabname = a~tabname AND t~ddlanguage = @sy-langu AND t~as4local = 'A' WHERE b~ddlanguage = @sy-langu AND b~as4local = 'A' AND b~ddtext LIKE '${likeKw}'${tabFilter} ORDER BY a~keyflag DESCENDING, a~tabname`,
      limit * 2
    ).catch(() => ({ columns: [], rows: [] }))
  ]);
  const seen = /* @__PURE__ */ new Set();
  const items = [];
  for (const r of tabHitsRes.rows) {
    const tbl = String(r.TABNAME ?? "").trim().toUpperCase();
    if (!tbl || seen.has(`T:${tbl}`)) continue;
    seen.add(`T:${tbl}`);
    const desc = typeof r.TABDESC === "string" && r.TABDESC.trim() ? r.TABDESC.trim() : void 0;
    items.push({
      tableName: tbl,
      ...desc ? { tableDesc: desc } : {},
      matchKind: "table"
    });
  }
  for (const r of fieldHitsRes.rows) {
    const tbl = String(r.TABNAME ?? "").trim().toUpperCase();
    const fld = String(r.FIELDNAME ?? "").trim().toUpperCase();
    if (!tbl || !fld || fld === "MANDT" || fld === "CLIENT" || seen.has(`F:${tbl}:${fld}`)) continue;
    seen.add(`F:${tbl}:${fld}`);
    const tDesc = typeof r.TABDESC === "string" && r.TABDESC.trim() ? r.TABDESC.trim() : void 0;
    const fDesc = typeof r.FIELDDESC === "string" && r.FIELDDESC.trim() ? r.FIELDDESC.trim() : void 0;
    const roll = String(r.ROLLNAME ?? "").trim().toUpperCase() || void 0;
    items.push({
      tableName: tbl,
      ...tDesc ? { tableDesc: tDesc } : {},
      fieldName: fld,
      ...fDesc ? { fieldDesc: fDesc } : {},
      ...roll ? { dataElement: roll } : {},
      isKey: String(r.KEYFLAG ?? "").trim().toUpperCase() === "X",
      matchKind: "field"
    });
  }
  const rankHit = (h) => {
    const noisy = h.tableName.startsWith("/") || /^(CNV_|ISSR_|RSDHA_|HRFPM_|PPH_)/.test(h.tableName) || /DUMMY$/.test(h.tableName);
    if (h.matchKind === "table" && !noisy) return /^(Z|Y)/.test(h.tableName) ? 0 : 1;
    if (/^(Z|Y)/.test(h.tableName)) return h.isKey ? 2 : 3;
    if (!noisy) return h.isKey ? 4 : 5;
    return 6;
  };
  items.sort((a, b) => rankHit(a) - rankHit(b) || a.tableName.localeCompare(b.tableName));
  return {
    serverName,
    keyword,
    items: items.slice(0, limit)
  };
}
function selectProbeFieldsForTable(schema, rawValue) {
  const valLen = rawValue.length;
  const isPureNumeric = /^\d+$/.test(rawValue);
  const candidates = schema.fields.filter((f) => {
    if (!f.fieldName || f.fieldName === "MANDT" || f.fieldName === "CLIENT") return false;
    if (f.dataType === "DATS" || f.dataType === "TIMS" || f.dataType === "CURR" || f.dataType === "QUAN") {
      return false;
    }
    if (f.length && f.length < valLen) return false;
    if (!isPureNumeric && f.dataType === "NUMC") return false;
    return f.isKey || PROBE_PREFERRED_FIELDS.includes(f.fieldName);
  });
  candidates.sort((a, b) => {
    const pa = PROBE_PREFERRED_FIELDS.indexOf(a.fieldName);
    const pb = PROBE_PREFERRED_FIELDS.indexOf(b.fieldName);
    const sa = (pa >= 0 ? 100 - pa : 0) + (a.isKey ? 20 : 0);
    const sb = (pb >= 0 ? 100 - pb : 0) + (b.isKey ? 20 : 0);
    return sb - sa || a.position - b.position;
  });
  return candidates.slice(0, 3).map((field) => ({
    field,
    probeVal: padSapAlphaValue(rawValue, {
      fieldName: field.fieldName,
      convExit: field.convExit,
      length: field.length,
      dataType: field.dataType
    })
  }));
}
async function probeSapValueAcrossTables(ctx, query) {
  const serverName = query.serverName.trim();
  const rawValue = String(query.value ?? "").trim().toUpperCase();
  if (!rawValue) {
    throw new Error("\u8BF7\u8F93\u5165\u8981\u63A2\u6D4B\u7684\u5355\u53F7\u6216\u5173\u952E\u5B57");
  }
  if (/[';]/.test(rawValue)) {
    throw new Error("\u63A2\u6D4B\u503C\u4E2D\u4E0D\u80FD\u5305\u542B\u5355\u5F15\u53F7\u6216\u5206\u53F7");
  }
  const requestedTables = (query.tables ?? []).map((t) => String(t ?? "").trim().toUpperCase()).filter((t) => t && SAFE_TABLE_NAME_RE.test(t));
  const targetTables = Array.from(
    new Set(requestedTables.length > 0 ? requestedTables : DEFAULT_VALUE_PROBE_TABLES)
  ).slice(0, 18);
  const hits = [];
  let idx = 0;
  const concurrency = Math.min(4, targetTables.length || 1);
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (idx < targetTables.length) {
        const tableName = targetTables[idx];
        idx += 1;
        try {
          const schema = await getSapTableSchema(ctx, { serverName, tableName });
          const pairs = selectProbeFieldsForTable(schema, rawValue);
          if (pairs.length === 0) continue;
          const whereClause = pairs.map((p) => `${p.field.fieldName.toLowerCase()} = '${p.probeVal.replace(/'/g, "''")}'`).join(" OR ");
          const sql = `SELECT * FROM ${tableName} WHERE ${whereClause}`;
          const res = await runSqlRows(ctx, serverName, sql, 5);
          if (res.rows.length === 0) continue;
          const matchedFields = pairs.filter(
            (p) => res.rows.some(
              (r) => String(r[p.field.fieldName] ?? "").trim().toUpperCase() === p.probeVal
            )
          ).map((p) => p.field.fieldName);
          hits.push({
            tableName,
            ...schema.description ? { tableDesc: schema.description } : {},
            matchedFields: matchedFields.length > 0 ? matchedFields : pairs.map((p) => p.field.fieldName),
            rowCount: res.rows.length,
            truncated: res.rows.length >= 5,
            whereClause,
            sampleRow: res.rows[0]
          });
        } catch {
        }
      }
    })
  );
  hits.sort((a, b) => targetTables.indexOf(a.tableName) - targetTables.indexOf(b.tableName));
  return {
    serverName,
    value: rawValue,
    scannedCount: targetTables.length,
    hits,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function investigateSapError(ctx, query) {
  const serverName = query.serverName.trim();
  const messageInput = String(query.messageInput ?? "").trim();
  if (!messageInput) {
    throw new Error("\u8BF7\u8F93\u5165\u62A5\u9519\u6D88\u606F\u53F7\u6216\u62A5\u9519\u539F\u6587");
  }
  const parsed = parseSapErrorInput(messageInput);
  const docNumber = (query.docNumber?.trim() || parsed.inferredDoc || "").toUpperCase();
  const companyCode = (query.companyCode?.trim() || parsed.inferredCompany || "").toUpperCase();
  const plant = (query.plant?.trim() || "").toUpperCase();
  const stepsLog = [];
  const t100Matches = [];
  const codeHits = [];
  const evidences = [];
  const t1Start = Date.now();
  let resolvedArbgb = parsed.arbgb;
  let resolvedMsgnr = parsed.msgnr;
  try {
    if (parsed.arbgb && parsed.msgnr) {
      const escCls = parsed.arbgb.replace(/'/g, "''");
      const escNum = parsed.msgnr.replace(/'/g, "''");
      const res = await runSqlRows(
        ctx,
        serverName,
        `SELECT sprsl, arbgb, msgnr, text FROM t100 WHERE arbgb = '${escCls}' AND msgnr = '${escNum}'`,
        10
      );
      const sorted = [...res.rows].sort((a, b) => {
        const la = String(a.SPRSL ?? "").trim().toUpperCase();
        const lb = String(b.SPRSL ?? "").trim().toUpperCase();
        const rank = (l) => l === "1" || l === "ZH" ? 0 : l === "E" || l === "EN" ? 1 : 2;
        return rank(la) - rank(lb);
      });
      for (const r of sorted.slice(0, 4)) {
        t100Matches.push({
          arbgb: String(r.ARBGB ?? parsed.arbgb).trim(),
          msgnr: String(r.MSGNR ?? parsed.msgnr).trim(),
          text: String(r.TEXT ?? "").trim(),
          language: String(r.SPRSL ?? "").trim()
        });
      }
    } else if (parsed.keyword) {
      const escKw = parsed.keyword.slice(0, 40).replace(/'/g, "''").replace(/[%_]/g, "");
      if (escKw) {
        const res = await runSqlRows(
          ctx,
          serverName,
          `SELECT sprsl, arbgb, msgnr, text FROM t100 WHERE text LIKE '%${escKw}%'`,
          15
        );
        const sorted = [...res.rows].sort((a, b) => {
          const za = /^(Z|Y)/i.test(String(a.ARBGB ?? "")) ? 0 : 1;
          const zb = /^(Z|Y)/i.test(String(b.ARBGB ?? "")) ? 0 : 1;
          return za - zb;
        });
        for (const r of sorted.slice(0, 6)) {
          t100Matches.push({
            arbgb: String(r.ARBGB ?? "").trim(),
            msgnr: String(r.MSGNR ?? "").trim(),
            text: String(r.TEXT ?? "").trim(),
            language: String(r.SPRSL ?? "").trim()
          });
        }
        if (t100Matches.length > 0 && !resolvedArbgb) {
          resolvedArbgb = t100Matches[0].arbgb;
          resolvedMsgnr = t100Matches[0].msgnr;
        }
      }
    }
    stepsLog.push({
      step: "T100 \u6D88\u606F\u5E93",
      status: t100Matches.length > 0 ? "ok" : "empty",
      summary: t100Matches.length > 0 ? `\u547D\u4E2D ${t100Matches.length} \u6761\u6D88\u606F\u5B9A\u4E49` : "\u672A\u5728 T100 \u547D\u4E2D",
      durationMs: Date.now() - t1Start
    });
  } catch {
    stepsLog.push({
      step: "T100 \u6D88\u606F\u5E93",
      status: "warn",
      summary: "T100 \u67E5\u8BE2\u8DF3\u8FC7",
      durationMs: Date.now() - t1Start
    });
  }
  if (t100Matches.length > 0) {
    evidences.push({
      id: "ev-t100",
      kind: "t100",
      status: "info",
      title: `T100 \u6D88\u606F\u5B9A\u4E49 (${t100Matches[0].arbgb} ${t100Matches[0].msgnr})`,
      detail: t100Matches[0].text,
      tableName: "T100",
      whereHint: `arbgb = '${t100Matches[0].arbgb}' AND msgnr = '${t100Matches[0].msgnr}'`,
      columns: [
        { name: "ARBGB", label: "\u6D88\u606F\u7C7B", isKey: true },
        { name: "MSGNR", label: "\u6D88\u606F\u53F7", isKey: true },
        { name: "SPRSL", label: "\u8BED\u8A00" },
        { name: "TEXT", label: "\u6D88\u606F\u6587\u672C" }
      ],
      rows: t100Matches.map((m) => ({ ARBGB: m.arbgb, MSGNR: m.msgnr, SPRSL: m.language ?? "", TEXT: m.text }))
    });
  }
  const t2Start = Date.now();
  const referencedTables = /* @__PURE__ */ new Set();
  if (resolvedArbgb) {
    try {
      const impact = await getObjectImpact(ctx, {
        serverName,
        objectType: "MSAG",
        objectName: resolvedArbgb
      });
      const refs = [...impact.references ?? []].sort((a, b) => {
        const za = /^(Z|Y)/i.test(a.objectName) ? 0 : 1;
        const zb = /^(Z|Y)/i.test(b.objectName) ? 0 : 1;
        return za - zb;
      });
      for (const ref of refs.slice(0, 3)) {
        try {
          const srcRes = await readSapObjectSource(ctx, {
            serverName,
            objectType: ref.objectType || "PROG",
            objectName: ref.objectName,
            ...ref.objectUrl ? { objectUrl: ref.objectUrl } : {}
          });
          const throwCtx = extractThrowContextFromAbapSource(
            srcRes.sourceText,
            resolvedArbgb,
            resolvedMsgnr
          );
          if (throwCtx) {
            for (const t of throwCtx.referencedTables) referencedTables.add(t);
            codeHits.push({
              objectName: ref.objectName,
              objectType: ref.objectType || "PROG",
              ...ref.objectUrl ? { uri: ref.objectUrl } : {},
              highlightLine: throwCtx.highlightLine,
              startLine: throwCtx.startLine,
              snippet: throwCtx.snippet,
              ...throwCtx.conditionSummary ? { conditionSummary: throwCtx.conditionSummary } : {},
              referencedTables: throwCtx.referencedTables
            });
          }
        } catch {
        }
      }
      stepsLog.push({
        step: "ABAP \u6E90\u7801\u5B9A\u4F4D",
        status: codeHits.length > 0 ? "ok" : refs.length > 0 ? "warn" : "empty",
        summary: codeHits.length > 0 ? `\u7CBE\u51C6\u5B9A\u4F4D ${codeHits.length} \u5904\u629B\u9519\u6E90\u7801` : refs.length > 0 ? `\u627E\u5230 ${refs.length} \u4E2A\u5F15\u7528\u5BF9\u8C61` : "\u672A\u547D\u4E2D\u81EA\u5B9A\u4E49\u629B\u9519\u6E90\u7801",
        durationMs: Date.now() - t2Start
      });
    } catch {
      stepsLog.push({
        step: "ABAP \u6E90\u7801\u5B9A\u4F4D",
        status: "empty",
        summary: "\u6D88\u606F\u7C7B\u5F15\u7528\u67E5\u8BE2\u672A\u8FD4\u56DE\u5BF9\u8C61",
        durationMs: Date.now() - t2Start
      });
    }
  } else {
    stepsLog.push({
      step: "ABAP \u6E90\u7801\u5B9A\u4F4D",
      status: "empty",
      summary: "\u7F3A\u5C11\u6D88\u606F\u7C7B\uFF0C\u8DF3\u8FC7\u4EE3\u7801\u5F15\u7528\u5B9A\u4F4D",
      durationMs: Date.now() - t2Start
    });
  }
  const t3Start = Date.now();
  const fullContextText = `${messageInput} ${t100Matches.map((m) => m.text).join(" ")}`;
  const isPeriodError = resolvedArbgb === "M7" && (resolvedMsgnr === "053" || resolvedMsgnr === "021") || resolvedArbgb === "F5" && (resolvedMsgnr === "201" || resolvedMsgnr === "286") || /期间|账期|period|记账期间|过账期间/i.test(fullContextText);
  let periodFinding = null;
  if (isPeriodError) {
    try {
      const bukrsFilter = companyCode ? ` WHERE bukrs = '${companyCode.replace(/'/g, "''")}'` : "";
      const [marvRes, t001bRes] = await Promise.all([
        runSqlRows(ctx, serverName, `SELECT bukrs, lfgja, lfmon, vmgja, vmmon FROM marv${bukrsFilter}`, 10).catch(() => ({ columns: [], rows: [] })),
        runSqlRows(ctx, serverName, `SELECT bukrs, mkoar, frpe1, frye1, tope1, toye1 FROM t001b${bukrsFilter}`, 15).catch(() => ({ columns: [], rows: [] }))
      ]);
      if (marvRes.rows.length > 0) {
        const m0 = marvRes.rows[0];
        const mmPeriod = `${m0.LFGJA}/${String(m0.LFMON ?? "").padStart(2, "0")}`;
        periodFinding = `\u516C\u53F8 ${m0.BUKRS} \u5F53\u524D MM \u7269\u6599\u8D26\u671F\u4E3A ${mmPeriod}\uFF08\u4E0A\u4E00\u671F ${m0.VMGJA}/${String(m0.VMMON ?? "").padStart(2, "0")}\uFF09`;
        evidences.push({
          id: "ev-marv",
          kind: "period",
          status: "err",
          title: `MM \u7269\u6599\u8D26\u671F (MARV) \xB7 \u5F53\u524D ${mmPeriod}`,
          detail: periodFinding,
          tableName: "MARV",
          whereHint: companyCode ? `bukrs = '${companyCode}'` : void 0,
          columns: [
            { name: "BUKRS", label: "\u516C\u53F8\u4EE3\u7801", isKey: true },
            { name: "LFGJA", label: "\u5F53\u524D\u5E74\u5EA6" },
            { name: "LFMON", label: "\u5F53\u524D\u671F\u95F4" },
            { name: "VMGJA", label: "\u4E0A\u671F\u5E74\u5EA6" },
            { name: "VMMON", label: "\u4E0A\u671F\u671F\u95F4" }
          ],
          rows: marvRes.rows
        });
      }
      if (t001bRes.rows.length > 0) {
        evidences.push({
          id: "ev-t001b",
          kind: "period",
          status: "info",
          title: `FI \u8D22\u52A1\u8D26\u671F (T001B) \xB7 ${t001bRes.rows.length} \u6761\u79D1\u76EE\u7EC4\u914D\u7F6E`,
          detail: "\u6838\u5BF9 FI \u8FC7\u8D26\u671F\u95F4\u8303\u56F4\uFF08+ \u8868\u793A\u5168\u90E8\u79D1\u76EE\u7C7B\u578B\uFF09",
          tableName: "T001B",
          whereHint: companyCode ? `bukrs = '${companyCode}'` : void 0,
          columns: [
            { name: "BUKRS", label: "\u516C\u53F8\u4EE3\u7801", isKey: true },
            { name: "MKOAR", label: "\u79D1\u76EE\u7C7B\u578B", isKey: true },
            { name: "FRYE1", label: "\u8D77\u59CB\u5E74" },
            { name: "FRPE1", label: "\u8D77\u59CB\u671F" },
            { name: "TOYE1", label: "\u622A\u6B62\u5E74" },
            { name: "TOPE1", label: "\u622A\u6B62\u671F" }
          ],
          rows: t001bRes.rows.slice(0, 8)
        });
      }
    } catch {
    }
  }
  const refTableList = Array.from(referencedTables).filter((t) => SAFE_TABLE_NAME_RE.test(t) && t !== "T100").slice(0, 2);
  let missingConfigTable;
  for (const tbl of refTableList) {
    try {
      const schema = await getSapTableSchema(ctx, { serverName, tableName: tbl }).catch(() => null);
      const fieldSet = new Set((schema?.fields ?? []).map((f) => f.fieldName.toUpperCase()));
      const conds = [];
      if (plant && fieldSet.has("WERKS")) conds.push(`werks = '${plant.replace(/'/g, "''")}'`);
      if (companyCode && fieldSet.has("BUKRS")) conds.push(`bukrs = '${companyCode.replace(/'/g, "''")}'`);
      if (docNumber) {
        if (fieldSet.has("EBELN")) conds.push(`ebeln = '${padSapAlphaValue(docNumber, { fieldName: "EBELN" })}'`);
        else if (fieldSet.has("MATNR")) conds.push(`matnr = '${padSapAlphaValue(docNumber, { fieldName: "MATNR" })}'`);
        else if (fieldSet.has("LIFNR")) conds.push(`lifnr = '${padSapAlphaValue(docNumber, { fieldName: "LIFNR" })}'`);
      }
      const wherePart = conds.length > 0 ? conds.join(" AND ") : "";
      const sql = `SELECT * FROM ${tbl}${wherePart ? ` WHERE ${wherePart}` : ""}`;
      const res = await runSqlRows(ctx, serverName, sql, 8);
      if (res.rows.length === 0 && !missingConfigTable) missingConfigTable = tbl;
      evidences.push({
        id: `ev-tab-${tbl}`,
        kind: "table",
        status: res.rows.length === 0 ? "err" : "info",
        title: `\u5173\u8054\u8868 ${tbl}${schema?.description ? ` (${schema.description})` : ""} \xB7 ${res.rows.length} \u6761`,
        detail: res.rows.length === 0 ? `\u6309\u6761\u4EF6 ${wherePart || "(\u5168\u8868)"} \u672A\u67E5\u5230\u5339\u914D\u8BB0\u5F55\uFF0C\u7591\u4F3C\u7F3A\u5931\u914D\u7F6E\u6216\u4E3B\u6570\u636E` : `\u6E90\u7801\u629B\u9519\u524D\u8BFB\u53D6\u4E86\u8BE5\u8868\uFF0C\u5DF2\u5217\u51FA\u524D ${res.rows.length} \u6761\u5B9E\u5E93\u8BB0\u5F55`,
        tableName: tbl,
        whereHint: wherePart || void 0,
        columns: res.columns.slice(0, 8),
        rows: res.rows.slice(0, 8)
      });
    } catch {
    }
  }
  stepsLog.push({
    step: "\u5B9E\u5E93\u6838\u67E5",
    status: evidences.some((e) => e.kind === "table" || e.kind === "period") ? "ok" : "empty",
    summary: `\u5DF2\u6838\u9A8C ${evidences.filter((e) => e.kind === "table" || e.kind === "period").length} \u9879\u6570\u636E\u8BC1\u636E`,
    durationMs: Date.now() - t3Start
  });
  const t4Start = Date.now();
  try {
    const [dumpsRes, jobsRes] = await Promise.all([
      listSapDumps(ctx, { serverName, limit: 8 }).catch(() => []),
      listSapJobs(ctx, { serverName, status: "A", maxResults: 6 }).catch(() => [])
    ]);
    const hitPrograms = new Set(codeHits.map((c) => c.objectName.toUpperCase()));
    const relatedDumps = dumpsRes.filter((d) => {
      const prog = String(d.program ?? "").toUpperCase();
      return prog && hitPrograms.has(prog) || resolvedArbgb && prog.includes(resolvedArbgb);
    });
    if (relatedDumps.length > 0) {
      evidences.push({
        id: "ev-st22",
        kind: "dump",
        status: "err",
        title: `\u5173\u8054 ST22 Dump (${relatedDumps.length} \u6761)`,
        detail: `${relatedDumps[0].exceptionType || "Runtime Error"} \xB7 \u7A0B\u5E8F ${relatedDumps[0].program || "-"}`,
        columns: [
          { name: "DATE", label: "\u65E5\u671F" },
          { name: "TIME", label: "\u65F6\u95F4" },
          { name: "ERROR", label: "\u8FD0\u884C\u65F6\u9519\u8BEF" },
          { name: "PROGRAM", label: "\u7A0B\u5E8F" },
          { name: "USER", label: "\u7528\u6237" }
        ],
        rows: relatedDumps.slice(0, 5).map((d) => ({
          DATE: d.date ?? "",
          TIME: d.time ?? "",
          ERROR: d.exceptionType ?? "",
          PROGRAM: d.program ?? "",
          USER: d.user ?? ""
        }))
      });
    }
    if (jobsRes.length > 0) {
      const relatedJobs = jobsRes.filter((j) => {
        const hay = `${j.name} ${j.steps.map((s) => s.program ?? "").join(" ")}`.toUpperCase();
        return resolvedArbgb && hay.includes(resolvedArbgb) || isPeriodError && /MMPV|PERIOD|CLOSE|FI|MM/i.test(hay);
      });
      if (relatedJobs.length > 0) {
        evidences.push({
          id: "ev-sm37",
          kind: "job",
          status: "warn",
          title: `\u5F02\u5E38\u53D6\u6D88\u7684\u540E\u53F0\u4F5C\u4E1A SM37 (${relatedJobs.length} \u6761)`,
          detail: `\u4F5C\u4E1A ${relatedJobs[0].name} \u72B6\u6001\u4E3A\u5DF2\u53D6\u6D88 (A)`,
          columns: [
            { name: "JOBNAME", label: "\u4F5C\u4E1A\u540D" },
            { name: "STATUS", label: "\u72B6\u6001" },
            { name: "USER", label: "\u6267\u884C\u7528\u6237" },
            { name: "START", label: "\u5F00\u59CB\u65F6\u95F4" }
          ],
          rows: relatedJobs.slice(0, 5).map((j) => ({
            JOBNAME: j.name,
            STATUS: j.statusText || j.status,
            USER: j.user ?? "",
            START: j.started ?? ""
          }))
        });
      }
    }
    stepsLog.push({
      step: "Dump / \u4F5C\u4E1A",
      status: evidences.some((e) => e.kind === "dump" || e.kind === "job") ? "warn" : "ok",
      summary: evidences.some((e) => e.kind === "dump" || e.kind === "job") ? "\u53D1\u73B0\u5173\u8054\u5F02\u5E38\u4F5C\u4E1A\u6216 Dump" : "\u65E0\u5173\u8054 ST22 \u5D29\u6E83",
      durationMs: Date.now() - t4Start
    });
  } catch {
    stepsLog.push({
      step: "Dump / \u4F5C\u4E1A",
      status: "empty",
      summary: "\u8FD0\u884C\u65E5\u5FD7\u68C0\u67E5\u8DF3\u8FC7",
      durationMs: Date.now() - t4Start
    });
  }
  const primaryCode = codeHits[0];
  const primaryT100 = t100Matches[0];
  let verdict;
  if (periodFinding) {
    verdict = {
      severity: "err",
      confidence: "high",
      headline: `\u8FC7\u8D26\u671F\u95F4\u62E6\u622A\uFF1A${periodFinding}`,
      rootCause: primaryT100 ? `\u547D\u4E2D\u6D88\u606F ${primaryT100.arbgb} ${primaryT100.msgnr}\uFF08${primaryT100.text}\uFF09\u3002\u7ECF\u6838\u67E5 MARV/T001B\uFF0C\u5F53\u524D\u8FC7\u8D26\u65E5\u671F\u843D\u5728\u5DF2\u5173\u95ED\u6216\u672A\u63A8\u8FDB\u7684\u671F\u95F4\u5185\u3002` : `\u7ECF\u5B9E\u5E93\u6838\u67E5 MARV/T001B\uFF0C\u5F53\u524D\u516C\u53F8\u4EE3\u7801\u8D26\u671F\u672A\u8986\u76D6\u8FC7\u8D26\u65E5\u671F\u3002`,
      suggestedFix: "\u8BF7\u5728 MM \u7AEF\u6267\u884C MMPV \u63A8\u8FDB\u7269\u6599\u8D26\u671F\uFF0C\u6216\u5728 FI \u7AEF\u6267\u884C OB52 \u786E\u8BA4\u5BF9\u5E94\u79D1\u76EE\u7C7B\u578B\u671F\u95F4\u8303\u56F4\u3002",
      actionTable: "MARV",
      actionWhere: companyCode ? `bukrs = '${companyCode}'` : void 0
    };
  } else if (primaryCode && missingConfigTable) {
    verdict = {
      severity: "err",
      confidence: "high",
      headline: `\u4EE3\u7801\u6821\u9A8C\u62E6\u622A\uFF1A${primaryCode.objectName} \u7B2C ${primaryCode.highlightLine} \u884C\u8BFB\u53D6 ${missingConfigTable} \u672A\u547D\u4E2D`,
      rootCause: `\u629B\u9519\u4F4D\u4E8E ${primaryCode.objectName}\uFF08\u7B2C ${primaryCode.highlightLine} \u884C\uFF0C\u6761\u4EF6 ${primaryCode.conditionSummary || "\u6821\u9A8C\u5931\u8D25"}\uFF09\u3002\u5B9E\u5E93\u6838\u67E5\u8868 ${missingConfigTable} \u65E0\u5339\u914D\u8BB0\u5F55\u3002`,
      suggestedFix: `\u68C0\u67E5\u5E76\u5728 SM30 / \u4E3B\u6570\u636E\u89C6\u56FE\u8865\u5F55 ${missingConfigTable} \u5BF9\u5E94\u8BB0\u5F55\uFF0C\u7136\u540E\u91CD\u65B0\u63D0\u4EA4\u5355\u636E\u3002`,
      actionTable: missingConfigTable,
      ...docNumber ? { actionDocType: "PO", actionDocNumber: docNumber } : {}
    };
  } else if (primaryCode) {
    verdict = {
      severity: "warn",
      confidence: "high",
      headline: `\u5DF2\u5B9A\u4F4D\u629B\u9519\u6E90\u7801\uFF1A${primaryCode.objectName} \u7B2C ${primaryCode.highlightLine} \u884C`,
      rootCause: `\u6D88\u606F ${resolvedArbgb ?? ""} ${resolvedMsgnr ?? ""} \u7531 ${primaryCode.objectName} \u89E6\u53D1${primaryCode.conditionSummary ? `\uFF08\u524D\u7F6E\u5224\u65AD\uFF1A${primaryCode.conditionSummary}\uFF09` : ""}\u3002`,
      suggestedFix: primaryCode.referencedTables && primaryCode.referencedTables.length > 0 ? `\u6838\u5BF9\u524D\u7F6E\u67E5\u8BE2\u8868 ${primaryCode.referencedTables.join(" / ")} \u7684\u6761\u4EF6\u503C\uFF0C\u6216\u70B9\u51FB\u4E0B\u65B9\u590D\u5236 AI \u6DF1\u5EA6\u5206\u6790\u6307\u4EE4\u8FDB\u4E00\u6B65\u6392\u67E5\u3002` : "\u67E5\u770B\u5DE6\u4FA7\u9AD8\u4EAE\u6E90\u7801\u4E0A\u4E0B\u6587\u6838\u5BF9\u4E1A\u52A1\u6821\u9A8C\u6761\u4EF6\uFF0C\u6216\u590D\u5236 AI \u6DF1\u5EA6\u5206\u6790\u6307\u4EE4\u5B9A\u4F4D\u6839\u56E0\u3002",
      ...primaryCode.referencedTables?.[0] ? { actionTable: primaryCode.referencedTables[0] } : {},
      ...docNumber ? { actionDocType: "PO", actionDocNumber: docNumber } : {}
    };
  } else if (primaryT100) {
    verdict = {
      severity: "warn",
      confidence: "medium",
      headline: `\u547D\u4E2D\u6D88\u606F ${primaryT100.arbgb} ${primaryT100.msgnr}\uFF1A${primaryT100.text}`,
      rootCause: `\u5DF2\u5728 T100 \u67E5\u5230\u5B8C\u6574\u6D88\u606F\u6587\u672C\uFF0C\u672A\u547D\u4E2D Z*/Y* \u81EA\u5B9A\u4E49\u629B\u9519\u7A0B\u5E8F\uFF08\u53EF\u80FD\u4E3A SAP \u6807\u51C6\u6821\u9A8C\u89E6\u53D1\uFF09\u3002`,
      suggestedFix: "\u7ED3\u5408\u5355\u53F7\u8FDB\u5165\u300C\u5355\u636E\u5168\u666F\u300D\u6838\u5BF9\u72B6\u6001\u51BB\u7ED3/\u4E3B\u6570\u636E\u7F3A\u53E3\uFF0C\u6216\u590D\u5236 AI \u6DF1\u5EA6\u6392\u67E5\u6307\u4EE4\u5206\u6790\u6807\u51C6\u62A5\u9519\u539F\u56E0\u3002",
      actionTable: "T100",
      actionWhere: `arbgb = '${primaryT100.arbgb}' AND msgnr = '${primaryT100.msgnr}'`,
      ...docNumber ? { actionDocType: "PO", actionDocNumber: docNumber } : {}
    };
  } else {
    verdict = {
      severity: "warn",
      confidence: "low",
      headline: `\u6682\u672A\u81EA\u52A8\u5B9A\u4F4D\u300C${messageInput}\u300D\u7684\u76F4\u63A5\u629B\u9519\u70B9`,
      rootCause: "\u672A\u5728 T100 \u5339\u914D\u5230\u7CBE\u786E\u6D88\u606F\u5B9A\u4E49\uFF0C\u5EFA\u8BAE\u8865\u5145\u5B8C\u6574\u6D88\u606F\u7C7B+\u6D88\u606F\u53F7\uFF08\u5982 ZMM 012 \u6216 M7 053\uFF09\u4EE5\u53CA\u5355\u53F7/\u516C\u53F8\u4EE3\u7801\u91CD\u8BD5\u3002",
      suggestedFix: "\u53EF\u5C1D\u8BD5\u5728\u300C\u6570\u636E\u67E5\u8BE2 -> \u53CD\u5411\u641C\u8868\u300D\u63A2\u6D4B\u5355\u53F7\u843D\u8868\uFF0C\u6216\u590D\u5236 AI \u6DF1\u5EA6\u5206\u6790\u6307\u4EE4\u7ED3\u5408\u5B8C\u6574\u62A5\u9519\u6392\u67E5\u3002"
    };
  }
  return {
    serverName,
    input: {
      messageInput,
      ...docNumber ? { docNumber } : {},
      ...companyCode ? { companyCode } : {},
      ...plant ? { plant } : {}
    },
    parsedMessage: {
      ...resolvedArbgb ? { arbgb: resolvedArbgb } : {},
      ...resolvedMsgnr ? { msgnr: resolvedMsgnr } : {},
      ...parsed.keyword ? { keyword: parsed.keyword } : {}
    },
    verdict,
    t100Matches,
    codeHits,
    evidences,
    stepsLog,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function getSapDiagContextOptions(ctx, query) {
  const serverName = query.serverName.trim();
  const [t001Res, t001wRes, dumpsRes, jobsRes, zMsgZhRes] = await Promise.all([
    runSqlRows(ctx, serverName, "SELECT bukrs, butxt FROM t001", 80).catch(() => ({ columns: [], rows: [] })),
    runSqlRows(ctx, serverName, "SELECT werks, name1 FROM t001w", 120).catch(() => ({ columns: [], rows: [] })),
    listSapDumps(ctx, { serverName, limit: 8 }).catch(() => []),
    listSapJobs(ctx, { serverName, status: "A", maxResults: 8 }).catch(() => []),
    runSqlRows(
      ctx,
      serverName,
      "SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = '1' AND arbgb LIKE 'Z%'",
      40
    ).catch(() => ({ columns: [], rows: [] }))
  ]);
  let zMsgRows = zMsgZhRes.rows;
  if (zMsgRows.length === 0) {
    const zMsgEn = await runSqlRows(
      ctx,
      serverName,
      "SELECT arbgb, msgnr, text FROM t100 WHERE sprsl = 'E' AND arbgb LIKE 'Z%'",
      40
    ).catch(() => ({ columns: [], rows: [] }));
    zMsgRows = zMsgEn.rows;
  }
  const companies = t001Res.rows.map((r) => ({
    code: String(r.BUKRS ?? "").trim(),
    name: String(r.BUTXT ?? "").trim()
  })).filter((c) => c.code);
  const plants = t001wRes.rows.map((r) => ({
    code: String(r.WERKS ?? "").trim(),
    name: String(r.NAME1 ?? "").trim()
  })).filter((p) => p.code);
  const recentDumps = dumpsRes.slice(0, 8).map((d) => ({
    id: d.dumpId,
    error: d.exceptionType || d.summary || "Runtime Error",
    ...d.program ? { program: d.program } : {},
    ...d.user ? { user: d.user } : {},
    ...d.date ? { date: d.date } : {},
    ...d.time ? { time: d.time } : {}
  }));
  const recentFailedJobs = jobsRes.slice(0, 8).map((j) => ({
    name: j.name,
    count: j.count,
    ...j.steps?.[0]?.program ? { program: j.steps[0].program } : {},
    ...j.user ? { user: j.user } : {},
    ...j.started ? { started: j.started } : {}
  }));
  const seenMsg = /* @__PURE__ */ new Set();
  const customMessages = [];
  for (const r of zMsgRows) {
    const arbgb = String(r.ARBGB ?? "").trim().toUpperCase();
    const msgnr = String(r.MSGNR ?? "").trim();
    const text = String(r.TEXT ?? "").trim();
    if (!arbgb || !msgnr) continue;
    const key = `${arbgb}:${msgnr}`;
    if (seenMsg.has(key)) continue;
    seenMsg.add(key);
    customMessages.push({ arbgb, msgnr, text });
  }
  return {
    serverName,
    companies,
    plants,
    recentDumps,
    recentFailedJobs,
    customMessages,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function cleanSapTextValue(raw) {
  return String(raw ?? "").replace(/^[\s\u3000]+|[\s\u3000]+$/g, "").trim();
}
function isSapDictionaryRefMarker(raw) {
  const trimmed = raw.trim();
  return /^D\s*\.?$/.test(trimmed) || /^D\s{4,}/.test(raw);
}
function parseProgramTextPoolPayload(rawText) {
  const selections = {};
  const symbols = {};
  const headings = {};
  const dictRefKeys = [];
  let language;
  const parsed = parseJsonFlexible(rawText);
  if (!parsed || typeof parsed !== "object") {
    return { selections, symbols, headings, dictRefKeys };
  }
  const rec = parsed;
  if (typeof rec.language === "string" && rec.language.trim()) {
    language = rec.language.trim();
  }
  if (Array.isArray(rec.entries)) {
    for (const item of rec.entries) {
      if (!item || typeof item !== "object") continue;
      const e = item;
      const id = String(e.id ?? "").trim().toUpperCase();
      const key = String(e.key ?? "").trim().toUpperCase();
      const rawVal = String(e.text ?? "");
      const val = cleanSapTextValue(rawVal);
      if (!key) continue;
      if (id === "S") {
        if (!val || isSapDictionaryRefMarker(rawVal)) {
          dictRefKeys.push(key);
        } else {
          selections[key] = val;
        }
      } else if (id === "I") {
        if (val) symbols[key] = val;
      } else if (id === "H" || id === "R" || id === "T") {
        if (val) headings[key] = val;
      }
    }
  }
  const mergeMap = (src, dest, checkDictRef = false) => {
    if (!src || typeof src !== "object" || Array.isArray(src)) return;
    for (const [k, v] of Object.entries(src)) {
      const up = k.trim().toUpperCase();
      const rawVal = String(v ?? "");
      const val = cleanSapTextValue(rawVal);
      if (!up) continue;
      if (checkDictRef && (!val || isSapDictionaryRefMarker(rawVal))) {
        dictRefKeys.push(up);
      } else if (val && !dest[up]) {
        dest[up] = val;
      }
    }
  };
  mergeMap(rec.selections, selections, true);
  mergeMap(rec.symbols, symbols, false);
  mergeMap(rec.headings, headings, false);
  return { language, selections, symbols, headings, dictRefKeys };
}
async function getSapProgramTexts(ctx, query) {
  const serverName = query.serverName.trim();
  const reqProg = query.programName.trim().toUpperCase();
  const explicitMaster = query.masterProgram?.trim().toUpperCase();
  const tryFetchTextPool = async (prog) => {
    const clean = prog.trim().toUpperCase();
    if (!clean) return null;
    if (hasMcpTool(ctx, `mcp__${serverName}__SAP`)) {
      const r = await invokeReadToolResult(ctx, serverName, "SAP", {
        action: "i18n",
        params: { op: "texts_get", program_name: clean }
      }).catch(() => null);
      if (r?.output && !detectToolOutputError(void 0, r.output)) {
        const parsed = parseProgramTextPoolPayload(r.output);
        if (Object.keys(parsed.selections).length > 0 || Object.keys(parsed.symbols).length > 0 || Object.keys(parsed.headings).length > 0) {
          return { prog: clean, ...parsed };
        }
      }
    }
    if (hasMcpTool(ctx, `mcp__${serverName}__GetTextElements`)) {
      const r = await invokeReadToolResult(ctx, serverName, "GetTextElements", {
        program_name: clean
      }).catch(() => null);
      if (r?.output && !detectToolOutputError(void 0, r.output)) {
        const parsed = parseProgramTextPoolPayload(r.output);
        if (Object.keys(parsed.selections).length > 0 || Object.keys(parsed.symbols).length > 0 || Object.keys(parsed.headings).length > 0) {
          return { prog: clean, ...parsed };
        }
      }
    }
    return null;
  };
  const candidates = [];
  const pushCand = (name2) => {
    const c = name2?.trim().toUpperCase();
    if (c && !candidates.includes(c)) candidates.push(c);
  };
  pushCand(explicitMaster);
  pushCand(reqProg);
  const stripped = reqProg.replace(/(?:_SEL|_S0\d|_SCR|_TOP|_F0\d|_FRM|_O0\d|_I0\d)$/i, "");
  if (stripped && stripped !== reqProg) pushCand(stripped);
  let hit = null;
  for (const cand of candidates) {
    hit = await tryFetchTextPool(cand);
    if (hit) break;
  }
  if (!hit && reqProg) {
    try {
      const safeInc = reqProg.replace(/'/g, "''");
      const incRows = await runSqlRows(
        ctx,
        serverName,
        `SELECT master FROM d010inc WHERE include = '${safeInc}'`,
        5
      );
      for (const r of incRows.rows) {
        const master = String(r.MASTER ?? "").trim().toUpperCase();
        if (master && !candidates.includes(master)) {
          hit = await tryFetchTextPool(master);
          if (hit) break;
        }
      }
    } catch {
    }
  }
  const ddicLabels = {};
  const rawRefs = (query.fieldRefs ?? []).map((r) => r.trim().toUpperCase()).filter((r) => /^[A-Z0-9_\/]+-[A-Z0-9_\/]+$/.test(r)).slice(0, 30);
  if (rawRefs.length > 0) {
    const byTable = /* @__PURE__ */ new Map();
    for (const ref of rawRefs) {
      const [tbl, fld] = ref.split("-");
      if (!SAFE_TABLE_NAME_RE.test(tbl) || !SAFE_TABLE_NAME_RE.test(fld)) continue;
      if (!byTable.has(tbl)) byTable.set(tbl, /* @__PURE__ */ new Set());
      byTable.get(tbl).add(fld);
    }
    const tableQueries = [...byTable.entries()].slice(0, 8);
    await Promise.all(
      tableQueries.map(async ([tbl, fldSet]) => {
        const fldIn = [...fldSet].map((f) => `'${f.replace(/'/g, "''")}'`).join(", ");
        const sql = `SELECT a~fieldname, b~scrtext_m, b~scrtext_l, b~ddtext FROM dd03l AS a INNER JOIN dd04t AS b ON a~rollname = b~rollname WHERE a~tabname = '${tbl}' AND a~as4local = 'A' AND a~fieldname IN (${fldIn}) AND b~ddlanguage IN ('1', 'E') AND b~as4local = 'A'`;
        const res = await runSqlRows(ctx, serverName, sql, 40).catch(() => ({ columns: [], rows: [] }));
        for (const r of res.rows) {
          const fn = String(r.FIELDNAME ?? "").trim().toUpperCase();
          const txt = cleanSapTextValue(r.SCRTEXT_M || r.SCRTEXT_L || r.DDTEXT || "");
          const key = `${tbl}-${fn}`;
          if (fn && txt && (!ddicLabels[key] || /[\u4e00-\u9fff]/.test(txt))) {
            ddicLabels[key] = txt;
          }
        }
      })
    );
  }
  return {
    serverName,
    programName: reqProg,
    ...hit && hit.prog !== reqProg ? { resolvedFrom: hit.prog } : {},
    ...hit?.language ? { language: hit.language } : {},
    selections: hit?.selections ?? {},
    symbols: hit?.symbols ?? {},
    headings: hit?.headings ?? {},
    ...Object.keys(ddicLabels).length > 0 ? { ddicLabels } : {},
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function getSapSandboxOptions(ctx, query) {
  const serverName = query.serverName.trim();
  const empty = { columns: [], rows: [] };
  const [t001, t001w, t024e, t024, t001l, lfa1, mara, ekko] = await Promise.all([
    runSqlRows(ctx, serverName, "SELECT bukrs, butxt FROM t001", 60).catch(() => empty),
    runSqlRows(ctx, serverName, "SELECT werks, name1 FROM t001w", 80).catch(() => empty),
    runSqlRows(ctx, serverName, "SELECT ekorg, ekotx FROM t024e", 60).catch(() => empty),
    runSqlRows(ctx, serverName, "SELECT ekgrp, eknam FROM t024", 80).catch(() => empty),
    runSqlRows(ctx, serverName, "SELECT werks, lgort, lgobe FROM t001l", 120).catch(() => empty),
    runSqlRows(ctx, serverName, "SELECT lifnr, name1 FROM lfa1 WHERE loevm = ''", 40).catch(() => empty),
    runSqlRows(
      ctx,
      serverName,
      "SELECT a~matnr, a~meins, a~matkl, a~mtart, b~maktx FROM mara AS a LEFT OUTER JOIN makt AS b ON a~matnr = b~matnr AND b~spras = '1' WHERE a~lvorm = ''",
      40
    ).catch(() => empty),
    runSqlRows(
      ctx,
      serverName,
      "SELECT ebeln, bukrs, lifnr, bsart FROM ekko WHERE loekz = '' ORDER BY aedat DESCENDING",
      15
    ).catch(() => empty)
  ]);
  const stripLeadingZeros = (v) => {
    const s = String(v ?? "").trim();
    return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
  };
  return {
    serverName,
    companies: t001.rows.map((r) => ({ code: String(r.BUKRS ?? "").trim(), name: String(r.BUTXT ?? "").trim() })).filter((x) => x.code),
    plants: t001w.rows.map((r) => ({ code: String(r.WERKS ?? "").trim(), name: String(r.NAME1 ?? "").trim() })).filter((x) => x.code),
    purchOrgs: t024e.rows.map((r) => ({ code: String(r.EKORG ?? "").trim(), name: String(r.EKOTX ?? "").trim() })).filter((x) => x.code),
    purchGroups: t024.rows.map((r) => ({ code: String(r.EKGRP ?? "").trim(), name: String(r.EKNAM ?? "").trim() })).filter((x) => x.code),
    storageLocs: t001l.rows.map((r) => ({
      plant: String(r.WERKS ?? "").trim(),
      code: String(r.LGORT ?? "").trim(),
      name: String(r.LGOBE ?? "").trim()
    })).filter((x) => x.plant && x.code),
    vendors: lfa1.rows.map((r) => ({ code: stripLeadingZeros(r.LIFNR), name: String(r.NAME1 ?? "").trim() })).filter((x) => x.code),
    materials: mara.rows.map((r) => ({
      code: stripLeadingZeros(r.MATNR),
      name: String(r.MAKTX ?? "").trim(),
      unit: String(r.MEINS ?? "").trim(),
      matGroup: String(r.MATKL ?? "").trim(),
      matType: String(r.MTART ?? "").trim()
    })).filter((x) => x.code),
    recentPos: ekko.rows.map((r) => ({
      docNumber: String(r.EBELN ?? "").trim(),
      compCode: String(r.BUKRS ?? "").trim(),
      vendor: stripLeadingZeros(r.LIFNR),
      docType: String(r.BSART ?? "").trim()
    })).filter((x) => x.docNumber),
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function cloneSapDocForSandbox(ctx, query) {
  const serverName = query.serverName.trim();
  const kind = query.kind;
  const rawDoc = query.docNumber.trim().toUpperCase();
  if (!rawDoc) throw new Error("\u8BF7\u8F93\u5165\u8981\u53C2\u7167\u7684\u6E90\u5355\u53F7\u6216\u7269\u6599\u53F7");
  const stripZeros = (v) => {
    const s = String(v ?? "").trim();
    return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
  };
  if (kind === "PO") {
    const padded = padSapAlphaValue(rawDoc, { fieldName: "EBELN" }).replace(/'/g, "''");
    const [headRes, itemRes] = await Promise.all([
      runSqlRows(
        ctx,
        serverName,
        `SELECT ebeln, bukrs, bsart, lifnr, ekorg, ekgrp, waers FROM ekko WHERE ebeln = '${padded}'`,
        1
      ),
      runSqlRows(
        ctx,
        serverName,
        `SELECT ebelp, matnr, werks, lgort, menge, meins, netpr FROM ekpo WHERE ebeln = '${padded}' AND loekz = ''`,
        20
      )
    ]);
    const h = headRes.rows[0];
    if (!h) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u627E\u5230\u91C7\u8D2D\u8BA2\u5355 ${rawDoc}`);
    return {
      serverName,
      kind,
      docNumber: rawDoc,
      header: {
        compCode: String(h.BUKRS ?? "").trim(),
        docType: String(h.BSART ?? "").trim() || "NB",
        vendor: stripZeros(h.LIFNR),
        purchOrg: String(h.EKORG ?? "").trim(),
        purGroup: String(h.EKGRP ?? "").trim(),
        currency: String(h.WAERS ?? "").trim() || "CNY",
        refPo: String(h.EBELN ?? rawDoc).trim()
      },
      items: itemRes.rows.map((r) => ({
        itemNo: String(r.EBELP ?? "").trim(),
        material: stripZeros(r.MATNR),
        plant: String(r.WERKS ?? "").trim(),
        stgeLoc: String(r.LGORT ?? "").trim(),
        quantity: String(r.MENGE ?? "1").trim(),
        unit: String(r.MEINS ?? "").trim(),
        netPrice: String(r.NETPR ?? "").trim()
      })),
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  if (kind === "PR") {
    const padded = padSapAlphaValue(rawDoc, { fieldName: "BANFN" }).replace(/'/g, "''");
    const res = await runSqlRows(
      ctx,
      serverName,
      `SELECT banfn, bnfpo, bsart, matnr, werks, ekgrp, menge, meins, lfdat, preis FROM eban WHERE banfn = '${padded}' AND loekz = ''`,
      20
    );
    if (res.rows.length === 0) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u627E\u5230\u91C7\u8D2D\u7533\u8BF7 ${rawDoc}`);
    const first = res.rows[0];
    return {
      serverName,
      kind,
      docNumber: rawDoc,
      header: {
        docType: String(first.BSART ?? "").trim() || "NB"
      },
      items: res.rows.map((r) => ({
        itemNo: String(r.BNFPO ?? "").trim(),
        material: stripZeros(r.MATNR),
        plant: String(r.WERKS ?? "").trim(),
        purGroup: String(r.EKGRP ?? "").trim(),
        quantity: String(r.MENGE ?? "1").trim(),
        unit: String(r.MEINS ?? "").trim(),
        delivDate: String(r.LFDAT ?? "").trim(),
        price: String(r.PREIS ?? "").trim()
      })),
      fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  const paddedMat = padSapAlphaValue(rawDoc, { fieldName: "MATNR" }).replace(/'/g, "''");
  const [maraRes, maktRes, marcRes, mardRes] = await Promise.all([
    runSqlRows(ctx, serverName, `SELECT matnr, mbrsh, mtart, meins, matkl FROM mara WHERE matnr = '${paddedMat}'`, 1),
    runSqlRows(ctx, serverName, `SELECT maktx FROM makt WHERE matnr = '${paddedMat}' AND spras IN ('1', 'E')`, 2).catch(
      () => ({ columns: [], rows: [] })
    ),
    runSqlRows(ctx, serverName, `SELECT werks, dismm, ekgrp FROM marc WHERE matnr = '${paddedMat}'`, 1).catch(() => ({
      columns: [],
      rows: []
    })),
    runSqlRows(ctx, serverName, `SELECT werks, lgort FROM mard WHERE matnr = '${paddedMat}'`, 1).catch(() => ({
      columns: [],
      rows: []
    }))
  ]);
  const m = maraRes.rows[0];
  if (!m) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u627E\u5230\u7269\u6599 ${rawDoc}`);
  const mc = marcRes.rows[0];
  const md = mardRes.rows[0];
  return {
    serverName,
    kind,
    docNumber: rawDoc,
    header: {
      material: stripZeros(m.MATNR),
      indSector: String(m.MBRSH ?? "M").trim(),
      matlType: String(m.MTART ?? "ROH").trim(),
      baseUom: String(m.MEINS ?? "EA").trim(),
      matlGroup: String(m.MATKL ?? "").trim(),
      description: String(maktRes.rows[0]?.MAKTX ?? "").trim(),
      plant: String(mc?.WERKS ?? md?.WERKS ?? "").trim(),
      stgeLoc: String(md?.LGORT ?? "").trim(),
      mrpType: String(mc?.DISMM ?? "PD").trim(),
      purGroup: String(mc?.EKGRP ?? "").trim()
    },
    items: [],
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function fetchDdicStructFields(ctx, serverName, stName) {
  const clean = stName.trim().toUpperCase();
  if (!clean || !SAFE_TABLE_NAME_RE.test(clean)) return [];
  const sql = `SELECT a~fieldname, a~keyflag, a~datatype, a~leng, a~position, b~ddtext FROM dd03l AS a LEFT OUTER JOIN dd04t AS b ON a~rollname = b~rollname AND b~ddlanguage IN ('1', 'E') AND b~as4local = 'A' WHERE a~tabname = '${clean}' AND a~as4local = 'A' ORDER BY a~position ASCENDING`;
  const res = await runSqlRows(ctx, serverName, sql, 180);
  const byField = /* @__PURE__ */ new Map();
  for (const r of res.rows) {
    const fn = String(r.FIELDNAME ?? "").trim().toUpperCase();
    if (!fn || fn.startsWith(".") || fn === "MANDT" || fn === "CLIENT") continue;
    const desc = String(r.DDTEXT ?? "").trim();
    const prev = byField.get(fn);
    if (!prev || /[\u4e00-\u9fff]/.test(desc) && !/[\u4e00-\u9fff]/.test(prev.description || "")) {
      byField.set(fn, {
        fieldName: fn,
        dataType: String(r.DATATYPE ?? "").trim() || void 0,
        length: Number(r.LENG) || void 0,
        description: desc || prev?.description || void 0,
        isKey: String(r.KEYFLAG ?? "").trim().toUpperCase() === "X"
      });
    }
  }
  return [...byField.values()];
}
async function fetchRecentDocsForHydrate(ctx, serverName, spec) {
  try {
    const stripZ = (v) => {
      const s = String(v ?? "").trim();
      return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
    };
    if (spec.kind === "PO" || spec.kind === "MATDOC") {
      const res = await runSqlRows(ctx, serverName, "SELECT ebeln, bsart, bukrs, lifnr FROM ekko ORDER BY ebeln DESCENDING", 8);
      return res.rows.map((r) => ({
        docNumber: String(r.EBELN ?? "").trim(),
        subtitle: `${String(r.BSART ?? "").trim()} \xB7 ${String(r.BUKRS ?? "").trim()} \xB7 ${stripZ(r.LIFNR)}`.replace(/^ · | · $/g, "")
      })).filter((x) => x.docNumber);
    }
    if (spec.kind === "PR") {
      const res = await runSqlRows(ctx, serverName, "SELECT banfn, bsart, werks FROM eban ORDER BY banfn DESCENDING", 8);
      const seen = /* @__PURE__ */ new Set();
      const out = [];
      for (const r of res.rows) {
        const doc = String(r.BANFN ?? "").trim();
        if (!doc || seen.has(doc)) continue;
        seen.add(doc);
        out.push({ docNumber: doc, subtitle: `${String(r.BSART ?? "").trim()} \xB7 ${String(r.WERKS ?? "").trim()}` });
      }
      return out;
    }
    if (spec.kind === "MAT") {
      const res = await runSqlRows(ctx, serverName, "SELECT matnr, mtart, matkl FROM mara", 8);
      return res.rows.map((r) => ({
        docNumber: stripZ(r.MATNR),
        subtitle: `${String(r.MTART ?? "").trim()} \xB7 ${String(r.MATKL ?? "").trim()}`
      })).filter((x) => x.docNumber);
    }
    if (spec.kind === "SO") {
      const res = await runSqlRows(ctx, serverName, "SELECT vbeln, auart, vkorg, kunnr FROM vbak ORDER BY vbeln DESCENDING", 8);
      return res.rows.map((r) => ({
        docNumber: String(r.VBELN ?? "").trim(),
        subtitle: `${String(r.AUART ?? "").trim()} \xB7 ${String(r.VKORG ?? "").trim()} \xB7 ${stripZ(r.KUNNR)}`
      })).filter((x) => x.docNumber);
    }
    if (spec.kind === "FI") {
      const res = await runSqlRows(ctx, serverName, "SELECT belnr, bukrs, gjahr, blart FROM bkpf ORDER BY budat DESCENDING", 8);
      return res.rows.map((r) => ({
        docNumber: String(r.BELNR ?? "").trim(),
        subtitle: `${String(r.BUKRS ?? "").trim()} / ${String(r.GJAHR ?? "").trim()} \xB7 ${String(r.BLART ?? "").trim()}`
      })).filter((x) => x.docNumber);
    }
    if (spec.kind === "IV") {
      const res = await runSqlRows(ctx, serverName, "SELECT belnr, bukrs, gjahr, blart FROM rbkp ORDER BY belnr DESCENDING", 8);
      return res.rows.map((r) => ({
        docNumber: String(r.BELNR ?? "").trim(),
        subtitle: `${String(r.BUKRS ?? "").trim()} / ${String(r.GJAHR ?? "").trim()}`
      })).filter((x) => x.docNumber);
    }
  } catch {
  }
  return [];
}
async function inspectSapBapi(ctx, query) {
  const serverName = query.serverName.trim();
  const functionName = normalizeTableName(query.functionName);
  const meta = await describeSapFunction(ctx, { serverName, functionName });
  const dna = analyzeBapiSignatureMeta(functionName, meta.params);
  const structCandidates = meta.params.filter((p) => {
    if (p.paramType !== "I" && p.paramType !== "T") return false;
    const st = (p.structure || "").trim().toUpperCase();
    if (!st || !SAFE_TABLE_NAME_RE.test(st)) return false;
    if (p.name.toUpperCase().endsWith("X") || /BAPIRET/i.test(st) || p.name.toUpperCase() === "RETURN") {
      return false;
    }
    return true;
  }).slice(0, 8);
  const teStructsToPreload = [];
  if (dna.supportsExtensionIn && dna.teStructCandidates?.length) {
    for (const cand of dna.teStructCandidates.slice(0, 2)) {
      teStructsToPreload.push(cand.structure);
      if (cand.xStructure) teStructsToPreload.push(cand.xStructure);
    }
  }
  const uniqueStructs = [
    .../* @__PURE__ */ new Set([
      ...structCandidates.map((p) => p.structure.trim().toUpperCase()),
      ...teStructsToPreload
    ])
  ];
  const structFields = {};
  const [, recentDocs] = await Promise.all([
    Promise.all(
      uniqueStructs.map(async (stName) => {
        try {
          const fields = await fetchDdicStructFields(ctx, serverName, stName);
          if (fields.length > 0) structFields[stName] = fields;
        } catch {
        }
      })
    ),
    dna.hydrateSupported ? fetchRecentDocsForHydrate(ctx, serverName, dna.hydrateSupported) : Promise.resolve([])
  ]);
  return {
    serverName,
    functionName,
    ...meta.description ? { description: meta.description } : {},
    ...dna,
    ...recentDocs.length > 0 ? { recentDocs } : {},
    params: meta.params,
    structFields,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function getSapBapiTeStructure(ctx, query) {
  const serverName = query.serverName.trim();
  const structure = normalizeTableName(query.structureName);
  const candidateX = structure.endsWith("X") ? void 0 : `${structure}X`;
  const [fields, xFields] = await Promise.all([
    fetchDdicStructFields(ctx, serverName, structure),
    candidateX ? fetchDdicStructFields(ctx, serverName, candidateX).catch(() => []) : Promise.resolve([])
  ]);
  if (fields.length === 0) {
    throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} DDIC \u4E2D\u627E\u5230\u7ED3\u6784 ${structure} \u7684\u6FC0\u6D3B\u5B57\u6BB5\u5B9A\u4E49`);
  }
  return {
    serverName,
    structure,
    ...candidateX && xFields.length > 0 ? { xStructure: candidateX } : {},
    fields,
    xFields,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function hydrateSapBapiFromDoc(ctx, input) {
  const serverName = input.serverName.trim();
  const functionName = normalizeTableName(input.functionName);
  const rawDoc = String(input.docNumber ?? "").trim().toUpperCase();
  if (!rawDoc) throw new Error("\u8BF7\u8F93\u5165\u8981\u53C2\u7167\u514B\u9686\u7684\u771F\u5B9E\u5355\u53F7\u6216\u7269\u6599\u53F7");
  if (/[';]/.test(rawDoc)) throw new Error("\u5355\u53F7\u4E2D\u4E0D\u80FD\u5305\u542B\u5355\u5F15\u53F7\u6216\u5206\u53F7");
  const spec = suggestHydrateSpecForBapi(functionName);
  const sourceKind = input.sourceKind ?? spec?.kind ?? "GENERIC";
  const teCands = suggestTeStructuresForBapi(functionName).slice(0, 2);
  const teStructFields = {};
  await Promise.all(
    teCands.map(async (c) => {
      try {
        const f = await fetchDdicStructFields(ctx, serverName, c.structure);
        if (f.length > 0) teStructFields[c.structure] = f;
      } catch {
      }
    })
  );
  let headerRow;
  let itemRows = [];
  const extraRows = {};
  if (sourceKind === "PO") {
    const padded = padSapAlphaValue(rawDoc, { fieldName: "EBELN" }).replace(/'/g, "''");
    const [hRes, iRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM ekko WHERE ebeln = '${padded}'`, 1),
      runSqlRows(ctx, serverName, `SELECT * FROM ekpo WHERE ebeln = '${padded}' AND loekz = ''`, 15)
    ]);
    headerRow = hRes.rows[0];
    itemRows = iRes.rows;
    if (!headerRow) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u7684 EKKO \u8868\u4E2D\u627E\u5230\u91C7\u8D2D\u8BA2\u5355 ${rawDoc}`);
  } else if (sourceKind === "MATDOC") {
    const paddedPo = padSapAlphaValue(rawDoc, { fieldName: "EBELN" }).replace(/'/g, "''");
    const [poHead, poItems] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM ekko WHERE ebeln = '${paddedPo}'`, 1).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(ctx, serverName, `SELECT * FROM ekpo WHERE ebeln = '${paddedPo}' AND loekz = ''`, 15).catch(() => ({ columns: [], rows: [] }))
    ]);
    if (poHead.rows[0]) {
      headerRow = poHead.rows[0];
      itemRows = poItems.rows;
    } else {
      const paddedDoc = padSapAlphaValue(rawDoc, { fieldName: "MBLNR" }).replace(/'/g, "''");
      const [mkRes, msRes] = await Promise.all([
        runSqlRows(ctx, serverName, `SELECT * FROM mkpf WHERE mblnr = '${paddedDoc}' ORDER BY mjahr DESCENDING`, 1),
        runSqlRows(ctx, serverName, `SELECT * FROM mseg WHERE mblnr = '${paddedDoc}' ORDER BY mjahr DESCENDING`, 15)
      ]);
      headerRow = mkRes.rows[0];
      itemRows = msRes.rows;
      if (!headerRow) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u627E\u5230\u91C7\u8D2D\u8BA2\u5355\u6216\u7269\u6599\u51ED\u8BC1 ${rawDoc}`);
    }
  } else if (sourceKind === "PR") {
    const padded = padSapAlphaValue(rawDoc, { fieldName: "BANFN" }).replace(/'/g, "''");
    const res = await runSqlRows(ctx, serverName, `SELECT * FROM eban WHERE banfn = '${padded}' AND loekz = ''`, 15);
    if (res.rows.length === 0) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u7684 EBAN \u8868\u4E2D\u627E\u5230\u91C7\u8D2D\u7533\u8BF7 ${rawDoc}`);
    headerRow = res.rows[0];
    itemRows = res.rows;
  } else if (sourceKind === "MAT") {
    const padded = padSapAlphaValue(rawDoc, { fieldName: "MATNR" }).replace(/'/g, "''");
    const [maraRes, maktRes, marcRes, mardRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM mara WHERE matnr = '${padded}'`, 1),
      runSqlRows(ctx, serverName, `SELECT maktx FROM makt WHERE matnr = '${padded}' AND spras IN ('1', 'E')`, 2).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(ctx, serverName, `SELECT * FROM marc WHERE matnr = '${padded}'`, 1).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(ctx, serverName, `SELECT * FROM mard WHERE matnr = '${padded}'`, 1).catch(() => ({ columns: [], rows: [] }))
    ]);
    headerRow = maraRes.rows[0];
    if (!headerRow) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u7684 MARA \u8868\u4E2D\u627E\u5230\u7269\u6599 ${rawDoc}`);
    extraRows.MAKT = maktRes.rows;
    extraRows.MARC = marcRes.rows;
    extraRows.MARD = mardRes.rows;
  } else if (sourceKind === "SO") {
    const padded = padSapAlphaValue(rawDoc, { fieldName: "VBELN" }).replace(/'/g, "''");
    const [hRes, iRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM vbak WHERE vbeln = '${padded}'`, 1),
      runSqlRows(ctx, serverName, `SELECT * FROM vbap WHERE vbeln = '${padded}'`, 15)
    ]);
    headerRow = hRes.rows[0];
    itemRows = iRes.rows;
    if (!headerRow) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u7684 VBAK \u8868\u4E2D\u627E\u5230\u9500\u552E\u8BA2\u5355 ${rawDoc}`);
  } else if (sourceKind === "FI") {
    const padded = padSapAlphaValue(rawDoc, { fieldName: "BELNR" }).replace(/'/g, "''");
    const [hRes, iRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM bkpf WHERE belnr = '${padded}' ORDER BY gjahr DESCENDING`, 1),
      runSqlRows(ctx, serverName, `SELECT * FROM bseg WHERE belnr = '${padded}' ORDER BY gjahr DESCENDING`, 20)
    ]);
    headerRow = hRes.rows[0];
    itemRows = iRes.rows;
    if (!headerRow) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u7684 BKPF \u8868\u4E2D\u627E\u5230\u4F1A\u8BA1\u51ED\u8BC1 ${rawDoc}`);
  } else if (sourceKind === "IV") {
    const paddedDoc = padSapAlphaValue(rawDoc, { fieldName: "BELNR" }).replace(/'/g, "''");
    const [rbRes, rsRes] = await Promise.all([
      runSqlRows(ctx, serverName, `SELECT * FROM rbkp WHERE belnr = '${paddedDoc}' ORDER BY gjahr DESCENDING`, 1).catch(() => ({ columns: [], rows: [] })),
      runSqlRows(ctx, serverName, `SELECT * FROM rseg WHERE belnr = '${paddedDoc}' ORDER BY gjahr DESCENDING`, 15).catch(() => ({ columns: [], rows: [] }))
    ]);
    if (rbRes.rows[0]) {
      headerRow = rbRes.rows[0];
      itemRows = rsRes.rows;
    } else {
      const paddedPo = padSapAlphaValue(rawDoc, { fieldName: "EBELN" }).replace(/'/g, "''");
      const [hRes, iRes] = await Promise.all([
        runSqlRows(ctx, serverName, `SELECT * FROM ekko WHERE ebeln = '${paddedPo}'`, 1),
        runSqlRows(ctx, serverName, `SELECT * FROM ekpo WHERE ebeln = '${paddedPo}' AND loekz = ''`, 15)
      ]);
      headerRow = hRes.rows[0];
      itemRows = iRes.rows;
      if (!headerRow) throw new Error(`\u672A\u5728\u7CFB\u7EDF ${serverName} \u627E\u5230\u53D1\u7968\u6216\u91C7\u8D2D\u8BA2\u5355 ${rawDoc}`);
    }
  } else {
    throw new Error(`\u5F53\u524D BAPI (${functionName}) \u6682\u65E0\u9884\u7F6E\u5355\u636E\u704C\u88C5\u6620\u5C04\uFF0C\u53EF\u5728\u53C2\u6570\u5411\u5BFC\u4E2D\u624B\u52A8\u914D\u7F6E`);
  }
  const mapped = mapHydratedDocToBapiPayload({
    functionName,
    sourceKind,
    docNumber: rawDoc,
    headerRow,
    itemRows,
    extraRows,
    teStructFields
  });
  return {
    serverName,
    functionName,
    sourceKind,
    docNumber: rawDoc,
    ...mapped,
    fetchedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function verifySapBapi(ctx, store, input) {
  const totalStart = Date.now();
  const serverName = input.serverName.trim();
  const functionName = normalizeTableName(input.functionName);
  const mode = input.mode ?? "abap";
  const testRun = input.testRun === true;
  const commit = !testRun && input.commit !== false;
  const params = input.params ?? {};
  const tables = input.tables ?? {};
  const stepsLog = [];
  const summary = await store.getStateSummary();
  const guard = isWriteExecutionBlocked(
    serverName,
    summary.settings?.serverProfiles?.[serverName],
    summary.serverInfos?.[serverName]
  );
  if (guard.blocked) {
    throw new ForbiddenBusinessWriteError(guard.reason || "\u5F53\u524D\u7CFB\u7EDF\u7981\u6B62\u6267\u884C BAPI \u9A8C\u8BC1\u5199\u8C03\u7528");
  }
  const s1 = Date.now();
  const meta = await describeSapFunction(ctx, { serverName, functionName }).catch(() => null);
  const inspectLite = meta ? {
    ...analyzeBapiSignatureMeta(functionName, meta.params),
    params: meta.params
  } : null;
  const preflightIssues = runBapiPreflightCheck({
    functionName,
    inspect: inspectLite,
    params,
    tables,
    mode,
    testRun,
    commit
  });
  stepsLog.push({
    step: "\u5165\u53C2\u9884\u68C0",
    status: preflightIssues.some((i) => i.severity === "err") ? "err" : preflightIssues.length > 0 ? "warn" : "ok",
    summary: preflightIssues.length === 0 ? "\u672A\u53D1\u73B0 *X / COMMIT / \u524D\u5BFC\u96F6\u9690\u60A3" : `\u53D1\u73B0 ${preflightIssues.length} \u9879\u98CE\u9669\u63D0\u793A`,
    durationMs: Date.now() - s1
  });
  const cleanVerifyTable = input.verifyTable?.trim().toUpperCase() || "";
  const initialWhere = input.verifyWhere?.trim() || "";
  let beforeRows = [];
  let verifyFieldLabels = {};
  let beforeError;
  const beforeVbKeys = /* @__PURE__ */ new Set();
  const todayYmd = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  const s2 = Date.now();
  if (!testRun) {
    try {
      const vbBase = await runSqlRows(
        ctx,
        serverName,
        `SELECT vbkey FROM vbhdr WHERE vbdate = '${todayYmd}' AND vbstate <> 0`,
        25
      );
      for (const r of vbBase.rows) {
        const k = String(r.VBKEY ?? "").trim();
        if (k) beforeVbKeys.add(k);
      }
    } catch {
    }
  }
  if (cleanVerifyTable && SAFE_TABLE_NAME_RE.test(cleanVerifyTable)) {
    const schema = await getSapTableSchema(ctx, { serverName, tableName: cleanVerifyTable }).catch(() => null);
    if (schema) {
      for (const f of schema.fields) {
        if (f.description) verifyFieldLabels[f.fieldName.toUpperCase()] = f.description;
      }
    }
    if (initialWhere) {
      try {
        const sql = `SELECT * FROM ${cleanVerifyTable} WHERE ${initialWhere}`;
        validateReadOnlySelectSql(sql, { maxRows: 10 });
        const snap = await runSqlRows(ctx, serverName, sql, 10);
        beforeRows = snap.rows;
        stepsLog.push({
          step: "\u6267\u884C\u524D\u5FEB\u7167",
          status: "ok",
          summary: `${cleanVerifyTable} \u547D\u4E2D ${beforeRows.length} \u884C`,
          durationMs: Date.now() - s2
        });
      } catch (err) {
        beforeError = err instanceof Error ? err.message : String(err);
        stepsLog.push({
          step: "\u6267\u884C\u524D\u5FEB\u7167",
          status: "warn",
          summary: `\u67E5\u8BE2\u5931\u8D25\uFF1A${beforeError.slice(0, 60)}`,
          durationMs: Date.now() - s2
        });
      }
    } else {
      stepsLog.push({
        step: "\u6267\u884C\u524D\u5FEB\u7167",
        status: "skip",
        summary: `\u5F85 BAPI \u8FD4\u56DE\u5355\u53F7\u540E\u6838\u9A8C ${cleanVerifyTable}`,
        durationMs: Date.now() - s2
      });
    }
  } else {
    stepsLog.push({
      step: "\u6267\u884C\u524D\u5FEB\u7167",
      status: "skip",
      summary: "\u672A\u914D\u7F6E\u843D\u5E93\u9A8C\u771F\u8868",
      durationMs: Date.now() - s2
    });
  }
  const s3 = Date.now();
  const execRes = await executeSapFunction(ctx, store, {
    serverName,
    functionName,
    params,
    tables,
    mode,
    testRun,
    commit
  });
  const hasBapiErr = execRes.returnMessages.some((m) => m.type === "E" || m.type === "A" || m.type === "X");
  stepsLog.push({
    step: "\u6267\u884C BAPI",
    status: hasBapiErr ? "err" : "ok",
    summary: hasBapiErr ? `\u8FD4\u56DE ${execRes.returnMessages.filter((m) => m.type === "E" || m.type === "A" || m.type === "X").length} \u6761\u62A5\u9519` : `\u6267\u884C\u5B8C\u6210 (${execRes.durationMs}ms)`,
    durationMs: Date.now() - s3
  });
  const createdDoc = extractCreatedDocFromResult(execRes, "custom") ?? (() => {
    if (!inspectLite?.suggestedVerify?.docType) return void 0;
    const m = /\b(\d{8,12})\b/.exec(execRes.returnMessages.map((x) => x.message).join(" "));
    return m?.[1] ? { docType: inspectLite.suggestedVerify.docType, docNumber: m[1] } : void 0;
  })() ?? void 0;
  const s4 = Date.now();
  let dbProof;
  const sm13Failures = [];
  let effectiveWhere = initialWhere;
  if (!effectiveWhere && cleanVerifyTable && createdDoc?.docNumber && inspectLite?.suggestedVerify?.keyField) {
    const kf = inspectLite.suggestedVerify.keyField;
    const padded = padSapAlphaValue(createdDoc.docNumber, { fieldName: kf }).replace(/'/g, "''");
    effectiveWhere = `${kf} = '${padded}'`;
  }
  if (cleanVerifyTable && SAFE_TABLE_NAME_RE.test(cleanVerifyTable) && effectiveWhere) {
    try {
      const sql = `SELECT * FROM ${cleanVerifyTable} WHERE ${effectiveWhere}`;
      validateReadOnlySelectSql(sql, { maxRows: 10 });
      const afterSnap = await runSqlRows(ctx, serverName, sql, 10);
      dbProof = diffDbSnapshots(
        cleanVerifyTable,
        effectiveWhere,
        beforeRows,
        afterSnap.rows,
        verifyFieldLabels
      );
    } catch (err) {
      dbProof = {
        tableName: cleanVerifyTable,
        whereClause: effectiveWhere,
        beforeCount: beforeRows.length,
        afterCount: beforeRows.length,
        rowDelta: 0,
        fieldDiffs: [],
        changed: false,
        error: err instanceof Error ? err.message : String(err)
      };
    }
  } else if (beforeError && cleanVerifyTable) {
    dbProof = {
      tableName: cleanVerifyTable,
      whereClause: initialWhere,
      beforeCount: 0,
      afterCount: 0,
      rowDelta: 0,
      fieldDiffs: [],
      changed: false,
      error: beforeError
    };
  }
  if (!testRun) {
    try {
      const vbRes = await runSqlRows(
        ctx,
        serverName,
        `SELECT vbkey, vbprog, vbtcode, vbusr, vbdate, vbtime FROM vbhdr WHERE vbdate = '${todayYmd}' AND vbstate <> 0 ORDER BY vbtime DESCENDING`,
        10
      );
      for (const r of vbRes.rows) {
        const vbkey = String(r.VBKEY ?? "").trim();
        if (!vbkey || beforeVbKeys.has(vbkey)) continue;
        sm13Failures.push({
          vbkey,
          program: String(r.VBPROG ?? "").trim() || void 0,
          tcode: String(r.VBTCODE ?? "").trim() || void 0,
          user: String(r.VBUSR ?? "").trim() || void 0,
          date: String(r.VBDATE ?? "").trim() || void 0,
          time: String(r.VBTIME ?? "").trim() || void 0
        });
      }
    } catch {
    }
  }
  stepsLog.push({
    step: "\u843D\u5E93\u4E0E SM13 \u6838\u9A8C",
    status: sm13Failures.length > 0 ? "err" : dbProof?.changed ? "ok" : dbProof && !dbProof.error ? "warn" : "skip",
    summary: sm13Failures.length > 0 ? `\u6355\u83B7 ${sm13Failures.length} \u6761 SM13 \u66F4\u65B0\u5931\u8D25` : dbProof?.changed ? `${dbProof.tableName} \u5DF2\u8BC1\u5B9E\u843D\u5E93\u53D8\u66F4` : dbProof && !dbProof.error ? `${dbProof.tableName} \u65E0\u6570\u636E\u53D8\u5316` : "\u672A\u6267\u884C\u843D\u5E93\u5BF9\u6BD4",
    durationMs: Date.now() - s4
  });
  const normalizedReturnMessages = execRes.returnMessages.map((m) => ({
    ...m,
    type: String(m.type || "I").trim().toUpperCase() || "I"
  }));
  const verdict = synthesizeBapiVerdict({
    functionName,
    testRun,
    commit,
    mode,
    returnMessages: normalizedReturnMessages,
    preflightIssues,
    dbProof,
    sm13Failures,
    createdDoc
  });
  const abapSnippet = generateProductionAbapBapiCode({
    functionName,
    params,
    tables,
    inspect: inspectLite,
    ...input.extensionEntries?.length ? { extensionEntries: input.extensionEntries } : {},
    testRun,
    commit
  });
  return {
    serverName,
    functionName,
    mode,
    testRun,
    commit,
    verdict,
    preflightIssues,
    returnMessages: normalizedReturnMessages,
    ...dbProof ? { dbProof } : {},
    sm13Failures,
    stepsLog,
    abapSnippet,
    durationMs: Date.now() - totalStart,
    rawText: execRes.rawText,
    executedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function traceSapAbapFlow(ctx, input) {
  const serverName = input.serverName.trim();
  const sourceText = String(input.sourceText ?? "");
  if (!sourceText.trim()) {
    throw new Error("\u7F3A\u5C11 ABAP \u6E90\u7801\uFF0C\u65E0\u6CD5\u6267\u884C\u5E26\u6570\u63A8\u6F14");
  }
  const graph = analyzeAbapLogicFlow(sourceText, {
    objectName: input.objectName.trim() || "PROGRAM",
    objectType: input.objectType?.trim() || "PROG",
    serverName
  });
  return traceAbapLogicFlow(sourceText, graph, {
    inputs: input.inputs ?? {},
    entryUnitId: input.entryUnitId,
    serverName,
    querySql: async (sql, maxRows) => {
      try {
        const cap = Math.min(50, Math.max(1, maxRows));
        validateReadOnlySelectSql(sql, { maxRows: cap });
        const res = await runSqlRows(ctx, serverName, sql, cap);
        return { rows: res.rows };
      } catch (err) {
        return { rows: [], error: err instanceof Error ? err.message : String(err) };
      }
    }
  });
}
async function diagnoseSapMissingDoc(ctx, input) {
  const serverName = input.serverName.trim();
  const sourceText = String(input.sourceText ?? "");
  if (!sourceText.trim()) {
    throw new Error("\u7F3A\u5C11 ABAP \u6E90\u7801\uFF0C\u65E0\u6CD5\u6267\u884C\u6F0F\u5355\u6392\u67E5");
  }
  let resolvedBaseTable = input.baseTable?.trim().toUpperCase();
  let resolvedKeyField = input.keyField?.trim().toUpperCase();
  if (!resolvedKeyField) {
    const candidates = detectMissingDocTargets(sourceText);
    const primary = resolvedBaseTable ? candidates.find((c) => c.baseTable === resolvedBaseTable) : candidates[0];
    if (primary) {
      resolvedBaseTable = primary.baseTable;
      if (!primary.keyField || /^(Z|Y|\/)/i.test(primary.baseTable)) {
        try {
          const schema = await getSapTableSchema(ctx, { serverName, tableName: primary.baseTable });
          const firstKey = schema.fields.find(
            (f) => f.isKey && f.fieldName !== "MANDT" && f.fieldName !== "CLIENT"
          );
          if (firstKey) resolvedKeyField = firstKey.fieldName.toUpperCase();
        } catch {
        }
      }
    }
  }
  return diagnoseAbapMissingDoc(sourceText, {
    docValue: input.docValue,
    inputs: input.inputs ?? {},
    objectName: input.objectName,
    serverName,
    ...resolvedBaseTable ? { baseTable: resolvedBaseTable } : {},
    ...resolvedKeyField ? { keyField: resolvedKeyField } : {},
    querySql: async (sql, maxRows) => {
      const cap = Math.min(25, Math.max(1, maxRows));
      validateReadOnlySelectSql(sql, { maxRows: cap });
      const res = await runSqlRows(ctx, serverName, sql, cap);
      return { rows: res.rows };
    }
  });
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
import { existsSync as existsSync3 } from "node:fs";
import fs3 from "node:fs/promises";
import path4 from "node:path";
import { promisify } from "node:util";
var execFileAsync = promisify(execFile);
var ShadowGitRepo = class {
  repoDir;
  lock = Promise.resolve();
  gcBarrier = Promise.resolve();
  initialized = false;
  constructor(repoDir) {
    this.repoDir = path4.resolve(repoDir);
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
    const absPath = path4.resolve(this.repoDir, normalized);
    const rel = path4.relative(this.repoDir, absPath);
    if (!rel || rel.startsWith("..") || path4.isAbsolute(rel)) {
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
    if (this.initialized && existsSync3(path4.join(this.repoDir, ".git"))) {
      const head2 = await this.git(["rev-parse", "HEAD"], true);
      if (head2.code === 0 && head2.stdout.trim()) {
        return head2.stdout.trim();
      }
    }
    await fs3.mkdir(this.repoDir, { recursive: true });
    if (!existsSync3(path4.join(this.repoDir, ".git"))) {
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
      const raw = await fs3.readFile(absPath, "utf8");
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
      await fs3.mkdir(path4.dirname(absPath), { recursive: true });
      await fs3.writeFile(absPath, normalized, "utf8");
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
      if (!existsSync3(absPath)) {
        return { commitHash: headBefore, changed: false };
      }
      await fs3.rm(absPath, { force: true });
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
    if (!existsSync3(path4.join(this.repoDir, ".git"))) return [];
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
    if (!existsSync3(dir)) return 0;
    let total = 0;
    const entries = await fs3.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path4.join(dir, entry.name);
      if (entry.isDirectory()) {
        total += await this.computeDirBytes(full);
      } else if (entry.isFile()) {
        const st = await fs3.stat(full).catch(() => null);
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
    if (trimmed === "~") return os2.homedir();
    if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
      return path5.join(os2.homedir(), trimmed.slice(2));
    }
    return path5.resolve(trimmed);
  }
  return path5.join(os2.homedir(), ".dsh");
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
  const dshHomeDir = resolveDshHomeDir();
  const configuredDir = valueOf(config.dataDir);
  const dataDir = typeof configuredDir === "string" && configuredDir.trim().length > 0 ? configuredDir.trim() : path5.join(dshHomeDir, "abap-diff");
  const mcpOpts = { dshHomeDir };
  const git = new ShadowGitRepo(path5.join(dataDir, "repo"));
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
        probeServers: (serverName) => probeAllServers(ctx, store, serverName),
        getSapTableSchema: (query) => getSapTableSchema(ctx, query),
        getSapRelatedTables: (query) => getSapRelatedTables(ctx, query),
        searchSapTablesByFieldText: (query) => searchSapTablesByFieldText(ctx, query),
        probeSapValueAcrossTables: (query) => probeSapValueAcrossTables(ctx, query),
        investigateSapError: (query) => investigateSapError(ctx, query),
        getSapDiagContextOptions: (query) => getSapDiagContextOptions(ctx, query),
        getSapProgramTexts: (query) => getSapProgramTexts(ctx, query),
        getSapSandboxOptions: (query) => getSapSandboxOptions(ctx, query),
        cloneSapDocForSandbox: (query) => cloneSapDocForSandbox(ctx, query),
        inspectSapBapi: (query) => inspectSapBapi(ctx, query),
        getSapBapiTeStructure: (query) => getSapBapiTeStructure(ctx, query),
        hydrateSapBapiFromDoc: (input) => hydrateSapBapiFromDoc(ctx, input),
        verifySapBapi: (input) => verifySapBapi(ctx, store, input),
        traceSapAbapFlow: (input) => traceSapAbapFlow(ctx, input),
        diagnoseSapMissingDoc: (input) => diagnoseSapMissingDoc(ctx, input),
        getSapDocumentPanorama: (query) => getSapDocumentPanorama(ctx, query),
        querySapTableData: (query) => querySapTableData(ctx, query),
        compareSapTableData: (query) => compareSapTableData(ctx, query),
        listSapAppLogs: (query) => listSapAppLogs(ctx, query),
        listSapJobs: (query) => listSapJobs(ctx, query),
        readSapSpool: (query) => readSapSpool(ctx, query),
        describeSapFunction: (query) => describeSapFunction(ctx, query),
        executeSapFunction: (input) => executeSapFunction(ctx, store, input),
        listMcpConnections: () => listMcpConnections(store, mcpOpts),
        upsertMcpConnection: (input) => upsertMcpConnection(store, input, mcpOpts),
        toggleMcpConnection: (id, disabled) => toggleMcpConnectionDisabled(store, id, disabled, mcpOpts),
        deleteMcpConnection: (id) => deleteMcpConnection(store, id, mcpOpts),
        testMcpConnection: (input) => testSapConnectionReachability(input, mcpOpts)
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
            text: `\u5DF2\u542F\u52A8 ABAP \u53D8\u66F4\u8FFD\u8E2A (${s.title})\uFF0C\u53EF\u5728\u5DE6\u4FA7\u300CSAP Lens\u300D\u9762\u677F\u67E5\u770B\u5B9E\u65F6\u5BF9\u6BD4\u3002`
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
