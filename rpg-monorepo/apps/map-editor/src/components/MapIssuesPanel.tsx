'use client';

import type { EditorApi } from '@/lib/use-editor';

export function MapIssuesPanel({ editor }: { editor: EditorApi }) {
  const errors = editor.issues.filter((issue) => issue.severity === 'error').length;
  const warnings = editor.issues.length - errors;

  return (
    <section className="panel-section map-issues-section">
      <div className="section-heading">
        <h2>内容检查</h2>
        <span className={errors > 0 ? 'badge danger' : 'badge ok'}>
          {errors > 0 ? `${errors} 错误` : '无错误'}
        </span>
      </div>
      <div className="map-issue-list">
        {editor.issues.length === 0 ? (
          <p className="panel-hint">当前地图的对象引用与出生点检查通过。</p>
        ) : (
          editor.issues.map((issue, index) => (
            <button
              key={`${issue.objectId ?? 'map'}-${index}`}
              type="button"
              className={`map-issue-row ${issue.severity}`}
              onClick={() => {
                if (issue.objectId !== undefined) {
                  editor.selectObject(issue.objectId);
                }
              }}
            >
              <span className="map-issue-dot" />
              <span>
                {issue.objectName ? <strong>{issue.objectName}</strong> : null}
                {issue.objectName ? '：' : null}
                {issue.message}
              </span>
            </button>
          ))
        )}
      </div>
      <p className="panel-hint">
        检查 NPC 对话/贴图/动画/图集帧/日程、宝箱物品、传送目标地图/出生点、旗帜与贴图引用。
        保存后仍建议运行
        <code>pnpm validate:content</code>。
      </p>
      {warnings > 0 ? (
        <p className="panel-hint warning">{warnings} 个警告，不阻塞保存。</p>
      ) : null}
    </section>
  );
}
