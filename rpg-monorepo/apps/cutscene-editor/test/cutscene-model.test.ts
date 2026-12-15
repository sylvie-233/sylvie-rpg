import { describe, expect, it } from 'vitest';

import type { CutsceneDef, CutsceneStepDef } from '@sylvie/types';

import {
  COMMAND_PRESETS,
  createCutscene,
  createStep,
  createTrigger,
  cutsceneListFromMap,
  cutsceneMapFromList,
  cutsceneMatchesSearch,
  cutsceneSummary,
  describeTrigger,
  duplicateStep,
  findMediaForSrc,
  isKnownMedia,
  normalizeCutscene,
  normalizeCutsceneMap,
  parseCommandArgsJson,
  parseEffectsJson,
  reorderStep,
  resolveMediaUrl,
  safeNormalizeCutscene,
  safeNormalizeCutsceneMap,
  stepDisplayName,
  stepSummary,
  stringifyJsonValue,
  nextCutsceneId,
  validateCutscene,
  validateCutsceneMap,
} from '../src/lib/cutscene-model';
import type {
  CutsceneMediaItem,
  CutsceneReferences,
} from '../src/lib/cutscene-model';

const references: CutsceneReferences = {
  flags: ['treant_defeated', 'met_elder'],
  achievements: [{ id: 'star_sanctum_found', name: '星见之间' }],
  maps: [{ id: 'forest', name: '森林' }],
  speakers: ['旁白'],
  characters: [{ id: 'hero', name: '艾琳' }],
  items: [{ id: 'herb', name: '药草' }],
  quests: [{ id: 'main_moon', name: '月之泪' }],
  encounters: [{ id: 'boss_treant', name: 'boss_treant' }],
  shops: [{ id: 'village_shop', name: '月见道具店' }],
  puzzles: [{ id: 'moon_gate', name: '月蚀符文' }],
  cutscenes: [{ id: 'demo', name: '示例演出' }],
};

const media: CutsceneMediaItem[] = [
  {
    key: 'forest-restored',
    fileName: 'forest-restored.webm',
    kind: 'video',
    url: '/api/media?file=forest-restored.webm',
  },
  {
    key: 'star-sanctum',
    fileName: 'star-sanctum.png',
    kind: 'image',
    url: '/api/media?file=star-sanctum.png',
  },
];

function baseCutscene(overrides: Partial<CutsceneDef> = {}): CutsceneDef {
  return {
    id: 'demo',
    title: '示例演出',
    description: '描述',
    triggers: [],
    once: true,
    skippable: true,
    steps: [{ type: 'text', text: '你好', duration: 1000 }],
    ...overrides,
  };
}

function validCutscene(): CutsceneDef {
  return baseCutscene({
    triggers: [
      { type: 'flag', flag: 'treant_defeated' },
      { type: 'achievement', achievementId: 'star_sanctum_found' },
      { type: 'enter-map', mapId: 'forest' },
      { type: 'manual' },
    ],
    steps: [
      { type: 'video', src: 'forest-restored', volume: 0.8, fallbackDuration: 1200 },
      { type: 'text', speaker: '旁白', text: '字幕', duration: 1800 },
      { type: 'image', src: 'star-sanctum', fit: 'contain', caption: '插画' },
      { type: 'wait', duration: 0 },
      { type: 'fade', direction: 'in', duration: 100 },
      { type: 'flash', color: '#fff', duration: 250, intensity: 0.5 },
      {
        type: 'command',
        command: 'camera.shake',
        args: { duration: 500 },
        wait: false,
      },
    ],
  });
}

describe('默认值与步骤操作', () => {
  it('createCutscene 默认包含一个示例文本步骤与默认开关', () => {
    const cutscene = createCutscene('new_demo');
    expect(cutscene.id).toBe('new_demo');
    expect(cutscene.once).toBe(true);
    expect(cutscene.skippable).toBe(true);
    expect(cutscene.triggers).toEqual([]);
    expect(cutscene.steps).toHaveLength(1);
    expect(cutscene.steps[0]?.type).toBe('text');
    if (cutscene.steps[0]?.type === 'text') {
      expect(cutscene.steps[0].text.length).toBeGreaterThan(0);
    }
  });

  it('为全部步骤类型与触发器类型生成默认结构', () => {
    expect(createTrigger('flag')).toEqual({ type: 'flag', flag: '' });
    expect(createTrigger('achievement')).toEqual({
      type: 'achievement',
      achievementId: '',
    });
    expect(createTrigger('enter-map')).toEqual({ type: 'enter-map', mapId: '' });
    expect(createTrigger('manual')).toEqual({ type: 'manual' });

    expect(createStep('video')).toMatchObject({ type: 'video', src: '' });
    expect(createStep('image')).toMatchObject({ type: 'image', src: '', fit: 'cover' });
    expect(createStep('text')).toMatchObject({ type: 'text', text: '', duration: 2000 });
    expect(createStep('wait')).toEqual({ type: 'wait', duration: 500 });
    expect(createStep('fade')).toMatchObject({ type: 'fade', direction: 'out' });
    expect(createStep('flash')).toMatchObject({ type: 'flash', intensity: 0.8 });
    expect(createStep('command')).toMatchObject({
      type: 'command',
      command: 'camera.shake',
    });
    expect(stepDisplayName(createStep('video'))).toBe('视频');
    expect(COMMAND_PRESETS.some((preset) => preset.value === 'world.refresh')).toBe(true);
  });

  it('reorderStep 支持合法移动，越界时返回副本且不修改原数组', () => {
    const steps: CutsceneStepDef[] = [
      { type: 'text', text: 'A' },
      { type: 'text', text: 'B' },
      { type: 'text', text: 'C' },
    ];
    const moved = reorderStep(steps, 0, 2);
    expect(moved.map((step) => (step.type === 'text' ? step.text : ''))).toEqual([
      'B',
      'C',
      'A',
    ]);
    expect(steps.map((step) => (step.type === 'text' ? step.text : ''))).toEqual([
      'A',
      'B',
      'C',
    ]);
    const same = reorderStep(steps, 1, 1);
    expect(same).not.toBe(steps);
    expect(same).toEqual(steps);
    expect(reorderStep(steps, -1, 1)).toEqual(steps);
    expect(reorderStep(steps, 0, 5)).toEqual(steps);
  });

  it('duplicateStep 深拷贝步骤，修改副本不影响原步骤', () => {
    const source: CutsceneStepDef = {
      type: 'command',
      command: 'camera.pan',
      args: { x: 10, nested: { value: 1 } },
      effects: [{ type: 'setFlag', flag: 'opened' }],
    };
    const copy = duplicateStep(source);
    expect(copy).toEqual(source);
    expect(copy).not.toBe(source);
    if (copy.type === 'command') {
      copy.command = 'camera.reset';
      copy.args = { x: 99 };
    }
    expect(source.type === 'command' && source.command).toBe('camera.pan');
    expect(source.type === 'command' && source.args?.x).toBe(10);
  });

  it('搜索、摘要与唯一 ID 辅助', () => {
    const cutscene = validCutscene();
    expect(cutsceneMatchesSearch(cutscene, 'treant')).toBe(true);
    expect(cutsceneMatchesSearch(cutscene, '字幕')).toBe(true);
    expect(cutsceneMatchesSearch(cutscene, '不存在的关键字')).toBe(false);
    expect(cutsceneSummary(cutscene)).toContain('7 步');
    expect(stepSummary({ type: 'video', src: 'forest-restored' })).toContain(
      'forest-restored',
    );
    expect(describeTrigger({ type: 'flag', flag: 'x', value: false })).toContain(
      'false',
    );
    expect(nextCutsceneId([], 'new_cutscene')).toBe('new_cutscene');
    expect(nextCutsceneId(['new_cutscene'], 'new_cutscene')).toBe('new_cutscene_2');
    expect(
      nextCutsceneId(['demo_copy', 'demo_copy_2'], 'demo_copy'),
    ).toBe('demo_copy_3');
  });
});

describe('规范化与映射', () => {
  it('规范化字段、默认开关与数值类型安全，保留未知字段外的基本结构', () => {
    const normalized = normalizeCutscene({
      id: ' demo ',
      title: ' 标题 ',
      description: '  ',
      triggers: [
        { type: 'flag', flag: ' treant_defeated ', value: false },
        { type: 'manual', extra: true },
        { type: 'unknown' },
      ],
      steps: [
        {
          type: 'video',
          src: ' forest-restored ',
          volume: '0.8',
          muted: 'yes',
          loop: true,
          fallbackDuration: 900,
        },
        { type: 'text', text: '  正文  ', speaker: ' 旁白 ' },
      ],
    });
    expect(normalized.id).toBe('demo');
    expect(normalized.title).toBe('标题');
    expect(normalized.description).toBeUndefined();
    expect(normalized.once).toBe(true);
    expect(normalized.skippable).toBe(true);
    expect(normalized.triggers).toEqual([
      { type: 'flag', flag: 'treant_defeated', value: false },
      { type: 'manual' },
    ]);
    expect(normalized.steps).toEqual([
      {
        type: 'video',
        src: 'forest-restored',
        loop: true,
        fallbackDuration: 900,
      },
      { type: 'text', text: '正文', speaker: '旁白' },
    ]);
    expect('volume' in (normalized.steps[0] ?? {})).toBe(false);
  });

  it('safeNormalizeCutscene 报告被修复或丢弃的字段', () => {
    const result = safeNormalizeCutscene(
      {
        id: 'demo',
        once: 'yes',
        triggers: [{ type: 'nope' }],
        steps: [{ type: 'command', command: 'camera.shake', args: [1, 2] }],
      },
      'demo',
    );
    expect(result.cutscene.id).toBe('demo');
    expect(result.cutscene.once).toBe(true);
    expect(result.cutscene.triggers).toEqual([]);
    expect(result.cutscene.steps).toEqual([{ type: 'command', command: 'camera.shake' }]);
    expect(result.issues.some((issue) => issue.includes('once'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('triggers[0]'))).toBe(true);
    expect(result.issues.some((issue) => issue.includes('steps[0].args'))).toBe(true);

    const missingWait = safeNormalizeCutscene(
      { id: 'demo', steps: [{ type: 'wait' }] },
      'demo',
    );
    expect(missingWait.cutscene.steps).toEqual([{ type: 'wait', duration: 0 }]);
    expect(
      missingWait.issues.some((issue) => issue.includes('steps[0].duration')),
    ).toBe(true);
  });

  it('normalizeCutsceneMap 保留 JSON 顺序并对齐键名', () => {
    const map = normalizeCutsceneMap({
      beta: { id: 'beta', steps: [{ type: 'text', text: 'B' }] },
      alpha: { id: 'alpha', steps: [{ type: 'text', text: 'A' }] },
      orphan: { steps: [{ type: 'text', text: 'O' }] },
    });
    expect(Object.keys(map)).toEqual(['beta', 'alpha', 'orphan']);
    expect(map.orphan?.id).toBe('orphan');
    expect(cutsceneListFromMap(map).map((entry) => entry.id)).toEqual([
      'beta',
      'alpha',
      'orphan',
    ]);
  });

  it('safeNormalizeCutsceneMap 检测重复 ID 并跳过后来者', () => {
    const result = safeNormalizeCutsceneMap({
      first: { id: 'same', title: '第一', steps: [{ type: 'text', text: '1' }] },
      second: { id: 'same', title: '第二', steps: [{ type: 'text', text: '2' }] },
    });
    expect(Object.keys(result.cutscenes)).toEqual(['same']);
    expect(result.cutscenes.same?.title).toBe('第一');
    expect(result.issues.some((issue) => issue.includes('重复'))).toBe(true);
    expect(safeNormalizeCutsceneMap([]).issues.length).toBeGreaterThan(0);
  });

  it('映射键写入不污染原型', () => {
    const parsed = JSON.parse(
      '{"__proto__":{"id":"__proto__","steps":[{"type":"text","text":"x"}]}}',
    ) as Record<string, unknown>;
    for (const map of [
      normalizeCutsceneMap(parsed),
      safeNormalizeCutsceneMap(parsed).cutscenes,
    ]) {
      expect(Object.getPrototypeOf(map)).toBe(Object.prototype);
      expect(Object.prototype.hasOwnProperty.call(map, '__proto__')).toBe(true);
      expect(Object.getOwnPropertyDescriptor(map, '__proto__')?.value).toMatchObject({
        id: '__proto__',
      });
    }
  });

  it('cutsceneMapFromList 按数组顺序生成映射', () => {
    const map = cutsceneMapFromList([
      baseCutscene({ id: 'b', steps: [{ type: 'text', text: 'B' }] }),
      baseCutscene({ id: 'a', steps: [{ type: 'text', text: 'A' }] }),
    ]);
    expect(Object.keys(map)).toEqual(['b', 'a']);
  });
});

describe('触发器与 ID 校验', () => {
  it('合法引用与 manual 触发器不报问题', () => {
    const issues = validateCutscene(validCutscene(), references, { media });
    expect(issues).toEqual([]);
  });

  it('检查触发器必填、引用与期望值类型', () => {
    const cutscene = baseCutscene({
      triggers: [
        { type: 'flag', flag: '' },
        { type: 'flag', flag: 'unknown_flag' },
        { type: 'flag', flag: 'met_elder', value: 'yes' } as unknown as {
          type: 'flag';
          flag: string;
        },
        { type: 'achievement', achievementId: 'missing_achievement' },
        { type: 'enter-map', mapId: 'missing_map' },
        { type: 'weird' } as unknown as { type: 'manual' },
      ],
    });
    const issues = validateCutscene(cutscene, references);
    expect(issues.some((issue) => issue.path === 'cutscenes.demo.triggers[0].flag' && issue.severity === 'error')).toBe(true);
    const unknownFlag = issues.find(
      (issue) => issue.path === 'cutscenes.demo.triggers[1].flag',
    );
    expect(unknownFlag?.severity).toBe('warning');
    expect(
      issues.some(
        (issue) =>
          issue.path === 'cutscenes.demo.triggers[2].value' &&
          issue.severity === 'error',
      ),
    ).toBe(true);
    expect(
      issues.some(
        (issue) =>
          issue.path === 'cutscenes.demo.triggers[3].achievementId' &&
          issue.severity === 'error',
      ),
    ).toBe(true);
    expect(
      issues.some(
        (issue) =>
          issue.path === 'cutscenes.demo.triggers[4].mapId' &&
          issue.severity === 'error',
      ),
    ).toBe(true);
    expect(
      issues.some(
        (issue) =>
          issue.path === 'cutscenes.demo.triggers[5].type' &&
          issue.severity === 'error',
      ),
    ).toBe(true);
  });

  it('校验 ID 格式、映射键名不一致与重复 ID', () => {
    const badId = validateCutscene(baseCutscene({ id: 'Bad-ID' }), references);
    expect(badId.some((issue) => issue.path === 'cutscenes.Bad-ID.id')).toBe(true);

    const emptyId = validateCutscene(baseCutscene({ id: '   ' }), references);
    expect(emptyId.some((issue) => issue.message.includes('不能为空'))).toBe(true);

    const mismatch = validateCutsceneMap(
      { foo: baseCutscene({ id: 'bar' }) },
      references,
    );
    expect(
      mismatch.some(
        (issue) =>
          issue.path === 'cutscenes.foo' &&
          issue.severity === 'warning' &&
          issue.message.includes('不一致'),
      ),
    ).toBe(true);

    const duplicates = validateCutsceneMap(
      {
        first: baseCutscene({ id: 'dup' }),
        second: baseCutscene({ id: 'dup' }),
      },
      references,
    );
    expect(
      duplicates.some(
        (issue) => issue.severity === 'error' && issue.message.includes('重复'),
      ),
    ).toBe(true);

    const spaced = validateCutsceneMap(
      { foo: baseCutscene({ id: 'foo' }), 'foo ': baseCutscene({ id: 'foo' }) },
      references,
    );
    expect(
      spaced.some(
        (issue) => issue.severity === 'error' && issue.message.includes('重复'),
      ),
    ).toBe(true);

    expect(validateCutsceneMap(validCutsceneMap(), references, { media })).toEqual([]);
  });
});

function validCutsceneMap(): Record<string, CutsceneDef> {
  const cutscene = validCutscene();
  return { [cutscene.id]: cutscene };
}

describe('步骤校验', () => {
  it('要求非空步骤、必填字段与非负有限时长', () => {
    const empty = validateCutscene(baseCutscene({ steps: [] }), references);
    expect(empty.some((issue) => issue.path === 'cutscenes.demo.steps')).toBe(true);

    const bad = validateCutscene(
      baseCutscene({
        triggers: [
          { type: 'manual', value: true } as unknown as { type: 'manual' },
          { type: 'flag', flag: 'met_elder', value: 'yes' } as unknown as {
            type: 'flag';
            flag: string;
          },
        ],
        once: 'true' as unknown as boolean,
        skippable: 0 as unknown as boolean,
        steps: [
          { type: 'video', src: '', volume: 1.5 },
          { type: 'image', src: '', fit: 'fill' as 'cover' },
          { type: 'text', text: '  ' },
          { type: 'wait', duration: -1 },
          { type: 'fade', direction: 'sideways' as 'in', duration: 100 },
          { type: 'flash', intensity: 2 },
          { type: 'command', command: '', args: [] as unknown as Record<string, unknown> },
          { type: 'unknown' } as unknown as CutsceneStepDef,
        ],
      }),
      references,
    );
    const paths = bad.map((issue) => issue.path);
    expect(paths).toContain('cutscenes.demo.once');
    expect(paths).toContain('cutscenes.demo.skippable');
    expect(paths).toContain('cutscenes.demo.steps[0].src');
    expect(paths).toContain('cutscenes.demo.steps[0].volume');
    expect(paths).toContain('cutscenes.demo.steps[1].src');
    expect(paths).toContain('cutscenes.demo.steps[1].fit');
    expect(paths).toContain('cutscenes.demo.steps[2].text');
    expect(paths).toContain('cutscenes.demo.steps[3].duration');
    expect(paths).toContain('cutscenes.demo.steps[4].direction');
    expect(paths).toContain('cutscenes.demo.steps[5].intensity');
    expect(paths).toContain('cutscenes.demo.steps[6].command');
    expect(paths).toContain('cutscenes.demo.steps[6].args');
    expect(paths).toContain('cutscenes.demo.steps[7].type');
    expect(bad.some((issue) => issue.path?.includes('value'))).toBe(true);
  });

  it('检查步骤 effects 数组、对象与 skippable 布尔', () => {
    const issues = validateCutscene(
      baseCutscene({
        steps: [
          {
            type: 'text',
            text: '文本',
            skippable: 'no' as unknown as boolean,
            effects: {} as unknown as CutsceneStepDef['effects'],
          },
          {
            type: 'text',
            text: '文本',
            effects: [
              { type: 'setFlag', flag: 'x' },
              { type: '' } as unknown as { type: 'healParty' },
              null as unknown as { type: 'healParty' },
            ],
          },
        ],
      }),
      references,
    );
    expect(issues.some((issue) => issue.path === 'cutscenes.demo.steps[0].skippable')).toBe(true);
    expect(issues.some((issue) => issue.path === 'cutscenes.demo.steps[0].effects')).toBe(true);
    expect(issues.some((issue) => issue.path === 'cutscenes.demo.steps[1].effects[1].type')).toBe(true);
    expect(issues.some((issue) => issue.path === 'cutscenes.demo.steps[1].effects[2]')).toBe(true);
  });

  it('accepts optional fields and rejects malformed optional types', () => {
    const valid = validateCutscene(
      baseCutscene({
        steps: [
          {
            type: 'video',
            src: 'forest-restored',
            poster: 'star-sanctum',
            volume: 0,
            muted: false,
            loop: false,
            fallbackDuration: 0,
            label: '视频',
            skippable: false,
          },
          {
            type: 'image',
            src: 'star-sanctum',
            caption: '字幕',
            duration: 0,
            fit: 'cover',
            waitForInput: true,
          },
          {
            type: 'text',
            text: '文本',
            speaker: '旁白',
            waitForInput: false,
            effects: [{ type: 'setFlag', flag: 'met_elder', value: true }],
          },
          { type: 'fade', color: '#000', duration: 0 },
          { type: 'flash', color: '#fff', duration: 0, intensity: 1 },
          { type: 'command', command: 'world.refresh', wait: true },
        ],
      }),
      references,
      { media },
    );
    expect(valid).toEqual([]);
  });
});

describe('媒体与 JSON 辅助', () => {
  it('按资源键或文件名匹配媒体，并解析为媒体接口地址', () => {
    expect(isKnownMedia('forest-restored', media, 'video')).toBe(true);
    expect(isKnownMedia('forest-restored.webm', media, 'video')).toBe(true);
    expect(isKnownMedia('forest-restored', media, 'image')).toBe(false);
    expect(isKnownMedia('missing', media)).toBe(false);
    expect(findMediaForSrc('star-sanctum', media)?.kind).toBe('image');
    expect(resolveMediaUrl('star-sanctum', media, 'image')).toBe(
      '/api/media?file=star-sanctum.png',
    );
    expect(resolveMediaUrl('https://example.com/a.mp4', media, 'video')).toBe(
      'https://example.com/a.mp4',
    );
    expect(resolveMediaUrl('missing', media)).toBe('');
  });

  it('媒体校验：缺失与类型不匹配为 warning，直接 URL 跳过，未提供媒体清单时不检查', () => {
    const missingIssues = validateCutscene(
      baseCutscene({
        steps: [
          { type: 'video', src: 'missing-video' },
          { type: 'image', src: 'forest-restored' },
          { type: 'image', src: 'https://example.com/star.png' },
          { type: 'video', src: 'star-sanctum', poster: 'missing-poster' },
        ],
      }),
      references,
      { media },
    );
    const missing = missingIssues.find(
      (issue) => issue.path === 'cutscenes.demo.steps[0].src',
    );
    expect(missing?.severity).toBe('warning');
    expect(missing?.message).toContain('缺少视频资源');
    const mismatch = missingIssues.find(
      (issue) => issue.path === 'cutscenes.demo.steps[1].src',
    );
    expect(mismatch?.severity).toBe('warning');
    expect(mismatch?.message).toContain('类型不匹配');
    expect(
      missingIssues.some(
        (issue) => issue.path === 'cutscenes.demo.steps[2].src',
      ),
    ).toBe(false);
    expect(
      missingIssues.some(
        (issue) => issue.path === 'cutscenes.demo.steps[3].poster',
      ),
    ).toBe(true);

    const unchecked = validateCutscene(
      baseCutscene({ steps: [{ type: 'video', src: 'missing-video' }] }),
      references,
    );
    expect(unchecked).toEqual([]);
  });

  it('effects JSON 与 command args JSON 实时解析给出可读错误', () => {
    expect(parseEffectsJson('')).toEqual({ ok: true, effects: [] });
    expect(parseEffectsJson('[]')).toEqual({ ok: true, effects: [] });
    const valid = parseEffectsJson(
      '[{"type":"setFlag","flag":"door_open"},{"type":"giveItem","itemId":"herb","count":1}]',
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.effects).toHaveLength(2);
    }
    const notArray = parseEffectsJson('{"type":"setFlag"}');
    expect(notArray.ok).toBe(false);
    if (!notArray.ok) {
      expect(notArray.error).toContain('数组');
    }
    const missingType = parseEffectsJson('[{"type":"setFlag"},{"flag":"x"}]');
    expect(missingType.ok).toBe(false);
    if (!missingType.ok) {
      expect(missingType.error).toContain('effects[1]');
    }
    const malformed = parseEffectsJson('[oops');
    expect(malformed.ok).toBe(false);

    expect(parseCommandArgsJson('')).toEqual({ ok: true, args: undefined });
    expect(parseCommandArgsJson('{"duration": 500}')).toEqual({
      ok: true,
      args: { duration: 500 },
    });
    const arrayArgs = parseCommandArgsJson('[]');
    expect(arrayArgs.ok).toBe(false);
    if (!arrayArgs.ok) {
      expect(arrayArgs.error).toContain('对象');
    }
    expect(parseCommandArgsJson('null').ok).toBe(false);
    expect(parseCommandArgsJson('{bad').ok).toBe(false);
    expect(stringifyJsonValue(undefined)).toBe('');
    expect(stringifyJsonValue({ a: 1 })).toContain('"a": 1');
  });
});
