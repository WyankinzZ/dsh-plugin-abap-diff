import React, { useEffect, useState } from 'react';
import type { CustomFieldDictEntry } from '../shared/types.ts';
import {
  DEFAULT_CUSTOM_DICT_ENTRIES,
  formatStatusMapText,
  parseStatusMapText,
} from './custom-dict-store.ts';

interface BizCustomDictModalProps {
  entries: CustomFieldDictEntry[];
  initialTable?: string;
  initialField?: string;
  initialLabel?: string;
  onSaveEntries: (next: CustomFieldDictEntry[]) => void;
  onClose: () => void;
}

export function BizCustomDictModal({
  entries,
  initialTable = '',
  initialField = '',
  initialLabel = '',
  onSaveEntries,
  onClose,
}: BizCustomDictModalProps) {
  const cleanInitTable = initialTable.trim().toUpperCase() || '*';
  const cleanInitField = initialField.trim().toUpperCase().replace(/^[A-Z0-9_]+~/, '');
  const matchedInit =
    cleanInitField
      ? entries.find((e) => e.tableName === cleanInitTable && e.fieldName === cleanInitField) ??
        entries.find((e) => e.tableName === '*' && e.fieldName === cleanInitField)
      : undefined;

  const [editingId, setEditingId] = useState<string | null>(matchedInit?.id ?? null);
  const [tblInput, setTblInput] = useState(matchedInit?.tableName ?? (cleanInitTable || 'Z*'));
  const [fldInput, setFldInput] = useState(matchedInit?.fieldName ?? cleanInitField);
  const [labelInput, setLabelInput] = useState(matchedInit?.fieldLabel ?? initialLabel);
  const [statusText, setStatusText] = useState(
    matchedInit
      ? formatStatusMapText(matchedInit.statusMap)
      : 'P=待发送\nS=成功\nE=报错',
  );
  const [noteInput, setNoteInput] = useState(matchedInit?.note ?? '');
  const [searchText, setSearchText] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const selectEntry = (e: CustomFieldDictEntry) => {
    setEditingId(e.id);
    setTblInput(e.tableName);
    setFldInput(e.fieldName);
    setLabelInput(e.fieldLabel ?? '');
    setStatusText(formatStatusMapText(e.statusMap));
    setNoteInput(e.note ?? '');
    setFeedback(null);
  };

  const resetForm = () => {
    setEditingId(null);
    setTblInput(initialTable.trim().toUpperCase() || '');
    setFldInput('');
    setLabelInput('');
    setStatusText('');
    setNoteInput('');
    setFeedback(null);
  };

  const handleSaveOne = () => {
    const tableName = tblInput.trim().toUpperCase() || '*';
    const fieldName = fldInput.trim().toUpperCase().replace(/^[A-Z0-9_]+~/, '');
    if (!fieldName) {
      setFeedback('请填写字段名（如 ZSTAT 或 BWART）');
      return;
    }
    const statusMap = parseStatusMapText(statusText);
    const fieldLabel = labelInput.trim() || undefined;
    if (Object.keys(statusMap).length === 0 && !fieldLabel) {
      setFeedback('请至少填写中文别名或一行状态值映射（如 E=报错）');
      return;
    }
    const existing =
      entries.find((e) => e.id === editingId) ??
      entries.find((e) => e.tableName === tableName && e.fieldName === fieldName);
    const nextItem: CustomFieldDictEntry = {
      id: existing?.id ?? `dict-${Date.now()}`,
      tableName,
      fieldName,
      ...(fieldLabel ? { fieldLabel } : {}),
      statusMap,
      ...(noteInput.trim() ? { note: noteInput.trim() } : {}),
      updatedAt: new Date().toISOString(),
    };
    const nextList = existing
      ? entries.map((e) => (e.id === existing.id ? nextItem : e))
      : [nextItem, ...entries];
    onSaveEntries(nextList);
    setEditingId(nextItem.id);
    setFeedback(`已保存 ${tableName}.${fieldName}`);
  };

  const handleDeleteOne = (id: string) => {
    const next = entries.filter((e) => e.id !== id);
    onSaveEntries(next);
    if (editingId === id) resetForm();
  };

  const handleCopyJson = () => {
    const text = JSON.stringify(entries, null, 2);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setFeedback(`已复制 ${entries.length} 条词典 JSON，可发给团队成员导入`);
    }
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(importJson);
      if (!Array.isArray(parsed)) throw new Error('JSON 根节点必须是数组');
      const valid: CustomFieldDictEntry[] = [];
      for (const raw of parsed) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Partial<CustomFieldDictEntry>;
        const tbl = String(r.tableName ?? '*').trim().toUpperCase() || '*';
        const fld = String(r.fieldName ?? '').trim().toUpperCase();
        if (!fld) continue;
        valid.push({
          id: typeof r.id === 'string' && r.id ? r.id : `dict-${Date.now()}-${valid.length}`,
          tableName: tbl,
          fieldName: fld,
          ...(typeof r.fieldLabel === 'string' && r.fieldLabel.trim() ? { fieldLabel: r.fieldLabel.trim() } : {}),
          statusMap: r.statusMap && typeof r.statusMap === 'object' ? r.statusMap : {},
          ...(typeof r.note === 'string' && r.note.trim() ? { note: r.note.trim() } : {}),
          updatedAt: new Date().toISOString(),
        });
      }
      if (valid.length === 0) throw new Error('未识别到有效词典条目');
      const byKey = new Map(entries.map((e) => [`${e.tableName}.${e.fieldName}`, e]));
      for (const item of valid) {
        byKey.set(`${item.tableName}.${item.fieldName}`, item);
      }
      const merged = Array.from(byKey.values());
      onSaveEntries(merged);
      setImportOpen(false);
      setImportJson('');
      setFeedback(`已合并导入 ${valid.length} 条词典`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'JSON 解析失败');
    }
  };

  const visibleEntries = entries.filter((e) => {
    const q = searchText.trim().toLowerCase();
    if (!q) return true;
    return (
      e.tableName.toLowerCase().includes(q) ||
      e.fieldName.toLowerCase().includes(q) ||
      (e.fieldLabel ?? '').toLowerCase().includes(q) ||
      Object.entries(e.statusMap).some(
        ([k, v]) => k.toLowerCase().includes(q) || v.toLowerCase().includes(q),
      )
    );
  });

  return (
    <div className="abap-conn-modal-backdrop" onClick={onClose}>
      <div
        className="abap-conn-modal"
        style={{ width: 'min(820px, 100%)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <strong style={{ fontSize: 13.5 }}>状态码词典</strong>
          <div style={{ display: 'flex', gap: 5 }}>
            <button type="button" className="abap-diff-btn sm" onClick={handleCopyJson}>
              复制导出 JSON
            </button>
            <button
              type="button"
              className="abap-diff-btn sm"
              onClick={() => setImportOpen((v) => !v)}
            >
              导入 JSON
            </button>
            <button
              type="button"
              className="abap-diff-btn sm ghost"
              onClick={() => {
                const byKey = new Map(entries.map((e) => [`${e.tableName}.${e.fieldName}`, e]));
                for (const d of DEFAULT_CUSTOM_DICT_ENTRIES) {
                  if (!byKey.has(`${d.tableName}.${d.fieldName}`)) {
                    byKey.set(`${d.tableName}.${d.fieldName}`, d);
                  }
                }
                onSaveEntries(Array.from(byKey.values()));
                setFeedback('已补齐默认示例词典');
              }}
            >
              补齐示例
            </button>
            <button type="button" className="abap-diff-btn sm ghost" onClick={onClose}>
              ✕
            </button>
          </div>
        </div>

        {importOpen && (
          <div
            style={{
              padding: 8,
              borderRadius: 6,
              border: '1px solid var(--abap-border)',
              background: 'var(--abap-surface-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <textarea
              rows={3}
              style={{
                width: '100%',
                fontFamily: 'var(--abap-mono)',
                fontSize: 11,
                padding: 6,
                borderRadius: 5,
                border: '1px solid var(--abap-border)',
                background: 'var(--abap-surface)',
                color: 'var(--abap-text)',
              }}
              placeholder="粘贴团队共享的词典 JSON 数组..."
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
            />
            <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
              <button type="button" className="abap-diff-btn sm primary" onClick={handleImportJson}>
                合并导入
              </button>
              <button type="button" className="abap-diff-btn sm ghost" onClick={() => setImportOpen(false)}>
                取消
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div style={{ fontSize: 11.5, color: 'var(--abap-accent)', fontWeight: 500 }}>{feedback}</div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: 12, minHeight: 280 }}>
          {/* Left: Existing glossary list */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minHeight: 0 }}>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="text"
                className="abap-diff-search"
                style={{ flex: 1, paddingLeft: 8 }}
                placeholder="筛选表名、字段或译文..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
              <button type="button" className="abap-diff-btn sm" onClick={resetForm}>
                + 新增
              </button>
            </div>
            <div
              style={{
                flex: 1,
                maxHeight: 290,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 5,
              }}
            >
              {visibleEntries.length === 0 ? (
                <div style={{ fontSize: 11.5, color: 'var(--abap-text-3)', padding: 12 }}>暂无词典条目</div>
              ) : (
                visibleEntries.map((entry) => {
                  const isAct = entry.id === editingId;
                  const count = Object.keys(entry.statusMap).length;
                  return (
                    <div
                      key={entry.id}
                      onClick={() => selectEntry(entry)}
                      style={{
                        padding: '6px 8px',
                        borderRadius: 6,
                        border: `1px solid ${isAct ? 'var(--abap-accent)' : 'var(--abap-border)'}`,
                        background: isAct ? 'var(--abap-accent-soft)' : 'var(--abap-surface-subtle)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 2,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <div style={{ fontFamily: 'var(--abap-mono)', fontSize: 11.5, fontWeight: 600 }}>
                          {entry.tableName}.{entry.fieldName}
                          {entry.fieldLabel && (
                            <span style={{ fontFamily: 'inherit', fontWeight: 500, marginLeft: 6, color: 'var(--abap-text-2)' }}>
                              {entry.fieldLabel}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="abap-diff-btn sm ghost"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            handleDeleteOne(entry.id);
                          }}
                          title="删除此词典"
                        >
                          ✕
                        </button>
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--abap-text-3)' }}>
                        {count > 0
                          ? Object.entries(entry.statusMap)
                              .slice(0, 4)
                              .map(([k, v]) => `${k}:${v}`)
                              .join(' · ') + (count > 4 ? ` (+${count - 4})` : '')
                          : '仅字段中文别名'}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Editor */}
          <div
            style={{
              padding: 10,
              borderRadius: 7,
              border: '1px solid var(--abap-border)',
              background: 'var(--abap-surface-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div className="abap-conn-form-grid">
              <label className="abap-conn-field">
                <span>表名 (* 全局)</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                  placeholder="ZMM_LOG 或 *"
                  value={tblInput}
                  onChange={(e) => setTblInput(e.target.value.toUpperCase())}
                />
              </label>
              <label className="abap-conn-field">
                <span>字段名</span>
                <input
                  type="text"
                  className="abap-diff-search"
                  style={{ paddingLeft: 8, fontFamily: 'var(--abap-mono)' }}
                  placeholder="ZSTAT / BWART"
                  value={fldInput}
                  onChange={(e) => setFldInput(e.target.value.toUpperCase())}
                />
              </label>
            </div>
            <label className="abap-conn-field">
              <span>中文别名</span>
              <input
                type="text"
                className="abap-diff-search"
                style={{ paddingLeft: 8 }}
                placeholder="接口处理状态"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
              />
            </label>
            <label className="abap-conn-field" style={{ flex: 1 }}>
              <span>状态映射 (代码=说明)</span>
              <textarea
                rows={6}
                style={{
                  width: '100%',
                  fontFamily: 'var(--abap-mono)',
                  fontSize: 11.5,
                  padding: 8,
                  borderRadius: 6,
                  border: '1px solid var(--abap-border)',
                  background: 'var(--abap-surface)',
                  color: 'var(--abap-text)',
                  resize: 'vertical',
                }}
                placeholder={'P=待发送\nS=成功\nE=报错\nR=待重推'}
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
              />
            </label>
            <label className="abap-conn-field">
              <span>备注</span>
              <input
                type="text"
                className="abap-diff-search"
                style={{ paddingLeft: 8 }}
                placeholder="可选"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
              <button type="button" className="abap-diff-btn sm primary" onClick={handleSaveOne}>
                保存词典
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
