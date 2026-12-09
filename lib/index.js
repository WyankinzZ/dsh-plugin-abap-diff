// dsh-plugin-abap-diff host bundle

// src/host/index.ts
import os from "node:os";
import path4 from "node:path";
import z from "@deepseek-ai/schemastery";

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
  if (m = /\/ddic\/srvb\/bindings\/([^/]+)$/i.exec(cleaned)) {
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
  if (m = /\/messages\/([^/]+)$/i.exec(cleaned)) {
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
  const inc = spec.includeType && spec.includeType !== "main" ? spec.includeType.toLowerCase() : void 0;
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
    objectUrl: spec.objectUrl,
    filePath: buildShadowFilePath(serverName, normalized),
    readCall: reads.readCall,
    fallbackReadCalls: reads.fallbackReadCalls,
    fallbackSource: spec.fallbackSource,
    autoActivated: spec.autoActivated ?? false,
    transport: spec.transport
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
        packageName: asString(params.package)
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
      const objType = normalizeObjectType(asString(params.object_type) ?? "OBJ");
      const targetName = asString(params.target_name)?.toUpperCase();
      if (objType === "OBJ" || !targetName) return null;
      return {
        kind: "create",
        rawToolName: "SAP:create:CLONE",
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: objType,
              objectName: targetName,
              fallbackSource: "",
              autoActivated: false,
              transport: asString(params.transport)
            },
            true
          )
        ]
      };
    }
    return null;
  }
  if (action === "delete") {
    if (tKind === "UI5_FILE" || tKind === "UI5_APP") return null;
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
    if (asString(params.type)?.toLowerCase() === "deploy_from_file" || tKind === "DEPLOY_FROM_FILE") {
      return buildDeployFromFileIntent(serverName, "SAP:system:deploy_from_file", params, true);
    }
    return null;
  }
  return null;
}
function resolveWriteIntent(serverName, rawToolName, rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
  switch (rawToolName) {
    case "SAP":
      return resolveHyperfocusedSapIntent(serverName, args);
    case "EditSource":
      return buildEditSourceIntent(serverName, rawToolName, args, false, true, false);
    case "UpdateSource":
      return buildEditSourceIntent(serverName, rawToolName, args, false, false, true);
    case "WriteSource":
      return buildWriteSourceIntent(serverName, rawToolName, args, false, true);
    case "WriteProgram":
      return buildWriteProgramIntent(serverName, rawToolName, args, false, false);
    case "CreateAndActivateProgram":
      return buildWriteProgramIntent(serverName, rawToolName, args, false, true);
    case "WriteClass":
      return buildWriteClassIntent(serverName, rawToolName, args, false, true);
    case "CreateClassWithTests":
      return buildCreateClassWithTestsIntent(serverName, rawToolName, args, false, true);
    case "UpdateClassInclude":
      return buildClassIncludeIntent(serverName, rawToolName, args, false, false);
    case "CreateTestInclude":
      return buildClassIncludeIntent(serverName, rawToolName, args, false, true);
    case "CreateObject":
      return buildCreateObjectIntent(serverName, rawToolName, args, false);
    case "DeleteObject":
      return buildDeleteObjectIntent(serverName, rawToolName, args, false);
    case "WriteMessageClassTexts":
      return buildWriteMessageClassTextsIntent(serverName, rawToolName, args, false);
    case "CreateTable":
      return buildCreateTableIntent(serverName, rawToolName, args, false);
    case "CreatePackage":
      return buildCreatePackageIntent(serverName, rawToolName, args, false);
    case "SetTextElements":
      return buildSetTextElementsIntent(serverName, rawToolName, args, false, false);
    case "Activate":
      return buildActivateIntent(serverName, rawToolName, args, false);
    case "ActivateMultiple":
      return buildActivateMultipleIntent(serverName, rawToolName, args, false);
    case "ActivatePackage":
      return {
        kind: "activate-package",
        rawToolName,
        targets: [],
        packageName: asString(args.package)
      };
    case "DeployFromFile":
      return buildDeployFromFileIntent(serverName, rawToolName, args, false);
    default:
      return null;
  }
}

// src/host/interceptor.ts
async function invokeReadTool(ctx, serverName, rawToolName, args) {
  const publicName = `mcp__${serverName}__${rawToolName}`;
  const toolDef = ctx.tools?.get?.(publicName);
  if (!toolDef || typeof toolDef.execute !== "function") return null;
  try {
    const output = await toolDef.execute(args, {
      signal: AbortSignal.timeout(25e3),
      callId: `abap-diff-read-${Date.now()}`,
      name: publicName,
      arguments: args
    });
    return extractTextFromToolOutput(output);
  } catch {
    return null;
  }
}
async function tryReadTarget(ctx, target) {
  const candidates = [target.readCall, ...target.fallbackReadCalls ?? []].filter(
    (c) => Boolean(c)
  );
  for (const call of candidates) {
    const publicName = `mcp__${target.serverName}__${call.rawToolName}`;
    if (!ctx.tools?.get?.(publicName)) continue;
    const output = await invokeReadTool(ctx, target.serverName, call.rawToolName, call.args);
    if (output !== null) return output;
  }
  return null;
}
function isAbapMcpServer(ctx, serverName) {
  if (isAbapServerName(serverName)) return true;
  return Boolean(
    ctx.tools?.get?.(`mcp__${serverName}__SAP`) || ctx.tools?.get?.(`mcp__${serverName}__GetSource`) || ctx.tools?.get?.(`mcp__${serverName}__EditSource`)
  );
}
function scanRegisteredServers(ctx, store) {
  try {
    const view = ctx.tools?.view?.();
    const names = view?.knownNames;
    if (!names) return;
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
  let latestActiveDshSessionId;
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
    try {
      const parsedName = parseMcpToolName(String(exec?.name ?? ""));
      if (parsedName && isAbapMcpServer(ctx, parsedName.serverName)) {
        store.registerDetectedServers([parsedName.serverName]);
        const intent = resolveWriteIntent(parsedName.serverName, parsedName.rawName, exec?.arguments);
        if (intent) {
          if (!store.isRecording()) {
            const canAutoStart = store.getSettings().autoStart && intent.kind !== "activate" && intent.kind !== "activate-package";
            if (canAutoStart) {
              await store.startSession();
            }
          }
          if (store.isRecording()) {
            const dshSessionId = callSessionMap.get(String(exec?.callId ?? "")) ?? (typeof exec?.sessionId === "string" ? exec.sessionId : void 0) ?? (typeof exec?.session?.id === "string" ? exec.session.id : void 0) ?? (typeof exec?.agent?.sessionId === "string" ? exec.agent.sessionId : void 0) ?? latestActiveDshSessionId;
            const snapshots = [];
            if (intent.kind === "edit" || intent.kind === "create" || intent.kind === "delete") {
              for (const target of intent.targets) {
                const working = await git.readWorkingFile(target.filePath);
                let fileBaseCommit = await git.getHead();
                let existedBefore = working !== null;
                let externalPreEdit = false;
                if (intent.kind === "edit" || intent.kind === "delete") {
                  const sapSource = await tryReadTarget(ctx, target);
                  if (sapSource !== null) {
                    existedBefore = true;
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
                  externalPreEdit
                });
              }
            }
            if (exec?.callId) {
              pendingCalls.set(String(exec.callId), {
                serverName: parsedName.serverName,
                intent,
                snapshots,
                dshSessionId
              });
            }
          }
        }
      }
    } catch (err) {
      ctx.logger?.warn?.(`[abap-diff] pre-execute hook error: ${err instanceof Error ? err.message : String(err)}`);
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
        if (store.isRecording()) {
          if (result?.isError) {
            const errText = result?.error?.message ?? extractTextFromToolOutput(result) ?? "Tool execution failed";
            const firstTarget = pending.intent.targets[0];
            const objKey = firstTarget ? `${firstTarget.serverName}/${firstTarget.objectType}/${firstTarget.objectName}` : pending.serverName;
            await store.recordFailedCall(
              pending.intent.rawToolName,
              objKey,
              String(errText),
              pending.dshSessionId
            );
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
              await store.markActivated(pending.serverName, { allForServer: true });
            } else if (intent.kind === "delete") {
              for (const snap of snapshots) {
                const { target, fileBaseCommit, externalPreEdit } = snap;
                const delRes = await git.deleteFile(
                  target.filePath,
                  `[ai][${intent.rawToolName}] delete ${target.serverName} ${target.objectType} ${target.objectName}`
                );
                if (delRes.changed) {
                  await store.recordFileChange({
                    serverName: target.serverName,
                    objectType: target.objectType,
                    objectName: target.objectName,
                    includeType: target.includeType,
                    methodName: target.methodName,
                    language: target.language,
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
                }
              }
            } else {
              const outputText = extractTextFromToolOutput(result);
              const activationFailed = hasActivationFailure(outputText);
              for (const snap of snapshots) {
                const { target, fileBaseCommit, existedBefore, externalPreEdit } = snap;
                const freshSource = await tryReadTarget(ctx, target);
                const finalSource = freshSource !== null ? freshSource : target.fallbackSource !== void 0 ? normalizeNewlines(target.fallbackSource) : null;
                if (finalSource === null) continue;
                const commitRes = await git.commitFile(
                  target.filePath,
                  finalSource,
                  `[ai][${intent.rawToolName}] ${target.serverName} ${target.objectType} ${target.objectName}`
                );
                if (commitRes.changed) {
                  const kind = existedBefore ? "M" : "A";
                  await store.recordFileChange({
                    serverName: target.serverName,
                    objectType: target.objectType,
                    objectName: target.objectName,
                    includeType: target.includeType,
                    methodName: target.methodName,
                    language: target.language,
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
                }
              }
            }
          }
        }
      } catch (err) {
        ctx.logger?.warn?.(`[abap-diff] post-execute hook error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return next();
  });
  return () => {
    offPre();
    offPost();
    offSessionEvent();
    offToolsChange();
    pendingCalls.clear();
    callSessionMap.clear();
  };
}

// src/host/routes.ts
var ROUTE_PREFIX = "/dsh-abap-diff";
var MAX_BODY_BYTES = 1024 * 1024;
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
        const settings = await store.updateSettings(patch);
        sendJson(res, 200, { settings });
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
        const diff = await store.getDiffDetail(id, filePath, turn, dshSession);
        if (!diff) {
          sendJson(res, 404, { error: "Diff not found for session/file" });
          return;
        }
        sendJson(res, 200, { diff });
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

// src/host/session-store.ts
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path2 from "node:path";
var DEFAULT_MAX_SESSIONS = 50;
var UNSCOPED_CONVERSATION_ID = "__unscoped__";
function clampMaxSessions(value, fallback = DEFAULT_MAX_SESSIONS) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const int = Math.trunc(value);
  if (int < 0) return 0;
  if (int > 500) return 500;
  return int;
}
function normalizeSettings(raw, base = { autoStart: false, maxSessions: DEFAULT_MAX_SESSIONS }) {
  if (!raw || typeof raw !== "object") return { ...base };
  const obj = raw;
  return {
    autoStart: typeof obj.autoStart === "boolean" ? obj.autoStart : base.autoStart,
    maxSessions: obj.maxSessions !== void 0 ? clampMaxSessions(obj.maxSessions, base.maxSessions) : base.maxSessions
  };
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
var SessionStore = class {
  storePath;
  settingsPath;
  git;
  readHostConfig;
  data = { activeSessionId: null, sessions: [] };
  settings = { autoStart: false, maxSessions: DEFAULT_MAX_SESSIONS };
  lastHostAutoStart;
  lastHostMaxSessions;
  version = 1;
  loaded = false;
  startPromise = null;
  serversDetected = /* @__PURE__ */ new Set();
  latestPrompts = /* @__PURE__ */ new Map();
  openTurnByDshSession = /* @__PURE__ */ new Map();
  saveQueue = Promise.resolve();
  constructor(dataDir, git, options = {}) {
    this.storePath = path2.join(dataDir, "sessions.json");
    this.settingsPath = path2.join(dataDir, "settings.json");
    this.git = git;
    this.readHostConfig = options.readHostConfig;
  }
  async init() {
    if (this.loaded) return;
    await this.git.ensureRepo();
    await fs.mkdir(path2.dirname(this.storePath), { recursive: true });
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
        const clamped = clampMaxSessions(hostCfg.maxSessions, this.settings.maxSessions);
        this.lastHostMaxSessions = clamped;
        this.settings.maxSessions = clamped;
      }
    }
    if (existsSync(this.storePath)) {
      try {
        const raw = await fs.readFile(this.storePath, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.sessions)) {
          this.data = {
            activeSessionId: parsed.activeSessionId ?? null,
            sessions: parsed.sessions
          };
        }
      } catch {
        this.data = { activeSessionId: null, sessions: [] };
      }
    }
    const pruned = this.pruneClosedSessions();
    this.loaded = true;
    if (pruned) {
      await this.scheduleSave();
    }
  }
  writeAtomic(filePath, content) {
    this.saveQueue = this.saveQueue.then(async () => {
      await fs.mkdir(path2.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${process.pid}.tmp`;
      await fs.writeFile(tmp, content, "utf8");
      await fs.rename(tmp, filePath);
    });
    return this.saveQueue;
  }
  scheduleSave() {
    return this.writeAtomic(this.storePath, JSON.stringify(this.data, null, 2));
  }
  scheduleSettingsSave() {
    return this.writeAtomic(this.settingsPath, JSON.stringify(this.settings, null, 2));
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
    let pruned = false;
    if (typeof hostCfg.autoStart === "boolean" && hostCfg.autoStart !== this.lastHostAutoStart) {
      this.lastHostAutoStart = hostCfg.autoStart;
      if (this.settings.autoStart !== hostCfg.autoStart) {
        this.settings.autoStart = hostCfg.autoStart;
        changed = true;
      }
    }
    if (typeof hostCfg.maxSessions === "number" && Number.isFinite(hostCfg.maxSessions)) {
      const clamped = clampMaxSessions(hostCfg.maxSessions, this.settings.maxSessions);
      if (clamped !== this.lastHostMaxSessions) {
        this.lastHostMaxSessions = clamped;
        if (this.settings.maxSessions !== clamped) {
          this.settings.maxSessions = clamped;
          changed = true;
          pruned = this.pruneClosedSessions();
        }
      }
    }
    if (changed) this.version++;
    if (pruned) {
      void this.scheduleSave().catch(() => {
      });
    }
  }
  pruneClosedSessions() {
    const limit = this.settings.maxSessions;
    if (limit <= 0 || this.data.sessions.length <= limit) return false;
    const keep = [];
    const activeId = this.data.activeSessionId;
    for (const s of this.data.sessions) {
      if (s.id === activeId || s.status === "recording") {
        keep.push(s);
      }
    }
    const remainingSlots = Math.max(0, limit - keep.length);
    let closedKept = 0;
    const result = [];
    for (const s of this.data.sessions) {
      if (s.id === activeId || s.status === "recording") {
        result.push(s);
      } else if (closedKept < remainingSlots) {
        result.push(s);
        closedKept++;
      }
    }
    if (result.length === this.data.sessions.length) return false;
    this.data.sessions = result;
    return true;
  }
  getSettings() {
    this.syncHostConfig();
    return { ...this.settings };
  }
  async updateSettings(patch) {
    await this.init();
    this.syncHostConfig();
    const next = { ...this.settings };
    if (patch.autoStart !== void 0) {
      next.autoStart = Boolean(patch.autoStart);
    }
    if (patch.maxSessions !== void 0) {
      next.maxSessions = clampMaxSessions(patch.maxSessions, next.maxSessions);
    }
    this.settings = next;
    const pruned = this.pruneClosedSessions();
    this.version++;
    await this.scheduleSettingsSave();
    if (pruned) {
      await this.scheduleSave();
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
    if (changed) this.version++;
  }
  getVersion() {
    return this.version;
  }
  isRecording() {
    return this.getActiveSessionInternal() !== null;
  }
  getActiveSessionInternal() {
    if (!this.data.activeSessionId) return null;
    const found = this.data.sessions.find((s) => s.id === this.data.activeSessionId);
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
        id: `abap-${now.getTime()}-${randomUUID().slice(0, 6)}`,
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
      this.data.sessions.unshift(session);
      this.data.activeSessionId = session.id;
      this.pruneClosedSessions();
      this.openTurnByDshSession.clear();
      this.version++;
      await this.scheduleSave();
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
    this.data.activeSessionId = null;
    this.pruneClosedSessions();
    this.openTurnByDshSession.clear();
    this.version++;
    await this.scheduleSave();
    return this.toPublicSession(active);
  }
  async deleteSession(id) {
    await this.init();
    const idx = this.data.sessions.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    if (this.data.sessions[idx].status === "recording") {
      throw new Error("Cannot delete an active recording session; stop tracking first.");
    }
    this.data.sessions.splice(idx, 1);
    this.version++;
    await this.scheduleSave();
    return true;
  }
  async purgeEmptySessions() {
    await this.init();
    const activeId = this.data.activeSessionId;
    const before = this.data.sessions.length;
    this.data.sessions = this.data.sessions.filter((s) => {
      if (s.id === activeId || s.status === "recording") return true;
      return Object.keys(s.files).length > 0 || s.failedCalls.length > 0;
    });
    const removed = before - this.data.sessions.length;
    if (removed > 0) {
      this.version++;
      await this.scheduleSave();
    }
    return { removed };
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
      this.version++;
      await this.scheduleSave();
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
    const diff = baseCommit === input.fileBaseCommit ? baseDiff : await this.git.getFileDiff(baseCommit, input.fileEndCommit, input.filePath);
    const changeKind = existing?.record.changeKind === "A" && input.changeKind !== "D" ? "A" : diff.changeKind;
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
        dshSessionId: input.dshSessionId ?? existing?.record.dshSessionId,
        objectUrl: input.objectUrl,
        changeKind,
        active: input.active,
        transport: input.transport ?? existing?.record.transport,
        additions: diff.additions,
        deletions: diff.deletions,
        lastTool: input.toolName,
        updatedAt: now,
        externalPreEdit: Boolean(existing?.record.externalPreEdit || input.externalPreEdit)
      }
    };
  }
  async recordFileChange(input) {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const diff = await this.git.getFileDiff(input.fileBaseCommit, input.fileEndCommit, input.filePath);
    active.files[input.filePath] = await this.buildScopedFileRef(
      active.files[input.filePath],
      input,
      diff,
      now
    );
    const convKey = input.dshSessionId || UNSCOPED_CONVERSATION_ID;
    active.conversationFiles ??= {};
    active.conversationFiles[convKey] ??= {};
    active.conversationFiles[convKey][input.filePath] = await this.buildScopedFileRef(
      active.conversationFiles[convKey][input.filePath],
      input,
      diff,
      now
    );
    const turn = this.ensureTurnForChange(active, input.dshSessionId, input.fileBaseCommit);
    turn.files[input.filePath] = await this.buildScopedFileRef(
      turn.files[input.filePath],
      input,
      diff,
      now
    );
    turn.endCommit = input.fileEndCommit;
    active.headCommit = input.fileEndCommit;
    this.version++;
    await this.scheduleSave();
  }
  async markActivated(serverName, target) {
    await this.init();
    const active = this.getActiveSessionInternal();
    if (!active) return;
    let changed = false;
    const matchRef = (ref) => {
      if (ref.record.serverName !== serverName) return false;
      if (target.allForServer) return true;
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
      this.version++;
      await this.scheduleSave();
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
    this.version++;
    await this.scheduleSave();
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
    return {
      recording: active !== null,
      activeSessionId: active?.id ?? null,
      version: this.version,
      repoPath: this.git.repoDir,
      serversDetected: [...this.serversDetected].sort(),
      settings,
      activeSummary
    };
  }
  async listSessions() {
    await this.init();
    return this.data.sessions.map((s) => {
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
        inactiveCount: files.filter((f) => f.active === false).length
      };
    });
  }
  async getSession(id) {
    await this.init();
    const s = this.data.sessions.find((item) => item.id === id);
    return s ? this.toPublicSession(s) : null;
  }
  async getDiffDetail(sessionId, filePath, turnParam, dshSessionId) {
    await this.init();
    const s = this.data.sessions.find((item) => item.id === sessionId);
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
    const { gitPath } = this.resolveSafePath(relPath);
    const res = await this.git(["show", `${commitHash}:${gitPath}`], true);
    if (res.code !== 0) return null;
    return normalizeNewlines(res.stdout);
  }
  async getFileDiff(baseCommit, headCommit, relPath) {
    const { gitPath } = this.resolveSafePath(relPath);
    const [beforeRaw, afterRaw, diffRes, stats] = await Promise.all([
      this.showAtCommit(baseCommit, gitPath),
      this.showAtCommit(headCommit, gitPath),
      this.git(["diff", "-U3", "--no-renames", baseCommit, headCommit, "--", gitPath], true),
      this.getRangeNumStat(baseCommit, headCommit)
    ]);
    const stat = stats.find((s) => s.filePath === gitPath);
    const changeKind = stat?.changeKind ?? (beforeRaw === null ? afterRaw === null ? "D" : "A" : afterRaw === null ? "D" : "M");
    return {
      filePath: gitPath,
      baseCommit,
      headCommit,
      changeKind,
      beforeText: beforeRaw ?? "",
      afterText: afterRaw ?? "",
      additions: stat?.additions ?? 0,
      deletions: stat?.deletions ?? 0,
      unifiedPatch: diffRes.stdout
    };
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
  maxSessions: z.number().loose().volatile().description("\u5386\u53F2\u8FFD\u8E2A\u4F1A\u8BDD\u6700\u5927\u4FDD\u7559\u6570\u91CF\uFF080 \u8868\u793A\u4E0D\u9650\u5236\uFF0C\u9ED8\u8BA4 50\uFF09")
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
      handler: createAbapDiffHttpHandler(store, { admitRequest })
    }),
    "abap-diff: http routes"
  );
  ctx.effect(() => attachAbapInterceptor(ctx, git, store), "abap-diff: mcp interceptor");
  ctx.effect(() => {
    const commands = ctx.get?.("commands");
    if (!commands || typeof commands.register !== "function") return () => {
    };
    return commands.register({
      name: "abap-diff",
      description: "\u63A7\u5236 ABAP \u4EE3\u7801\u53D8\u66F4\u8FFD\u8E2A\uFF1Astart / stop / status / auto on | off",
      input: { hint: "[start | stop | status | auto on | auto off]" },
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
          if (sub === "auto") {
            const cur = store.getSettings();
            const updated2 = await store.updateSettings({ autoStart: !cur.autoStart });
            return {
              kind: "success",
              text: `ABAP \u81EA\u52A8\u8FFD\u8E2A\u5DF2${updated2.autoStart ? "\u5F00\u542F" : "\u5173\u95ED"}\uFF08\u5199\u5165\u65F6\u81EA\u52A8\u542F\u52A8\u8FFD\u8E2A\u4F1A\u8BDD\uFF09\u3002`
            };
          }
          const nextAuto = sub === "auto on";
          const updated = await store.updateSettings({ autoStart: nextAuto });
          return {
            kind: "success",
            text: `ABAP \u81EA\u52A8\u8FFD\u8E2A\u5DF2${updated.autoStart ? "\u5F00\u542F" : "\u5173\u95ED"}\u3002`
          };
        }
        const state = await store.getStateSummary();
        const autoLabel = state.settings.autoStart ? "\u81EA\u52A8\u8FFD\u8E2A: \u5F00" : "\u81EA\u52A8\u8FFD\u8E2A: \u5173";
        if (!state.recording || !state.activeSummary) {
          return {
            kind: "success",
            text: `ABAP \u8FFD\u8E2A\u5F53\u524D\u672A\u542F\u52A8\uFF08${autoLabel}\uFF09\u3002\u8F93\u5165 /abap-diff start \u6216 /abap-diff auto on \u5F00\u542F\u3002`
          };
        }
        return {
          kind: "success",
          text: `ABAP \u8FFD\u8E2A\u8FDB\u884C\u4E2D\uFF08${autoLabel}\uFF09\uFF1A\u5DF2\u8BB0\u5F55 ${state.activeSummary.turnsCount} \u8F6E\u5BF9\u8BDD\u3001${state.activeSummary.filesCount} \u4E2A\u5BF9\u8C61 (+${state.activeSummary.additions} / -${state.activeSummary.deletions})\u3002`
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
