'use client';

import { useEffect, useState } from 'react';

import type { MapEncounterWeight } from '@sylvie/types';

import {
  clamp,
  getObjectBoolean,
  getObjectNumber,
  getObjectString,
  objectLayer,
  objectTypeDef,
  tileSize,
} from '@/lib/map-utils';
import type { ObjectFieldDef, TiledObject } from '@/lib/types';
import type { EditorApi } from '@/lib/use-editor';

interface InspectorProps {
  editor: EditorApi;
}

const DIALOGUE_EDITOR_URL =
  process.env.NEXT_PUBLIC_DIALOGUE_EDITOR_URL ?? 'http://localhost:5176';
const DATA_EDITOR_URL =
  process.env.NEXT_PUBLIC_DATA_EDITOR_URL ?? 'http://localhost:5179';
const MINIGAME_EDITOR_URL =
  process.env.NEXT_PUBLIC_MINIGAME_EDITOR_URL ?? 'http://localhost:5182';

function ObjectField({
  editor,
  object,
  field,
}: {
  editor: EditorApi;
  object: TiledObject;
  field: ObjectFieldDef;
}) {
  const commonClass = 'editor-input';
  const references = editor.references;

  if (field.key === 'dialogue') {
    const value = getObjectString(object, 'dialogue');
    const missing = value && !references.dialogues.some((entry) => entry.id === value);
    return (
      <label className="field">
        <span>对话 ID</span>
        <div className="inline-action">
          <select
            className={commonClass}
            value={value}
            onChange={(event) =>
              editor.setObjectField(object.id, 'dialogue', event.target.value)
            }
          >
            <option value="">（未绑定对话）</option>
            {missing ? <option value={value}>{value}（不存在）</option> : null}
            {references.dialogues.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.id}
                {entry.detail ? ` · ${entry.detail}` : ''}
              </option>
            ))}
          </select>
          <a
            className="mini-button link-button"
            href={
              value
                ? `${DIALOGUE_EDITOR_URL}/?dialogue=${encodeURIComponent(value)}`
                : DIALOGUE_EDITOR_URL
            }
            target="_blank"
            rel="noreferrer"
            title="在对话编辑器中打开"
          >
            编辑
          </a>
        </div>
      </label>
    );
  }

  if (field.key === 'itemId') {
    const value = getObjectString(object, field.key, '');
    return (
      <label className="field">
        <span>{field.label}</span>
        <div className="inline-action">
          <input
            className={commonClass}
            list="map-ref-items"
            placeholder={field.placeholder}
            value={value}
            onChange={(event) =>
              editor.setObjectField(object.id, field.key, event.target.value)
            }
          />
          {value ? (
            <a
              className="mini-button link-button"
              href={`${DATA_EDITOR_URL}/?kind=items&id=${encodeURIComponent(value)}`}
              target="_blank"
              rel="noreferrer"
              title="在数据表编辑器中打开"
            >
              查看
            </a>
          ) : null}
        </div>
      </label>
    );
  }

  if (field.key === 'minigameId') {
    const value = getObjectString(object, field.key, '');
    return (
      <label className="field">
        <span>{field.label}</span>
        <div className="inline-action">
          <input
            className={commonClass}
            list="map-ref-minigames"
            placeholder={field.placeholder}
            value={value}
            onChange={(event) =>
              editor.setObjectField(object.id, field.key, event.target.value)
            }
          />
          <a
            className="mini-button link-button"
            href={
              value
                ? `${MINIGAME_EDITOR_URL}/?id=${encodeURIComponent(value)}`
                : MINIGAME_EDITOR_URL
            }
            target="_blank"
            rel="noreferrer"
            title="在小游戏编辑器中打开"
          >
            编辑
          </a>
        </div>
      </label>
    );
  }

  if (field.key === 'sprite') {
    return (
      <label className="field">
        <span>{field.label}</span>
        <input
          className={commonClass}
          list="map-ref-sprites"
          placeholder={field.placeholder}
          value={getObjectString(object, field.key, '')}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        />
      </label>
    );
  }

  if (field.key === 'animation') {
    return (
      <label className="field">
        <span>{field.label}</span>
        <input
          className={commonClass}
          list="map-ref-animations"
          placeholder={field.placeholder}
          value={getObjectString(object, field.key, '')}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        />
      </label>
    );
  }

  if (field.key === 'frame') {
    return (
      <label className="field">
        <span>{field.label}</span>
        <input
          className={commonClass}
          list="map-ref-frames"
          placeholder={field.placeholder}
          value={getObjectString(object, field.key, '')}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        />
      </label>
    );
  }

  if (
    field.key === 'hideFlag' ||
    field.key === 'requiresFlag' ||
    field.key === 'revealFlag' ||
    field.key === 'flag'
  ) {
    return (
      <label className="field">
        <span>{field.label}</span>
        <input
          className={commonClass}
          list="map-ref-flags"
          placeholder={field.placeholder}
          value={getObjectString(object, field.key, '')}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        />
      </label>
    );
  }

  if (field.key === 'requiresWeather') {
    return (
      <label className="field">
        <span>{field.label}</span>
        <input
          className={commonClass}
          list="map-ref-weathers"
          placeholder={field.placeholder}
          value={getObjectString(object, field.key, '')}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        />
      </label>
    );
  }

  if (field.key === 'cutsceneId') {
    return (
      <label className="field">
        <span>{field.label}</span>
        <input
          className={commonClass}
          list="map-ref-cutscenes"
          placeholder={field.placeholder}
          value={getObjectString(object, field.key, '')}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        />
      </label>
    );
  }

  if (field.key === 'encounterId') {
    return (
      <label className="field">
        <span>{field.label}</span>
        <input
          className={commonClass}
          list="map-ref-encounters"
          placeholder={field.placeholder}
          value={getObjectString(object, field.key, '')}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        />
      </label>
    );
  }

  if (field.key === 'targetMap') {
    const value = getObjectString(object, 'targetMap');
    const missing = value && !references.maps.some((entry) => entry.id === value);
    return (
      <label className="field">
        <span>{field.label}</span>
        <select
          className={commonClass}
          value={value}
          onChange={(event) =>
            editor.setObjectField(object.id, 'targetMap', event.target.value)
          }
        >
          <option value="">（未选择）</option>
          {missing ? <option value={value}>{value}（不存在）</option> : null}
          {references.maps.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name} · {entry.id}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.key === 'targetSpawn') {
    const targetMap = getObjectString(object, 'targetMap');
    const spawns =
      references.maps.find((entry) => entry.id === targetMap)?.spawns ?? [];
    const value = getObjectString(object, 'targetSpawn');
    const missing = value && !spawns.includes(value);
    return (
      <label className="field">
        <span>{field.label}</span>
        <select
          className={commonClass}
          value={value}
          onChange={(event) =>
            editor.setObjectField(object.id, 'targetSpawn', event.target.value)
          }
        >
          <option value="">（未选择）</option>
          {missing ? <option value={value}>{value}（不存在）</option> : null}
          {spawns.map((spawn) => (
            <option key={spawn} value={spawn}>
              {spawn}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.kind === 'bool') {
    // 与运行时一致：NPC 的 solid 缺省为 true，勾选框需反映该默认值。
    const fallback = field.key === 'solid';
    return (
      <label className="inspector-check">
        <input
          type="checkbox"
          checked={getObjectBoolean(object, field.key, fallback)}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.checked)
          }
        />
        <span>{field.label}</span>
      </label>
    );
  }
  if (field.kind === 'number') {
    const fallback = field.defaultValue ?? field.min ?? 0;
    return (
      <label className="field">
        <span>{field.label}</span>
        <input
          className={commonClass}
          type="number"
          min={field.min}
          max={field.max}
          step={field.step ?? 1}
          value={getObjectNumber(object, field.key, fallback)}
          onChange={(event) => {
            const parsed = Number(event.target.value);
            const value = Number.isFinite(parsed) ? parsed : fallback;
            editor.setObjectField(
              object.id,
              field.key,
              clamp(value, field.min ?? -9999, field.max ?? 999999),
            );
          }}
        />
      </label>
    );
  }
  if (field.kind === 'select' && field.options) {
    const rawValue = getObjectString(object, field.key, '');
    const currentValue = rawValue || field.options[0]?.value || '';
    const known = field.options.some((option) => option.value === currentValue);
    return (
      <label className="field">
        <span>{field.label}</span>
        <select
          className={commonClass}
          value={currentValue}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        >
          {!known && currentValue ? (
            <option value={currentValue}>{currentValue}（未识别）</option>
          ) : null}
          {field.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (field.kind === 'textarea') {
    return (
      <label className="field">
        <span>{field.label}</span>
        <textarea
          className={`${commonClass} textarea`}
          rows={3}
          placeholder={field.placeholder}
          value={getObjectString(object, field.key, '')}
          onChange={(event) =>
            editor.setObjectField(object.id, field.key, event.target.value)
          }
        />
      </label>
    );
  }
  return (
    <label className="field">
      <span>{field.label}</span>
      <input
        className={commonClass}
        type="text"
        placeholder={field.placeholder}
        value={getObjectString(object, field.key, '')}
        onChange={(event) =>
          editor.setObjectField(object.id, field.key, event.target.value)
        }
      />
    </label>
  );
}

export function Inspector({ editor }: InspectorProps) {
  const [sizeWidth, setSizeWidth] = useState(String(editor.map.width));
  const [sizeHeight, setSizeHeight] = useState(String(editor.map.height));

  useEffect(() => {
    setSizeWidth(String(editor.map.width));
    setSizeHeight(String(editor.map.height));
  }, [editor.map.height, editor.map.width]);

  const object = editor.selectedObject;
  const objectDef = object ? objectTypeDef(object.type) : null;
  const objectLocked = Boolean(objectLayer(editor.map)?.locked);
  const mapMeta = editor.mapMeta;
  const size = tileSize(editor.map);
  const objectIssues = object
    ? editor.issues.filter((issue) => issue.objectId === object.id)
    : [];

  const setEncounters = (encounters: MapEncounterWeight[]): void => {
    editor.updateMapMeta({ encounters });
  };

  return (
    <section className="panel-section inspector-section">
      {object && objectDef ? (
        <div className="inspector-object">
          <div className="section-heading">
            <h2>对象属性</h2>
            <span className="badge" style={{ borderColor: objectDef.color }}>
              {objectDef.label}
            </span>
          </div>
          {objectLocked ? (
            <p className="panel-hint warning">
              对象图层已锁定，取消图层面板中的锁定后才能修改对象。
            </p>
          ) : null}
          <fieldset className="object-fieldset" disabled={objectLocked}>
            <label className="field">
              <span>对象名 / ID</span>
              <input
                className="editor-input"
                type="text"
                value={object.name}
                onChange={(event) => editor.setObjectName(object.id, event.target.value)}
              />
            </label>
            <p className="panel-hint warning">
              对象名就是游戏内 ID，修改后需同步传送、对话或旗帜引用。
            </p>
            <div className="object-meta">
              <span>ID {object.id}</span>
              <span>
                格子 {Math.floor(object.x / size)}, {Math.floor(object.y / size)}
              </span>
              {object.point ? <span>点对象</span> : null}
            </div>
            {objectIssues.length > 0 ? (
              <div className="map-object-issues">
                {objectIssues.map((issue, index) => (
                  <div key={index} className={`map-object-issue ${issue.severity}`}>
                    {issue.message}
                  </div>
                ))}
              </div>
            ) : null}
            {objectDef.fields.length === 0 ? (
              <p className="panel-hint">该类型没有额外属性。</p>
            ) : (
              <div className="field-list">
                {objectDef.fields.map((field) => (
                  <ObjectField
                    key={field.key}
                    editor={editor}
                    object={object}
                    field={field}
                  />
                ))}
              </div>
            )}
            {!objectDef.point ? (
              <>
                <div className="field-row">
                  <label className="field">
                    <span>宽（格）</span>
                    <input
                      className="editor-input"
                      type="number"
                      min={1}
                      value={editor.transitionSize(object).width}
                      onChange={(event) =>
                        editor.setObjectSize(
                          object.id,
                          Number(event.target.value) || 1,
                          editor.transitionSize(object).height,
                        )
                      }
                    />
                  </label>
                  <label className="field">
                    <span>高（格）</span>
                    <input
                      className="editor-input"
                      type="number"
                      min={1}
                      value={editor.transitionSize(object).height}
                      onChange={(event) =>
                        editor.setObjectSize(
                          object.id,
                          editor.transitionSize(object).width,
                          Number(event.target.value) || 1,
                        )
                      }
                    />
                  </label>
                </div>
                {object.point ? (
                  <p className="panel-hint">
                    历史点传送按所在格 1×1 触发；修改宽高会转换为对齐当前格的矩形区域。
                  </p>
                ) : null}
              </>
            ) : null}
            <div className="field-row object-actions">
              <button
                type="button"
                className="secondary-button"
                onClick={() => editor.duplicateSelectedObject()}
              >
                复制对象（Ctrl+D）
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={() => editor.deleteSelectedObject()}
              >
                删除对象
              </button>
            </div>
          </fieldset>
        </div>
      ) : (
        <div className="empty-inspector">
          <h2>未选择对象</h2>
          <p className="panel-hint">
            用“选择”工具点击对象，或从对象列表中选择。选中后可编辑 NPC、宝箱、告示牌、传送区域等属性。
          </p>
        </div>
      )}

      <div className="inspector-divider" />

      <div className="map-meta">
        <div className="section-heading">
          <h2>地图属性</h2>
          <span className="muted">写入内容包</span>
        </div>
        <div className="object-meta">
          <span>{editor.fileName}</span>
          <span>{editor.map.width} × {editor.map.height}</span>
          <span>tile {size}</span>
        </div>
        <label className="field">
          <span>地图名称</span>
          <input
            className="editor-input"
            type="text"
            value={mapMeta.name}
            onChange={(event) => editor.updateMapMeta({ name: event.target.value })}
          />
        </label>
        <div className="field-row">
          <label className="field">
            <span>宽度（格）</span>
            <input
              className="editor-input"
              type="number"
              min={4}
              value={sizeWidth}
              onChange={(event) => setSizeWidth(event.target.value)}
            />
          </label>
          <label className="field">
            <span>高度（格）</span>
            <input
              className="editor-input"
              type="number"
              min={4}
              value={sizeHeight}
              onChange={(event) => setSizeHeight(event.target.value)}
            />
          </label>
        </div>
        <button
          type="button"
          className="secondary-button"
          onClick={() =>
            editor.resizeCurrentMap(Number(sizeWidth) || 1, Number(sizeHeight) || 1)
          }
        >
          应用尺寸（保留左上角内容）
        </button>
        <label className="inspector-check">
          <input
            type="checkbox"
            checked={mapMeta.safe}
            onChange={(event) => editor.updateMapMeta({ safe: event.target.checked })}
          />
          <span>安全区（关闭随机遭遇）</span>
        </label>
        <label className="field">
          <span>遭遇率（%）</span>
          <input
            className="editor-input"
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={Math.round(mapMeta.encounterRate * 1000) / 10}
            onChange={(event) =>
              editor.updateMapMeta({
                encounterRate: clamp(Number(event.target.value) / 100 || 0, 0, 1),
              })
            }
          />
        </label>
        <div className="section-heading small">
          <h3>遭遇表</h3>
          <button
            type="button"
            className="mini-button"
            onClick={() =>
              setEncounters([...mapMeta.encounters, { encounterId: '', weight: 10 }])
            }
          >
            + 遭遇
          </button>
        </div>
        <div className="encounter-list">
          {mapMeta.encounters.length === 0 ? (
            <p className="panel-hint">安全区或暂无随机遭遇。</p>
          ) : (
            mapMeta.encounters.map((entry, index) => (
              <div className="encounter-row" key={index}>
                <input
                  className="editor-input"
                  list="map-ref-encounters"
                  type="text"
                  placeholder="encounterId"
                  value={entry.encounterId}
                  onChange={(event) => {
                    const next = mapMeta.encounters.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, encounterId: event.target.value }
                        : item,
                    );
                    setEncounters(next);
                  }}
                />
                <input
                  className="editor-input weight"
                  type="number"
                  min={1}
                  value={entry.weight}
                  onChange={(event) => {
                    const next = mapMeta.encounters.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, weight: Number(event.target.value) || 1 }
                        : item,
                    );
                    setEncounters(next);
                  }}
                />
                <button
                  type="button"
                  className="layer-remove"
                  title="移除遭遇"
                  onClick={() =>
                    setEncounters(
                      mapMeta.encounters.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                >
                  ×
                </button>
              </div>
            ))
          )}
        </div>
        <div className="section-heading small">
          <h3>世界地图与快速旅行</h3>
        </div>
        <div className="field-row">
          <label className="field">
            <span>世界地图 X</span>
            <input
              className="editor-input"
              type="number"
              step={0.5}
              value={mapMeta.world?.x ?? 0}
              onChange={(event) =>
                editor.updateMapMeta({
                  world: {
                    ...(mapMeta.world ?? { x: 0, y: 0 }),
                    x: Number(event.target.value) || 0,
                  },
                })
              }
            />
          </label>
          <label className="field">
            <span>世界地图 Y</span>
            <input
              className="editor-input"
              type="number"
              step={0.5}
              value={mapMeta.world?.y ?? 0}
              onChange={(event) =>
                editor.updateMapMeta({
                  world: {
                    ...(mapMeta.world ?? { x: 0, y: 0 }),
                    y: Number(event.target.value) || 0,
                  },
                })
              }
            />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>区域名称</span>
            <input
              className="editor-input"
              type="text"
              placeholder="例如 风见村周边"
              value={mapMeta.world?.region ?? ''}
              onChange={(event) => {
                const region = event.target.value;
                editor.updateMapMeta({
                  world: {
                    ...(mapMeta.world ?? { x: 0, y: 0 }),
                    ...(region.trim() ? { region } : { region: undefined }),
                  },
                });
              }}
            />
          </label>
          <label className="field">
            <span>节点图标</span>
            <input
              className="editor-input"
              type="text"
              placeholder="可选，如 moon-crystal"
              value={mapMeta.world?.icon ?? ''}
              onChange={(event) => {
                const icon = event.target.value;
                editor.updateMapMeta({
                  world: {
                    ...(mapMeta.world ?? { x: 0, y: 0 }),
                    ...(icon.trim() ? { icon } : { icon: undefined }),
                  },
                });
              }}
            />
          </label>
        </div>
        <label className="inspector-check">
          <input
            type="checkbox"
            checked={mapMeta.world?.hidden === true}
            onChange={(event) => {
              const hidden = event.target.checked;
              editor.updateMapMeta({
                world: {
                  ...(mapMeta.world ?? { x: 0, y: 0 }),
                  ...(hidden ? { hidden: true } : { hidden: undefined }),
                },
              });
            }}
          />
          <span>室内/隐藏节点（不在世界地图画布显示）</span>
        </label>
        <div className="field-row">
          <label className="field">
            <span>快速旅行名称</span>
            <input
              className="editor-input"
              type="text"
              placeholder="留空不可快速旅行"
              value={mapMeta.fastTravel?.name ?? ''}
              onChange={(event) => {
                const travelName = event.target.value;
                const spawn = mapMeta.fastTravel?.spawn ?? '';
                editor.updateMapMeta({
                  fastTravel:
                    travelName.trim() || spawn.trim()
                      ? {
                          name: travelName,
                          spawn,
                          ...(mapMeta.fastTravel?.requiresFlag
                            ? { requiresFlag: mapMeta.fastTravel.requiresFlag }
                            : {}),
                        }
                      : undefined,
                });
              }}
            />
          </label>
          <label className="field">
            <span>到达出生点</span>
            <input
              className="editor-input"
              type="text"
              placeholder="例如 waystone"
              value={mapMeta.fastTravel?.spawn ?? ''}
              onChange={(event) => {
                const spawn = event.target.value;
                const travelName = mapMeta.fastTravel?.name ?? '';
                editor.updateMapMeta({
                  fastTravel:
                    travelName.trim() || spawn.trim()
                      ? {
                          name: travelName,
                          spawn,
                          ...(mapMeta.fastTravel?.requiresFlag
                            ? { requiresFlag: mapMeta.fastTravel.requiresFlag }
                            : {}),
                        }
                      : undefined,
                });
              }}
            />
          </label>
        </div>
        <label className="field">
          <span>快速旅行额外所需旗帜</span>
          <input
            className="editor-input"
            list="map-ref-flags"
            type="text"
            placeholder="可选"
            value={mapMeta.fastTravel?.requiresFlag ?? ''}
            disabled={!mapMeta.fastTravel?.name?.trim() || !mapMeta.fastTravel?.spawn?.trim()}
            onChange={(event) => {
              const requiresFlag = event.target.value;
              if (!mapMeta.fastTravel) return;
              editor.updateMapMeta({
                fastTravel: {
                  ...mapMeta.fastTravel,
                  ...(requiresFlag.trim() ? { requiresFlag } : { requiresFlag: undefined }),
                },
              });
            }}
          />
        </label>
        <p className="panel-hint">
          保存时同步写入 Tiled 地图与 <code>maps.json</code> 元数据。
        </p>
      </div>
    </section>
  );
}
