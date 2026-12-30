/**
 * Persistent reusable Mapping Rule Profiles + Excel paste parser + highlighted Excel/Markdown/Prompt exporters
 * for SAP Lens「逻辑 → 改造评估」.
 */

import type {
  AbapUpgradeAuditGroup,
  AbapUpgradeAuditResult,
  AbapUpgradeAuditRow,
  UpgradeMappingProfile,
  UpgradeMappingRule,
  UpgradeRuleMode,
} from '../shared/abap-upgrade-analyzer.ts';

const PROFILES_STORAGE_KEY = 'sap_lens_upgrade_mapping_profiles_v1';
const ACTIVE_PROFILE_KEY = 'sap_lens_upgrade_active_profile_v1';
const MANUAL_OVERRIDES_PREFIX = 'sap_lens_upgrade_overrides_v1::';

export interface RowManualOverride {
  /** 'force_highlight' = manually highlight yellow; 'dismiss' = manually un-highlight */
  mark?: 'force_highlight' | 'dismiss';
  /** Custom developer note / suggested change overriding auto suggestion */
  customSuggestion?: string;
  /** Optional AI-summarized natural Chinese value description */
  aiValueNote?: string;
}

export function createStarterMappingProfiles(): UpgradeMappingProfile[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'starter-fi-org',
      name: '通用组织与财务凭证映射模板',
      description: '适用于公司代码迁移、凭证类型切换、总账科目与工厂调整（可自由增删改）',
      updatedAt: now,
      rules: [
        {
          id: 'r-bukrs',
          enabled: true,
          label: '公司代码',
          fieldAliases: ['BUKRS', 'COMP_CODE', 'COMPANYCODE', '公司代码'],
          mode: 'lookup_table',
          newValue: 'ZMAP_BUKRS / 新公司代码映射',
          note: '核对来源表是否已切换，或增加公司代码映射转换',
        },
        {
          id: 'r-blart',
          enabled: true,
          label: '凭证类型',
          fieldAliases: ['BLART', 'DOC_TYPE', 'DOCUMENT_TYPE', '凭证类型'],
          mode: 'value_map',
          oldValue: 'KR',
          newValue: 'DX',
          note: '红通/应付凭证类型升级映射',
        },
        {
          id: 'r-hkont',
          enabled: true,
          label: '总账科目',
          fieldAliases: ['HKONT', 'GL_ACCOUNT', 'SAKNR', '总账科目'],
          mode: 'prefix_map',
          oldValue: '0021*',
          newValue: '0022*',
          note: '科目表升级，核对硬编码科目及税码分支拼值',
        },
        {
          id: 'r-werks',
          enabled: true,
          label: '工厂',
          fieldAliases: ['WERKS', 'PLANT', '工厂'],
          mode: 'field_watch',
          note: '确认新实体工厂编码是否变更',
        },
      ],
    },
    {
      id: 'starter-mm-sd',
      name: '采购 / 销售与库存升级模板',
      description: '适用于采购订单类型、工厂、公司代码、移动类型与审批码调整',
      updatedAt: now,
      rules: [
        {
          id: 'r-mm-bukrs',
          enabled: true,
          label: '公司代码',
          fieldAliases: ['BUKRS', 'COMP_CODE'],
          mode: 'value_map',
          oldValue: 'CN01',
          newValue: 'CN02',
          note: '新公司代码切换',
        },
        {
          id: 'r-mm-werks',
          enabled: true,
          label: '工厂',
          fieldAliases: ['WERKS', 'PLANT'],
          mode: 'value_map',
          oldValue: 'A050',
          newValue: 'B050',
          note: '新工厂代码映射',
        },
        {
          id: 'r-mm-rel',
          enabled: true,
          label: '审批代码',
          fieldAliases: ['REL_CODE', 'PO_REL_CODE', 'FRGCO', '审批代码'],
          mode: 'value_map',
          oldValue: '01',
          newValue: '02',
          note: '新审批策略代码',
        },
        {
          id: 'r-mm-bwart',
          enabled: true,
          label: '移动类型',
          fieldAliases: ['BWART', 'MOVE_TYPE', '移动类型'],
          mode: 'field_watch',
          note: '核对移动类型配置差异',
        },
      ],
    },
  ];
}

export function loadUpgradeMappingProfiles(): UpgradeMappingProfile[] {
  try {
    const raw = window.localStorage.getItem(PROFILES_STORAGE_KEY);
    if (!raw) return createStarterMappingProfiles();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as UpgradeMappingProfile[];
    }
  } catch {
    // ignore
  }
  return createStarterMappingProfiles();
}

export function saveUpgradeMappingProfiles(profiles: UpgradeMappingProfile[]): void {
  try {
    window.localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // ignore storage quota errors
  }
}

export function loadActiveUpgradeProfileId(): string {
  try {
    return window.localStorage.getItem(ACTIVE_PROFILE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveActiveUpgradeProfileId(id: string): void {
  try {
    window.localStorage.setItem(ACTIVE_PROFILE_KEY, id);
  } catch {
    // ignore
  }
}

export function loadManualRowOverrides(objectName: string): Record<string, RowManualOverride> {
  try {
    const raw = window.localStorage.getItem(`${MANUAL_OVERRIDES_PREFIX}${objectName.toUpperCase()}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, RowManualOverride>) : {};
  } catch {
    return {};
  }
}

export function saveManualRowOverrides(
  objectName: string,
  overrides: Record<string, RowManualOverride>,
): void {
  try {
    window.localStorage.setItem(
      `${MANUAL_OVERRIDES_PREFIX}${objectName.toUpperCase()}`,
      JSON.stringify(overrides),
    );
  } catch {
    // ignore
  }
}

/**
 * Parses Excel / TSV / CSV pasted mapping rules into UpgradeMappingRule items.
 * Supported row shapes (tab, comma, or pipe delimited):
 * - 4 cols: 字段/别名 | 原值 | 新值 | 备注
 * - 3 cols: 字段/别名 | 原值 | 新值
 * - 2 cols: 字段/别名 | 备注/改造方式  (auto-detects "旧->新" or lookup table or field_watch)
 */
export function parseMappingRulesFromPaste(rawText: string): UpgradeMappingRule[] {
  const lines = (rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const out: UpgradeMappingRule[] = [];
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const sep = line.includes('\t') ? '\t' : line.includes('|') ? '|' : ',';
    const cols = line
      .split(sep)
      .map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length === 0 || !cols[0]) continue;

    // Skip obvious header row
    if (
      idx === 0 &&
      /^(?:字段|字段名|字段ID|FIELD|名称|类型|CATEGORY)/i.test(cols[0]) &&
      cols.some((c) => /原值|旧值|新值|OLD|NEW|MAPPING|映射/i.test(c))
    ) {
      continue;
    }

    const col0 = cols[0];
    // Extract Chinese label + tech aliases if user wrote e.g. "凭证类型(BLART,DOC_TYPE)" or "BLART,DOC_TYPE"
    const parenM = col0.match(/^(.+?)\s*[（(]([^）)]+)[）)]$/);
    const label = parenM ? parenM[1].trim() : col0;
    const aliasSource = parenM ? `${parenM[2]},${parenM[1]}` : col0;
    const fieldAliases = aliasSource
      .split(/[,，/\s;；]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let mode: UpgradeRuleMode = 'field_watch';
    let oldValue: string | undefined;
    let newValue: string | undefined;
    let note: string | undefined;

    if (cols.length >= 3) {
      const c1 = cols[1];
      const c2 = cols[2];
      note = cols.slice(3).join(' ').trim() || undefined;
      if (c1 && c2) {
        mode = c1.includes('*') ? 'prefix_map' : 'value_map';
        oldValue = c1;
        newValue = c2;
      } else if (!c1 && c2) {
        mode = /表|Z[A-Z0-9_]+|TVARVC|MAP/i.test(c2) ? 'lookup_table' : 'field_watch';
        newValue = mode === 'lookup_table' ? c2 : undefined;
        note = mode === 'lookup_table' ? note : [c2, note].filter(Boolean).join(' ');
      } else if (c1 && !c2) {
        mode = c1.includes('*') ? 'prefix_map' : 'value_map';
        oldValue = c1;
      }
    } else if (cols.length === 2) {
      const c1 = cols[1];
      const arrowM = c1.match(/^([^\s→>-]+)\s*(?:→|->|=>|改为)\s*([^\s]+)(?:\s+(.*))?$/);
      if (arrowM) {
        oldValue = arrowM[1].replace(/^['"]|['"]$/g, '');
        newValue = arrowM[2].replace(/^['"]|['"]$/g, '');
        mode = oldValue.includes('*') ? 'prefix_map' : 'value_map';
        note = arrowM[3]?.trim() || undefined;
      } else if (/查表|映射表|TVARVC|ZMAP/i.test(c1)) {
        mode = 'lookup_table';
        newValue = c1;
      } else {
        mode = 'field_watch';
        note = c1;
      }
    }

    out.push({
      id: `rule-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      enabled: true,
      label,
      fieldAliases,
      mode,
      ...(oldValue ? { oldValue } : {}),
      ...(newValue ? { newValue } : {}),
      ...(note ? { note } : {}),
    });
  }
  return out;
}

export function resolveEffectiveRowHighlight(
  row: AbapUpgradeAuditRow,
  override?: RowManualOverride,
): {
  isHighlighted: boolean;
  tone: 'none' | 'hardcode' | 'branch' | 'dynamic' | 'notice' | 'manual';
  suggestion: string;
  valueText: string;
} {
  const valueText = override?.aiValueNote?.trim() || row.valueDisplay;
  const suggestion =
    override?.customSuggestion !== undefined
      ? override.customSuggestion
      : row.suggestedChange;

  if (override?.mark === 'dismiss') {
    return { isHighlighted: false, tone: 'none', suggestion, valueText };
  }
  if (override?.mark === 'force_highlight') {
    return { isHighlighted: true, tone: 'manual', suggestion: suggestion || '人工标黄待改造', valueText };
  }
  if (row.highlight === 'hardcode_hit') {
    return { isHighlighted: true, tone: 'hardcode', suggestion, valueText };
  }
  if (row.highlight === 'branch_hit') {
    return { isHighlighted: true, tone: 'branch', suggestion, valueText };
  }
  if (row.highlight === 'dynamic_hit') {
    return { isHighlighted: true, tone: 'dynamic', suggestion, valueText };
  }
  if (row.highlight === 'hardcode_notice') {
    return { isHighlighted: false, tone: 'notice', suggestion, valueText };
  }
  return { isHighlighted: false, tone: 'none', suggestion, valueText };
}

function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates an Excel-ready HTML workbook preserving the exact yellow highlight backgrounds,
 * group headers, and borders (opens natively in Microsoft Excel & WPS, and pastes cleanly via Ctrl+V).
 */
export function buildHighlightedExcelHtml(
  result: AbapUpgradeAuditResult,
  overrides: Record<string, RowManualOverride>,
  opts?: { profileName?: string; onlyHighlighted?: boolean },
): string {
  const bgByTone: Record<string, string> = {
    hardcode: '#fff176', // bright yellow
    branch: '#ffe082',   // warm amber-yellow
    dynamic: '#fff9c4',  // soft yellow
    manual: '#fff176',
    notice: '#ffffff',
    none: '#ffffff',
  };

  const sections: string[] = [];
  for (const grp of result.groups) {
    const visibleRows = grp.rows.filter((r) => {
      if (!opts?.onlyHighlighted) return true;
      return resolveEffectiveRowHighlight(r, overrides[r.id]).isHighlighted;
    });
    if (visibleRows.length === 0) continue;

    sections.push(
      `<tr><td colspan="5" style="background:#eef2f7;font-weight:700;padding:6px 8px;border:1px solid #8c959f;">${escapeHtml(grp.title)}${grp.subtitle ? `（${escapeHtml(grp.subtitle)}）` : ''}</td></tr>`,
      `<tr style="background:#f6f8fa;font-weight:600;">` +
        `<td style="border:1px solid #8c959f;padding:5px 8px;">字段名（中文含义 + 字段ID）</td>` +
        `<td style="border:1px solid #8c959f;padding:5px 8px;">设定的值</td>` +
        `<td style="border:1px solid #8c959f;padding:5px 8px;">值的来源</td>` +
        `<td style="border:1px solid #8c959f;padding:5px 8px;">改造标注</td>` +
        `<td style="border:1px solid #8c959f;padding:5px 8px;">建议改为</td>` +
        `</tr>`,
    );

    for (const row of visibleRows) {
      const eff = resolveEffectiveRowHighlight(row, overrides[row.id]);
      const bg = bgByTone[eff.tone] ?? '#ffffff';
      const fieldTitle = row.fieldLabel ? `${row.fieldLabel} (${row.fieldName})` : row.fieldName;
      const markText = !eff.isHighlighted
        ? ''
        : eff.tone === 'hardcode'
          ? '硬编码命中'
          : eff.tone === 'branch'
            ? '分支拼接命中'
            : eff.tone === 'dynamic'
              ? '动态来源命中'
              : '人工标黄';
      sections.push(
        `<tr style="background:${bg};">` +
          `<td style="border:1px solid #8c959f;padding:5px 8px;">${escapeHtml(fieldTitle)}</td>` +
          `<td style="border:1px solid #8c959f;padding:5px 8px;">${escapeHtml(eff.valueText)}</td>` +
          `<td style="border:1px solid #8c959f;padding:5px 8px;">${escapeHtml(row.sourceDisplay)}</td>` +
          `<td style="border:1px solid #8c959f;padding:5px 8px;">${escapeHtml(markText)}</td>` +
          `<td style="border:1px solid #8c959f;padding:5px 8px;">${escapeHtml(eff.suggestion)}</td>` +
          `</tr>`,
      );
    }
    sections.push(`<tr><td colspan="5" style="height:10px;border:none;"></td></tr>`);
  }

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<head>
<meta charset="UTF-8" />
<style>
  body { font-family: "Microsoft YaHei", "Segoe UI", sans-serif; font-size: 11pt; }
  table { border-collapse: collapse; width: 100%; }
</style>
</head>
<body>
<table>
  <tr><td colspan="5" style="font-size:13pt;font-weight:700;padding:8px;border:none;">${escapeHtml(result.objectName)} 字段映射与改造评估清单${opts?.profileName ? ` · 规则集：${escapeHtml(opts.profileName)}` : ''}</td></tr>
  ${sections.join('\n  ')}
</table>
</body>
</html>`;
}

export function buildUpgradeAuditTsv(
  result: AbapUpgradeAuditResult,
  overrides: Record<string, RowManualOverride>,
  onlyHighlighted = false,
): string {
  const lines: string[] = [];
  for (const grp of result.groups) {
    const visibleRows = grp.rows.filter(
      (r) => !onlyHighlighted || resolveEffectiveRowHighlight(r, overrides[r.id]).isHighlighted,
    );
    if (visibleRows.length === 0) continue;
    lines.push(`${grp.title}${grp.subtitle ? ` (${grp.subtitle})` : ''}`);
    lines.push(['字段名（中文含义 + 字段ID）', '设定的值', '值的来源', '改造标注', '建议改为'].join('\t'));
    for (const row of visibleRows) {
      const eff = resolveEffectiveRowHighlight(row, overrides[row.id]);
      const fieldTitle = row.fieldLabel ? `${row.fieldLabel} (${row.fieldName})` : row.fieldName;
      const markText = eff.isHighlighted ? '需改造(标黄)' : '';
      lines.push(
        [fieldTitle, eff.valueText, row.sourceDisplay, markText, eff.suggestion]
          .map((s) => String(s ?? '').replace(/[\t\r\n]+/g, ' '))
          .join('\t'),
      );
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function buildUpgradeAuditMarkdown(
  result: AbapUpgradeAuditResult,
  overrides: Record<string, RowManualOverride>,
  profileName?: string,
): string {
  const lines: string[] = [
    `# ${result.objectName} 改造评估与字段映射清单`,
    profileName ? `> 适用规则集：${profileName}` : '> 模式：零规则基线盘点',
    '',
  ];
  for (const grp of result.groups) {
    lines.push(`## ${grp.title}`, grp.subtitle ? `> ${grp.subtitle}` : '', '');
    lines.push('| 字段名（中文 + ID） | 设定的值 | 值的来源 | 标注 | 建议改为 |');
    lines.push('| :--- | :--- | :--- | :--- | :--- |');
    for (const row of grp.rows) {
      const eff = resolveEffectiveRowHighlight(row, overrides[row.id]);
      const title = row.fieldLabel ? `${row.fieldLabel} (\`${row.fieldName}\`)` : `\`${row.fieldName}\``;
      const mark = eff.isHighlighted ? '**[标黄]**' : '';
      const esc = (s: string) => String(s ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      lines.push(`| ${esc(title)} | ${esc(eff.valueText)} | ${esc(row.sourceDisplay)} | ${mark} | ${esc(eff.suggestion)} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function buildUpgradeCodingPrompt(
  result: AbapUpgradeAuditResult,
  overrides: Record<string, RowManualOverride>,
  opts: { serverName?: string; profileName?: string },
): string {
  const items: string[] = [];
  let idx = 0;
  for (const grp of result.groups) {
    for (const row of grp.rows) {
      const eff = resolveEffectiveRowHighlight(row, overrides[row.id]);
      if (!eff.isHighlighted) continue;
      idx += 1;
      const loc = row.relatedLines.map((l) => `L${l}`).join(', ');
      const label = row.fieldLabel ? `${row.fieldLabel} (${row.fieldName})` : row.fieldName;
      items.push(
        `${idx}. [${grp.title}] ${label} (${loc})\n` +
          `   - 当前值：${eff.valueText}\n` +
          `   - 来源：${row.sourceDisplay}\n` +
          `   - 改造要求：${eff.suggestion || '按映射规则核对并修改'}`,
      );
    }
  }
  return [
    `请依据下方 SAP Lens「改造评估」确认后的标黄清单，为程序 \`${result.objectName}\`${opts.serverName ? `（系统 \`${opts.serverName}\`）` : ''}制定最小改动改造方案（先展示精准 diff 确认后再写入）：`,
    opts.profileName ? `映射规则集：${opts.profileName}` : '',
    '',
    items.length > 0 ? items.join('\n') : '（当前尚无标黄项，请先复核全表字段）',
  ]
    .filter((s, i) => i === 0 || s !== '' || items.length > 0)
    .join('\n');
}
