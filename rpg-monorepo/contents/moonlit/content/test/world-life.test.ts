import { describe, expect, it } from 'vitest';

import { RpgSession } from '@sylvie/rpg-session';

import { MOONLIT_CONTENT } from '../src';

function finishDialogue(session: RpgSession): void {
  let guard = 0;
  while (session.getMode() === 'dialogue' && guard < 30) {
    session.advanceDialogue();
    guard += 1;
  }
  expect(session.getMode()).toBe('explore');
}

describe('世界探索内容闭环', () => {
  it('启程指引任务通过村长与卫兵对话推进并完成', () => {
    const session = new RpgSession(MOONLIT_CONTENT);
    session.newGame();
    expect(session.getState()?.quests.world_guide).toEqual({
      status: 'active',
      stage: 0,
    });
    session.startDialogue('elder');
    finishDialogue(session);
    expect(session.getState()?.flags.met_elder).toBe(true);
    expect(session.getState()?.quests.world_guide?.stage).toBe(1);
    session.startDialogue('guard');
    finishDialogue(session);
    expect(session.getState()?.flags.guide_guard_talked).toBe(true);
    expect(session.getState()?.quests.world_guide?.status).toBe('completed');
    expect(session.getState()?.flags['quest_completed:world_guide']).toBe(true);
  });

  it('世界地图包含新设施隐藏节点、区域与主线目标标记', () => {
    const session = new RpgSession(MOONLIT_CONTENT);
    session.newGame();
    const snapshot = session.buildSnapshot(true, [], false);
    expect(snapshot.trackedQuest?.id).toBe('main_moon');
    expect(snapshot.trackedQuest?.marker?.mapId).toBe('elder_house');
    expect(snapshot.quests.find((quest) => quest.id === 'main_moon')?.marker?.label).toBe(
      '村长',
    );
    const nodeIds = snapshot.worldMap?.nodes.map((node) => node.mapId) ?? [];
    expect(nodeIds).toContain('village');
    expect(nodeIds).toContain('plains');
    expect(nodeIds).not.toContain('tavern');
    expect(nodeIds).not.toContain('library');
    expect(snapshot.worldMap?.regions.some((region) => region.name === '风见村周边')).toBe(
      true,
    );
  });

  it('激活传送石后可以快速旅行到已开放地点', () => {
    const session = new RpgSession(MOONLIT_CONTENT);
    session.newGame();
    expect(session.fastTravel('plains')).toBe(false);
    session.debugSetFlag('waystone:plains', true);
    session.drainGameEvents();
    expect(session.fastTravel('plains')).toBe(true);
    expect(session.getState()?.currentMap).toBe('plains');
    expect(session.getState()?.visitedMaps?.plains).toBe(true);
    expect(session.drainGameEvents()).toContainEqual({
      type: 'enter-world',
      mapId: 'plains',
      spawn: 'waystone',
    });
    // 未激活的星落湖仍然拒绝
    expect(session.fastTravel('starlit_lake')).toBe(false);
  });
});
