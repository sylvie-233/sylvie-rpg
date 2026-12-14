'use client';

import { useMemo } from 'react';

import {
  BATCH_FIELDS,
  BATCH_OPERATION_LABELS,
  previewBatchEdit,
} from '@/lib/batch-edit';
import type { BatchEditConfig, BatchOperation } from '@/lib/batch-edit';
import { TABLE_LABELS } from '@/lib/table-model';
import type { TableEntry, TableKind } from '@/lib/table-model';

interface BatchEditPanelProps {
  kind: TableKind;
  entries: Record<string, TableEntry>;
  checkedIds: string[];
  fieldKey: string;
  operation: BatchOperation;
  valueInput: string;
  round: boolean;
  onFieldChange: (fieldKey: string) => void;
  onOperationChange: (operation: BatchOperation) => void;
  onValueChange: (value: string) => void;
  onRoundChange: (round: boolean) => void;
  onClearSelection: () => void;
  onApply: (config: BatchEditConfig) => void;
}

export function BatchEditPanel({
  kind,
  entries,
  checkedIds,
  fieldKey,
  operation,
  valueInput,
  round,
  onFieldChange,
  onOperationChange,
  onValueChange,
  onRoundChange,
  onClearSelection,
  onApply,
}: BatchEditPanelProps) {
  const fields = BATCH_FIELDS[kind];
  const activeField = fields.find((field) => field.key === fieldKey) ?? fields[0];
  const numericValue = Number(valueInput);
  const valueValid = valueInput.trim() !== '' && Number.isFinite(numericValue);
  const preview = useMemo(() => {
    if (!activeField || !valueValid) {
      return null;
    }
    return previewBatchEdit(kind, entries, checkedIds, {
      field: activeField.key,
      operation,
      value: numericValue,
      round,
    });
  }, [activeField, checkedIds, entries, kind, numericValue, operation, round, valueValid]);

  const operationOptions = Object.entries(BATCH_OPERATION_LABELS) as [BatchOperation, string][];

  return (
    <div className="editor-card batch-card">
      <div className="editor-card-head">
        <h2>
          批量数值编辑 · {TABLE_LABELS[kind]}
          <span className="editor-hint"> 已选 {checkedIds.length} 条</span>
        </h2>
        <button type="button" className="editor-button" onClick={onClearSelection}>
          清空选择
        </button>
      </div>
      <div className="batch-controls">
        <label>
          字段
          <select
            className="editor-input"
            value={activeField?.key ?? ''}
            onChange={(event) => onFieldChange(event.target.value)}
          >
            {fields.map((field) => (
              <option key={field.key} value={field.key}>
                {field.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          操作
          <select
            className="editor-input"
            value={operation}
            onChange={(event) => onOperationChange(event.target.value as BatchOperation)}
          >
            {operationOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          数值
          <input
            className="editor-input"
            type="number"
            step={activeField?.step ?? 1}
            value={valueInput}
            onChange={(event) => onValueChange(event.target.value)}
          />
        </label>
        <label className="editor-check batch-round">
          <input
            type="checkbox"
            checked={round}
            onChange={(event) => onRoundChange(event.target.checked)}
          />
          结果取整
        </label>
        <button
          type="button"
          className="editor-button is-primary batch-apply"
          disabled={!preview || preview.changes.length === 0}
          onClick={() => {
            if (activeField && valueValid) {
              onApply({
                field: activeField.key,
                operation,
                value: numericValue,
                round,
              });
            }
          }}
        >
          应用调整{preview ? `（${preview.changes.length}）` : ''}
        </button>
      </div>
      <p className="editor-hint">
        加减 / 按比例只调整已有数值字段，设定可写入缺省字段；受字段上下限约束，整次应用只占一步撤销。
      </p>
      {!valueValid ? (
        <p className="editor-hint">请输入有限数字。</p>
      ) : preview ? (
        <>
          <div className="batch-summary">
            <span>将变更 {preview.changes.length} 条</span>
            <span>未变化 {preview.unchanged.length} 条</span>
            {preview.skipped.length > 0 ? <span>跳过 {preview.skipped.length} 条</span> : null}
          </div>
          {preview.issues.length > 0 ? (
            <ul className="batch-issues">
              {preview.issues.slice(0, 5).map((issue, index) => (
                <li key={`${issue}-${index}`}>{issue}</li>
              ))}
            </ul>
          ) : null}
          {preview.changes.length > 0 ? (
            <ul className="batch-change-list">
              {preview.changes.slice(0, 8).map((change) => (
                <li key={change.id}>
                  <strong>{change.id}</strong>
                  <span>
                    {change.before === undefined ? '（空）' : change.before} → {change.after}
                  </span>
                </li>
              ))}
              {preview.changes.length > 8 ? (
                <li>…以及另外 {preview.changes.length - 8} 条变更</li>
              ) : null}
            </ul>
          ) : (
            <p className="editor-hint">当前选择不会产生数值变化。</p>
          )}
        </>
      ) : null}
    </div>
  );
}
