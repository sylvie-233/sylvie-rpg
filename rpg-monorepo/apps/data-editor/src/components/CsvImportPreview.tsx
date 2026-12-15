'use client';

import type { CsvDiff, CsvImportMode } from '@/lib/csv-diff';
import { TABLE_LABELS } from '@/lib/table-model';
import type { CsvTableKind } from '@/lib/table-model';

interface CsvImportPreviewProps {
  kind: CsvTableKind;
  fileName: string;
  diff: CsvDiff;
  mode: CsvImportMode;
  incomingCount: number;
  onModeChange: (mode: CsvImportMode) => void;
  onApply: () => void;
  onCancel: () => void;
}

const STATUS_LABELS: Record<string, string> = {
  added: '新增',
  updated: '更新',
  removed: '删除',
};

export function CsvImportPreview({
  kind,
  fileName,
  diff,
  mode,
  incomingCount,
  onModeChange,
  onApply,
  onCancel,
}: CsvImportPreviewProps) {
  const changedItems = diff.items.filter((item) => item.status !== 'unchanged');
  const mergeDisabled = incomingCount === 0 || (diff.added.length === 0 && diff.updated.length === 0);
  const applyDisabled = incomingCount === 0 || (mode === 'merge' && mergeDisabled);

  return (
    <div className="editor-card csv-preview-card">
      <div className="editor-card-head">
        <h2>
          CSV 导入预览 · {TABLE_LABELS[kind]}
          <span className="editor-hint"> {fileName}</span>
        </h2>
        <div className="editor-card-head-tools">
          <button type="button" className="editor-button" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            className="editor-button is-primary"
            disabled={applyDisabled}
            onClick={onApply}
          >
            {mode === 'replace' ? '确认整表替换' : '确认合并导入'}
          </button>
        </div>
      </div>

      <div className="csv-preview-counts">
        <span className="is-added">新增 {diff.added.length}</span>
        <span className="is-updated">更新 {diff.updated.length}</span>
        <span className="is-removed">删除 {diff.removed.length}</span>
        <span>未变 {diff.unchanged.length}</span>
        <span className={diff.issues.length > 0 ? 'is-warning' : ''}>
          警告 / 错误 {diff.issues.length}
        </span>
      </div>

      <div className="csv-preview-modes">
        <label className="editor-check">
          <input
            type="radio"
            name="csv-import-mode"
            checked={mode === 'merge'}
            onChange={() => onModeChange('merge')}
          />
          合并（仅更新 / 新增，不删除缺失条目）
        </label>
        <label className="editor-check">
          <input
            type="radio"
            name="csv-import-mode"
            checked={mode === 'replace'}
            onChange={() => onModeChange('replace')}
          />
          整表替换（{diff.removed.length > 0 ? `删除 CSV 中缺失的 ${diff.removed.length} 条` : '按 CSV 重写当前表'}）
        </label>
      </div>

      {diff.removed.length > 0 && mode === 'merge' ? (
        <p className="editor-hint">
          合并模式会保留当前表中 CSV 未包含的 {diff.removed.length} 条记录；如需删除请选择整表替换。
        </p>
      ) : null}
      {incomingCount === 0 ? (
        <p className="editor-hint">CSV 中没有可导入的记录，无法应用。</p>
      ) : null}

      {diff.issues.length > 0 ? (
        <div className="csv-preview-issues">
          <strong>解析警告 / 错误</strong>
          <ul>
            {diff.issues.slice(0, 20).map((issue, index) => (
              <li key={`${issue}-${index}`}>{issue}</li>
            ))}
            {diff.issues.length > 20 ? <li>…以及另外 {diff.issues.length - 20} 项</li> : null}
          </ul>
        </div>
      ) : null}

      {changedItems.length > 0 ? (
        <ul className="csv-diff-list">
          {changedItems.slice(0, 40).map((item) => (
            <li key={item.id} className={`is-${item.status}`}>
              <span className="csv-diff-status">{STATUS_LABELS[item.status] ?? item.status}</span>
              <strong>{item.id}</strong>
              {item.changedFields.length > 0 ? (
                <small>字段：{item.changedFields.join('、')}</small>
              ) : null}
            </li>
          ))}
          {changedItems.length > 40 ? <li>…以及另外 {changedItems.length - 40} 条</li> : null}
        </ul>
      ) : (
        <p className="editor-hint">
          {incomingCount > 0 ? 'CSV 与当前表一致，没有变更。' : '没有可比较的记录。'}
        </p>
      )}
    </div>
  );
}
