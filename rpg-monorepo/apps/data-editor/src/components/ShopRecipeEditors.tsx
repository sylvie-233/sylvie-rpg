'use client';

import type { CraftingIngredientDef, ShopEntry } from '@sylvie/types';

import type { ReferenceOption } from '@/lib/table-model';

function parseOptionalNumber(raw: string): number | undefined {
  if (raw.trim() === '') {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function withOptionalNumber(
  entry: ShopEntry,
  key: 'price' | 'stock',
  value: number | undefined,
): ShopEntry {
  const next = { ...entry };
  if (value === undefined) {
    delete next[key];
  } else {
    next[key] = value;
  }
  return next;
}

function pickUnusedItemId(
  items: readonly { itemId: string }[],
  references: readonly ReferenceOption[],
): string {
  const used = new Set(items.map((entry) => entry.itemId));
  return references.find((reference) => !used.has(reference.id))?.id ?? references[0]?.id ?? '';
}

export function ItemReferenceSelect({
  value,
  items,
  placeholder,
  onChange,
}: {
  value: string;
  items: readonly ReferenceOption[];
  placeholder: string;
  onChange: (itemId: string) => void;
}) {
  const exists = items.some((option) => option.id === value);
  return (
    <select
      className="editor-input"
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {!value ? <option value="">{placeholder}</option> : null}
      {value && !exists ? <option value={value}>{value}（当前值，不存在）</option> : null}
      {items.map((option) => (
        <option key={option.id} value={option.id}>
          {option.name}（{option.id}）
        </option>
      ))}
    </select>
  );
}

export function ShopItemsEditor({
  items,
  references,
  onChange,
}: {
  items: readonly ShopEntry[];
  references: readonly ReferenceOption[];
  onChange: (items: ShopEntry[]) => void;
}) {
  const updateItem = (index: number, patch: Partial<ShopEntry>): void => {
    onChange(
      items.map((entry, current) => (current === index ? { ...entry, ...patch } : entry)),
    );
  };
  const addItem = (): void => {
    onChange([
      ...items,
      { itemId: pickUnusedItemId(items, references) },
    ]);
  };
  const removeItem = (index: number): void => {
    onChange(items.filter((_, current) => current !== index));
  };

  return (
    <div>
      <div className="editor-list-rows">
        {items.map((item, index) => (
          <div className="editor-list-row" key={`${item.itemId}-${index}`}>
            <label className="editor-grow">
              物品
              <ItemReferenceSelect
                value={item.itemId}
                items={references}
                placeholder="请选择物品"
                onChange={(itemId) => updateItem(index, { itemId })}
              />
            </label>
            <label className="editor-narrow">
              价格
              <input
                className="editor-input"
                type="number"
                min={0}
                step={1}
                placeholder="基础价"
                value={item.price === undefined ? '' : String(item.price)}
                onChange={(event) =>
                  updateItem(
                    index,
                    withOptionalNumber(item, 'price', parseOptionalNumber(event.target.value)),
                  )
                }
              />
            </label>
            <label className="editor-narrow">
              库存
              <input
                className="editor-input"
                type="number"
                min={0}
                step={1}
                placeholder="无限"
                value={item.stock === undefined ? '' : String(item.stock)}
                onChange={(event) =>
                  updateItem(
                    index,
                    withOptionalNumber(item, 'stock', parseOptionalNumber(event.target.value)),
                  )
                }
              />
            </label>
            <button
              type="button"
              className="editor-icon-button is-danger"
              title="移除商品"
              aria-label={`移除商品 ${item.itemId || index + 1}`}
              onClick={() => removeItem(index)}
            >
              ×
            </button>
          </div>
        ))}
        <button type="button" className="editor-button" onClick={addItem}>
          添加商品
        </button>
        {items.length === 0 ? (
          <p className="editor-hint">货单为空；玩家打开商店时将没有可购买的商品。</p>
        ) : null}
      </div>
      <p className="editor-hint">
        价格留空沿用物品基础价（若填写必须大于 0）；库存留空表示无限（若填写必须是非负整数）。
      </p>
    </div>
  );
}

export function RecipeOutputEditor({
  output,
  references,
  onChange,
}: {
  output: { itemId: string; count: number };
  references: readonly ReferenceOption[];
  onChange: (output: { itemId: string; count: number }) => void;
}) {
  return (
    <div className="editor-list-rows">
      <div className="editor-list-row">
        <label className="editor-grow">
          产物物品
          <ItemReferenceSelect
            value={output.itemId}
            items={references}
            placeholder="请选择产物"
            onChange={(itemId) => onChange({ ...output, itemId })}
          />
        </label>
        <label className="editor-narrow">
          数量
          <input
            className="editor-input"
            type="number"
            min={1}
            step={1}
            value={String(output.count)}
            onChange={(event) =>
              onChange({
                ...output,
                count: parseOptionalNumber(event.target.value) ?? 0,
              })
            }
          />
        </label>
      </div>
      <p className="editor-hint">产物必须引用已存在的物品，数量必须大于 0。</p>
    </div>
  );
}

export function RecipeMaterialsEditor({
  materials,
  references,
  onChange,
}: {
  materials: readonly CraftingIngredientDef[];
  references: readonly ReferenceOption[];
  onChange: (materials: CraftingIngredientDef[]) => void;
}) {
  const updateMaterial = (
    index: number,
    patch: Partial<CraftingIngredientDef>,
  ): void => {
    onChange(
      materials.map((material, current) =>
        current === index ? { ...material, ...patch } : material,
      ),
    );
  };
  const addMaterial = (): void => {
    onChange([
      ...materials,
      { itemId: pickUnusedItemId(materials, references), count: 1 },
    ]);
  };
  const removeMaterial = (index: number): void => {
    onChange(materials.filter((_, current) => current !== index));
  };

  return (
    <div className="editor-list-rows">
      {materials.map((material, index) => (
        <div className="editor-list-row" key={`${material.itemId}-${index}`}>
          <label className="editor-grow">
            材料
            <ItemReferenceSelect
              value={material.itemId}
              items={references}
              placeholder="请选择材料"
              onChange={(itemId) => updateMaterial(index, { itemId })}
            />
          </label>
          <label className="editor-narrow">
            数量
            <input
              className="editor-input"
              type="number"
              min={1}
              step={1}
              value={String(material.count)}
              onChange={(event) =>
                updateMaterial(index, {
                  count: parseOptionalNumber(event.target.value) ?? 0,
                })
              }
            />
          </label>
          <button
            type="button"
            className="editor-icon-button is-danger"
            title="移除材料"
            aria-label={`移除材料 ${material.itemId || index + 1}`}
            onClick={() => removeMaterial(index)}
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" className="editor-button" onClick={addMaterial}>
        添加材料
      </button>
      {materials.length === 0 ? (
        <p className="editor-hint">尚未配置材料；任意材料行都需要引用物品且数量大于 0。</p>
      ) : null}
    </div>
  );
}
