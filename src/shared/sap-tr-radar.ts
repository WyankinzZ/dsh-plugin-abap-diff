import { diffLines } from 'diff';
import type {
  SapTransportDetail,
  SapTransportObject,
  SapTrDependencyRef,
  SapTrRadarFinding,
  SapTrRadarObjectDiff,
  SapTrRadarResult,
} from './types.ts';

const CUSTOM_NAME_RE = /^(?:Z|Y|\/[A-Z0-9_]+\/)[A-Z0-9_/$]*$/i;

/**
 * Exclude CSPC / FHSW standard local ABAP variable/type prefixes so local symbols
 * like `lv_zflag`, `lt_zdata`, `gty_zitem`, `p_zbtype`, `cns_zid001` are never misclassified as DDIC objects.
 */
const LOCAL_SYMBOL_PREFIX_RE = /^(?:LV|LS|LT|GV|GS|GT|TY|LTY|GTY|P|S|CNS|C|LC|GC|FS|LR|GR|LO|GO|IV|IS|IT|EV|ES|ET|CV|CS|CT)_/i;

const ABAP_BUILTIN_TYPES = new Set([
  'STRING',
  'XSTRING',
  'I',
  'INT1',
  'INT2',
  'INT4',
  'INT8',
  'F',
  'P',
  'C',
  'N',
  'D',
  'T',
  'X',
  'ABAP_BOOL',
  'SYST',
  'SY',
  'BAPIRET2',
  'BAPIRET2_T',
]);

export function isCustomSapIdentifier(name: string): boolean {
  const clean = name.trim().toUpperCase();
  if (clean.length < 3 || ABAP_BUILTIN_TYPES.has(clean)) return false;
  if (!CUSTOM_NAME_RE.test(clean)) return false;
  if (LOCAL_SYMBOL_PREFIX_RE.test(clean)) return false;
  return true;
}

function stripInlineCommentPreservingStrings(line: string): string {
  let inSingle = false;
  let inBacktick = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inBacktick) {
      if (inSingle && line[i + 1] === "'") {
        i += 1;
        continue;
      }
      inSingle = !inSingle;
    } else if (ch === '`' && !inSingle) {
      inBacktick = !inBacktick;
    } else if (ch === '"' && !inSingle && !inBacktick) {
      return line.slice(0, i);
    }
  }
  return line;
}

function stripStringLiterals(code: string): string {
  return code
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/`(?:``|[^`])*`/g, '``')
    .replace(/\|[^|]*\|/g, '||');
}

/**
 * Extracts custom `Z* / Y* / /NS/*` DDIC tables, table fields, structures/data elements,
 * function modules, classes, interfaces, includes, and T100 messages referenced by an ABAP source file.
 */
export function extractAbapCustomDependencies(
  sourceText: string,
  owner: { objectType: string; objectName: string },
): SapTrDependencyRef[] {
  const selfName = owner.objectName.trim().toUpperCase();
  const lines = sourceText.split(/\r?\n/);

  // Pass 1: Collect locally declared TYPES, DATA, TABLES, PARAMETERS, SELECT-OPTIONS, FORM args, and struct->DDIC bindings
  const localDeclaredSymbols = new Set<string>();
  const varToCustomStruct = new Map<string, string>();
  const sqlAliasToCustomTable = new Map<string, string>();

  for (const rawLine of lines) {
    const trimStart = rawLine.trimStart();
    if (!trimStart || rawLine.startsWith('*') || trimStart.startsWith('"')) continue;
    const noComment = stripInlineCommentPreservingStrings(trimStart);
    const noStrings = stripStringLiterals(noComment);

    for (const m of noStrings.matchAll(/\bTYPES\s*:\s*(?:BEGIN\s+OF\s+)?([A-Za-z0-9_]+)/gi)) {
      localDeclaredSymbols.add(m[1].toUpperCase());
    }
    for (const m of noStrings.matchAll(/\bTYPES\s+(?:BEGIN\s+OF\s+)?([A-Za-z0-9_]+)/gi)) {
      localDeclaredSymbols.add(m[1].toUpperCase());
    }
    for (const m of noStrings.matchAll(/\b(?:DATA|CLASS-DATA|STATICS|CONSTANTS|PARAMETERS|SELECT-OPTIONS)\s*:?\s*([A-Za-z0-9_]+)/gi)) {
      localDeclaredSymbols.add(m[1].toUpperCase());
    }
    for (const m of noStrings.matchAll(/\b([A-Za-z0-9_]+)\s+TYPE\s+(?:STANDARD\s+TABLE\s+OF\s+|HASHED\s+TABLE\s+OF\s+|SORTED\s+TABLE\s+OF\s+|TABLE\s+OF\s+)?([A-Za-z0-9_/]+)/gi)) {
      const varName = m[1].toUpperCase();
      const typeName = m[2].toUpperCase();
      if (isCustomSapIdentifier(typeName)) {
        varToCustomStruct.set(varName, typeName);
      }
    }
    for (const m of noStrings.matchAll(/\b(?:FROM|JOIN)\s+([A-Za-z0-9_/]+)\s+AS\s+([A-Za-z0-9_]+)/gi)) {
      const tbl = m[1].toUpperCase();
      const alias = m[2].toUpperCase();
      if (isCustomSapIdentifier(tbl)) {
        sqlAliasToCustomTable.set(alias, tbl);
      }
    }
  }

  const refs: SapTrDependencyRef[] = [];
  const seen = new Set<string>();

  const pushRef = (
    refType: SapTrDependencyRef['refType'],
    refNameRaw: string,
    line: number,
    snippet: string,
    subNameRaw?: string,
  ) => {
    const refName = refNameRaw.trim().toUpperCase();
    const subName = subNameRaw?.trim().toUpperCase();
    if (!refName || refName === selfName) return;
    if (refType !== 'MSAG_MSG' && !isCustomSapIdentifier(refName)) return;
    if (refType !== 'FUNC' && refType !== 'MSAG_MSG' && localDeclaredSymbols.has(refName)) return;

    const dedupKey = `${refType}::${refName}::${subName || ''}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    refs.push({
      refType,
      refName,
      ...(subName ? { subName } : {}),
      usedByObject: selfName,
      usedByType: owner.objectType.trim().toUpperCase() || 'PROG',
      line,
      codeSnippet: snippet.trim().slice(0, 140),
    });
  };

  // Pass 2: Extract external references with exact line numbers
  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNo = idx + 1;
    const rawLine = lines[idx] ?? '';
    const trimStart = rawLine.trimStart();
    if (!trimStart || rawLine.startsWith('*') || trimStart.startsWith('"')) continue;

    const codeWithStrings = stripInlineCommentPreservingStrings(trimStart);
    const codeNoStrings = stripStringLiterals(codeWithStrings);

    // 1. CALL FUNCTION 'Z...'
    for (const m of codeWithStrings.matchAll(/\bCALL\s+FUNCTION\s+'([A-Za-z0-9_/]+)'/gi)) {
      pushRef('FUNC', m[1], lineNo, trimStart);
    }

    // 2. MESSAGE e024(zsd) or MESSAGE ID 'ZSD' TYPE 'E' NUMBER '024'
    for (const m of codeWithStrings.matchAll(/\bMESSAGE\s+[A-Za-z](\d{3})\(([A-Za-z0-9_/]+)\)/gi)) {
      const msgNo = m[1];
      const msgClass = m[2].toUpperCase();
      if (/^(?:Z|Y|\/)/i.test(msgClass)) {
        pushRef('MSAG_MSG', msgClass, lineNo, trimStart, msgNo);
      }
    }
    for (const m of codeWithStrings.matchAll(/\bMESSAGE\s+ID\s+'([A-Za-z0-9_/]+)'\s+TYPE\s+'[A-Za-z]'\s+NUMBER\s+'(\d{3})'/gi)) {
      const msgClass = m[1].toUpperCase();
      const msgNo = m[2];
      if (/^(?:Z|Y|\/)/i.test(msgClass)) {
        pushRef('MSAG_MSG', msgClass, lineNo, trimStart, msgNo);
      }
    }

    // 3. INCLUDE zinc_...
    for (const m of codeNoStrings.matchAll(/^\s*INCLUDE\s+([A-Za-z0-9_/]+)\s*\./gi)) {
      pushRef('INCL', m[1], lineNo, trimStart);
    }

    // 4. PERFORM frm IN PROGRAM zprog
    for (const m of codeNoStrings.matchAll(/\bIN\s+PROGRAM\s+([A-Za-z0-9_/]+)/gi)) {
      pushRef('PROG', m[1], lineNo, trimStart);
    }

    // 5. Classes & Interfaces: TYPE REF TO zcl / zif, zcl=>method, NEW zcl(
    for (const m of codeNoStrings.matchAll(/\bTYPE\s+REF\s+TO\s+([A-Za-z0-9_/]+)/gi)) {
      const name = m[1].toUpperCase();
      pushRef(/^ZIF_|^YIF_|\/IF_/i.test(name) ? 'INTF' : 'CLAS', name, lineNo, trimStart);
    }
    for (const m of codeNoStrings.matchAll(/\b([A-Za-z0-9_/]+)=>/g)) {
      const name = m[1].toUpperCase();
      pushRef(/^ZIF_|^YIF_|\/IF_/i.test(name) ? 'INTF' : 'CLAS', name, lineNo, trimStart);
    }
    for (const m of codeNoStrings.matchAll(/\bNEW\s+([A-Za-z0-9_/]+)\s*\(/gi)) {
      pushRef('CLAS', m[1], lineNo, trimStart);
    }

    // 6. SQL Tables: FROM ztab, JOIN ztab, INSERT/MODIFY/UPDATE/DELETE ztab, TABLES ztab
    for (const m of codeNoStrings.matchAll(/\b(?:FROM|JOIN)\s+([A-Za-z0-9_/]+)/gi)) {
      const tbl = m[1].toUpperCase();
      if (!['TABLE', 'DATABASE', 'MEMORY', 'SHARED', 'INTERNAL'].includes(tbl)) {
        pushRef('TABL', tbl, lineNo, trimStart);
      }
    }
    for (const m of codeNoStrings.matchAll(/^\s*(?:MODIFY|INSERT|UPDATE|DELETE\s+FROM)\s+([A-Za-z0-9_/]+)/gi)) {
      const tbl = m[1].toUpperCase();
      if (!['TABLE', 'SCREEN', 'LINES', 'ADJACENT'].includes(tbl)) {
        pushRef('TABL', tbl, lineNo, trimStart);
      }
    }
    for (const m of codeNoStrings.matchAll(/^\s*TABLES\s*:?\s*([A-Za-z0-9_/]+)/gi)) {
      pushRef('TABL', m[1], lineNo, trimStart);
    }

    // 7. DDIC Types / Structures / Data Elements: TYPE [TABLE OF] zstru_or_dtel
    for (const m of codeNoStrings.matchAll(/\b(?:TYPE|LIKE)\s+(?:(?:STANDARD|SORTED|HASHED)\s+TABLE\s+OF\s+|TABLE\s+OF\s+|LINE\s+OF\s+)?([A-Za-z0-9_/]+)/gi)) {
      const tName = m[1].toUpperCase();
      if (tName !== 'REF' && tName !== 'RANGE') {
        pushRef('TABL', tName, lineNo, trimStart);
      }
    }

    // 8. Custom Z*/Y* Fields on Custom Tables/Structures (`ls_zlog-zbatch_src` or `a~zbatch_src` or `ztab~zfield`)
    for (const m of codeNoStrings.matchAll(/\b([A-Za-z0-9_/]+)[~-]([A-Za-z0-9_]+)\b/g)) {
      const base = m[1].toUpperCase();
      const fld = m[2].toUpperCase();
      const resolvedTable =
        varToCustomStruct.get(base) ||
        sqlAliasToCustomTable.get(base) ||
        (isCustomSapIdentifier(base) && !localDeclaredSymbols.has(base) ? base : undefined);
      if (resolvedTable && /^(?:Z|Y)/i.test(fld) && fld.length >= 3) {
        pushRef('TABL_FIELD', resolvedTable, lineNo, trimStart, fld);
      }
    }
  }

  return refs;
}

function collectTrManifestObjects(trDetail: SapTransportDetail): SapTransportObject[] {
  const all: SapTransportObject[] = [];
  const seen = new Set<string>();
  const push = (o: SapTransportObject) => {
    const k = `${o.objectType.toUpperCase()}::${o.objectName.toUpperCase()}`;
    if (seen.has(k)) return;
    seen.add(k);
    all.push({ ...o, objectType: o.objectType.toUpperCase(), objectName: o.objectName.toUpperCase() });
  };
  for (const o of trDetail.objects ?? []) push(o);
  for (const t of trDetail.tasks ?? []) {
    for (const o of t.objects ?? []) push(o);
  }
  return all;
}

function buildCompactDiffExcerpt(devSrc: string, targetSrc: string): {
  additions: number;
  deletions: number;
  devExcerpt?: string;
  targetExcerpt?: string;
} {
  if (devSrc === targetSrc) {
    return { additions: 0, deletions: 0 };
  }
  const parts = diffLines(targetSrc, devSrc);
  let additions = 0;
  let deletions = 0;
  const addedSnippets: string[] = [];
  const deletedSnippets: string[] = [];

  for (const p of parts) {
    const lines = p.value.replace(/\r?\n$/, '').split(/\r?\n/).filter((l) => l.length > 0 || p.count);
    const count = p.count ?? lines.length;
    if (p.added) {
      additions += count;
      for (const l of lines) {
        if (addedSnippets.length < 8 && l.trim()) addedSnippets.push(`+ ${l}`);
      }
    } else if (p.removed) {
      deletions += count;
      for (const l of lines) {
        if (deletedSnippets.length < 8 && l.trim()) deletedSnippets.push(`- ${l}`);
      }
    }
  }

  return {
    additions,
    deletions,
    ...(addedSnippets.length > 0 ? { devExcerpt: addedSnippets.join('\n') } : {}),
    ...(deletedSnippets.length > 0 ? { targetExcerpt: deletedSnippets.join('\n') } : {}),
  };
}

export interface EvaluateTrRadarInput {
  trDetail: SapTransportDetail;
  sourceServer: string;
  targetServer?: string;
  devSources: Array<{ objectType: string; objectName: string; sourceText: string }>;
  /** Keyed by `TYPE:NAME` or `NAME` */
  targetSources?: Record<string, string | null>;
  /** Set of uppercase object names currently inactive in DEV */
  inactiveObjectsInDev?: Set<string>;
  /** Keyed by uppercase object name -> `{ devPackage }` from DEV TADIR */
  devPackages?: Record<string, string>;
  /** Keyed by uppercase object name (or `TABL:FIELD`) -> other modifiable TR locks in DEV */
  devOpenLocks?: Record<string, Array<{ trkorr: string; owner?: string }>>;
  /** Keyed by `REF_TYPE:NAME` (e.g. `TABL:ZSDTI005_LOG`, `TABL_FIELD:ZSDTI005_LOG.ZBATCH_SRC`, `FUNC:ZFM`, `MSAG_MSG:ZSD.024`) */
  targetExists?: Record<string, boolean>;
  /** Optional hotfix warning notes keyed by objectName */
  hotfixNotes?: Record<string, string>;
  durationMs?: number;
  isDemo?: boolean;
}

/**
 * Evaluates all 3 pre-flight layers for a Transport Request (TR):
 * 1. Missing custom dependencies in Target (QAS) & `$TMP` local package bombs
 * 2. Unactivated edits & concurrent open TR locks in Source (DEV)
 * 3. Cross-system active source diff & hotfix overwrite risk (`DEV vs QAS`)
 */
export function evaluateTrPreFlightRadar(input: EvaluateTrRadarInput): SapTrRadarResult {
  const trkorr = input.trDetail.trkorr.trim().toUpperCase();
  const manifest = collectTrManifestObjects(input.trDetail);

  const trObjectNames = new Set<string>();
  const trTypedKeys = new Set<string>();
  for (const obj of manifest) {
    trObjectNames.add(obj.objectName);
    trTypedKeys.add(`${obj.objectType}:${obj.objectName}`);
  }

  const findings: SapTrRadarFinding[] = [];
  let findingSeq = 0;
  const nextId = () => `tr-find-${++findingSeq}`;

  // 1. Check inactive status & concurrent TR locks & DEV vs Target source diffs on TR objects themselves
  const devSourceMap = new Map<string, { objectType: string; objectName: string; sourceText: string }>();
  for (const s of input.devSources) {
    devSourceMap.set(s.objectName.toUpperCase(), {
      objectType: s.objectType.toUpperCase(),
      objectName: s.objectName.toUpperCase(),
      sourceText: s.sourceText,
    });
  }

  const objectDiffs: SapTrRadarObjectDiff[] = [];

  for (const obj of manifest) {
    const objName = obj.objectName;
    const objType = obj.objectType;
    const hasInactive = Boolean(input.inactiveObjectsInDev?.has(objName));
    const otherLocks = (input.devOpenLocks?.[objName] ?? []).filter((l) => l.trkorr.toUpperCase() !== trkorr);

    if (hasInactive) {
      findings.push({
        id: nextId(),
        kind: 'inactive_in_dev',
        severity: 'blocker',
        title: `${objType} ${objName} 在 ${input.sourceServer} 存在未激活草稿`,
        detail: `请求内对象 ${objName} 当前存在未激活修改，若直接释放将导出旧激活版本或引发语法不一致。`,
        refType: objType,
        refName: objName,
        remediation: `先在 ${input.sourceServer} 激活 ${objName} 并执行语法检查后再释放请求。`,
      });
    }

    if (otherLocks.length > 0) {
      const lockDesc = otherLocks
        .map((l) => `${l.trkorr}${l.owner ? ` (${l.owner})` : ''}`)
        .join(', ');
      findings.push({
        id: nextId(),
        kind: 'concurrent_tr_lock',
        severity: 'warning',
        title: `${objType} ${objName} 同时存在于其他未释放请求`,
        detail: `检测到交叉修改请求：${lockDesc}。若传输顺序倒挂，可能覆盖对方的代码或结构变更。`,
        refType: objType,
        refName: objName,
        lockedInTr: otherLocks[0].trkorr,
        lockedByOwner: otherLocks[0].owner,
        remediation: `传输前与 ${otherLocks[0].owner || '相关开发'} 确认合并或按先后顺序导入 ${input.targetServer || '目标系统'}。`,
      });
    }

    const devEntry = devSourceMap.get(objName);
    if (!devEntry) {
      objectDiffs.push({
        objectType: objType,
        objectName: objName,
        statusInTarget: 'not_code',
        additions: 0,
        deletions: 0,
        ...(hasInactive ? { hasInactiveInDev: true } : {}),
        ...(otherLocks.length > 0 ? { otherOpenTrs: otherLocks } : {}),
      });
      continue;
    }

    if (!input.targetServer || !input.targetSources) {
      objectDiffs.push({
        objectType: objType,
        objectName: objName,
        statusInTarget: 'modified',
        additions: devEntry.sourceText.split(/\r?\n/).length,
        deletions: 0,
        ...(hasInactive ? { hasInactiveInDev: true } : {}),
        ...(otherLocks.length > 0 ? { otherOpenTrs: otherLocks } : {}),
      });
      continue;
    }

    const targetRaw =
      input.targetSources[`${objType}:${objName}`] !== undefined
        ? input.targetSources[`${objType}:${objName}`]
        : input.targetSources[objName];

    if (targetRaw === null || targetRaw === undefined) {
      const lineCnt = devEntry.sourceText.split(/\r?\n/).length;
      objectDiffs.push({
        objectType: objType,
        objectName: objName,
        statusInTarget: 'new_in_target',
        additions: lineCnt,
        deletions: 0,
        ...(hasInactive ? { hasInactiveInDev: true } : {}),
        ...(otherLocks.length > 0 ? { otherOpenTrs: otherLocks } : {}),
      });
    } else {
      const diff = buildCompactDiffExcerpt(devEntry.sourceText, targetRaw);
      const hotfixNote = input.hotfixNotes?.[objName];
      const isHotfixRisk = Boolean(hotfixNote) || (diff.deletions > 0 && otherLocks.length > 0);
      const statusInTarget: SapTrRadarObjectDiff['statusInTarget'] =
        diff.additions === 0 && diff.deletions === 0
          ? 'identical'
          : isHotfixRisk
            ? 'hotfix_overwrite_risk'
            : 'modified';

      if (isHotfixRisk && diff.deletions > 0) {
        findings.push({
          id: nextId(),
          kind: 'target_drift',
          severity: 'warning',
          title: `${objName} 传输将删除 ${input.targetServer} 现行 ${diff.deletions} 行代码`,
          detail:
            hotfixNote ||
            `${input.targetServer} 现行激活版中存在 ${diff.deletions} 行在本次 DEV 版本中被移除/改写，请核对是否包含紧急热修逻辑。`,
          refType: objType,
          refName: objName,
          ...(diff.targetExcerpt ? { codeSnippet: diff.targetExcerpt } : {}),
          remediation: `展开下方「跨系统代码对比」核对被移除的 ${diff.deletions} 行是否需要保留。`,
        });
      }

      objectDiffs.push({
        objectType: objType,
        objectName: objName,
        statusInTarget,
        additions: diff.additions,
        deletions: diff.deletions,
        ...(hasInactive ? { hasInactiveInDev: true } : {}),
        ...(otherLocks.length > 0 ? { otherOpenTrs: otherLocks } : {}),
        ...(hotfixNote ? { riskNote: hotfixNote } : {}),
        ...(diff.devExcerpt ? { devExcerpt: diff.devExcerpt } : {}),
        ...(diff.targetExcerpt ? { targetExcerpt: diff.targetExcerpt } : {}),
      });
    }
  }

  // 2. Extract and verify all custom Z*/Y* dependencies across all DEV code objects in the TR
  const allRefs: SapTrDependencyRef[] = [];
  const seenGlobalRef = new Set<string>();
  for (const src of input.devSources) {
    const extracted = extractAbapCustomDependencies(src.sourceText, {
      objectType: src.objectType,
      objectName: src.objectName,
    });
    for (const r of extracted) {
      const k = `${r.refType}::${r.refName}::${r.subName || ''}`;
      if (seenGlobalRef.has(k)) continue;
      seenGlobalRef.add(k);
      allRefs.push(r);
    }
  }

  // Also collect dependencies already referenced in active Target (QAS) sources: if QAS active code already uses it, it exists in QAS
  const activeTargetRefKeys = new Set<string>();
  if (input.targetSources) {
    for (const [k, qasCode] of Object.entries(input.targetSources)) {
      if (!qasCode || k.includes(':')) continue;
      for (const qr of extractAbapCustomDependencies(qasCode, { objectType: 'PROG', objectName: k })) {
        const qKey =
          qr.refType === 'TABL_FIELD' && qr.subName
            ? `TABL_FIELD:${qr.refName}.${qr.subName}`
            : qr.refType === 'MSAG_MSG' && qr.subName
              ? `MSAG_MSG:${qr.refName}.${qr.subName}`
              : `${qr.refType}:${qr.refName}`;
        activeTargetRefKeys.add(qKey);
      }
    }
  }

  const checkedRefs: SapTrRadarResult['checkedRefs'] = [];

  for (const ref of allRefs) {
    const displayRef =
      ref.refType === 'TABL_FIELD' && ref.subName
        ? `${ref.refName}-${ref.subName}`
        : ref.refType === 'MSAG_MSG' && ref.subName
          ? `${ref.refName} ${ref.subName}`
          : ref.refName;

    const lookupKey =
      ref.refType === 'TABL_FIELD' && ref.subName
        ? `TABL_FIELD:${ref.refName}.${ref.subName}`
        : ref.refType === 'MSAG_MSG' && ref.subName
          ? `MSAG_MSG:${ref.refName}.${ref.subName}`
          : `${ref.refType}:${ref.refName}`;

    // Is this dependency carried inside the current TR?
    const inCurrentTr =
      ref.refType === 'TABL_FIELD'
        ? trObjectNames.has(ref.refName)
        : ref.refType === 'MSAG_MSG'
          ? trObjectNames.has(ref.refName) || trTypedKeys.has(`MESS:${ref.refName}${ref.subName || ''}`)
          : trObjectNames.has(ref.refName);

    const devPkg = input.devPackages?.[ref.refName]?.trim().toUpperCase();
    const lockCandidates =
      (ref.subName ? input.devOpenLocks?.[`${ref.refName}.${ref.subName}`] : undefined) ??
      input.devOpenLocks?.[ref.refName] ??
      [];
    const externalLock = lockCandidates.find((l) => l.trkorr.toUpperCase() !== trkorr);

    const explicitTargetFlag = input.targetExists?.[lookupKey];
    const existsInTarget = input.targetExists
      ? explicitTargetFlag !== undefined
        ? explicitTargetFlag
        : activeTargetRefKeys.has(lookupKey) ||
          Boolean(ref.refType !== 'TABL_FIELD' && ref.refType !== 'MSAG_MSG' ? input.targetExists[ref.refName] : false)
      : inCurrentTr;

    checkedRefs.push({
      refType: ref.refType,
      refName: displayRef,
      inCurrentTr,
      existsInTarget,
      ...(devPkg ? { devPackage: devPkg } : {}),
      ...(externalLock?.trkorr ? { lockedInTr: externalLock.trkorr } : {}),
      ...(externalLock?.owner ? { lockedByOwner: externalLock.owner } : {}),
    });

    // Check 2A: $TMP local package bomb!
    if (devPkg === '$TMP') {
      findings.push({
        id: nextId(),
        kind: 'tmp_bomb',
        severity: 'blocker',
        title: `引用了 $TMP 本地对象：${ref.refType} ${displayRef}`,
        detail: `${ref.usedByObject}:L${ref.line} 引用了 ${displayRef}，但该对象在 ${input.sourceServer} 属于本地包 $TMP，永远无法随 TR 传至 ${input.targetServer || '目标系统'}（必报 RC=8 语法错误）。`,
        refType: ref.refType,
        refName: displayRef,
        usedByObject: ref.usedByObject,
        usedByType: ref.usedByType,
        line: ref.line,
        codeSnippet: ref.codeSnippet,
        devPackage: '$TMP',
        remediation: `在 SE80 / ADT 中将 ${ref.refName} 修改开发包为正式传输包并纳入本请求 ${trkorr}。`,
      });
      continue;
    }

    // Check 2B: Missing in Target (QAS) AND NOT included in current TR!
    if (input.targetServer && input.targetExists && !inCurrentTr && !existsInTarget) {
      const lockSuffix = externalLock
        ? `当前锁在 ${externalLock.owner ? `${externalLock.owner} 的` : ''}未释放请求 ${externalLock.trkorr} 中`
        : `当前未包含在本请求 ${trkorr} 内`;
      findings.push({
        id: nextId(),
        kind: 'missing_in_target',
        severity: 'blocker',
        title: `漏传依赖：${displayRef} 在 ${input.targetServer} 不存在`,
        detail: `${ref.usedByObject}:L${ref.line} 使用了 ${ref.refType} ${displayRef}，经核对 ${input.targetServer} 实库尚无此定义，且${lockSuffix}，直接传输会导致 RC=8 激活失败。`,
        refType: ref.refType,
        refName: displayRef,
        usedByObject: ref.usedByObject,
        usedByType: ref.usedByType,
        line: ref.line,
        codeSnippet: ref.codeSnippet,
        ...(devPkg ? { devPackage: devPkg } : {}),
        ...(externalLock?.trkorr ? { lockedInTr: externalLock.trkorr } : {}),
        ...(externalLock?.owner ? { lockedByOwner: externalLock.owner } : {}),
        remediation: externalLock
          ? `先将前置请求 ${externalLock.trkorr} 一并释放传输，或将 ${displayRef} 合并进 ${trkorr}。`
          : `将 ${displayRef} 添加到请求 ${trkorr} 后再释放。`,
      });
    }
  }

  // Sort findings: blockers first, then warnings
  findings.sort((a, b) => {
    const rank = (s: SapTrRadarFinding['severity']) => (s === 'blocker' ? 0 : s === 'warning' ? 1 : 2);
    return rank(a.severity) - rank(b.severity);
  });

  const blockerCount = findings.filter((f) => f.severity === 'blocker').length;
  const warningCount = findings.filter((f) => f.severity === 'warning').length;
  const verdict: SapTrRadarResult['verdict'] =
    blockerCount > 0 ? 'blocked' : warningCount > 0 ? 'warning' : 'safe';

  const headline =
    verdict === 'blocked'
      ? `发现 ${blockerCount} 项传输阻断问题${warningCount > 0 ? ` · ${warningCount} 项代码冲突提醒` : ''}`
      : verdict === 'warning'
        ? `无缺失依赖，存在 ${warningCount} 项跨请求或目标库代码覆盖提醒`
        : `检查通过：${manifest.length} 个对象及 ${checkedRefs.length} 项关联依赖在 ${input.targetServer || '目标系统'} 均已就绪`;

  const summary = `扫描请求 ${trkorr} 内 ${manifest.length} 个对象，提取核对 ${checkedRefs.length} 项自定义依赖（阻断 ${blockerCount} · 预警 ${warningCount}）。`;

  return {
    trkorr,
    ...(input.trDetail.description ? { description: input.trDetail.description } : {}),
    ...(input.trDetail.owner ? { owner: input.trDetail.owner } : {}),
    ...(input.trDetail.statusText ? { statusText: input.trDetail.statusText } : {}),
    sourceServer: input.sourceServer,
    ...(input.targetServer ? { targetServer: input.targetServer } : {}),
    ...(input.isDemo ? { isDemo: true } : {}),
    verdict,
    headline,
    summary,
    objectCount: manifest.length,
    dependenciesChecked: checkedRefs.length,
    blockerCount,
    warningCount,
    findings,
    objectDiffs,
    checkedRefs,
    scannedAt: new Date().toISOString(),
    durationMs: input.durationMs ?? 0,
  };
}
