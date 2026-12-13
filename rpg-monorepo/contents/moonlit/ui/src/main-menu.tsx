import { useEffect, useMemo, useState } from 'react';

import type {
  EquipmentSlot,
  GameController,
  InventoryEntryView,
  ItemDef,
  MenuTab,
  PartyMemberView,
  UiState,
} from '@sylvie/types';

import { SaveSlotsPanel } from './save-slots';
import { SettingsPanel } from './settings-panel';
import {
  Bar,
  Button,
  ConfirmDialog,
  EmptyHint,
  ELEMENT_LABEL,
  formatPlaytime,
  Icon,
  KIND_LABEL,
  Portrait,
  StatRows,
  statBonuses,
} from './ui-kit';

const TABS: { id: MenuTab; label: string; icon: string }[] = [
  { id: 'inventory', label: '道具', icon: 'herb' },
  { id: 'skills', label: '技能', icon: 'fire' },
  { id: 'skillTree', label: '天赋', icon: 'buff' },
  { id: 'equipment', label: '装备', icon: 'iron-sword' },
  { id: 'party', label: '队伍', icon: 'buff' },
  { id: 'companions', label: '伙伴', icon: 'moon-crystal' },
  { id: 'crafting', label: '合成', icon: 'iron-ore' },
  { id: 'enhancement', label: '强化', icon: 'silver-sword' },
  { id: 'status', label: '状态', icon: 'life-amulet' },
  { id: 'quests', label: '任务', icon: 'quest' },
  { id: 'achievements', label: '成就', icon: 'quest' },
  { id: 'bestiary', label: '图鉴', icon: 'moon-crystal' },
  { id: 'save', label: '存档', icon: 'save' },
  { id: 'settings', label: '设置', icon: 'buff' },
];

function itemSlot(item: ItemDef): EquipmentSlot | null {
  return item.kind === 'weapon' || item.kind === 'armor' || item.kind === 'accessory'
    ? item.kind
    : null;
}

function memberEquipmentName(member: PartyMemberView, slot: EquipmentSlot, state: UiState): string {
  const id = member.equipment[slot];
  if (!id) {
    return '无';
  }
  return state.inventory.find((entry) => entry.item.id === id)?.item.name ?? id;
}

export function MainMenu({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const [tab, setTab] = useState<MenuTab>(state.menuTab);
  const [confirmTitle, setConfirmTitle] = useState(false);

  useEffect(() => {
    setTab(state.menuTab);
  }, [state.menuTab]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.repeat) {
        return;
      }
      if (confirmTitle) {
        setConfirmTitle(false);
        return;
      }
      controller.closeMenu();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmTitle, controller]);

  const leader = state.party[0];

  return (
    <div className="rpg-menu-layer">
      <div className="rpg-menu">
        <header className="rpg-menu-header">
          <div>
            <p className="rpg-menu-kicker">ADVENTURE LOG</p>
            <h2>旅途手记</h2>
          </div>
          <div className="rpg-menu-meta">
            {leader ? (
              <span>
                {leader.name} · Lv.{leader.level}
              </span>
            ) : null}
            <span>
              <Icon name="silver-coin" size={18} /> {state.gold} G
            </span>
            <span>{state.locationName}</span>
            <span>{formatPlaytime(state.playtime)}</span>
          </div>
          <Button variant="ghost" onClick={() => controller.closeMenu()}>
            关闭 <kbd>Esc</kbd>
          </Button>
        </header>

        <div className="rpg-menu-body">
          <nav className="rpg-menu-tabs">
            {TABS.map((entry) => (
              <button
                type="button"
                key={entry.id}
                className={`rpg-menu-tab ${tab === entry.id ? 'is-active' : ''}`}
                onClick={() => setTab(entry.id)}
              >
                <Icon name={entry.icon} size={24} />
                <span>{entry.label}</span>
              </button>
            ))}
            <div className="rpg-menu-tabs-spacer" />
            <p className="rpg-menu-tip">按 Esc 可随时返回冒险</p>
          </nav>

          <div className="rpg-menu-content">
            {tab === 'inventory' ? <InventoryTab state={state} controller={controller} /> : null}
            {tab === 'skills' ? <SkillsTab state={state} /> : null}
            {tab === 'skillTree' ? (
              <SkillTreeTab state={state} controller={controller} />
            ) : null}
            {tab === 'equipment' ? <EquipmentTab state={state} controller={controller} /> : null}
            {tab === 'party' ? <PartyTab state={state} controller={controller} /> : null}
            {tab === 'companions' ? (
              <CompanionsTab state={state} controller={controller} />
            ) : null}
            {tab === 'crafting' ? (
              <CraftingTab state={state} controller={controller} />
            ) : null}
            {tab === 'enhancement' ? (
              <EnhancementsTab state={state} controller={controller} />
            ) : null}
            {tab === 'status' ? <StatusTab state={state} /> : null}
            {tab === 'quests' ? <QuestsTab state={state} /> : null}
            {tab === 'achievements' ? <AchievementsTab state={state} /> : null}
            {tab === 'bestiary' ? <BestiaryTab state={state} /> : null}
            {tab === 'save' ? (
              <SaveSlotsPanel state={state} controller={controller} mode="save" />
            ) : null}
            {tab === 'settings' ? (
              <div className="rpg-settings-tab">
                <SettingsPanel state={state} controller={controller} />
                <div className="rpg-setting-row">
                  <div>
                    <strong>回到标题</strong>
                    <p>当前进度若未保存将会丢失。</p>
                  </div>
                  <Button variant="danger" onClick={() => setConfirmTitle(true)}>
                    回到标题
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {confirmTitle ? (
        <ConfirmDialog
          message="确定回到标题画面吗？未保存的进度将会丢失。"
          onConfirm={() => {
            setConfirmTitle(false);
            controller.returnToTitle();
          }}
          onCancel={() => setConfirmTitle(false)}
        />
      ) : null}
    </div>
  );
}

function InventoryTab({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    state.inventory[0]?.item.id ?? null,
  );

  useEffect(() => {
    if (selectedId && state.inventory.some((entry) => entry.item.id === selectedId)) {
      return;
    }
    setSelectedId(state.inventory[0]?.item.id ?? null);
  }, [selectedId, state.inventory]);

  const selected =
    state.inventory.find((entry) => entry.item.id === selectedId) ?? null;
  const slot = selected ? itemSlot(selected.item) : null;

  return (
    <div className="rpg-inventory">
      <div className="rpg-list-column">
        {state.inventory.length === 0 ? (
          <EmptyHint>背包空空如也。</EmptyHint>
        ) : (
          state.inventory.map((entry) => (
            <button
              type="button"
              key={entry.item.id}
              className={`rpg-item-row ${selectedId === entry.item.id ? 'is-active' : ''}`}
              onClick={() => setSelectedId(entry.item.id)}
            >
              <Icon name={entry.item.icon} size={30} />
              <span className="rpg-item-row-main">
                <strong>{entry.item.name}</strong>
                <small>{KIND_LABEL[entry.item.kind]}</small>
              </span>
              <span className="rpg-item-row-count">
                ×{entry.count}
                {entry.equippedCount > 0 ? (
                  <small>装备中 {entry.equippedCount}</small>
                ) : null}
              </span>
            </button>
          ))
        )}
      </div>

      <div className="rpg-detail-column">
        {selected ? (
          <ItemDetail entry={selected} slot={slot} state={state} controller={controller} />
        ) : (
          <EmptyHint>选择一件物品查看详情。</EmptyHint>
        )}
      </div>
    </div>
  );
}

function ItemDetail({
  entry,
  slot,
  state,
  controller,
}: {
  entry: InventoryEntryView;
  slot: EquipmentSlot | null;
  state: UiState;
  controller: GameController;
}) {
  const { item } = entry;
  const bonus = statBonuses(item.stats);
  const free = entry.count - entry.equippedCount;

  return (
    <div className="rpg-item-detail">
      <header>
        <Icon name={item.icon} size={56} />
        <div>
          <h3>{item.name}</h3>
          <p className="rpg-muted">
            {KIND_LABEL[item.kind]} · 持有 {entry.count}
            {entry.equippedCount > 0 ? ` · 装备中 ${entry.equippedCount}` : ''}
          </p>
        </div>
      </header>
      <p className="rpg-item-description">{item.description}</p>
      {bonus ? <p className="rpg-item-stats">装备加成：{bonus}</p> : null}
      {item.price > 0 ? (
        <p className="rpg-muted">
          参考价格 {item.price} G · 出售价 {Math.max(1, Math.floor(item.price / 2))} G
        </p>
      ) : null}

      {item.usableInField ? (
        <div className="rpg-item-actions">
          <h4>对谁使用？</h4>
          <div className="rpg-member-buttons">
            {[...state.party, ...state.reserve].map((member) => {
              const reserve = state.reserve.some((entry) => entry.id === member.id);
              return (
                <Button
                  key={member.id}
                  variant="ghost"
                  onClick={() => controller.useFieldItem(item.id, member.id)}
                >
                  <Portrait name={member.portrait} size={26} />
                  {member.name}
                  {reserve ? ' · 后备' : ''}
                  <small>
                    HP {member.hp}/{member.maxHp} · MP {member.mp}/{member.maxMp}
                  </small>
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}

      {slot ? (
        <div className="rpg-item-actions">
          <h4>装备给谁？</h4>
          <div className="rpg-member-buttons">
            {[...state.party, ...state.reserve].map((member) => {
              const current = member.equipment[slot] === item.id;
              const disabled = !current && free <= 0;
              const reserve = state.reserve.some((entry) => entry.id === member.id);
              return (
                <Button
                  key={member.id}
                  variant={current ? 'primary' : 'ghost'}
                  disabled={disabled}
                  onClick={() => controller.equipItem(member.id, slot, item.id)}
                >
                  <Portrait name={member.portrait} size={26} />
                  {member.name}
                  {reserve ? ' · 后备' : ''}
                  <small>
                    {current
                      ? '已装备此物品'
                      : `当前：${memberEquipmentName(member, slot, state)}`}
                  </small>
                </Button>
              );
            })}
          </div>
        </div>
      ) : null}

      {item.kind === 'key' || item.kind === 'material' ? (
        <p className="rpg-muted">这是重要的冒险物资，无法直接使用。</p>
      ) : null}
    </div>
  );
}

function SkillsTab({ state }: { state: UiState }) {
  const [memberId, setMemberId] = useState(state.party[0]?.id ?? '');
  const member = state.party.find((entry) => entry.id === memberId) ?? state.party[0];

  return (
    <div className="rpg-skills-tab">
      <div className="rpg-member-tabs">
        {state.party.map((entry) => (
          <Button
            key={entry.id}
            variant={member?.id === entry.id ? 'primary' : 'ghost'}
            onClick={() => setMemberId(entry.id)}
          >
            <Portrait name={entry.portrait} size={28} />
            {entry.name} Lv.{entry.level}
          </Button>
        ))}
      </div>
      {member ? (
        <div className="rpg-member-vitals">
          <span>HP {member.hp}/{member.maxHp}</span>
          <span>MP {member.mp}/{member.maxMp}</span>
        </div>
      ) : null}
      {!member ? (
        <EmptyHint>队伍中还没有角色。</EmptyHint>
      ) : (
        <div className="rpg-skill-list">
          {member.skills.length === 0 ? <EmptyHint>尚未学会技能。</EmptyHint> : null}
          {member.skills.map((skill) => (
            <article className="rpg-skill-card" key={skill.id}>
              <Icon name={skill.icon} size={42} />
              <div>
                <header>
                  <h3>{skill.name}</h3>
                  <span className="rpg-tag">MP {skill.mpCost}</span>
                  <span className="rpg-tag is-element">{ELEMENT_LABEL[skill.element]}</span>
                </header>
                <p>{skill.description}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function SkillTreeTab({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const [memberId, setMemberId] = useState(state.party[0]?.id ?? '');
  const [confirmRespec, setConfirmRespec] = useState(false);
  const members = [...state.party, ...state.reserve];
  const member = members.find((entry) => entry.id === memberId) ?? members[0];
  const tree = member ? state.skillTrees?.[member.id] : undefined;
  const treeState = member?.skillTree;

  if (!member) {
    return <EmptyHint>队伍中还没有角色。</EmptyHint>;
  }
  if (!tree || !treeState) {
    return <EmptyHint>该角色没有可用的天赋树。</EmptyHint>;
  }

  const nodes = Object.values(tree.nodes);
  const spent = nodes.reduce(
    (sum, node) => sum + (treeState.ranks[node.id] ?? 0) * node.cost,
    0,
  );

  return (
    <div className="rpg-skill-tree">
      <div className="rpg-member-tabs">
        {members.map((entry) => {
          const reserve = state.reserve.some((item) => item.id === entry.id);
          return (
            <Button
              key={entry.id}
              variant={member.id === entry.id ? 'primary' : 'ghost'}
              onClick={() => setMemberId(entry.id)}
            >
              <Portrait name={entry.portrait} size={28} />
              {entry.name}
              {reserve ? ' · 后备' : ''}
              {' · '}天赋 {entry.skillTree?.points ?? 0}
            </Button>
          );
        })}
      </div>

      <div className="rpg-skill-tree-head">
        <div>
          <h3 className="rpg-section-title">{tree.name}</h3>
          {tree.description ? <p className="rpg-muted">{tree.description}</p> : null}
        </div>
        <span className="rpg-tag">可用点数 {treeState.points}</span>
        <span className="rpg-tag">已投入 {spent}</span>
        <Button
          variant="ghost"
          disabled={spent <= 0}
          onClick={() => setConfirmRespec(true)}
        >
          重置天赋
        </Button>
      </div>

      <div className="rpg-skill-tree-grid">
        {nodes.map((node) => {
          const rank = treeState.ranks[node.id] ?? 0;
          const maxRank = Math.max(1, node.maxRank);
          const requirementsMet = (node.requires ?? []).every(
            (requirement) =>
              (treeState.ranks[requirement.nodeId] ?? 0) >= requirement.rank,
          );
          const canUnlock =
            rank < maxRank && requirementsMet && treeState.points >= node.cost;
          return (
            <article
              className={`rpg-skill-tree-node${rank > 0 ? ' is-learned' : ''}${
                requirementsMet ? '' : ' is-locked'
              }`}
              key={node.id}
            >
              <header>
                <Icon name={node.icon} size={34} />
                <div>
                  <h4>{node.name}</h4>
                  <span className="rpg-tag">
                    {rank} / {maxRank}
                  </span>
                </div>
              </header>
              <p>{node.description}</p>
              {node.statsPerRank && statBonuses(node.statsPerRank) ? (
                <p className="rpg-skill-tree-bonus">
                  每级：{statBonuses(node.statsPerRank)}
                </p>
              ) : null}
              {node.requires?.length ? (
                <p className="rpg-skill-tree-requires">
                  前置：
                  {node.requires
                    .map(
                      (requirement) =>
                        `${tree.nodes[requirement.nodeId]?.name ?? requirement.nodeId} ${requirement.rank} 级`,
                    )
                    .join('、')}
                </p>
              ) : null}
              <footer>
                <span>消耗 {node.cost} 点</span>
                <Button
                  variant={rank > 0 ? 'primary' : 'default'}
                  disabled={!canUnlock}
                  onClick={() => controller.unlockSkillNode(member.id, node.id)}
                >
                  {rank >= maxRank ? '已满级' : '升级'}
                </Button>
              </footer>
            </article>
          );
        })}
      </div>

      {confirmRespec ? (
        <ConfirmDialog
          message={`重置「${tree.name}」会返还 ${spent} 点天赋点，确定吗？`}
          onConfirm={() => {
            setConfirmRespec(false);
            controller.respecSkillTree(member.id);
          }}
          onCancel={() => setConfirmRespec(false)}
        />
      ) : null}
    </div>
  );
}

function EquipmentTab({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const [memberId, setMemberId] = useState(state.party[0]?.id ?? '');
  const [slotChoice, setSlotChoice] = useState<EquipmentSlot>('weapon');
  const members = [...state.party, ...state.reserve];
  const member = members.find((entry) => entry.id === memberId) ?? members[0];
  const available = useMemo(
    () =>
      state.inventory.filter((entry) => {
        const slot = itemSlot(entry.item);
        return slot === slotChoice;
      }),
    [slotChoice, state.inventory],
  );

  if (!member) {
    return <EmptyHint>队伍中还没有角色。</EmptyHint>;
  }

  return (
    <div className="rpg-equipment-tab">
      <div className="rpg-member-tabs">
        {members.map((entry) => {
          const reserve = state.reserve.some((memberEntry) => memberEntry.id === entry.id);
          return (
            <Button
              key={entry.id}
              variant={member.id === entry.id ? 'primary' : 'ghost'}
              onClick={() => setMemberId(entry.id)}
            >
              <Portrait name={entry.portrait} size={28} />
              {entry.name}
              {reserve ? ' · 后备' : ''}
            </Button>
          );
        })}
      </div>

      <div className="rpg-equip-layout">
        <div className="rpg-equip-slots">
          {(['weapon', 'armor', 'accessory'] as EquipmentSlot[]).map((slot) => (
            <button
              type="button"
              key={slot}
              className={`rpg-equip-slot ${slotChoice === slot ? 'is-active' : ''}`}
              onClick={() => setSlotChoice(slot)}
            >
              <span className="rpg-equip-slot-label">
                {slot === 'weapon' ? '武器' : slot === 'armor' ? '防具' : '饰品'}
              </span>
              <strong>{memberEquipmentName(member, slot, state)}</strong>
              <span className="rpg-muted">点击更换</span>
            </button>
          ))}
          <Button
            variant="ghost"
            onClick={() => controller.equipItem(member.id, slotChoice, null)}
          >
            卸下当前{slotChoice === 'weapon' ? '武器' : slotChoice === 'armor' ? '防具' : '饰品'}
          </Button>
          {member.setBonuses && member.setBonuses.length > 0 ? (
            <div className="rpg-status-sub">
              <h4>套装</h4>
              {member.setBonuses.map((bonus) => (
                <p key={bonus.setId}>
                  {bonus.name}（{bonus.pieces}/{bonus.totalPieces}）
                  {bonus.activeTiers.length > 0
                    ? ` · ${statBonuses(bonus.stats) || '无属性加成'}`
                    : ' · 未激活'}
                </p>
              ))}
            </div>
          ) : null}
        </div>

        <div className="rpg-equip-list">
          <h4>可更换的装备</h4>
          {available.length === 0 ? <EmptyHint>背包里没有这类装备。</EmptyHint> : null}
          {available.map((entry) => {
            const current = member.equipment[slotChoice] === entry.item.id;
            const free = entry.count - entry.equippedCount;
            const holders = [...state.party, ...state.reserve]
              .filter((owner) => owner.equipment[slotChoice] === entry.item.id)
              .map((owner) => owner.name);
            return (
              <div className="rpg-equip-row" key={entry.item.id}>
                <Icon name={entry.item.icon} size={34} />
                <div>
                  <strong>{entry.item.name}</strong>
                  <small>{statBonuses(entry.item.stats) || '无属性加成'}</small>
                  <small>持有 {entry.count} · 可用 {Math.max(0, free)}</small>
                  {holders.length > 0 ? (
                    <small>装备中：{holders.join('、')}</small>
                  ) : null}
                </div>
                <Button
                  variant={current ? 'primary' : 'default'}
                  disabled={!current && free <= 0}
                  onClick={() => controller.equipItem(member.id, slotChoice, entry.item.id)}
                >
                  {current ? '当前装备' : '装备'}
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function PartyTab({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  return (
    <div className="rpg-party-tab">
      <div className="rpg-party-column">
        <h3 className="rpg-section-title">出战队伍</h3>
        <p className="rpg-muted">
          出战成员参与战斗；队长由队伍首位决定。后排降低物理输出与承受，魔法不受影响。
        </p>
        {state.party.map((member, index) => (
          <article className="rpg-party-card" key={member.id}>
            <Portrait name={member.portrait} size={54} />
            <div className="rpg-party-main">
              <header>
                <h4>{member.name}</h4>
                <span className="rpg-tag">Lv.{member.level}</span>
                <span className={`rpg-tag${member.row === 'back' ? ' is-main' : ''}`}>
                  {member.row === 'back' ? '后排' : '前排'}
                </span>
                {index === 0 ? <span className="rpg-tag is-main">队长</span> : null}
              </header>
              <Bar value={member.hp} max={member.maxHp} tone="hp" compact />
              <Bar value={member.mp} max={member.maxMp} tone="mp" compact />
              <div className="rpg-party-actions">
                <Button
                  variant={member.row === 'front' ? 'primary' : 'ghost'}
                  onClick={() => controller.setPartyRow(member.id, 'front')}
                >
                  前排
                </Button>
                <Button
                  variant={member.row === 'back' ? 'primary' : 'ghost'}
                  onClick={() => controller.setPartyRow(member.id, 'back')}
                >
                  后排
                </Button>
                {index > 0 ? (
                  <Button
                    variant="ghost"
                    onClick={() => controller.setPartyLeader(member.id)}
                  >
                    设为首领
                  </Button>
                ) : null}
                {state.reserve.map((reserve) => (
                  <Button
                    key={reserve.id}
                    variant="ghost"
                    onClick={() => controller.swapPartyMember(member.id, reserve.id)}
                  >
                    换下 → {reserve.name}
                  </Button>
                ))}
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="rpg-party-column">
        <h3 className="rpg-section-title">后备队伍</h3>
        {state.reserve.length === 0 ? (
          <EmptyHint>暂无后备成员。队伍满员后加入的角色会进入后备。</EmptyHint>
        ) : (
          state.reserve.map((member) => (
            <article className="rpg-party-card is-reserve" key={member.id}>
              <Portrait name={member.portrait} size={54} />
              <div className="rpg-party-main">
                <header>
                  <h4>{member.name}</h4>
                  <span className="rpg-tag">Lv.{member.level}</span>
                  <span className="rpg-tag">后备</span>
                </header>
                <Bar value={member.hp} max={member.maxHp} tone="hp" compact />
                <Bar value={member.mp} max={member.maxMp} tone="mp" compact />
                <p className="rpg-muted">
                  由 {state.party[0]?.name ?? '队长'} 带队；装备与背包共享。
                </p>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}

function CraftingTab({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  return (
    <div className="rpg-crafting">
      <header className="rpg-collection-head">
        <h3>合成工房</h3>
        <span className="rpg-muted">
          <Icon name="silver-coin" size={16} /> {state.gold} G
        </span>
      </header>
      {state.crafting.length === 0 ? (
        <EmptyHint>当前没有可用的合成配方。</EmptyHint>
      ) : (
        <div className="rpg-recipe-grid">
          {state.crafting.map((recipe) => (
            <article
              className={`rpg-recipe-card ${recipe.locked ? 'is-locked' : ''}`}
              key={recipe.id}
            >
              <header>
                <Icon name={recipe.output.icon} size={42} />
                <div>
                  <h4>{recipe.output.name}</h4>
                  {recipe.locked ? <span className="rpg-tag is-missing">未解锁</span> : null}
                  <p className="rpg-muted">
                    {recipe.outputCount > 1 ? `×${recipe.outputCount} · ` : ''}
                    {recipe.output.description}
                  </p>
                </div>
              </header>
              <p className="rpg-recipe-desc">{recipe.description}</p>
              <div className="rpg-recipe-materials">
                {recipe.materials.map((material) => (
                  <span
                    className={material.enough ? 'rpg-tag' : 'rpg-tag is-missing'}
                    key={material.item.id}
                    title={material.item.name}
                  >
                    {material.item.name} {material.owned}/{material.required}
                  </span>
                ))}
                {recipe.gold > 0 ? (
                  <span className={state.gold >= recipe.gold ? 'rpg-tag' : 'rpg-tag is-missing'}>
                    {recipe.gold} G
                  </span>
                ) : null}
              </div>
              <footer>
                <span className="rpg-muted">
                  {recipe.locked
                    ? `解锁：${recipe.unlockHint ?? '完成对应剧情'}`
                    : `最多可制作 ${recipe.maxCrafts} 次`}
                </span>
                <Button
                  variant="primary"
                  disabled={!recipe.canCraft}
                  onClick={() => controller.craftItem(recipe.id)}
                >
                  制作
                </Button>
              </footer>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function EnhancementsTab({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const enhancements = state.enhancements ?? [];
  return (
    <div className="rpg-crafting">
      <header className="rpg-collection-head">
        <h3>装备强化</h3>
        <span className="rpg-muted">
          <Icon name="silver-coin" size={16} /> {state.gold} G
        </span>
      </header>
      {enhancements.length === 0 ? (
        <EmptyHint>当前没有可用的强化方案。</EmptyHint>
      ) : (
        <div className="rpg-recipe-grid">
          {enhancements.map((entry) => (
            <article className="rpg-recipe-card" key={entry.id}>
              <header>
                <Icon name={entry.source.icon} size={42} />
                <div>
                  <h4>{entry.name}</h4>
                  <p className="rpg-muted">{entry.description}</p>
                </div>
              </header>
              <div className="rpg-enhance-flow">
                <span className={entry.sourceOwned > 0 ? 'rpg-tag' : 'rpg-tag is-missing'}>
                  {entry.source.name} ×{entry.sourceOwned}
                </span>
                <span className="rpg-enhance-arrow">→</span>
                <span className="rpg-tag is-main">{entry.result.name}</span>
                <Icon name={entry.result.icon} size={28} />
              </div>
              <div className="rpg-recipe-materials">
                {entry.materials.map((material) => (
                  <span
                    className={material.enough ? 'rpg-tag' : 'rpg-tag is-missing'}
                    key={material.item.id}
                    title={material.item.name}
                  >
                    {material.item.name} {material.owned}/{material.required}
                  </span>
                ))}
                {entry.gold > 0 ? (
                  <span className={state.gold >= entry.gold ? 'rpg-tag' : 'rpg-tag is-missing'}>
                    {entry.gold} G
                  </span>
                ) : null}
              </div>
              <footer>
                <span className="rpg-muted">最多可强化 {entry.maxTimes} 次</span>
                <Button
                  variant="primary"
                  disabled={!entry.canEnhance}
                  onClick={() => controller.enhanceItem(entry.id)}
                >
                  强化
                </Button>
              </footer>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusTab({ state }: { state: UiState }) {
  return (
    <div className="rpg-status-cards">
      {state.party.map((member) => {
        const affinity = state.affinities?.find((entry) => entry.memberId === member.id);
        return (
        <article className="rpg-status-card" key={member.id}>
          <header>
            <Portrait name={member.portrait} size={64} />
            <div>
              <h3>{member.name}</h3>
              <p>{member.title}</p>
              <p className="rpg-muted">Lv.{member.level}</p>
            </div>
          </header>
          <Bar value={member.hp} max={member.maxHp} tone="hp" label="HP" />
          <Bar value={member.mp} max={member.maxMp} tone="mp" label="MP" />
          <Bar value={member.exp} max={member.expToNext} tone="exp" label="EXP" compact />
          {affinity ? (
            <div className="rpg-status-sub">
              <h4>羁绊 · {affinity.label}</h4>
              <p className="rpg-muted">
                {affinity.nextThreshold
                  ? `${affinity.value} / ${affinity.nextThreshold}`
                  : `${affinity.value} · 已满`}
              </p>
              {affinity.nextThreshold ? (
                <Bar
                  value={affinity.value}
                  max={affinity.nextThreshold}
                  tone="exp"
                  compact
                />
              ) : null}
            </div>
          ) : null}
          <StatRows stats={member.stats} />
          <div className="rpg-status-sub">
            <h4>装备</h4>
            <p>武器：{memberEquipmentName(member, 'weapon', state)}</p>
            <p>防具：{memberEquipmentName(member, 'armor', state)}</p>
            <p>饰品：{memberEquipmentName(member, 'accessory', state)}</p>
          </div>
          {member.setBonuses && member.setBonuses.length > 0 ? (
            <div className="rpg-status-sub">
              <h4>套装</h4>
              {member.setBonuses.map((bonus) => (
                <p key={bonus.setId}>
                  {bonus.name}（{bonus.pieces}/{bonus.totalPieces}）
                  {bonus.activeTiers.length > 0
                    ? ` · ${statBonuses(bonus.stats) || '无属性加成'}`
                    : ' · 未激活'}
                </p>
              ))}
            </div>
          ) : null}
          <div className="rpg-status-sub">
            <h4>技能</h4>
            <p>{member.skills.map((skill) => skill.name).join('、') || '无'}</p>
          </div>
        </article>
        );
      })}
    </div>
  );
}

function CompanionsTab({
  state,
  controller,
}: {
  state: UiState;
  controller: GameController;
}) {
  const companions = state.companions ?? [];
  return (
    <div className="rpg-companions-tab">
      <h3 className="rpg-section-title">伙伴</h3>
      <p className="rpg-muted">同一时间只有一位伙伴同行，为全队提供属性光环。</p>
      {companions.length === 0 ? <EmptyHint>当前内容包没有伙伴。</EmptyHint> : null}
      <div className="rpg-companion-grid">
        {companions.map((companion) => (
          <article
            className={`rpg-companion-card${companion.active ? ' is-active' : ''}${
              companion.unlocked ? '' : ' is-locked'
            }`}
            key={companion.id}
          >
            <header className="rpg-companion-head">
              <Icon name={companion.icon} size={32} />
              <div>
                <h4>{companion.unlocked ? companion.name : '？？？'}</h4>
                <p className="rpg-muted">
                  {companion.unlocked ? companion.description : companion.unlockHint}
                </p>
              </div>
            </header>
            {companion.unlocked ? (() => {
              const favorite = companion.favoriteItemId
                ? state.inventory.find(
                    (entry) => entry.item.id === companion.favoriteItemId,
                  )
                : undefined;
              return (
                <>
                  <p className="rpg-item-stats">
                    {statBonuses(companion.stats) || '无属性加成'}
                  </p>
                  <Bar
                    value={companion.affection}
                    max={companion.maxAffection}
                    tone="exp"
                    label="好感"
                    compact
                  />
                  <div className="rpg-companion-actions">
                    <Button
                      variant={companion.active ? 'ghost' : 'primary'}
                      disabled={companion.active}
                      onClick={() => controller.setActiveCompanion(companion.id)}
                    >
                      {companion.active ? '同行中' : '选择同行'}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={!favorite || favorite.count <= 0}
                      onClick={() => controller.feedCompanion(companion.id)}
                    >
                      喂食{favorite ? ` ${favorite.item.name}` : ''}
                    </Button>
                    {companion.active && companion.fieldSkill ? (
                      <Button
                        variant="ghost"
                        disabled={companion.fieldCooldown > 0}
                        onClick={() => controller.useCompanionSkill()}
                      >
                        {companion.fieldCooldown > 0
                          ? `${companion.fieldSkill.name}（${companion.fieldCooldown} 天）`
                          : `使用 ${companion.fieldSkill.name}`}
                      </Button>
                    ) : null}
                  </div>
                </>
              );
            })() : (
              <p className="rpg-muted">{companion.unlockHint}</p>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

function QuestsTab({ state }: { state: UiState }) {
  const active = state.quests.filter((quest) => quest.status === 'active');
  const completed = state.quests.filter((quest) => quest.status === 'completed');

  return (
    <div className="rpg-quests-tab">
      <h3 className="rpg-section-title">进行中</h3>
      {active.length === 0 ? <EmptyHint>暂时没有进行中的任务。</EmptyHint> : null}
      {active.map((quest) => (
        <article className="rpg-quest-card" key={quest.id}>
          <header>
            <span className={`rpg-tag ${quest.kind === 'main' ? 'is-main' : ''}`}>
              {quest.kind === 'main' ? '主线' : '支线'}
            </span>
            <h4>{quest.title}</h4>
            <span className="rpg-muted">
              阶段 {Math.min(quest.stage + 1, quest.totalStages)} / {quest.totalStages}
            </span>
          </header>
          <p>{quest.summary}</p>
          <p className="rpg-quest-objective">{quest.objective}</p>
          {quest.requirement ? (
            <div className="rpg-quest-progress">
              <span>
                {quest.requirement.label} {quest.requirement.current}/{quest.requirement.target}
              </span>
              <Bar
                value={quest.requirement.current}
                max={quest.requirement.target}
                tone="quest"
                compact
              />
            </div>
          ) : null}
          {quest.rewards ? (
            <p className="rpg-muted">
              奖励：{quest.rewards.gold ?? 0} G · {quest.rewards.exp ?? 0} EXP
              {quest.rewards.items?.length ? ` · 道具 ${quest.rewards.items.length} 件` : ''}
            </p>
          ) : null}
        </article>
      ))}

      <h3 className="rpg-section-title">已完成</h3>
      {completed.length === 0 ? <EmptyHint>还没有完成任务。</EmptyHint> : null}
      {completed.map((quest) => (
        <article className="rpg-quest-card is-completed" key={quest.id}>
          <header>
            <span className="rpg-tag">完成</span>
            <h4>{quest.title}</h4>
            <span className="rpg-muted">{quest.kind === 'main' ? '主线' : '支线'}</span>
          </header>
          <p>{quest.summary}</p>
        </article>
      ))}
    </div>
  );
}

function AchievementsTab({ state }: { state: UiState }) {
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const unlocked = state.achievements.filter((entry) => entry.unlocked).length;
  const total = state.achievements.length;
  const visible = state.achievements.filter((entry) =>
    filter === 'all' ? true : filter === 'unlocked' ? entry.unlocked : !entry.unlocked,
  );
  return (
    <div className="rpg-achievements">
      <header className="rpg-collection-head">
        <h3>成就</h3>
        <span className="rpg-muted">
          已解锁 {unlocked} / {total}
          {unlocked === total && total > 0 ? ' · 全收集' : ''}
        </span>
      </header>
      <div className="rpg-collection-toolbar">
        <Bar value={unlocked} max={Math.max(1, total)} tone="quest" compact />
        <div className="rpg-segmented">
          <Button variant={filter === 'all' ? 'primary' : 'ghost'} onClick={() => setFilter('all')}>
            全部
          </Button>
          <Button
            variant={filter === 'unlocked' ? 'primary' : 'ghost'}
            onClick={() => setFilter('unlocked')}
          >
            已解锁
          </Button>
          <Button
            variant={filter === 'locked' ? 'primary' : 'ghost'}
            onClick={() => setFilter('locked')}
          >
            未解锁
          </Button>
        </div>
      </div>
      {visible.length === 0 ? (
        <EmptyHint>该分类下没有成就。</EmptyHint>
      ) : (
        <div className="rpg-achievement-grid">
          {visible.map((achievement) => {
            const hidden = achievement.hidden && !achievement.unlocked;
            return (
              <article
                className={`rpg-achievement-card ${achievement.unlocked ? 'is-unlocked' : ''}`}
                key={achievement.id}
              >
                <Icon name={achievement.unlocked ? 'quest' : 'moon-crystal'} size={38} />
                <div>
                  <header>
                    <h4>{hidden ? '？？？' : achievement.title}</h4>
                    {achievement.unlocked ? <span className="rpg-tag">已解锁</span> : null}
                  </header>
                  <p>{hidden ? '隐藏成就' : achievement.description}</p>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BestiaryTab({ state }: { state: UiState }) {
  const [filter, setFilter] = useState<'all' | 'discovered' | 'unknown'>('all');
  const discovered = state.bestiary.filter((entry) => entry.discovered).length;
  const total = state.bestiary.length;
  const visible = state.bestiary.filter((entry) =>
    filter === 'all'
      ? true
      : filter === 'discovered'
        ? entry.discovered
        : !entry.discovered,
  );
  return (
    <div className="rpg-bestiary">
      <header className="rpg-collection-head">
        <h3>魔物图鉴</h3>
        <span className="rpg-muted">
          已发现 {discovered} / {total}
          {discovered === total && total > 0 ? ' · 全收集' : ''}
        </span>
      </header>
      <div className="rpg-collection-toolbar">
        <Bar value={discovered} max={Math.max(1, total)} tone="quest" compact />
        <div className="rpg-segmented">
          <Button variant={filter === 'all' ? 'primary' : 'ghost'} onClick={() => setFilter('all')}>
            全部
          </Button>
          <Button
            variant={filter === 'discovered' ? 'primary' : 'ghost'}
            onClick={() => setFilter('discovered')}
          >
            已发现
          </Button>
          <Button
            variant={filter === 'unknown' ? 'primary' : 'ghost'}
            onClick={() => setFilter('unknown')}
          >
            未发现
          </Button>
        </div>
      </div>
      {visible.length === 0 ? (
        <EmptyHint>该分类下没有魔物。</EmptyHint>
      ) : (
        <div className="rpg-bestiary-grid">
          {visible.map((entry) => (
            <article
              className={`rpg-bestiary-card ${entry.discovered ? '' : 'is-locked'}`}
              key={entry.enemyId}
            >
              <Icon name={entry.discovered ? 'moon-crystal' : 'dark'} size={36} />
              <div>
                <strong>{entry.discovered ? entry.name : '？？？'}</strong>
                <small>
                  {entry.discovered
                    ? `遭遇 ${entry.seen} 次 · 击败 ${entry.defeated} 次`
                    : '尚未遭遇'}
                </small>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
