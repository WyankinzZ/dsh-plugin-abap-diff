import { analyzeInterfacePayloadXray } from '../shared/sap-interface-xray.ts';
import {
  evaluateTrPreFlightRadar,
  extractAbapCustomDependencies,
} from '../shared/sap-tr-radar.ts';
import type {
  SapInterfaceLogPullResult,
  SapInterfaceLogRowItem,
  SapInterfaceXrayResult,
  SapTransportObject,
  SapTrRadarResult,
} from '../shared/types.ts';
import { inspectSapBapi, querySapTableData } from './sap-business.ts';
import {
  getSapTransportDetail,
  listSapInactiveObjects,
  readSapObjectSource,
} from './sap-explorer.ts';

const SAFE_SQL_LITERAL_RE = /^[A-Za-z0-9_./:-]+$/;

function sanitizeSqlLiteral(val: string): string {
  return val.trim().replace(/'/g, "''");
}

function buildSqlInList(values: string[], maxItems = 25): string {
  const unique = [...new Set(values.map((v) => v.trim().toUpperCase()).filter((v) => v && SAFE_SQL_LITERAL_RE.test(v)))].slice(
    0,
    maxItems,
  );
  if (unique.length === 0) return '';
  return unique.map((v) => `'${sanitizeSqlLiteral(v)}'`).join(', ');
}

const KEY_FIELD_CANDIDATES: Record<string, string[]> = {
  BUT000: ['PARTNER'],
  BUT0ID: ['IDNUMBER', 'PARTNER'],
  KNA1: ['KUNNR'],
  LFA1: ['LIFNR'],
  LIKP: ['VBELN'],
  LIPS: ['VBELN', 'POSNR'],
  EKKO: ['EBELN'],
  EKPO: ['EBELN', 'EBELP'],
  MARA: ['MATNR'],
};

/**
 * Live SAP 4-Stage Interface Payload X-Ray:
 * Inspects RFC signature + DDIC structures + ABAP source code + live SAP target tables (read-only).
 */
export async function runSapInterfaceXray(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  input: {
    serverName: string;
    functionName: string;
    payloadText: string;
  },
): Promise<SapInterfaceXrayResult> {
  const serverName = input.serverName.trim();
  const functionName = input.functionName.trim().toUpperCase();
  if (!serverName) throw new Error('请选择 SAP 系统');
  if (!functionName) throw new Error('请输入或选择目标 RFC / 接口函数名');

  const [inspectRes, sourceRes] = await Promise.all([
    inspectSapBapi(ctx, { serverName, functionName }).catch(() => null),
    readSapObjectSource(ctx, {
      serverName,
      objectType: 'FUNC',
      objectName: functionName,
    }).catch(() => null),
  ]);

  const sourceText = sourceRes?.sourceText || '';
  const prelim = analyzeInterfacePayloadXray({
    serverName,
    functionName,
    functionTitle: inspectRes?.description,
    payloadText: input.payloadText,
    inspect: inspectRes,
    sourceText,
  });

  // Probe up to 3 target tables where key values were extracted from the payload
  const tableKeyWheres = new Map<string, string>();
  const tablesToCheck = new Set<string>();
  for (const item of prelim.items) {
    if (item.targetTable) tablesToCheck.add(item.targetTable.toUpperCase());
  }

  for (const tbl of [...tablesToCheck].slice(0, 3)) {
    const candidateKeys = KEY_FIELD_CANDIDATES[tbl] ?? [];
    const predicates: string[] = [];

    for (const kField of candidateKeys) {
      const matchedItem = prelim.items.find(
        (it) =>
          (it.targetTable === tbl && it.targetField === kField) ||
          it.rfcField === kField ||
          (kField === 'PARTNER' && it.rfcField === 'BPHEADER') ||
          (kField === 'VBELN' && it.rfcField === 'DELIV_NUMB') ||
          (kField === 'EBELN' && (it.rfcField === 'PO_NUMBER' || it.rfcField === 'PURCHASEORDER')),
      );
      const val = (matchedItem?.transformedValue || matchedItem?.rawValue || '').trim();
      if (val && SAFE_SQL_LITERAL_RE.test(val)) {
        predicates.push(`${kField} = '${sanitizeSqlLiteral(val)}'`);
        break;
      }
    }

    // Custom Z* table fallback: use first matched non-empty key-like field
    if (predicates.length === 0 && /^(?:Z|Y)/i.test(tbl)) {
      const zKeyItem = prelim.items.find(
        (it) =>
          it.targetTable === tbl &&
          it.targetField &&
          it.rawValue.trim() &&
          SAFE_SQL_LITERAL_RE.test(it.rawValue.trim()),
      );
      if (zKeyItem?.targetField) {
        const val = (zKeyItem.transformedValue || zKeyItem.rawValue).trim();
        predicates.push(`${zKeyItem.targetField} = '${sanitizeSqlLiteral(val)}'`);
      }
    }

    if (predicates.length > 0) {
      tableKeyWheres.set(tbl, predicates.join(' AND '));
    }
  }

  const liveDbRows: Record<string, Array<Record<string, unknown>>> = {};
  await Promise.all(
    [...tableKeyWheres.entries()].map(async ([tbl, whereClause]) => {
      try {
        const qRes = await querySapTableData(ctx, {
          serverName,
          tableName: tbl,
          whereClause,
          maxRows: 5,
        });
        if (qRes.rows && qRes.rows.length > 0) {
          liveDbRows[tbl] = qRes.rows;
        }
      } catch {
        // Non-fatal: table may not exist or user lacks S_TABU_NAM for that table
      }
    }),
  );

  if (Object.keys(liveDbRows).length === 0) {
    return prelim;
  }

  return analyzeInterfacePayloadXray({
    serverName,
    functionName,
    functionTitle: inspectRes?.description,
    payloadText: input.payloadText,
    inspect: inspectRes,
    sourceText,
    liveDbRows,
  });
}

const PAYLOAD_COL_CANDIDATES = [
  'ZJSON',
  'PAYLOAD',
  'REQ_JSON',
  'REQ_DATA',
  'REQUEST',
  'ZDATA',
  'INPUT_DATA',
  'IN_JSON',
  'JSON_STR',
  'XML_STR',
  'BODY',
  'CONTENT',
  'DATA',
];

function pickMatchingColumn(columns: string[], patterns: RegExp[]): string | undefined {
  for (const pat of patterns) {
    const found = columns.find((c) => pat.test(c));
    if (found) return found;
  }
  return undefined;
}

/**
 * Pulls recent rows from a custom `Z*LOG*` interface log table and extracts embedded JSON/XML payloads
 * so the user can click a failed log row without copying/pasting manually.
 */
export async function pullSapInterfaceLogs(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  input: {
    serverName: string;
    logTableName: string;
    whereClause?: string;
    maxRows?: number;
  },
): Promise<SapInterfaceLogPullResult> {
  const serverName = input.serverName.trim();
  const logTableName = input.logTableName.trim().toUpperCase();
  if (!serverName) throw new Error('请选择 SAP 系统');
  if (!logTableName) throw new Error('请输入接口日志表名（如 ZSDTI005_LOG）');

  const maxRows = Math.min(30, Math.max(1, Math.floor(input.maxRows ?? 15)));
  const qRes = await querySapTableData(ctx, {
    serverName,
    tableName: logTableName,
    whereClause: input.whereClause?.trim() || undefined,
    maxRows,
  });

  const colNames = (qRes.columns ?? []).map((c) => c.name.toUpperCase());
  const sampleRows = qRes.rows ?? [];

  // Detect payload column by name priority, then by `{` or `<` cell content inspection
  let payloadCol = '';
  for (const cand of PAYLOAD_COL_CANDIDATES) {
    const exact = colNames.find((c) => c === cand);
    if (exact) {
      payloadCol = exact;
      break;
    }
  }
  if (!payloadCol) {
    payloadCol =
      colNames.find((c) => /(?:JSON|XML|PAYLOAD|REQ|BODY|PACKET)/i.test(c)) ||
      colNames.find((c) =>
        sampleRows.some((r) => {
          const s = String(r[c] ?? '').trim();
          return (s.startsWith('{') && s.endsWith('}')) || (s.startsWith('<') && s.endsWith('>'));
        }),
      ) ||
      '';
  }

  const statusCol = pickMatchingColumn(colNames, [/^(?:ZSTATUS|STATUS|MSGTY|ZTYPE|EV_TYPE|STAT)$/i, /STATUS|TYPE/i]);
  const msgCol = pickMatchingColumn(colNames, [/^(?:ZMSG|MESSAGE|MSG|ERR_MSG|EV_MSG|RETURN_MSG)$/i, /MSG|TEXT/i]);
  const bizTypeCol = pickMatchingColumn(colNames, [/^(?:ZBTYPE|BTYPE|BIZ_TYPE|IF_ID|ZIFID)$/i]);
  const docCol = pickMatchingColumn(colNames, [/^(?:VBELN|EBELN|PARTNER|KUNNR|LIFNR|MATNR|DOCNO|ZDOCNO|KEY1|MSGID)$/i]);
  const fnCol = pickMatchingColumn(colNames, [/^(?:FUNCNAME|FNAME|ZFM|RFC_NAME)$/i]);
  const dateCol = pickMatchingColumn(colNames, [/^(?:ERDAT|CRDAT|DATUM|CPUDT|ZDATE|TIMESTAMP)$/i]);
  const timeCol = pickMatchingColumn(colNames, [/^(?:ERZET|UZEIT|CPUTM|ZTIME)$/i]);

  const rows: SapInterfaceLogRowItem[] = sampleRows.map((raw, idx) => {
    let payloadText = payloadCol ? String(raw[payloadCol] ?? '').trim() : '';
    if (!payloadText || (!payloadText.startsWith('{') && !payloadText.startsWith('<') && !payloadText.startsWith('"'))) {
      // Synthesize JSON from the log table's own columns when the table logs flat structured fields (e.g. ZSDTI005_LOG)
      const flatObj: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(raw)) {
        const ku = k.toUpperCase();
        if (ku === 'MANDT' || v === '' || v === null || v === undefined) continue;
        flatObj[k] = v;
      }
      payloadText = JSON.stringify(flatObj, null, 2);
    }

    const dPart = dateCol && raw[dateCol] ? String(raw[dateCol]).trim() : '';
    const tPart = timeCol && raw[timeCol] ? String(raw[timeCol]).trim() : '';
    const timestamp = [dPart, tPart].filter(Boolean).join(' ') || undefined;

    return {
      id: `${logTableName}-${idx + 1}`,
      ...(timestamp ? { timestamp } : {}),
      ...(bizTypeCol && raw[bizTypeCol] ? { bizType: String(raw[bizTypeCol]).trim() } : {}),
      ...(docCol && raw[docCol] ? { docKey: String(raw[docCol]).trim() } : {}),
      ...(statusCol && raw[statusCol] ? { status: String(raw[statusCol]).trim() } : {}),
      ...(msgCol && raw[msgCol] ? { message: String(raw[msgCol]).trim() } : {}),
      ...(fnCol && raw[fnCol] ? { functionName: String(raw[fnCol]).trim().toUpperCase() } : {}),
      payloadText,
      rawRow: raw,
    };
  });

  return {
    serverName,
    logTableName,
    payloadColumn: payloadCol || '(行字段合成 JSON)',
    rows,
    fetchedAt: new Date().toISOString(),
  };
}

const CODE_TR_TYPES = new Set(['PROG', 'INCL', 'CLAS', 'INTF', 'FUNC', 'REPS']);

function normalizeCodeReadType(trObj: SapTransportObject): string {
  const t = trObj.objectType.toUpperCase();
  if (t === 'REPS') return 'PROG';
  return t;
}

async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Live 3-Layer Transport Request (TR) Pre-Flight Collision & Missing-Dependency Radar:
 * Scans DEV TR manifest -> reads DEV & QAS source -> extracts custom Z/Y dependencies -> verifies TADIR ($TMP),
 * E071/E070 open locks, and QAS DD02L/DD03L/TFDIR/T100 existence.
 */
export async function runSapTrPreFlightRadar(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  input: {
    sourceServer: string;
    targetServer?: string;
    trkorr: string;
  },
): Promise<SapTrRadarResult> {
  const startedAt = Date.now();
  const sourceServer = input.sourceServer.trim();
  const targetServer = input.targetServer?.trim() && input.targetServer.trim() !== sourceServer
    ? input.targetServer.trim()
    : undefined;
  const trkorr = input.trkorr.trim().toUpperCase();
  if (!sourceServer) throw new Error('请选择源 SAP 系统（如 DEV）');
  if (!trkorr) throw new Error('请输入或选择传输请求号（TR）');

  const [trDetail, inactiveList] = await Promise.all([
    getSapTransportDetail(ctx, { serverName: sourceServer, trkorr }),
    listSapInactiveObjects(ctx, { serverName: sourceServer }).catch(() => []),
  ]);

  const inactiveObjectsInDev = new Set(
    inactiveList.map((i) => i.objectName.trim().toUpperCase()).filter(Boolean),
  );

  // Collect unique objects from TR + tasks
  const allTrObjs: SapTransportObject[] = [];
  const seenObj = new Set<string>();
  for (const o of [...(trDetail.objects ?? []), ...(trDetail.tasks ?? []).flatMap((t) => t.objects ?? [])]) {
    const k = `${o.objectType.toUpperCase()}::${o.objectName.toUpperCase()}`;
    if (!seenObj.has(k)) {
      seenObj.add(k);
      allTrObjs.push({ ...o, objectType: o.objectType.toUpperCase(), objectName: o.objectName.toUpperCase() });
    }
  }

  const codeObjs = allTrObjs.filter((o) => CODE_TR_TYPES.has(o.objectType)).slice(0, 12);

  // Read DEV sources (and QAS sources if targetServer is selected)
  const devSources: Array<{ objectType: string; objectName: string; sourceText: string }> = [];
  const targetSources: Record<string, string | null> = {};

  await mapConcurrent(codeObjs, 3, async (obj) => {
    const readType = normalizeCodeReadType(obj);
    const [devRes, tgtRes] = await Promise.all([
      readSapObjectSource(ctx, {
        serverName: sourceServer,
        objectType: readType,
        objectName: obj.objectName,
      }).catch(() => null),
      targetServer
        ? readSapObjectSource(ctx, {
            serverName: targetServer,
            objectType: readType,
            objectName: obj.objectName,
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    if (devRes?.sourceText) {
      devSources.push({
        objectType: obj.objectType,
        objectName: obj.objectName,
        sourceText: devRes.sourceText,
      });
    }
    if (targetServer) {
      targetSources[`${obj.objectType}:${obj.objectName}`] = tgtRes?.sourceText ?? null;
      targetSources[obj.objectName] = tgtRes?.sourceText ?? null;
    }
  });

  // Extract all custom Z*/Y* references across DEV sources
  const extractedRefs = devSources.flatMap((s) =>
    extractAbapCustomDependencies(s.sourceText, {
      objectType: s.objectType,
      objectName: s.objectName,
    }),
  );

  const customRootNames = [
    ...new Set([
      ...allTrObjs.map((o) => o.objectName),
      ...extractedRefs.map((r) => r.refName),
    ]),
  ];

  const devPackages: Record<string, string> = {};
  const devOpenLocks: Record<string, Array<{ trkorr: string; owner?: string }>> = {};

  const rootInList = buildSqlInList(customRootNames, 25);
  if (rootInList) {
    // 1. Check DEV TADIR packages (catches $TMP bombs) & DEV open modifiable TR locks (E071 + E070)
    await Promise.all([
      querySapTableData(ctx, {
        serverName: sourceServer,
        tableName: 'TADIR',
        fields: ['OBJECT', 'OBJ_NAME', 'DEVCLASS'],
        whereClause: `PGMID = 'R3TR' AND OBJ_NAME IN (${rootInList})`,
        maxRows: 60,
      })
        .then((res) => {
          for (const row of res.rows ?? []) {
            const name = String(row.OBJ_NAME ?? '').trim().toUpperCase();
            const pkg = String(row.DEVCLASS ?? '').trim().toUpperCase();
            if (name && pkg) devPackages[name] = pkg;
          }
        })
        .catch(() => {}),
      querySapTableData(ctx, {
        serverName: sourceServer,
        tableName: 'E071',
        fields: ['TRKORR', 'OBJECT', 'OBJ_NAME'],
        whereClause: `OBJ_NAME IN (${rootInList})`,
        maxRows: 80,
      })
        .then(async (e071Res) => {
          const rows = e071Res.rows ?? [];
          const trNums = [...new Set(rows.map((r) => String(r.TRKORR ?? '').trim().toUpperCase()).filter(Boolean))];
          const trInList = buildSqlInList(trNums, 30);
          if (!trInList) return;
          const e070Res = await querySapTableData(ctx, {
            serverName: sourceServer,
            tableName: 'E070',
            fields: ['TRKORR', 'TRSTATUS', 'AS4USER', 'STRKORR'],
            whereClause: `TRKORR IN (${trInList}) AND TRSTATUS IN ('D', 'L')`,
            maxRows: 60,
          }).catch(() => null);
          if (!e070Res) return;

          const modifiableTrMap = new Map<string, { trkorr: string; owner?: string }>();
          for (const r of e070Res.rows ?? []) {
            const taskOrReq = String(r.TRKORR ?? '').trim().toUpperCase();
            const parentReq = String(r.STRKORR ?? '').trim().toUpperCase() || taskOrReq;
            const owner = String(r.AS4USER ?? '').trim().toUpperCase() || undefined;
            if (taskOrReq) modifiableTrMap.set(taskOrReq, { trkorr: parentReq, owner });
          }

          for (const r of rows) {
            const tNum = String(r.TRKORR ?? '').trim().toUpperCase();
            const oName = String(r.OBJ_NAME ?? '').trim().toUpperCase();
            const hit = modifiableTrMap.get(tNum);
            if (!hit || !oName || hit.trkorr === trkorr) continue;
            const cur = devOpenLocks[oName] ?? [];
            if (!cur.some((x) => x.trkorr === hit.trkorr)) {
              cur.push(hit);
              devOpenLocks[oName] = cur;
            }
          }
        })
        .catch(() => {}),
    ]);
  }

  let targetExists: Record<string, boolean> | undefined;
  if (targetServer) {
    targetExists = {};
    // Objects whose source we already fetched in targetServer definitely exist
    for (const [k, v] of Object.entries(targetSources)) {
      if (v !== null) targetExists[k] = true;
    }

    const tablNames = extractedRefs.filter((r) => r.refType === 'TABL' || r.refType === 'TABL_FIELD').map((r) => r.refName);
    const fieldRefs = extractedRefs.filter((r) => r.refType === 'TABL_FIELD' && r.subName);
    const fmNames = extractedRefs.filter((r) => r.refType === 'FUNC').map((r) => r.refName);
    const msgRefs = extractedRefs.filter((r) => r.refType === 'MSAG_MSG' && r.subName);
    const tadirNames = extractedRefs
      .filter((r) => ['CLAS', 'INTF', 'PROG', 'INCL', 'TABL'].includes(r.refType))
      .map((r) => r.refName);

    const tadirIn = buildSqlInList(tadirNames, 25);
    const tablIn = buildSqlInList(tablNames, 25);
    const fmIn = buildSqlInList(fmNames, 25);
    const msgClassesIn = buildSqlInList(msgRefs.map((m) => m.refName), 15);

    await Promise.all([
      tadirIn
        ? querySapTableData(ctx, {
            serverName: targetServer,
            tableName: 'TADIR',
            fields: ['OBJECT', 'OBJ_NAME'],
            whereClause: `PGMID = 'R3TR' AND OBJ_NAME IN (${tadirIn})`,
            maxRows: 80,
          })
            .then((res) => {
              for (const row of res.rows ?? []) {
                const name = String(row.OBJ_NAME ?? '').trim().toUpperCase();
                const obj = String(row.OBJECT ?? '').trim().toUpperCase();
                if (name) {
                  targetExists![name] = true;
                  if (obj) targetExists![`${obj}:${name}`] = true;
                }
              }
            })
            .catch(() => {})
        : Promise.resolve(),
      tablIn
        ? querySapTableData(ctx, {
            serverName: targetServer,
            tableName: 'DD02L',
            fields: ['TABNAME'],
            whereClause: `TABNAME IN (${tablIn}) AND AS4LOCAL = 'A'`,
            maxRows: 60,
          })
            .then((res) => {
              for (const row of res.rows ?? []) {
                const name = String(row.TABNAME ?? '').trim().toUpperCase();
                if (name) {
                  targetExists![name] = true;
                  targetExists![`TABL:${name}`] = true;
                }
              }
            })
            .catch(() => {})
        : Promise.resolve(),
      tablIn
        ? querySapTableData(ctx, {
            serverName: targetServer,
            tableName: 'DD04L',
            fields: ['ROLLNAME'],
            whereClause: `ROLLNAME IN (${tablIn}) AND AS4LOCAL = 'A'`,
            maxRows: 60,
          })
            .then((res) => {
              for (const row of res.rows ?? []) {
                const name = String(row.ROLLNAME ?? '').trim().toUpperCase();
                if (name) {
                  targetExists![name] = true;
                  targetExists![`TABL:${name}`] = true;
                }
              }
            })
            .catch(() => {})
        : Promise.resolve(),
      fieldRefs.length > 0 && tablIn
        ? querySapTableData(ctx, {
            serverName: targetServer,
            tableName: 'DD03L',
            fields: ['TABNAME', 'FIELDNAME'],
            whereClause: `TABNAME IN (${tablIn}) AND FIELDNAME IN (${buildSqlInList(
              fieldRefs.map((f) => f.subName!),
              25,
            )}) AND AS4LOCAL = 'A'`,
            maxRows: 80,
          })
            .then((res) => {
              for (const row of res.rows ?? []) {
                const t = String(row.TABNAME ?? '').trim().toUpperCase();
                const f = String(row.FIELDNAME ?? '').trim().toUpperCase();
                if (t && f) targetExists![`TABL_FIELD:${t}.${f}`] = true;
              }
            })
            .catch(() => {})
        : Promise.resolve(),
      fmIn
        ? querySapTableData(ctx, {
            serverName: targetServer,
            tableName: 'TFDIR',
            fields: ['FUNCNAME'],
            whereClause: `FUNCNAME IN (${fmIn})`,
            maxRows: 60,
          })
            .then((res) => {
              for (const row of res.rows ?? []) {
                const fn = String(row.FUNCNAME ?? '').trim().toUpperCase();
                if (fn) {
                  targetExists![fn] = true;
                  targetExists![`FUNC:${fn}`] = true;
                }
              }
            })
            .catch(() => {})
        : Promise.resolve(),
      msgRefs.length > 0 && msgClassesIn
        ? querySapTableData(ctx, {
            serverName: targetServer,
            tableName: 'T100',
            fields: ['ARBGB', 'MSGNR'],
            whereClause: `ARBGB IN (${msgClassesIn}) AND MSGNR IN (${buildSqlInList(
              msgRefs.map((m) => m.subName!),
              20,
            )})`,
            maxRows: 60,
          })
            .then((res) => {
              for (const row of res.rows ?? []) {
                const cls = String(row.ARBGB ?? '').trim().toUpperCase();
                const no = String(row.MSGNR ?? '').trim();
                if (cls && no) targetExists![`MSAG_MSG:${cls}.${no}`] = true;
              }
            })
            .catch(() => {})
        : Promise.resolve(),
    ]);
  }

  return evaluateTrPreFlightRadar({
    trDetail,
    sourceServer,
    ...(targetServer ? { targetServer } : {}),
    devSources,
    ...(targetServer ? { targetSources, targetExists } : {}),
    inactiveObjectsInDev,
    devPackages,
    devOpenLocks,
    durationMs: Date.now() - startedAt,
  });
}
