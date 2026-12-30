import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  analyzeAbapUpgradeAudit,
  type AbapUpgradeAuditRow,
  type UpgradeMappingProfile,
  type UpgradeMappingRule,
  type UpgradeRuleMode,
} from '../shared/abap-upgrade-analyzer.ts';
import { minifyAbapForLlm } from '../shared/abap-flow-ai-prompt.ts';
import type { SapProgramTextPool, SapTableSchema } from '../shared/types.ts';
import type { MergedSourceLineOrigin } from './abap-flow-favorites.ts';
import { abapDiffApi } from './api.ts';
import {
  getCopilotSendButtonLabel,
  sendToCopilotChat,
  syncCopilotModelContext,
} from './copilot-bridge.ts';
import { CustomSelect, type CustomSelectOption } from './CustomSelect.tsx';
import {
  buildHighlightedExcelHtml,
  buildUpgradeAuditMarkdown,
  buildUpgradeAuditTsv,
  buildUpgradeCodingPrompt,
  createStarterMappingProfiles,
  loadActiveUpgradeProfileId,
  loadManualRowOverrides,
  loadUpgradeMappingProfiles,
  parseMappingRulesFromPaste,
  resolveEffectiveRowHighlight,
  saveActiveUpgradeProfileId,
  saveManualRowOverrides,
  saveUpgradeMappingProfiles,
  type RowManualOverride,
} from './upgrade-rules-store.ts';

interface AbapUpgradeAuditViewProps {
  serverName: string;
  objectName: string;
  sourceText: string;
  isDemo?: boolean;
  lineOrigins: MergedSourceLineOrigin[] | null;
  selectedLine: number | null;
  onSelectRange: (startLine: number, endLine: number, title: string, detail?: string) => void;
  textPool?: SapProgramTextPool | null;
  tableLabels?: Record<string, string>;
  aiProvider?: string;
  aiModel?: string;
  onCopyPrompt?: (prompt: string, label: string) => void;
}

const RULE_MODE_OPTIONS: CustomSelectOption[] = [
  { value: 'value_map', label: '值映射 (旧→新)' },
  { value: 'prefix_map', label: '前缀/模式匹配' },
  { value: 'lookup_table', label: '改查映射表' },
  { value: 'field_watch', label: '按字段关注' },
];

const ZERO_RULE_PROFILE_ID = '__ZERO_RULE_BASELINE__';

function downloadBlob(filename: string, content: string, mime: string): void {
  const blob = new Blob([`\uFEFF${content}`], { type: mime });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(href), 1200);
}

export const AbapUpgradeAuditView: React.FC<AbapUpgradeAuditViewProps> = ({
  serverName,
  objectName,
  sourceText,
  isDemo,
  lineOrigins,
  selectedLine,
  onSelectRange,
  textPool,
  tableLabels,
  aiProvider,
  aiModel,
  onCopyPrompt,
}) => {
  const [profiles, setProfiles] = useState<UpgradeMappingProfile[]>(() => loadUpgradeMappingProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() => {
    const saved = loadActiveUpgradeProfileId();
    if (saved) return saved;
    const loaded = loadUpgradeMappingProfiles();
    return loaded[0]?.id || ZERO_RULE_PROFILE_ID;
  });
  const [expandCommonAliases, setExpandCommonAliases] = useState(true);
  const [rulesDrawerOpen, setRulesDrawerOpen] = useState(false);
  const [pasteBoxOpen, setPasteBoxOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [newProfileName, setNewProfileName] = useState('');
  const [creatingProfile, setCreatingProfile] = useState(false);

  const [filterMode, setFilterMode] = useState<'all' | 'highlighted' | 'hardcode'>('all');
  const [searchText, setSearchText] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [overrides, setOverrides] = useState<Record<string, RowManualOverride>>(() =>
    loadManualRowOverrides(objectName),
  );

  // Live SAP DDIC field labels for referenced tables (powered by backend 5m TTL cache)
  const [ddicFieldLabels, setDdicFieldLabels] = useState<Record<string, string>>({});
  const [ddicLoadingCount, setDdicLoadingCount] = useState(0);

  // Per-row on-demand AI summarization state
  const [aiBusyRowId, setAiBusyRowId] = useState<string | null>(null);
  const [aiRowError, setAiRowError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const flashToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2600);
  }, []);

  useEffect(() => {
    setOverrides(loadManualRowOverrides(objectName));
  }, [objectName]);

  const activeProfile = useMemo(
    () =>
      activeProfileId === ZERO_RULE_PROFILE_ID
        ? null
        : profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null,
    [activeProfileId, profiles],
  );

  const updateProfiles = useCallback((updater: (prev: UpgradeMappingProfile[]) => UpgradeMappingProfile[]) => {
    setProfiles((prev) => {
      const next = updater(prev);
      saveUpgradeMappingProfiles(next);
      return next;
    });
  }, []);

  const handleSelectProfile = useCallback((id: string) => {
    setActiveProfileId(id);
    saveActiveUpgradeProfileId(id);
  }, []);

  const updateOverride = useCallback(
    (rowId: string, patch: Partial<RowManualOverride>) => {
      setOverrides((prev) => {
        const nextRow: RowManualOverride = { ...(prev[rowId] ?? {}), ...patch };
        const next = { ...prev, [rowId]: nextRow };
        saveManualRowOverrides(objectName, next);
        return next;
      });
    },
    [objectName],
  );

  // Run universal static analysis + rule evaluation
  const mergedFieldLabels = useMemo(() => {
    const out: Record<string, string> = {};
    if (textPool?.ddicLabels) {
      for (const [k, v] of Object.entries(textPool.ddicLabels)) {
        out[k.toUpperCase()] = v;
      }
    }
    for (const [k, v] of Object.entries(ddicFieldLabels)) {
      out[k.toUpperCase()] = v;
    }
    return out;
  }, [ddicFieldLabels, textPool?.ddicLabels]);

  const auditResult = useMemo(
    () =>
      analyzeAbapUpgradeAudit(sourceText, {
        objectName,
        rules: activeProfile ? activeProfile.rules : [],
        tableLabels,
        fieldLabels: mergedFieldLabels,
        textSymbols: textPool?.symbols,
        selectionTexts: textPool?.selections,
        expandCommonAliases,
      }),
    [
      activeProfile,
      expandCommonAliases,
      mergedFieldLabels,
      objectName,
      sourceText,
      tableLabels,
      textPool?.selections,
      textPool?.symbols,
    ],
  );

  // Background live SAP DDIC schema enrichment for referenced tables (0-token, cached 5m on host)
  const refTablesKey = auditResult.referencedTables.join(',');
  useEffect(() => {
    if (isDemo || !serverName || !refTablesKey) return;
    const tables = refTablesKey.split(',').filter(Boolean).slice(0, 8);
    if (tables.length === 0) return;

    let cancelled = false;
    setDdicLoadingCount(tables.length);
    void Promise.all(
      tables.map(async (tbl) => {
        try {
          const schema: SapTableSchema = await abapDiffApi.getSapTableSchema(serverName, tbl);
          return schema;
        } catch {
          return null;
        }
      }),
    ).then((schemas) => {
      if (cancelled) return;
      setDdicLoadingCount(0);
      const nextMap: Record<string, string> = {};
      for (const sch of schemas) {
        if (!sch?.fields?.length) continue;
        const tbl = sch.tableName.toUpperCase();
        for (const f of sch.fields) {
          const label = (f.description || '').trim();
          if (!label) continue;
          const fn = f.fieldName.toUpperCase();
          nextMap[`${tbl}-${fn}`] = label;
          if (!nextMap[fn]) nextMap[fn] = label;
        }
      }
      if (Object.keys(nextMap).length > 0) {
        setDdicFieldLabels((prev) => ({ ...prev, ...nextMap }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isDemo, refTablesKey, serverName]);

  // Effective stats incorporating manual overrides
  const effectiveStats = useMemo(() => {
    let totalRows = 0;
    let highlighted = 0;
    let hardcode = 0;
    let branch = 0;
    let dynamic = 0;
    for (const g of auditResult.groups) {
      for (const r of g.rows) {
        totalRows += 1;
        const eff = resolveEffectiveRowHighlight(r, overrides[r.id]);
        if (eff.isHighlighted) highlighted += 1;
        if (eff.tone === 'hardcode' || eff.tone === 'manual') hardcode += 1;
        else if (eff.tone === 'branch') branch += 1;
        else if (eff.tone === 'dynamic') dynamic += 1;
      }
    }
    return { totalRows, highlighted, hardcode, branch, dynamic };
  }, [auditResult.groups, overrides]);

  // Sync active focus to Antigravity/DSH Co-Pilot context
  useEffect(() => {
    const highlightedFacts: string[] = [];
    for (const g of auditResult.groups) {
      for (const r of g.rows) {
        const eff = resolveEffectiveRowHighlight(r, overrides[r.id]);
        if (eff.isHighlighted && highlightedFacts.length < 8) {
          highlightedFacts.push(
            `${r.fieldName}(L${r.line}): ${eff.valueText} => ${eff.suggestion || '待改造'}`,
          );
        }
      }
    }
    syncCopilotModelContext({
      view: 'flow/upgrade-audit',
      serverName: isDemo ? `${serverName} (demo)` : serverName,
      objectName,
      headline: `改造评估 · 标黄 ${effectiveStats.highlighted}/${effectiveStats.totalRows} 项${activeProfile ? `（${activeProfile.name}）` : ''}`,
      facts: highlightedFacts,
    });
  }, [activeProfile, auditResult.groups, effectiveStats, isDemo, objectName, overrides, serverName]);

  const profileOptions = useMemo<CustomSelectOption[]>(() => {
    const list: CustomSelectOption[] = [
      {
        value: ZERO_RULE_PROFILE_ID,
        label: '零规则底表盘点',
        description: '不套规则，列出全部字段与硬编码',
      },
    ];
    for (const p of profiles) {
      const enabledCnt = p.rules.filter((r) => r.enabled).length;
      list.push({
        value: p.id,
        label: p.name,
        description: `${enabledCnt}/${p.rules.length} 条规则启用`,
      });
    }
    return list;
  }, [profiles]);

  const visibleGroups = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return auditResult.groups
      .map((grp) => {
        let highlightedInGroup = 0;
        const filteredRows = grp.rows.filter((row) => {
          const eff = resolveEffectiveRowHighlight(row, overrides[row.id]);
          if (eff.isHighlighted) highlightedInGroup += 1;
          if (filterMode === 'highlighted' && !eff.isHighlighted) return false;
          if (filterMode === 'hardcode' && !row.isHardcoded) return false;
          if (q) {
            const hay = [
              grp.title,
              row.fieldName,
              row.fieldLabel ?? '',
              row.ddicRef ?? '',
              eff.valueText,
              row.sourceDisplay,
              eff.suggestion,
            ]
              .join(' ')
              .toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });
        return { grp, filteredRows, highlightedInGroup };
      })
      .filter((x) => x.filteredRows.length > 0);
  }, [auditResult.groups, filterMode, overrides, searchText]);

  const formatOriginTag = useCallback(
    (line: number): string => {
      if (!lineOrigins || lineOrigins.length === 0) return `L${line}`;
      const hit = lineOrigins[line - 1];
      if (!hit || !hit.file) return `L${line}`;
      return `${hit.file}:L${hit.originalLine}`;
    },
    [lineOrigins],
  );

  // Rule CRUD actions
  const handleAddRule = useCallback(() => {
    if (!activeProfile) {
      const created: UpgradeMappingProfile = {
        id: `profile-${Date.now()}`,
        name: '自定义映射规则集',
        updatedAt: new Date().toISOString(),
        rules: [
          {
            id: `rule-${Date.now()}`,
            enabled: true,
            label: '新字段规则',
            fieldAliases: ['BUKRS'],
            mode: 'value_map',
            oldValue: '',
            newValue: '',
          },
        ],
      };
      updateProfiles((prev) => [created, ...prev]);
      handleSelectProfile(created.id);
      return;
    }
    const newRule: UpgradeMappingRule = {
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      enabled: true,
      label: '',
      fieldAliases: [],
      mode: 'value_map',
      oldValue: '',
      newValue: '',
      note: '',
    };
    updateProfiles((prev) =>
      prev.map((p) =>
        p.id === activeProfile.id
          ? { ...p, updatedAt: new Date().toISOString(), rules: [...p.rules, newRule] }
          : p,
      ),
    );
  }, [activeProfile, handleSelectProfile, updateProfiles]);

  const handleUpdateRule = useCallback(
    (ruleId: string, patch: Partial<UpgradeMappingRule>) => {
      if (!activeProfile) return;
      updateProfiles((prev) =>
        prev.map((p) =>
          p.id === activeProfile.id
            ? {
                ...p,
                updatedAt: new Date().toISOString(),
                rules: p.rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
              }
            : p,
        ),
      );
    },
    [activeProfile, updateProfiles],
  );

  const handleDeleteRule = useCallback(
    (ruleId: string) => {
      if (!activeProfile) return;
      updateProfiles((prev) =>
        prev.map((p) =>
          p.id === activeProfile.id
            ? {
                ...p,
                updatedAt: new Date().toISOString(),
                rules: p.rules.filter((r) => r.id !== ruleId),
              }
            : p,
        ),
      );
    },
    [activeProfile, updateProfiles],
  );

  const handleCreateProfile = useCallback(() => {
    const name = newProfileName.trim() || `映射规则集 ${profiles.length + 1}`;
    const created: UpgradeMappingProfile = {
      id: `profile-${Date.now()}`,
      name,
      updatedAt: new Date().toISOString(),
      rules: [],
    };
    updateProfiles((prev) => [created, ...prev]);
    handleSelectProfile(created.id);
    setNewProfileName('');
    setCreatingProfile(false);
    flashToast(`已新建规则集「${name}」`);
  }, [flashToast, handleSelectProfile, newProfileName, profiles.length, updateProfiles]);

  const handleDeleteActiveProfile = useCallback(() => {
    if (!activeProfile) return;
    const remaining = profiles.filter((p) => p.id !== activeProfile.id);
    const nextList = remaining.length > 0 ? remaining : createStarterMappingProfiles();
    updateProfiles(() => nextList);
    handleSelectProfile(nextList[0]?.id || ZERO_RULE_PROFILE_ID);
    flashToast(`已删除规则集「${activeProfile.name}」`);
  }, [activeProfile, flashToast, handleSelectProfile, profiles, updateProfiles]);

  const parsedPastePreview = useMemo(() => parseMappingRulesFromPaste(pasteText), [pasteText]);

  const handleConfirmPasteImport = useCallback(() => {
    if (parsedPastePreview.length === 0) return;
    if (!activeProfile) {
      const created: UpgradeMappingProfile = {
        id: `profile-${Date.now()}`,
        name: `导入映射规则 (${parsedPastePreview.length}条)`,
        updatedAt: new Date().toISOString(),
        rules: parsedPastePreview,
      };
      updateProfiles((prev) => [created, ...prev]);
      handleSelectProfile(created.id);
    } else {
      updateProfiles((prev) =>
        prev.map((p) =>
          p.id === activeProfile.id
            ? {
                ...p,
                updatedAt: new Date().toISOString(),
                rules: [...p.rules, ...parsedPastePreview],
              }
            : p,
        ),
      );
    }
    flashToast(`已导入 ${parsedPastePreview.length} 条映射规则`);
    setPasteText('');
    setPasteBoxOpen(false);
  }, [activeProfile, flashToast, handleSelectProfile, parsedPastePreview, updateProfiles]);

  // Quick-add a rule directly from any uncovered row in the table
  const handleQuickCreateRuleFromRow = useCallback(
    (row: AbapUpgradeAuditRow) => {
      const firstLit = row.occurrences.flatMap((o) => o.literals).find((s) => s.trim().length > 0);
      const newRule: UpgradeMappingRule = {
        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        enabled: true,
        label: row.fieldLabel || row.fieldName,
        fieldAliases: [row.fieldName, ...(row.fieldLabel ? [row.fieldLabel] : [])],
        mode: firstLit ? 'value_map' : 'field_watch',
        ...(firstLit ? { oldValue: firstLit, newValue: '' } : {}),
        note: `从 ${objectName} L${row.line} 快速加入`,
      };
      if (!activeProfile) {
        const created: UpgradeMappingProfile = {
          id: `profile-${Date.now()}`,
          name: `${objectName} 映射规则`,
          updatedAt: new Date().toISOString(),
          rules: [newRule],
        };
        updateProfiles((prev) => [created, ...prev]);
        handleSelectProfile(created.id);
      } else {
        updateProfiles((prev) =>
          prev.map((p) =>
            p.id === activeProfile.id
              ? { ...p, updatedAt: new Date().toISOString(), rules: [...p.rules, newRule] }
              : p,
          ),
        );
      }
      setRulesDrawerOpen(true);
      flashToast(`已将 ${row.fieldName} 加入映射规则，可填写目标新值`);
    },
    [activeProfile, flashToast, handleSelectProfile, objectName, updateProfiles],
  );

  // On-demand low-token AI explanation for a single complex/multi-branch field row
  const handleAiSummarizeRow = useCallback(
    async (row: AbapUpgradeAuditRow) => {
      setAiBusyRowId(row.id);
      setAiRowError(null);
      try {
        const lines = (sourceText || '').split(/\r?\n/);
        const minL = Math.max(1, Math.min(...row.relatedLines, row.line) - 6);
        const maxL = Math.min(lines.length, Math.max(...row.relatedLines, row.endLine) + 6);
        const slice = minifyAbapForLlm(lines.slice(minL - 1, maxL).join('\n'), 1800);
        const res = await abapDiffApi.explainAbapWithAi({
          scope: 'node',
          objectName,
          targetName: `${row.fieldName} (L${row.line})`,
          codeSlice: `请用一句极简中文（35字以内）概括字段 ${row.fieldName}${row.fieldLabel ? `(${row.fieldLabel})` : ''} 的取值与分支规则，并在 gotcha 指出升级改造注意点：\n${slice}`,
          ...(aiProvider ? { provider: aiProvider } : {}),
          ...(aiModel ? { model: aiModel } : {}),
        });
        const summary = [res.purpose, ...(res.steps?.slice(0, 2) ?? [])].filter(Boolean).join('；');
        updateOverride(row.id, {
          aiValueNote: summary || row.valueDisplay,
          ...(res.gotcha && !overrides[row.id]?.customSuggestion
            ? {
                customSuggestion: row.suggestedChange
                  ? `${row.suggestedChange}；AI提示：${res.gotcha}`
                  : `AI提示：${res.gotcha}`,
              }
            : {}),
        });
        flashToast(`已补全 ${row.fieldName} 的业务口径`);
      } catch (err) {
        setAiRowError(err instanceof Error ? err.message : String(err));
      } finally {
        setAiBusyRowId(null);
      }
    },
    [aiModel, aiProvider, flashToast, objectName, overrides, sourceText, tableLabels, updateOverride],
  );

  // Copy rich HTML (yellow highlights preserved when pasted into Excel!) + plain TSV fallback
  const handleCopyHighlightedTable = useCallback(async () => {
    const html = buildHighlightedExcelHtml(auditResult, overrides, {
      profileName: activeProfile?.name,
      onlyHighlighted: filterMode === 'highlighted',
    });
    const tsv = buildUpgradeAuditTsv(auditResult, overrides, filterMode === 'highlighted');
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([tsv], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(tsv);
      }
      flashToast('已复制带黄底高亮的表格，可直接粘贴进 Excel');
    } catch {
      onCopyPrompt?.(tsv, '改造评估表格');
      flashToast('已复制表格文本');
    }
  }, [activeProfile?.name, auditResult, filterMode, flashToast, onCopyPrompt, overrides]);

  const handleExportExcel = useCallback(() => {
    const html = buildHighlightedExcelHtml(auditResult, overrides, {
      profileName: activeProfile?.name,
      onlyHighlighted: filterMode === 'highlighted',
    });
    downloadBlob(
      `${objectName.replace(/[^A-Za-z0-9_-]/g, '_')}_upgrade_audit.xls`,
      html,
      'application/vnd.ms-excel;charset=utf-8',
    );
    flashToast('已导出带黄底高亮的 Excel (.xls)');
  }, [activeProfile?.name, auditResult, filterMode, flashToast, objectName, overrides]);

  const handleCopyMarkdown = useCallback(async () => {
    const md = buildUpgradeAuditMarkdown(auditResult, overrides, activeProfile?.name);
    try {
      await navigator.clipboard.writeText(md);
      flashToast('已复制 Markdown 改造清单');
    } catch {
      onCopyPrompt?.(md, '改造评估 Markdown');
    }
  }, [activeProfile?.name, auditResult, flashToast, onCopyPrompt, overrides]);

  const handleSendToChat = useCallback(async () => {
    const prompt = buildUpgradeCodingPrompt(auditResult, overrides, {
      serverName: isDemo ? undefined : serverName,
      profileName: activeProfile?.name,
    });
    const sent = await sendToCopilotChat(prompt);
    if (sent === 'sent') {
      flashToast('已发送标黄改造清单给对话');
    } else if (sent === 'copied') {
      flashToast('已复制标黄改造指令，直接粘贴到对话即可');
    } else {
      onCopyPrompt?.(prompt, '改造改码指令');
    }
  }, [activeProfile?.name, auditResult, flashToast, isDemo, onCopyPrompt, overrides, serverName]);

  const enabledRules = activeProfile ? activeProfile.rules.filter((r) => r.enabled) : [];

  return (
    <div className="abap-upgrade-root">
      {/* Top Toolbar */}
      <div className="abap-upgrade-toolbar">
        <div className="abap-upgrade-toolbar-left">
          <CustomSelect
            minTriggerWidth={175}
            maxTriggerWidth={240}
            menuMinWidth={270}
            options={profileOptions}
            value={activeProfile ? activeProfile.id : ZERO_RULE_PROFILE_ID}
            onChange={handleSelectProfile}
            title="选择可复用的升级映射规则集"
          />

          <button
            type="button"
            className={`abap-diff-btn sm ${rulesDrawerOpen ? 'active' : ''}`}
            onClick={() => setRulesDrawerOpen((v) => !v)}
          >
            {rulesDrawerOpen ? '收起规则' : `规则配置 (${enabledRules.length})`}
          </button>

          <div className="abap-diff-seg">
            <button
              type="button"
              className={`abap-diff-seg-btn ${filterMode === 'all' ? 'active' : ''}`}
              onClick={() => setFilterMode('all')}
            >
              全部 {effectiveStats.totalRows}
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${filterMode === 'highlighted' ? 'active' : ''}`}
              onClick={() => setFilterMode('highlighted')}
            >
              仅标黄 {effectiveStats.highlighted}
            </button>
            <button
              type="button"
              className={`abap-diff-seg-btn ${filterMode === 'hardcode' ? 'active' : ''}`}
              onClick={() => setFilterMode('hardcode')}
            >
              硬编码
            </button>
          </div>

          <input
            type="text"
            className="abap-diff-search"
            style={{ width: 150, height: 26, paddingLeft: 8, fontSize: 11.5 }}
            placeholder="搜字段 / 值 / 来源..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>

        <div className="abap-upgrade-toolbar-right">
          {ddicLoadingCount > 0 && (
            <span className="abap-upgrade-hint">加载 SAP 字典 ({ddicLoadingCount})...</span>
          )}
          {toastMsg && <span className="abap-flow-toast">{toastMsg}</span>}
          <button
            type="button"
            className="abap-diff-btn sm"
            onClick={() => void handleCopyHighlightedTable()}
            title="复制带黄色高亮底色的富文本表格，直接 Ctrl+V 粘贴到 Excel"
          >
            复制标黄表
          </button>
          <button
            type="button"
            className="abap-diff-btn sm"
            onClick={handleExportExcel}
            title="导出为保留黄底标色与分组表头的 Excel 文件"
          >
            导出 Excel
          </button>
          <button
            type="button"
            className="abap-diff-btn sm ghost"
            onClick={() => void handleCopyMarkdown()}
          >
            MD
          </button>
          <button
            type="button"
            className="abap-diff-btn sm primary"
            disabled={effectiveStats.highlighted === 0}
            onClick={() => void handleSendToChat()}
            title="将确认后的标黄改造清单（含精确行号与新旧映射）发送给对话直接改码"
          >
            {getCopilotSendButtonLabel(true)}改码 ({effectiveStats.highlighted})
          </button>
        </div>
      </div>

      {/* Active Rules Summary Strip */}
      {activeProfile && enabledRules.length > 0 && !rulesDrawerOpen && (
        <div className="abap-upgrade-rule-strip">
          {enabledRules.map((r) => (
            <button
              key={r.id}
              type="button"
              className="abap-upgrade-rule-chip"
              onClick={() => setRulesDrawerOpen(true)}
              title={`字段：${r.fieldAliases.join(', ')}${r.note ? ` · ${r.note}` : ''}`}
            >
              <strong>{r.label || r.fieldAliases[0] || '规则'}</strong>
              <span>
                {r.mode === 'value_map' || r.mode === 'prefix_map'
                  ? `${r.oldValue || '*'} → ${r.newValue || '?'}`
                  : r.mode === 'lookup_table'
                    ? `查表 ${r.newValue || '配置表'}`
                    : '全量关注'}
              </span>
            </button>
          ))}
          <span className="abap-upgrade-legend">
            <i className="abap-upg-dot hardcode" /> 硬编码命中 ({effectiveStats.hardcode})
            <i className="abap-upg-dot branch" /> 分支拼接 ({effectiveStats.branch})
            <i className="abap-upg-dot dynamic" /> 动态来源 ({effectiveStats.dynamic})
          </span>
        </div>
      )}

      {/* Collapsible Rule Editor & Excel Bulk Paste Panel */}
      {rulesDrawerOpen && (
        <div className="abap-upgrade-rules-drawer">
          <div className="abap-upgrade-rules-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 12 }}>
                {activeProfile ? `规则集：${activeProfile.name}` : '当前处于「零规则底表盘点」模式'}
              </strong>
              <label className="abap-upgrade-check-inline" title="开启后输入如 BLART 自动兼容 DOC_TYPE 等常见 SAP 同义字段；自建 Z* 字段始终按原名匹配">
                <input
                  type="checkbox"
                  checked={expandCommonAliases}
                  onChange={(e) => setExpandCommonAliases(e.target.checked)}
                />
                <span>自动兼容 SAP 同义字段</span>
              </label>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" className="abap-diff-btn sm primary" onClick={handleAddRule}>
                + 添加规则
              </button>
              <button
                type="button"
                className={`abap-diff-btn sm ${pasteBoxOpen ? 'active' : ''}`}
                onClick={() => setPasteBoxOpen((v) => !v)}
              >
                从 Excel 粘贴导入
              </button>
              {creatingProfile ? (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="text"
                    className="abap-diff-search"
                    style={{ width: 140, height: 24, paddingLeft: 7, fontSize: 11.5 }}
                    placeholder="新规则集名称"
                    value={newProfileName}
                    onChange={(e) => setNewProfileName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateProfile();
                    }}
                  />
                  <button type="button" className="abap-diff-btn sm primary" onClick={handleCreateProfile}>
                    创建
                  </button>
                  <button type="button" className="abap-diff-btn sm ghost" onClick={() => setCreatingProfile(false)}>
                    取消
                  </button>
                </span>
              ) : (
                <button type="button" className="abap-diff-btn sm ghost" onClick={() => setCreatingProfile(true)}>
                  新建规则集
                </button>
              )}
              {activeProfile && (
                <button type="button" className="abap-diff-btn sm ghost" onClick={handleDeleteActiveProfile}>
                  删除此规则集
                </button>
              )}
            </div>
          </div>

          {pasteBoxOpen && (
            <div className="abap-upgrade-paste-box">
              <textarea
                rows={4}
                className="abap-upgrade-paste-area"
                placeholder={
                  '直接从 Excel 复制粘贴（Tab 或逗号分隔，支持 2~4 列）：\n凭证类型(BLART,DOC_TYPE)\tKR\tDX\t红通凭证类型升级\n公司代码(BUKRS,COMP_CODE)\t1000\t2000\t新公司代码\n总账科目(HKONT,GL_ACCOUNT)\t0021*\t0022*\t科目段迁移\n工厂(WERKS)\t查表 ZMAP_WERKS'
                }
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
              />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
                <span style={{ fontSize: 11.5, color: 'var(--abap-text-2)' }}>
                  已识别 {parsedPastePreview.length} 条映射规则
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="abap-diff-btn sm ghost" onClick={() => setPasteBoxOpen(false)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="abap-diff-btn sm primary"
                    disabled={parsedPastePreview.length === 0}
                    onClick={handleConfirmPasteImport}
                  >
                    确认导入 ({parsedPastePreview.length})
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeProfile && (
            <div className="abap-upgrade-rules-table-wrap">
              <table className="abap-upgrade-rules-table">
                <thead>
                  <tr>
                    <th style={{ width: 32 }}>启</th>
                    <th style={{ width: 105 }}>业务名称</th>
                    <th style={{ width: 190 }}>字段ID / 别名 / 中文（逗号隔开）</th>
                    <th style={{ width: 135 }}>改造模式</th>
                    <th style={{ width: 95 }}>原值 / 前缀</th>
                    <th style={{ width: 120 }}>新值 / 映射表</th>
                    <th>备注说明</th>
                    <th style={{ width: 36 }} />
                  </tr>
                </thead>
                <tbody>
                  {activeProfile.rules.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 12, color: 'var(--abap-text-3)' }}>
                        暂无规则，点击「+ 添加规则」或「从 Excel 粘贴导入」
                      </td>
                    </tr>
                  ) : (
                    activeProfile.rules.map((r) => (
                      <tr key={r.id}>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={r.enabled}
                            onChange={(e) => handleUpdateRule(r.id, { enabled: e.target.checked })}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="abap-upg-cell-input"
                            placeholder="如 凭证类型"
                            value={r.label}
                            onChange={(e) => handleUpdateRule(r.id, { label: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="abap-upg-cell-input mono"
                            placeholder="BLART, DOC_TYPE, Z*"
                            value={r.fieldAliases.join(', ')}
                            onChange={(e) =>
                              handleUpdateRule(r.id, {
                                fieldAliases: e.target.value
                                  .split(/[,，;\s]+/)
                                  .map((s) => s.trim())
                                  .filter(Boolean),
                              })
                            }
                          />
                        </td>
                        <td>
                          <CustomSelect
                            minTriggerWidth={122}
                            menuMinWidth={145}
                            options={RULE_MODE_OPTIONS}
                            value={r.mode}
                            onChange={(v) => handleUpdateRule(r.id, { mode: v as UpgradeRuleMode })}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="abap-upg-cell-input mono"
                            disabled={r.mode === 'lookup_table' || r.mode === 'field_watch'}
                            placeholder={r.mode === 'prefix_map' ? '0021*' : 'KR'}
                            value={r.oldValue ?? ''}
                            onChange={(e) => handleUpdateRule(r.id, { oldValue: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="abap-upg-cell-input mono"
                            disabled={r.mode === 'field_watch'}
                            placeholder={r.mode === 'lookup_table' ? 'ZMAP_*' : 'DX'}
                            value={r.newValue ?? ''}
                            onChange={(e) => handleUpdateRule(r.id, { newValue: e.target.value })}
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            className="abap-upg-cell-input"
                            placeholder="可选改造说明"
                            value={r.note ?? ''}
                            onChange={(e) => handleUpdateRule(r.id, { note: e.target.value })}
                          />
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            className="abap-diff-btn sm ghost"
                            style={{ padding: '0 5px' }}
                            onClick={() => handleDeleteRule(r.id)}
                            title="删除此规则"
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {aiRowError && (
        <div className="abap-flow-ai-err" style={{ margin: '6px 12px 0' }}>
          AI 补全失败：{aiRowError}
        </div>
      )}

      {/* Main Grouped Audit Tables */}
      <div className="abap-upgrade-body">
        {visibleGroups.length === 0 ? (
          <div className="abap-diff-empty">
            {auditResult.groups.length === 0
              ? '当前源码中未检测到结构体赋值、常量或过滤条件'
              : '当前筛选条件下无匹配项，可切换「全部」查看完整底表'}
          </div>
        ) : (
          visibleGroups.map(({ grp, filteredRows, highlightedInGroup }) => {
            const isCollapsed = Boolean(collapsedGroups[grp.id]);
            return (
              <div key={grp.id} className="abap-upgrade-group-card">
                <div
                  className="abap-upgrade-group-head"
                  onClick={() =>
                    setCollapsedGroups((prev) => ({ ...prev, [grp.id]: !prev[grp.id] }))
                  }
                >
                  <div className="abap-upgrade-group-title-wrap">
                    <span className="abap-upgrade-caret">{isCollapsed ? '▸' : '▾'}</span>
                    <strong className="abap-upgrade-group-title">{grp.title}</strong>
                    {grp.subtitle && <span className="abap-upgrade-group-sub">{grp.subtitle}</span>}
                  </div>
                  <div className="abap-upgrade-group-badges">
                    {highlightedInGroup > 0 && (
                      <span className="abap-upgrade-badge hit">标黄 {highlightedInGroup}</span>
                    )}
                    <span className="abap-upgrade-badge muted">共 {filteredRows.length} 项</span>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="abap-upgrade-table-wrap">
                    <table className="abap-upgrade-table">
                      <thead>
                        <tr>
                          <th style={{ width: '21%' }}>字段名（中文 + ID）</th>
                          <th style={{ width: '23%' }}>设定的值</th>
                          <th style={{ width: '24%' }}>值的来源</th>
                          <th style={{ width: '22%' }}>建议改为 / 改造标注</th>
                          <th style={{ width: '10%', textAlign: 'right' }}>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRows.map((row) => {
                          const ov = overrides[row.id];
                          const eff = resolveEffectiveRowHighlight(row, ov);
                          const isSelected = selectedLine !== null && row.relatedLines.includes(selectedLine);
                          const rowCls = [
                            'abap-upgrade-row',
                            eff.isHighlighted ? `tone-${eff.tone}` : eff.tone === 'notice' ? 'tone-notice' : '',
                            isSelected ? 'selected' : '',
                          ]
                            .filter(Boolean)
                            .join(' ');
                          const fieldTitle = row.fieldLabel
                            ? `${row.fieldLabel} (${row.fieldName})`
                            : row.fieldName;

                          return (
                            <tr
                              key={row.id}
                              className={rowCls}
                              onClick={() =>
                                onSelectRange(
                                  row.line,
                                  row.endLine,
                                  fieldTitle,
                                  `${eff.valueText} · ${row.sourceDisplay}`,
                                )
                              }
                            >
                              <td>
                                <div className="abap-upg-field-main">
                                  <strong>{row.fieldLabel || row.fieldName}</strong>
                                  {row.fieldLabel && (
                                    <span className="abap-upg-field-id">({row.fieldName})</span>
                                  )}
                                </div>
                                <div className="abap-upg-line-pills">
                                  {row.relatedLines.slice(0, 4).map((ln) => (
                                    <button
                                      key={ln}
                                      type="button"
                                      className="abap-upg-line-pill"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectRange(ln, ln, fieldTitle, formatOriginTag(ln));
                                      }}
                                    >
                                      {formatOriginTag(ln)}
                                    </button>
                                  ))}
                                </div>
                              </td>

                              <td>
                                <div className="abap-upg-val-text">{eff.valueText}</div>
                                {row.isMultiBranch && (
                                  <button
                                    type="button"
                                    className="abap-upg-mini-link"
                                    disabled={aiBusyRowId === row.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleAiSummarizeRow(row);
                                    }}
                                    title="调用 AI 把复杂多分支赋值概括成一句业务口径（低 Token）"
                                  >
                                    {aiBusyRowId === row.id ? 'AI 总结中...' : ov?.aiValueNote ? '刷新 AI 口径' : 'AI 补全分支口径'}
                                  </button>
                                )}
                              </td>

                              <td>
                                <div className="abap-upg-src-text">{row.sourceDisplay}</div>
                              </td>

                              <td onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="text"
                                  className="abap-upg-suggest-input"
                                  placeholder={eff.isHighlighted ? '填写改造方式，如 KR → DX' : '可选备注'}
                                  value={eff.suggestion}
                                  onChange={(e) =>
                                    updateOverride(row.id, { customSuggestion: e.target.value })
                                  }
                                />
                                {row.matchedRules.length > 0 && eff.isHighlighted && (
                                  <div className="abap-upg-match-tags">
                                    {row.matchedRules.slice(0, 2).map((m) => (
                                      <span key={m.ruleId} className={`abap-upg-tag kind-${m.matchKind}`}>
                                        {m.matchReason}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>

                              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  className={`abap-upg-mark-btn ${eff.isHighlighted ? 'marked' : ''}`}
                                  onClick={() => {
                                    if (eff.isHighlighted) {
                                      updateOverride(row.id, {
                                        mark: row.highlight === 'none' || row.highlight === 'hardcode_notice' ? undefined : 'dismiss',
                                      });
                                    } else {
                                      updateOverride(row.id, { mark: 'force_highlight' });
                                    }
                                  }}
                                  title={eff.isHighlighted ? '取消标黄' : '手动标黄此字段'}
                                >
                                  {eff.isHighlighted ? '已标黄' : '标黄'}
                                </button>
                                {!eff.isHighlighted && (
                                  <button
                                    type="button"
                                    className="abap-upg-addrule-btn"
                                    onClick={() => handleQuickCreateRuleFromRow(row)}
                                    title="将该字段加入映射规则集（后续程序自动标黄）"
                                  >
                                    +规则
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
