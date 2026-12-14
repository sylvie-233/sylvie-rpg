import { describe, expect, it } from 'vitest';

import {
  collectAtlasMapReferences,
  collectAtlasSourceReferences,
} from '../src/lib/atlas-references';

const maps = {
  village: {
    layers: [
      {
        type: 'objectgroup',
        objects: [
          {
            name: 'npc_future_visitor',
            type: 'npc',
            properties: [
              { name: 'sprite', value: 'future-visitor' },
              { name: 'animation', value: 'future-visitor-idle' },
            ],
          },
          {
            name: 'npc_other',
            type: 'npc',
            properties: [{ name: 'sprite', value: 'guard' }],
          },
        ],
      },
    ],
  },
  lake: {
    layers: [
      {
        type: 'objectgroup',
        objects: [
          {
            name: 'npc_star_seer',
            type: 'npc',
            properties: [
              { name: 'sprite', value: 'star-seer-atlas' },
              { name: 'frame', value: 'star-seer_000' },
            ],
          },
        ],
      },
    ],
  },
};

describe('图集引用扫描', () => {
  it('识别地图 NPC 对图集、运行时动画 key 与帧的引用', () => {
    const refs = collectAtlasMapReferences(
      'future-visitor',
      maps,
      new Set(['frame_0']),
      new Set(['idle']),
    );
    expect(refs).toHaveLength(1);
    expect(refs[0]).toMatchObject({
      kind: 'map',
      mapId: 'village',
      objectName: 'npc_future_visitor',
      animation: 'future-visitor-idle',
      animationName: 'idle',
      animationExists: true,
      uses: ['atlas', 'animation'],
    });

    const frames = collectAtlasMapReferences(
      'star-seer-atlas',
      maps,
      new Set(['star-seer_000']),
    );
    expect(frames[0]).toMatchObject({
      mapId: 'lake',
      objectName: 'npc_star_seer',
      frame: 'star-seer_000',
      frameExists: true,
      uses: ['atlas', 'frame'],
    });
  });

  it('标记不存在的动画 key 与帧引用', () => {
    const refs = collectAtlasMapReferences(
      'star-seer-atlas',
      maps,
      new Set(),
      new Set(),
    );
    expect(refs[0]?.frameExists).toBe(false);
  });

  it('扫描源码中的图集、动画 key 与帧名字面量', () => {
    const refs = collectAtlasSourceReferences(
      'hero-atlas',
      {
        'world-scene.ts':
          "playerTexture: 'hero-atlas',\nanimation: 'hero-atlas-walk-down',\nframe: 'hero-atlas-walk-down-0'",
        'unrelated.ts': "const x = 'other-atlas';",
      },
      new Set(['hero-atlas-walk-down-0']),
      new Set(['walk-down']),
    );
    expect(refs).toHaveLength(1);
    expect(refs[0]?.source).toBe('world-scene.ts');
    expect(refs[0]?.uses).toEqual(['atlas', 'animation', 'frame']);
    expect(refs[0]?.detail).toContain('hero-atlas');
  });
});
