import path from 'node:path';

export interface ReadCallSpec {
  rawToolName: string;
  args: Record<string, unknown>;
}

export interface ObjectTargetSpec {
  serverName: string;
  objectType: string;
  objectName: string;
  includeType?: string;
  parent?: string;
  methodName?: string;
  language?: string;
  packageName?: string;
  objectUrl?: string;
  filePath: string;
  readCall?: ReadCallSpec;
  fallbackReadCalls?: ReadCallSpec[];
  fallbackSource?: string;
  autoActivated?: boolean;
  transport?: string;
  opKind?: 'edit' | 'create' | 'delete';
}

export interface WriteIntent {
  kind: 'edit' | 'create' | 'delete' | 'activate' | 'activate-package';
  rawToolName: string;
  targets: ObjectTargetSpec[];
  packageName?: string;
}

export interface ParsedAdtUrl {
  objectType: string;
  objectName: string;
  includeType?: string;
  parent?: string;
}

const COMPOUND_TYPE_MAP: Record<string, string> = {
  'CLAS/OC': 'CLAS',
  'PROG/P': 'PROG',
  'PROG/I': 'INCL',
  'INTF/OI': 'INTF',
  'FUGR/F': 'FUGR',
  'FUGR/FF': 'FUNC',
  'MSAG/N': 'MSAG',
  'TABL/DT': 'TABL',
  STRUCT: 'STRU',
  'STRU/DS': 'STRU',
  'DDLS/DF': 'DDLS',
  'BDEF/BDO': 'BDEF',
  'SRVD/SRV': 'SRVD',
  'SRVB/SVB': 'SRVB',
  'DOMA/DD': 'DOMA',
  'DTEL/DE': 'DTEL',
  'DEVC/K': 'DEVC',
  'ENHO/XH': 'ENHO',
  'ENHO/XHB': 'ENHO',
};

const SOURCE_DDL_READ_TYPES = new Set([
  'PROG',
  'CLAS',
  'INTF',
  'FUNC',
  'FUGR',
  'INCL',
  'DDLS',
  'VIEW',
  'BDEF',
  'SRVD',
  'SRVB',
  'ENHO',
]);

const JSON_METADATA_TYPES = new Set(['TABL', 'DOMA', 'DTEL', 'DEVC']);

export function normalizeObjectType(raw: string): string {
  const upper = String(raw || '').trim().toUpperCase();
  if (!upper) return 'OBJ';
  if (upper in COMPOUND_TYPE_MAP) return COMPOUND_TYPE_MAP[upper];
  return upper.split('/')[0] || 'OBJ';
}

export function sanitizeSegment(value: string): string {
  return String(value || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.+$/g, '') || 'UNKNOWN';
}

export function parseMcpToolName(publicName: string): { serverName: string; rawName: string } | null {
  const match = /^mcp__(.+?)__(.+)$/.exec(publicName);
  if (!match) return null;
  return { serverName: match[1], rawName: match[2] };
}

export function isAbapServerName(serverName: string): boolean {
  return /^abap[-_]?adt/i.test(serverName);
}

export function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

export function stripMirrorBanner(text: string): string {
  return text
    .replace(/\n\n\*----------------------------------------------------------------------\*\n\* \[SAP-MCP-Mirror:[\s\S]*?\*----------------------------------------------------------------------\*$/m, '')
    .replace(/\n\n\* \[SAP-MCP-Mirror: MIRROR\][^\n]*\*$/m, '');
}

export function hasActivationFailure(outputText: string | null): boolean {
  if (!outputText) return false;
  return /\bactivation\s+failed\b|\bnot\s+activated\b|"\s*activated\s*"\s*:\s*false|激活失败|未成功激活/i.test(
    outputText,
  );
}

/**
 * Detect genuine write/execution errors even when an MCP server returns `isError: false`.
 * Keeps mere activation warnings separate (handled via `hasActivationFailure`).
 */
export function detectToolOutputError(result: unknown, outputText: string | null): string | null {
  const res = result as { isError?: boolean; error?: { message?: string } } | null | undefined;
  if (res?.isError) {
    return String(res.error?.message ?? outputText ?? 'Tool execution failed');
  }
  if (!outputText) return null;
  const trimmed = outputText.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        if (parsed.isError === true || parsed.success === false || parsed.ok === false || parsed.status === 'error') {
          const msg =
            (typeof parsed.error === 'string' && parsed.error) ||
            (typeof parsed.message === 'string' && parsed.message) ||
            'Tool reported failure';
          return msg;
        }
        if (typeof parsed.error === 'string' && parsed.error.trim().length > 0 && parsed.error !== 'none') {
          return parsed.error.trim();
        }
      }
    } catch {
      // not valid JSON; continue text heuristic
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

export function extractTextFromToolOutput(output: unknown): string | null {
  if (!output || typeof output !== 'object') return null;
  const obj = output as {
    content?: Array<{ type?: string; text?: string }>;
    structuredContent?: unknown;
    value?: unknown;
  };
  if (Array.isArray(obj.content)) {
    const texts = obj.content
      .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
      .map((item) => item.text as string);
    if (texts.length > 0) {
      return normalizeNewlines(stripMirrorBanner(texts.join('\n')));
    }
  }
  if (obj.structuredContent !== undefined) {
    return JSON.stringify(obj.structuredContent, null, 2);
  }
  if (obj.value !== undefined && obj.value !== null) {
    if (typeof obj.value === 'string') {
      return normalizeNewlines(stripMirrorBanner(obj.value));
    }
    if (typeof obj.value === 'object') {
      const nested = extractTextFromToolOutput(obj.value);
      if (nested !== null) return nested;
      return JSON.stringify(obj.value, null, 2);
    }
  }
  return null;
}

export function asString(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

export function parseTargetPair(rawTarget: string): { kind: string; name?: string } {
  const trimmed = String(rawTarget || '').trim();
  if (!trimmed) return { kind: '' };
  const parts = trimmed.split(/\s+/);
  const kind = parts[0]?.toUpperCase() ?? '';
  const name = parts[1] ? parts.slice(1).join(' ').toUpperCase() : undefined;
  return { kind, name };
}

export function extractDdlObjectName(source?: string): string | undefined {
  if (!source) return undefined;
  const m =
    /\bdefine\s+(?:structure|table|view(?:\s+entity)?)\s+([a-z0-9_/]+)/i.exec(source) ??
    /\bextend\s+type\s+[a-z0-9_/]+\s+with\s+([a-z0-9_/]+)/i.exec(source);
  return m?.[1]?.toUpperCase();
}

export function parseAbapGitFilename(filePath: string): ParsedAdtUrl | null {
  const base = path.posix.basename(String(filePath || '').replace(/\\/g, '/'));
  const m = /^([^.]+)\.([a-z0-9]+)(?:\.([a-z0-9_]+))?\.abap$/i.exec(base);
  if (!m) return null;
  const incRaw = m[3]?.toLowerCase();
  return {
    objectName: m[1].toUpperCase(),
    objectType: normalizeObjectType(m[2]),
    includeType: incRaw && incRaw !== 'main' ? incRaw : undefined,
  };
}

export function parseAdtUrl(rawUrl: string): ParsedAdtUrl | null {
  if (!rawUrl) return null;
  let cleaned = String(rawUrl).trim();
  try {
    if (/^https?:\/\//i.test(cleaned)) {
      cleaned = new URL(cleaned).pathname;
    }
  } catch {
    // ignore URL parse error and use raw string
  }
  cleaned = cleaned.split('?')[0].split('#')[0].replace(/\/+$/, '');

  const decode = (s: string) => {
    try {
      return decodeURIComponent(s).toUpperCase();
    } catch {
      return s.toUpperCase();
    }
  };

  let m: RegExpExecArray | null;

  // Classes & class includes: /sap/bc/adt/oo/classes/<name>(/source/main|/includes/<inc>)?
  if ((m = /\/oo\/classes\/([^/]+)(?:\/includes\/([^/]+)|\/source\/main)?$/i.exec(cleaned))) {
    const inc = m[2] ? m[2].toLowerCase() : undefined;
    return {
      objectType: 'CLAS',
      objectName: decode(m[1]),
      includeType: inc && inc !== 'main' ? inc : undefined,
    };
  }
  // Interfaces
  if ((m = /\/oo\/interfaces\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'INTF', objectName: decode(m[1]) };
  }
  // Programs
  if ((m = /\/programs\/programs\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'PROG', objectName: decode(m[1]) };
  }
  // Includes
  if ((m = /\/programs\/includes\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'INCL', objectName: decode(m[1]) };
  }
  // Function modules
  if ((m = /\/functions\/groups\/([^/]+)\/fmodules\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'FUNC', objectName: decode(m[2]), parent: decode(m[1]) };
  }
  // Function groups
  if ((m = /\/functions\/groups\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'FUGR', objectName: decode(m[1]) };
  }
  // CDS DDL
  if ((m = /\/ddic\/ddl\/sources\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'DDLS', objectName: decode(m[1]) };
  }
  // Behavior definitions
  if ((m = /\/bo\/behaviordefinitions\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'BDEF', objectName: decode(m[1]) };
  }
  // Service definitions & bindings
  if ((m = /\/ddic\/srvd\/sources\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'SRVD', objectName: decode(m[1]) };
  }
  if ((m = /\/(?:ddic\/srvb|businessservices)\/bindings\/([^/]+)$/i.exec(cleaned))) {
    return { objectType: 'SRVB', objectName: decode(m[1]) };
  }
  // DDIC views / tables / structures / domains / data elements
  if ((m = /\/ddic\/views\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'VIEW', objectName: decode(m[1]) };
  }
  if ((m = /\/ddic\/tables\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'TABL', objectName: decode(m[1]) };
  }
  if ((m = /\/ddic\/structures\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'STRU', objectName: decode(m[1]) };
  }
  if ((m = /\/ddic\/domains\/([^/]+)$/i.exec(cleaned))) {
    return { objectType: 'DOMA', objectName: decode(m[1]) };
  }
  if ((m = /\/ddic\/dataelements\/([^/]+)$/i.exec(cleaned))) {
    return { objectType: 'DTEL', objectName: decode(m[1]) };
  }
  // Enhancements
  if ((m = /\/enhancements\/enhoxh[a-z]?\/([^/]+)(?:\/source\/main)?$/i.exec(cleaned))) {
    return { objectType: 'ENHO', objectName: decode(m[1]) };
  }
  // Packages
  if ((m = /\/packages\/([^/]+)$/i.exec(cleaned))) {
    return { objectType: 'DEVC', objectName: decode(m[1]) };
  }
  // Message class
  if ((m = /\/(?:messages|messageclass)\/([^/]+)$/i.exec(cleaned))) {
    return { objectType: 'MSAG', objectName: decode(m[1]) };
  }

  // Generic fallback: take last non-source segment
  const stripped = cleaned.replace(/\/source\/main$/i, '');
  const parts = stripped.split('/').filter(Boolean);
  if (parts.length > 0) {
    return {
      objectType: 'OBJ',
      objectName: decode(parts[parts.length - 1]),
    };
  }
  return null;
}

/**
 * Strip `/source/main` or `/includes/<inc>` from an ADT URL so object-level checks
 * (ATC, ABAP Unit, FindReferences) receive the root object URI rather than an include subpath.
 */
export function stripSourceSubpath(rawUrl?: string): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return undefined;
  return rawUrl
    .trim()
    .replace(/(?:\/includes\/[^/?#]+|\/source\/main)(?:[?#].*)?$/i, '')
    .replace(/\/+$/, '') || undefined;
}

export function buildAdtObjectUrl(spec: {
  objectType: string;
  objectName: string;
  includeType?: string;
  parent?: string;
  objectUrl?: string;
}): string | undefined {
  if (spec.objectUrl && spec.objectUrl.trim()) return spec.objectUrl.trim();
  const type = normalizeObjectType(spec.objectType);
  const name = encodeURIComponent(String(spec.objectName || '').trim().toLowerCase());
  if (!name) return undefined;
  const inc = spec.includeType && spec.includeType !== 'main' ? spec.includeType.toLowerCase() : undefined;
  const parent = spec.parent ? encodeURIComponent(spec.parent.trim().toLowerCase()) : undefined;

  if (type === 'PROG') return `/sap/bc/adt/programs/programs/${name}`;
  if (type === 'INCL') return `/sap/bc/adt/programs/includes/${name}`;
  if (type === 'CLAS') {
    return inc
      ? `/sap/bc/adt/oo/classes/${name}/includes/${encodeURIComponent(inc)}`
      : `/sap/bc/adt/oo/classes/${name}`;
  }
  if (type === 'INTF') return `/sap/bc/adt/oo/interfaces/${name}`;
  if (type === 'FUNC' && parent) {
    return `/sap/bc/adt/functions/groups/${parent}/fmodules/${name}`;
  }
  if (type === 'FUGR') return `/sap/bc/adt/functions/groups/${name}`;
  if (type === 'DDLS') return `/sap/bc/adt/ddic/ddl/sources/${name}`;
  if (type === 'BDEF') return `/sap/bc/adt/bo/behaviordefinitions/${name}`;
  if (type === 'SRVD') return `/sap/bc/adt/ddic/srvd/sources/${name}`;
  if (type === 'SRVB') return `/sap/bc/adt/businessservices/bindings/${name}`;
  if (type === 'TABL') return `/sap/bc/adt/ddic/tables/${name}`;
  if (type === 'STRU') return `/sap/bc/adt/ddic/structures/${name}`;
  if (type === 'DOMA') return `/sap/bc/adt/ddic/domains/${name}`;
  if (type === 'DTEL') return `/sap/bc/adt/ddic/dataelements/${name}`;
  if (type === 'MSAG') return `/sap/bc/adt/messageclass/${name}`;
  return undefined;
}

export function buildShadowFilePath(
  serverName: string,
  spec: {
    objectType: string;
    objectName: string;
    includeType?: string;
    parent?: string;
    language?: string;
  },
): string {
  const srv = sanitizeSegment(serverName);
  const type = sanitizeSegment(normalizeObjectType(spec.objectType));
  const name = sanitizeSegment(spec.objectName.toUpperCase());
  const inc = spec.includeType ? spec.includeType.toLowerCase() : undefined;
  const lang = spec.language ? sanitizeSegment(spec.language.toLowerCase()) : undefined;

  if (type === 'CLAS') {
    const suffix = inc && inc !== 'main' ? `.clas.${sanitizeSegment(inc)}.abap` : '.clas.abap';
    return `${srv}/CLAS/${name}${suffix}`;
  }
  if (type === 'FUNC' && spec.parent) {
    return `${srv}/FUGR/${sanitizeSegment(spec.parent.toUpperCase())}/${name}.func.abap`;
  }
  if (type === 'TEXT') {
    return `${srv}/TEXT/${name}${lang ? `.${lang}` : ''}.texts.json`;
  }
  if (type === 'MSAG') {
    return `${srv}/MSAG/${name}${lang ? `.${lang}` : ''}.msag.json`;
  }
  if (type === 'UI5') {
    const fileSeg = spec.includeType
      ? spec.includeType.split('/').map((s) => sanitizeSegment(s)).join('/')
      : 'app.json';
    return `${srv}/UI5/${name}/${fileSeg}`;
  }
  const ext = type.toLowerCase();
  if (JSON_METADATA_TYPES.has(type)) {
    return `${srv}/${type}/${name}.${ext}.json`;
  }
  return `${srv}/${type}/${name}.${ext}.abap`;
}

export function buildReadCalls(
  spec: {
    objectType: string;
    objectName: string;
    includeType?: string;
    parent?: string;
    language?: string;
  },
  preferHyperfocused = false,
): { readCall?: ReadCallSpec; fallbackReadCalls?: ReadCallSpec[] } {
  const type = normalizeObjectType(spec.objectType);
  const name = spec.objectName.toUpperCase();
  const inc = spec.includeType && spec.includeType !== 'main' ? spec.includeType.toLowerCase() : undefined;
  const parent = spec.parent?.toUpperCase();
  const lang = spec.language;

  const hyperCalls: ReadCallSpec[] = [];
  const expertCalls: ReadCallSpec[] = [];

  if (SOURCE_DDL_READ_TYPES.has(type)) {
    const params: Record<string, unknown> = { include_context: false };
    if (type === 'CLAS' && inc) params.include = inc;
    if (type === 'FUNC' && parent) params.parent = parent;
    hyperCalls.push({
      rawToolName: 'SAP',
      args: { action: 'read', target: `${type} ${name}`, params },
    });

    const getSourceArgs: Record<string, unknown> = {
      object_type: type,
      name,
      include_context: false,
    };
    if (type === 'CLAS' && inc) getSourceArgs.include = inc;
    if (type === 'FUNC' && parent) getSourceArgs.parent = parent;
    expertCalls.push({ rawToolName: 'GetSource', args: getSourceArgs });

    if (type === 'PROG') {
      expertCalls.push({ rawToolName: 'GetProgram', args: { program_name: name } });
    } else if (type === 'CLAS') {
      if (inc) {
        expertCalls.push({ rawToolName: 'GetClassInclude', args: { class_name: name, include_type: inc } });
      } else {
        expertCalls.push({ rawToolName: 'GetClass', args: { class_name: name } });
      }
    } else if (type === 'INTF') {
      expertCalls.push({ rawToolName: 'GetInterface', args: { interface_name: name } });
    } else if (type === 'INCL') {
      expertCalls.push({ rawToolName: 'GetInclude', args: { include_name: name } });
    } else if (type === 'FUNC' && parent) {
      expertCalls.push({ rawToolName: 'GetFunction', args: { function_name: name, function_group: parent } });
    }
  } else if (type === 'TABL') {
    hyperCalls.push({ rawToolName: 'SAP', args: { action: 'read', target: `TABL ${name}` } });
    expertCalls.push({ rawToolName: 'GetTable', args: { table_name: name } });
  } else if (type === 'STRU') {
    hyperCalls.push({ rawToolName: 'SAP', args: { action: 'read', target: `STRUCT ${name}` } });
    expertCalls.push({ rawToolName: 'GetStructure', args: { structure_name: name } });
  } else if (type === 'DOMA' || type === 'DTEL') {
    hyperCalls.push({ rawToolName: 'SAP', args: { action: 'read', target: `TYPE_INFO ${name}` } });
    expertCalls.push({ rawToolName: 'GetTypeInfo', args: { type_name: name } });
  } else if (type === 'MSAG') {
    hyperCalls.push(
      {
        rawToolName: 'SAP',
        args: { action: 'i18n', params: { op: 'message_class_texts', name, ...(lang ? { language: lang } : {}) } },
      },
      { rawToolName: 'SAP', args: { action: 'read', target: `MSAG ${name}` } },
    );
    expertCalls.push(
      { rawToolName: 'GetMessageClassTexts', args: { name, ...(lang ? { language: lang } : {}) } },
      { rawToolName: 'GetMessages', args: { message_class: name } },
    );
  } else if (type === 'TEXT') {
    hyperCalls.push({
      rawToolName: 'SAP',
      args: { action: 'i18n', params: { op: 'texts_get', program_name: name, ...(lang ? { language: lang } : {}) } },
    });
    expertCalls.push(
      { rawToolName: 'GetTextPool', args: { program_name: name, ...(lang ? { language: lang } : {}) } },
      { rawToolName: 'GetTextElements', args: { program: name, ...(lang ? { language: lang } : {}) } },
    );
  } else if (type === 'DEVC') {
    hyperCalls.push({ rawToolName: 'SAP', args: { action: 'read', target: `DEVC ${name}` } });
    expertCalls.push({ rawToolName: 'GetPackage', args: { package_name: name } });
  } else if (type === 'UI5') {
    if (spec.includeType) {
      expertCalls.push({
        rawToolName: 'UI5GetFileContent',
        args: { app_name: name, file_path: spec.includeType },
      });
    } else {
      expertCalls.push({ rawToolName: 'UI5GetApp', args: { app_name: name } });
    }
  }

  const combined = preferHyperfocused ? [...hyperCalls, ...expertCalls] : [...expertCalls, ...hyperCalls];
  const deduped: ReadCallSpec[] = [];
  const seen = new Set<string>();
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
    fallbackReadCalls: deduped.slice(1),
  };
}

function makeTargetSpec(
  serverName: string,
  spec: {
    objectType: string;
    objectName: string;
    includeType?: string;
    parent?: string;
    methodName?: string;
    language?: string;
    packageName?: string;
    objectUrl?: string;
    fallbackSource?: string;
    autoActivated?: boolean;
    transport?: string;
    opKind?: 'edit' | 'create' | 'delete';
  },
  preferHyperfocused: boolean,
  withReads = true,
): ObjectTargetSpec {
  const normalizedType = normalizeObjectType(spec.objectType);
  const inc =
    normalizedType === 'UI5'
      ? spec.includeType?.replace(/\\/g, '/').replace(/^\/+/, '')
      : spec.includeType && spec.includeType !== 'main'
        ? spec.includeType.toLowerCase()
        : undefined;
  const normalized = {
    objectType: normalizedType,
    objectName: spec.objectName.toUpperCase(),
    includeType: inc,
    parent: spec.parent?.toUpperCase(),
    language: spec.language,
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
    opKind: spec.opKind,
  };
}

function buildEditSourceIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
  autoActivated: boolean,
  useSourceAsFallback: boolean,
): WriteIntent | null {
  const objectUrl = asString(args.object_url);
  if (!objectUrl) return null;
  const parsed = parseAdtUrl(objectUrl) ?? { objectType: 'OBJ', objectName: sanitizeSegment(objectUrl) };
  return {
    kind: 'edit',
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
          fallbackSource: useSourceAsFallback ? asString(args.source) : undefined,
          autoActivated,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildWriteSourceIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
  autoActivated: boolean,
): WriteIntent | null {
  const objectType = normalizeObjectType(asString(args.object_type) ?? 'OBJ');
  const objectName = (asString(args.name) ?? '').toUpperCase();
  if (!objectName) return null;
  const mode = (asString(args.mode) ?? 'upsert').toLowerCase();
  const incRaw = asString(args.include)?.toLowerCase();
  const includeType = incRaw && incRaw !== 'main' ? incRaw : undefined;
  const parent = asString(args.parent)?.toUpperCase();
  const methodName = asString(args.method)?.toUpperCase();
  const transport = asString(args.transport);

  const targets: ObjectTargetSpec[] = [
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
        transport,
      },
      preferHyperfocused,
    ),
  ];

  if (objectType === 'CLAS' && asString(args.test_source)) {
    targets.push(
      makeTargetSpec(
        serverName,
        {
          objectType: 'CLAS',
          objectName,
          includeType: 'testclasses',
          fallbackSource: asString(args.test_source),
          autoActivated,
          transport,
        },
        preferHyperfocused,
      ),
    );
  }

  return {
    kind: mode === 'create' ? 'create' : 'edit',
    rawToolName,
    targets,
  };
}

function buildWriteProgramIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
  isCreate: boolean,
): WriteIntent | null {
  const objectName = (asString(args.program_name) ?? '').toUpperCase();
  if (!objectName) return null;
  return {
    kind: isCreate ? 'create' : 'edit',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: 'PROG',
          objectName,
          fallbackSource: asString(args.source),
          autoActivated: true,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildWriteClassIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
  autoActivated: boolean,
): WriteIntent | null {
  const objectName = (asString(args.class_name) ?? '').toUpperCase();
  if (!objectName) return null;
  return {
    kind: 'edit',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: 'CLAS',
          objectName,
          fallbackSource: asString(args.source),
          autoActivated,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildCreateClassWithTestsIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
  autoActivated: boolean,
): WriteIntent | null {
  const objectName = (asString(args.class_name) ?? '').toUpperCase();
  if (!objectName) return null;
  const transport = asString(args.transport);
  return {
    kind: 'create',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: 'CLAS',
          objectName,
          fallbackSource: asString(args.class_source),
          autoActivated,
          transport,
        },
        preferHyperfocused,
      ),
      makeTargetSpec(
        serverName,
        {
          objectType: 'CLAS',
          objectName,
          includeType: 'testclasses',
          fallbackSource: asString(args.test_source),
          autoActivated,
          transport,
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildClassIncludeIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
  isCreateTestInclude: boolean,
): WriteIntent | null {
  const objectName = (asString(args.class_name) ?? '').toUpperCase();
  if (!objectName) return null;
  const includeType = isCreateTestInclude
    ? 'testclasses'
    : (asString(args.include_type) ?? asString(args.include) ?? 'implementations').toLowerCase();
  return {
    kind: isCreateTestInclude ? 'create' : 'edit',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: 'CLAS',
          objectName,
          includeType,
          fallbackSource: asString(args.source),
          autoActivated: false,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildCreateObjectIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const objectType = normalizeObjectType(asString(args.object_type) ?? '');
  const objectName = (asString(args.name) ?? '').toUpperCase();
  if (!objectType || objectType === 'OBJ' || !objectName) return null;
  const parent = asString(args.parent_name)?.toUpperCase();
  const language = asString(args.language);
  const explicitSource = asString(args.source);
  const fallbackSource =
    explicitSource !== undefined
      ? explicitSource
      : objectType === 'MSAG' && args.messages !== undefined
        ? JSON.stringify({ name: objectName, language: language ?? 'default', messages: args.messages }, null, 2)
        : '';

  return {
    kind: 'create',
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
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildDeleteObjectIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const objectUrl = asString(args.object_url);
  if (!objectUrl) return null;
  const parsed = parseAdtUrl(objectUrl) ?? { objectType: 'OBJ', objectName: sanitizeSegment(objectUrl) };
  return {
    kind: 'delete',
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
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildWriteMessageClassTextsIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const name = (asString(args.name) ?? '').toUpperCase();
  if (!name) return null;
  const language = asString(args.language);
  return {
    kind: 'edit',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: 'MSAG',
          objectName: name,
          language,
          fallbackSource: JSON.stringify(
            { name, language: language ?? 'default', texts: args.texts ?? [] },
            null,
            2,
          ),
          autoActivated: false,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildCreateTableIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const name = (asString(args.name) ?? '').toUpperCase();
  if (!name) return null;
  let parsedFields: unknown = args.fields;
  if (typeof args.fields === 'string') {
    try {
      parsedFields = JSON.parse(args.fields);
    } catch {
      parsedFields = args.fields;
    }
  }
  return {
    kind: 'create',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: 'TABL',
          objectName: name,
          fallbackSource: JSON.stringify(
            {
              name,
              description: asString(args.description),
              package: asString(args.package),
              client_dependent: args.client_dependent,
              fields: parsedFields ?? [],
            },
            null,
            2,
          ),
          autoActivated: true,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildCreatePackageIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const name = (asString(args.name) ?? '').toUpperCase();
  if (!name) return null;
  return {
    kind: 'create',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: 'DEVC',
          objectName: name,
          fallbackSource: JSON.stringify(
            {
              name,
              description: asString(args.description),
              parent: asString(args.parent),
              software_component: asString(args.software_component),
            },
            null,
            2,
          ),
          autoActivated: true,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildActivateIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const objectUrl = asString(args.object_url);
  const objectName = asString(args.object_name)?.toUpperCase();
  const parsed = objectUrl ? parseAdtUrl(objectUrl) : null;
  if (!parsed && !objectName) return null;
  const resolved = parsed ?? { objectType: 'OBJ', objectName: objectName! };
  return {
    kind: 'activate',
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
          autoActivated: true,
        },
        preferHyperfocused,
        false,
      ),
    ],
  };
}

function buildActivateMultipleIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const rawObjects = Array.isArray(args.objects) ? args.objects : [];
  const targets: ObjectTargetSpec[] = [];
  for (const item of rawObjects) {
    if (typeof item === 'string') {
      const { kind, name } = parseTargetPair(item);
      if (kind && name) {
        targets.push(
          makeTargetSpec(
            serverName,
            { objectType: kind, objectName: name, autoActivated: true },
            preferHyperfocused,
            false,
          ),
        );
      }
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const url = asString(rec.url);
      const name = asString(rec.name)?.toUpperCase();
      const parsed = url ? parseAdtUrl(url) : null;
      const resolved = parsed ?? (name ? { objectType: 'OBJ', objectName: name } : null);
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
              autoActivated: true,
            },
            preferHyperfocused,
            false,
          ),
        );
      }
    }
  }
  if (targets.length === 0) return null;
  return {
    kind: 'activate',
    rawToolName,
    targets,
  };
}

function buildDeployFromFileIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const filePath = asString(args.file_path);
  if (!filePath) return null;
  const parsed = parseAbapGitFilename(filePath);
  if (!parsed) return null;
  return {
    kind: 'edit',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: parsed.objectType,
          objectName: parsed.objectName,
          includeType: parsed.includeType,
          autoActivated: true,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildSetTextElementsIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
  autoActivated: boolean,
): WriteIntent | null {
  const program = (asString(args.program) ?? asString(args.program_name) ?? '').toUpperCase();
  if (!program) return null;
  const language = asString(args.language);
  const fallbackObj =
    args.texts !== undefined
      ? { program, language: language ?? 'default', texts: args.texts }
      : {
          program,
          language: language ?? 'default',
          text_symbols: args.text_symbols ?? null,
          selection_texts: args.selection_texts ?? null,
          heading_texts: args.heading_texts ?? null,
        };
  return {
    kind: 'edit',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: 'TEXT',
          objectName: program,
          language,
          fallbackSource: JSON.stringify(fallbackObj, null, 2),
          autoActivated,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function resolveObjectIdentity(args: Record<string, unknown>): ParsedAdtUrl | null {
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
      parent: asString(args.parent)?.toUpperCase(),
    };
  }
  return null;
}

function buildCloneObjectIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const objType = normalizeObjectType(asString(args.object_type) ?? 'OBJ');
  const targetName = (asString(args.target_name) ?? asString(args.new_name) ?? '').toUpperCase();
  if (objType === 'OBJ' || !targetName) return null;
  return {
    kind: 'create',
    rawToolName,
    targets: [
      makeTargetSpec(
        serverName,
        {
          objectType: objType,
          objectName: targetName,
          parent: asString(args.parent)?.toUpperCase(),
          fallbackSource: '',
          autoActivated: false,
          transport: asString(args.transport),
          opKind: 'create',
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildMoveObjectIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const id = resolveObjectIdentity(args);
  if (!id) return null;
  const targetPkg = asString(args.target_package) ?? asString(args.package);
  return {
    kind: 'edit',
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
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildRenameObjectIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const oldId = resolveObjectIdentity(args);
  const newName = (asString(args.new_name) ?? asString(args.target_name) ?? '').toUpperCase();
  if (!oldId && !newName) return null;

  const objType = oldId?.objectType ?? normalizeObjectType(asString(args.object_type) ?? 'OBJ');
  if (objType === 'OBJ') return null;
  const transport = asString(args.transport);
  const targets: ObjectTargetSpec[] = [];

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
          opKind: 'delete',
        },
        preferHyperfocused,
      ),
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
          fallbackSource: '',
          autoActivated: true,
          transport,
          opKind: 'create',
        },
        preferHyperfocused,
      ),
    );
  }
  if (targets.length === 0) return null;
  return {
    kind: 'edit',
    rawToolName,
    targets,
  };
}

function buildPrettyPrintIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const id = resolveObjectIdentity(args);
  if (!id) return null;
  return {
    kind: 'edit',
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
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildImportFromFileIntent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  preferHyperfocused: boolean,
): WriteIntent | null {
  const filePath = asString(args.file_path) ?? asString(args.path);
  const parsedFromFile = filePath ? parseAbapGitFilename(filePath) : null;
  const id = resolveObjectIdentity(args) ?? parsedFromFile;
  if (!id) return null;
  return {
    kind: 'edit',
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
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function buildUi5Intent(
  serverName: string,
  rawToolName: string,
  args: Record<string, unknown>,
  kind: 'create' | 'edit' | 'delete',
  preferHyperfocused: boolean,
): WriteIntent | null {
  const appName = (asString(args.app_name) ?? asString(args.name) ?? '').toUpperCase();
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
          objectType: 'UI5',
          objectName: appName,
          includeType: relFile,
          fallbackSource:
            kind === 'delete'
              ? undefined
              : content ?? JSON.stringify({ app_name: appName, ...args }, null, 2),
          autoActivated: true,
          transport: asString(args.transport),
        },
        preferHyperfocused,
      ),
    ],
  };
}

function resolveHyperfocusedSapIntent(
  serverName: string,
  args: Record<string, unknown>,
): WriteIntent | null {
  const action = (asString(args.action) ?? '').toLowerCase();
  const targetStr = asString(args.target) ?? '';
  const params = (args.params && typeof args.params === 'object' ? args.params : {}) as Record<string, unknown>;
  const { kind: tKind, name: tName } = parseTargetPair(targetStr);

  if (action === 'edit') {
    if (
      tKind === 'COMPARE_SOURCE' ||
      tKind === 'LOCK' ||
      tKind === 'UNLOCK' ||
      tKind === 'PUBLISH_SERVICE' ||
      tKind === 'UNPUBLISH_SERVICE' ||
      asString(params.type)?.toLowerCase() === 'set_description'
    ) {
      return null;
    }
    if (tKind === 'EDITSOURCE') {
      return buildEditSourceIntent(serverName, 'SAP:edit:EDITSOURCE', params, true, true, false);
    }
    if (tKind === 'UPDATE_SOURCE') {
      return buildEditSourceIntent(serverName, 'SAP:edit:UPDATE_SOURCE', params, true, false, true);
    }
    if (tKind === 'CLAS_INCLUDE') {
      return buildClassIncludeIntent(
        serverName,
        'SAP:edit:CLAS_INCLUDE',
        { ...params, class_name: tName ?? params.class_name },
        true,
        false,
      );
    }
    if (tKind === 'ACTIVATE') {
      return buildActivateIntent(serverName, 'SAP:edit:ACTIVATE', params, true);
    }
    if (tKind === 'ACTIVATE_MULTI') {
      return buildActivateMultipleIntent(serverName, 'SAP:edit:ACTIVATE_MULTI', params, true);
    }
    if (tKind === 'ACTIVATE_PACKAGE') {
      return {
        kind: 'activate-package',
        rawToolName: 'SAP:edit:ACTIVATE_PACKAGE',
        targets: [],
        packageName: (asString(params.package) ?? asString(params.package_name) ?? tName)?.toUpperCase(),
      };
    }
    const pType = asString(params.type)?.toLowerCase();
    if (pType === 'write_program') {
      return buildWriteProgramIntent(serverName, 'SAP:edit:write_program', params, true, false);
    }
    if (pType === 'write_class') {
      return buildWriteClassIntent(serverName, 'SAP:edit:write_class', params, true, true);
    }
    if (tKind && tName) {
      return buildWriteSourceIntent(
        serverName,
        'SAP:edit',
        { ...params, object_type: tKind, name: tName, mode: 'update' },
        true,
        true,
      );
    }
    return null;
  }

  if (action === 'create') {
    if (tKind === 'PROGRAM') {
      return buildWriteProgramIntent(serverName, 'SAP:create:PROGRAM', params, true, true);
    }
    if (tKind === 'CLASS_WITH_TESTS') {
      return buildCreateClassWithTestsIntent(serverName, 'SAP:create:CLASS_WITH_TESTS', params, true, true);
    }
    if (tKind === 'CLAS_TEST_INCLUDE') {
      return buildClassIncludeIntent(serverName, 'SAP:create:CLAS_TEST_INCLUDE', params, true, true);
    }
    if (tKind === 'OBJECT') {
      return buildCreateObjectIntent(serverName, 'SAP:create:OBJECT', params, true);
    }
    if (tKind === 'TABL') {
      return buildCreateTableIntent(
        serverName,
        'SAP:create:TABL',
        { ...params, name: tName ?? params.name },
        true,
      );
    }
    if (tKind === 'STRUCT' || tKind === 'APPEND') {
      const source = asString(params.source);
      const objName = tName ?? asString(params.name)?.toUpperCase() ?? extractDdlObjectName(source);
      if (!objName) return null;
      return {
        kind: 'create',
        rawToolName: `SAP:create:${tKind}`,
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: 'STRU',
              objectName: objName,
              fallbackSource: source ?? '',
              autoActivated: true,
              transport: asString(params.transport),
            },
            true,
          ),
        ],
      };
    }
    if (tKind === 'DOMA' || tKind === 'DTEL') {
      const objName = tName ?? asString(params.name)?.toUpperCase();
      if (!objName) return null;
      return {
        kind: 'create',
        rawToolName: `SAP:create:${tKind}`,
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: tKind,
              objectName: objName,
              fallbackSource: JSON.stringify({ type: tKind, name: objName, ...params }, null, 2),
              autoActivated: true,
              transport: asString(params.transport),
            },
            true,
          ),
        ],
      };
    }
    if (tKind === 'ENHO' || tKind === 'BADI_IMPL') {
      const objName = tName ?? asString(params.name)?.toUpperCase();
      if (!objName) return null;
      const source = asString(params.source);
      return {
        kind: 'create',
        rawToolName: `SAP:create:${tKind}`,
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: 'ENHO',
              objectName: objName,
              fallbackSource: source ?? JSON.stringify({ type: tKind, name: objName, ...params }, null, 2),
              autoActivated: Boolean(source || tKind === 'BADI_IMPL'),
              transport: asString(params.transport),
            },
            true,
          ),
        ],
      };
    }
    if (tKind === 'DEVC') {
      return buildCreatePackageIntent(
        serverName,
        'SAP:create:DEVC',
        { ...params, name: tName ?? params.name },
        true,
      );
    }
    if (tKind === 'CLONE') {
      return buildCloneObjectIntent(serverName, 'SAP:create:CLONE', params, true);
    }
    return null;
  }

  if (action === 'delete') {
    if (tKind === 'UI5_FILE' || tKind === 'UI5_APP') {
      return buildUi5Intent(
        serverName,
        `SAP:delete:${tKind}`,
        { ...params, app_name: tName ?? params.app_name },
        'delete',
        true,
      );
    }
    if (tKind === 'OBJECT') {
      return buildDeleteObjectIntent(serverName, 'SAP:delete:OBJECT', params, true);
    }
    if (tKind && tName) {
      return {
        kind: 'delete',
        rawToolName: 'SAP:delete',
        targets: [
          makeTargetSpec(
            serverName,
            {
              objectType: tKind,
              objectName: tName,
              parent: asString(params.parent)?.toUpperCase(),
              transport: asString(params.transport),
            },
            true,
          ),
        ],
      };
    }
    return null;
  }

  if (action === 'i18n') {
    if (params.dry_run === true) return null;
    const op = (asString(params.op) ?? '').toLowerCase();
    if (op === 'texts_set') {
      return buildSetTextElementsIntent(
        serverName,
        'SAP:i18n:texts_set',
        { ...params, program_name: tName ?? params.program_name },
        true,
        true,
      );
    }
    if (op === 'write_message_texts') {
      return buildWriteMessageClassTextsIntent(
        serverName,
        'SAP:i18n:write_message_texts',
        { ...params, name: tName ?? params.name },
        true,
      );
    }
    return null;
  }

  if (action === 'system') {
    const pType = asString(params.type)?.toLowerCase();
    if (pType === 'deploy_from_file' || tKind === 'DEPLOY_FROM_FILE') {
      return buildDeployFromFileIntent(serverName, 'SAP:system:deploy_from_file', params, true);
    }
    if (pType === 'import_from_file' || tKind === 'IMPORT_FROM_FILE') {
      return buildImportFromFileIntent(serverName, 'SAP:system:import_from_file', params, true);
    }
    if (pType === 'rename' || tKind === 'RENAME') {
      return buildRenameObjectIntent(serverName, 'SAP:system:rename', params, true);
    }
    if (pType === 'move' || tKind === 'MOVE') {
      return buildMoveObjectIntent(serverName, 'SAP:system:move', params, true);
    }
    if (pType === 'pretty_print' || tKind === 'PRETTY_PRINT') {
      return buildPrettyPrintIntent(serverName, 'SAP:system:pretty_print', params, true);
    }
    return null;
  }

  return null;
}

function extractPackageName(args: Record<string, unknown>): string | undefined {
  return (asString(args.package) ?? asString(args.package_name) ?? asString(args.target_package))?.toUpperCase();
}

function finalizeIntent(intent: WriteIntent | null, args: Record<string, unknown>): WriteIntent | null {
  if (!intent) return null;
  const pkg = intent.packageName?.toUpperCase() ?? extractPackageName(args);
  const disableAutoActivate = args.activate === false || args.activate === 'false';
  for (const t of intent.targets) {
    if (!t.packageName && pkg) t.packageName = pkg;
    if (disableAutoActivate && t.autoActivated) t.autoActivated = false;
  }
  if (!intent.packageName && pkg) {
    intent.packageName = pkg;
  }
  return intent;
}

export function resolveWriteIntent(
  serverName: string,
  rawToolName: string,
  rawArgs: unknown,
): WriteIntent | null {
  const args = (rawArgs && typeof rawArgs === 'object' ? rawArgs : {}) as Record<string, unknown>;

  if (rawToolName === 'SAP') {
    const params = (args.params && typeof args.params === 'object' ? args.params : {}) as Record<string, unknown>;
    return finalizeIntent(resolveHyperfocusedSapIntent(serverName, args), params);
  }

  let intent: WriteIntent | null = null;
  switch (rawToolName) {
    case 'EditSource':
      intent = buildEditSourceIntent(serverName, rawToolName, args, false, true, false);
      break;
    case 'UpdateSource':
      intent = buildEditSourceIntent(serverName, rawToolName, args, false, false, true);
      break;
    case 'WriteSource':
      intent = buildWriteSourceIntent(serverName, rawToolName, args, false, true);
      break;
    case 'WriteProgram':
      intent = buildWriteProgramIntent(serverName, rawToolName, args, false, false);
      break;
    case 'CreateAndActivateProgram':
      intent = buildWriteProgramIntent(serverName, rawToolName, args, false, true);
      break;
    case 'WriteClass':
      intent = buildWriteClassIntent(serverName, rawToolName, args, false, true);
      break;
    case 'CreateClassWithTests':
      intent = buildCreateClassWithTestsIntent(serverName, rawToolName, args, false, true);
      break;
    case 'UpdateClassInclude':
      intent = buildClassIncludeIntent(serverName, rawToolName, args, false, false);
      break;
    case 'CreateTestInclude':
      intent = buildClassIncludeIntent(serverName, rawToolName, args, false, true);
      break;
    case 'CreateObject':
      intent = buildCreateObjectIntent(serverName, rawToolName, args, false);
      break;
    case 'DeleteObject':
      intent = buildDeleteObjectIntent(serverName, rawToolName, args, false);
      break;
    case 'WriteMessageClassTexts':
      intent = buildWriteMessageClassTextsIntent(serverName, rawToolName, args, false);
      break;
    case 'CreateTable':
      intent = buildCreateTableIntent(serverName, rawToolName, args, false);
      break;
    case 'CreatePackage':
      intent = buildCreatePackageIntent(serverName, rawToolName, args, false);
      break;
    case 'SetTextElements':
      intent = buildSetTextElementsIntent(serverName, rawToolName, args, false, false);
      break;
    case 'Activate':
      intent = buildActivateIntent(serverName, rawToolName, args, false);
      break;
    case 'ActivateMultiple':
      intent = buildActivateMultipleIntent(serverName, rawToolName, args, false);
      break;
    case 'ActivatePackage':
      intent = {
        kind: 'activate-package',
        rawToolName,
        targets: [],
        packageName: (asString(args.package) ?? asString(args.package_name))?.toUpperCase(),
      };
      break;
    case 'DeployFromFile':
      intent = buildDeployFromFileIntent(serverName, rawToolName, args, false);
      break;
    case 'ImportFromFile':
      intent = buildImportFromFileIntent(serverName, rawToolName, args, false);
      break;
    case 'CloneObject':
      intent = buildCloneObjectIntent(serverName, rawToolName, args, false);
      break;
    case 'MoveObject':
      intent = buildMoveObjectIntent(serverName, rawToolName, args, false);
      break;
    case 'RenameObject':
      intent = buildRenameObjectIntent(serverName, rawToolName, args, false);
      break;
    case 'PrettyPrint':
      intent = buildPrettyPrintIntent(serverName, rawToolName, args, false);
      break;
    case 'UI5CreateApp':
      intent = buildUi5Intent(serverName, rawToolName, args, 'create', false);
      break;
    case 'UI5UploadFile':
      intent = buildUi5Intent(serverName, rawToolName, args, 'edit', false);
      break;
    case 'UI5DeleteFile':
    case 'UI5DeleteApp':
      intent = buildUi5Intent(serverName, rawToolName, args, 'delete', false);
      break;
    default:
      intent = null;
  }
  return finalizeIntent(intent, args);
}
