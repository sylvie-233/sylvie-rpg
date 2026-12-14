import { describe, expect, it } from 'vitest';

import type { DialogueDef } from '@sylvie/types';

import {
  advancePreview,
  autoLayout,
  buildDialogueEdges,
  choosePreview,
  collectReferences,
  createPreviewResources,
  deleteNode,
  dialogueStats,
  normalizeDialogues,
  outgoingPorts,
  reachableNodes,
  renameNode,
  searchDialogueNodes,
  startPreview,
  validateDialogues,
} from '../src/lib/dialogue-model';

function fixture(): { intro: DialogueDef } {
  return {
    intro: {
      id: 'intro',
      entry: 'start',
      speaker: '向导',
      portrait: 'guide',
      nodes: {
        start: {
          text: '欢迎。',
          next: 'gate',
        },
        gate: {
          text: '',
          condition: { flag: 'opened' },
          next: 'open',
          fallback: 'closed',
        },
        open: {
          text: '门开了。',
          effects: [{ type: 'giveItem', itemId: 'key', count: 1 }],
          choices: [
            { label: '收下', next: 'end' },
            { label: '离开' },
          ],
        },
        closed: { text: '门锁着。' },
        end: { text: '结束。' },
      },
      layout: { start: { x: 10, y: 20 } },
    },
  };
}

describe('对话模型', () => {
  it('改名节点会更新入口、next、fallback、选项与布局', () => {
    const dialogue = fixture().intro;
    const result = renameNode(dialogue, 'open', 'opened_room');
    expect(result.error).toBeUndefined();
    expect(result.dialogue.nodes.opened_room).toBeDefined();
    expect(result.dialogue.nodes.gate?.next).toBe('opened_room');
    expect(result.dialogue.nodes.end).toBeDefined();
    expect(result.dialogue.entry).toBe('start');

    const entryRename = renameNode(result.dialogue, 'start', 'intro_start');
    expect(entryRename.dialogue.entry).toBe('intro_start');
    expect(entryRename.dialogue.layout?.intro_start).toEqual({ x: 10, y: 20 });
  });

  it('删除节点会清除指向它的连线并回退入口', () => {
    const dialogue = fixture().intro;
    const result = renameNode(dialogue, 'start', 'intro_start').dialogue;
    // 删除入口节点后，入口回退到剩余的第一个节点
    const withDeletedEntry = {
      ...result,
      nodes: { ...result.nodes },
      entry: 'intro_start',
    };
    delete withDeletedEntry.nodes.intro_start;
    const next = deleteNode(withDeletedEntry, 'intro_start');
    expect(next.entry).toBe('gate');
    expect(next.nodes.gate?.next).toBe('open');
    expect(next.nodes.gate?.fallback).toBe('closed');
  });

  it('构建端口、连线并识别不可达节点', () => {
    const dialogue = fixture().intro;
    const ports = outgoingPorts(dialogue.nodes.open!);
    expect(ports.map((port) => port.handle)).toEqual(['next', 'choice-0', 'choice-1']);

    const edges = buildDialogueEdges(dialogue);
    expect(edges.some((edge) => edge.source === 'start' && edge.target === 'gate')).toBe(true);
    expect(edges.some((edge) => edge.kind === 'fallback' && edge.target === 'closed')).toBe(true);
    expect(edges.some((edge) => edge.kind === 'choice' && edge.target === 'end')).toBe(true);

    dialogue.nodes.island = { text: '孤岛' };
    expect(reachableNodes(dialogue).has('island')).toBe(false);
    const issues = validateDialogues({ intro: dialogue });
    expect(issues.some((issue) => issue.nodeId === 'island' && issue.severity === 'warning')).toBe(
      true,
    );
  });

  it('自动布局按层级展开节点', () => {
    const dialogue = fixture().intro;
    const layout = autoLayout(dialogue);
    expect(layout.start?.x).toBeLessThan(layout.gate?.x ?? 0);
    expect(layout.gate?.x).toBeLessThan(layout.open?.x ?? 0);
  });

  it('校验悬空目标、空入口与选项 next 警告', () => {
    const dialogue = fixture().intro;
    dialogue.entry = 'missing';
    dialogue.nodes.start = { text: 'x', next: 'nowhere' };
    dialogue.nodes.open = {
      text: 'y',
      next: 'end',
      choices: [{ label: '', next: 'end' }],
    };
    const issues = validateDialogues({ intro: dialogue });
    expect(issues.some((issue) => issue.message.includes('入口节点不存在'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('不存在的节点「nowhere」'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('兜底'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('文本为空'))).toBe(true);
  });

  it('规范化输入并收集引用', () => {
    const normalized = normalizeDialogues({
      demo: {
        entry: 'a',
        speaker: 'A',
        nodes: {
          a: {
            text: 'hello',
            condition: { flag: 'seen', itemId: 'herb', minItem: 2 },
            choices: [{ label: 'ok', next: 'b' }],
          },
          b: { text: 'bye', effects: [{ type: 'openShop', shopId: 'shop1' }] },
        },
        layout: { a: { x: 1, y: 2 } },
      },
    });
    expect(normalized.demo?.id).toBe('demo');
    expect(normalized.demo?.nodes.a?.condition?.itemId).toBe('herb');
    const refs = collectReferences(normalized, ['village']);
    expect(refs.flags).toContain('seen');
    expect(refs.items).toContain('herb');
    expect(refs.shops).toContain('shop1');
    expect(refs.maps).toContain('village');
  });

  it('预览记录已访问节点并去重', () => {
    const dialogue = fixture().intro;
    const resources = createPreviewResources();
    const start = startPreview(dialogue, resources);
    expect(start.visited).toEqual(['start']);
    // start → gate 条件不满足，解析后直接落到 fallback 的 closed
    const closed = advancePreview(dialogue, start);
    expect(closed.nodeId).toBe('closed');
    expect(closed.visited).toEqual(['start', 'gate', 'closed']);

    // 满足 gate 条件时解析到 open，再选择选项进入 end
    const openedResources = createPreviewResources();
    openedResources.flags.opened = true;
    const openedStart = startPreview(dialogue, openedResources);
    const open = advancePreview(dialogue, openedStart);
    expect(open.nodeId).toBe('open');
    expect(open.visited).toEqual(['start', 'gate', 'open']);
    const end = choosePreview(dialogue, open, 0);
    expect(end.nodeId).toBe('end');
    expect(end.visited).toEqual(['start', 'gate', 'open', 'end']);
  });

  it('预览按条件路由、应用效果并处理选项', () => {
    const dialogue = fixture().intro;
    dialogue.entry = 'gate';
    const resources = createPreviewResources();
    resources.flags.opened = true;
    let preview = startPreview(dialogue, resources);
    expect(preview.nodeId).toBe('open');

    preview = choosePreview(dialogue, preview, 0);
    expect(preview.state.items.key).toBe(1);
    expect(preview.nodeId).toBe('end');

    const closedResources = createPreviewResources();
    const closed = startPreview(dialogue, closedResources);
    expect(closed.nodeId).toBe('closed');
  });

  it('预览遇到结局/战斗效果会停止', () => {
    const dialogue: DialogueDef = {
      id: 'stop',
      entry: 'a',
      nodes: {
        a: { text: '结束', effects: [{ type: 'ending' }] },
      },
    };
    const preview = startPreview(dialogue, createPreviewResources());
    const next = advancePreview(dialogue, preview);
    expect(next.ended).toBe(true);
    expect(next.stopped).toBe('进入结局');
  });

  it('规范化节点标签与备注并校验无效标签', () => {
    const normalized = normalizeDialogues({
      demo: {
        entry: 'a',
        nodes: {
          a: {
            text: 'hello',
            tags: ['#start', 'shop', 'start', '', 'bad tag', 'bad tag'],
            note: '  测试备注  ',
          },
        },
      },
    });
    expect(normalized.demo?.nodes.a?.tags).toEqual(['start', 'shop', 'bad tag']);
    expect(normalized.demo?.nodes.a?.note).toBe('测试备注');
    const issues = validateDialogues({
      demo: {
        id: 'demo',
        entry: 'a',
        nodes: {
          a: { text: 'hello', tags: ['bad tag', 'bad tag', ''] },
        },
      },
    });
    expect(issues.some((issue) => issue.message.includes('包含空白字符'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('重复'))).toBe(true);
    expect(issues.some((issue) => issue.message.includes('空标签'))).toBe(true);
  });

  it('跨对话搜索节点文本、选项与标签', () => {
    const dialogues = fixture();
    dialogues.intro.nodes.open!.tags = ['shop'];
    dialogues.intro.nodes.closed!.note = '需要先找钥匙';
    expect(searchDialogueNodes(dialogues, '钥匙')).toEqual([
      {
        dialogueId: 'intro',
        nodeId: 'closed',
        field: 'note',
        snippet: '需要先找钥匙',
      },
    ]);
    const tagMatch = searchDialogueNodes(dialogues, 'shop');
    expect(tagMatch[0]).toMatchObject({
      dialogueId: 'intro',
      nodeId: 'open',
      field: 'tag',
    });
    expect(searchDialogueNodes(dialogues, '告别')).toEqual([]);
    expect(searchDialogueNodes(dialogues, '   ')).toEqual([]);
  });

  it('统计节点、分支、结局、字数与最大深度', () => {
    const dialogue = fixture().intro;
    const stats = dialogueStats(dialogue);
    expect(stats.nodes).toBe(5);
    expect(stats.reachable).toBe(5);
    expect(stats.unreachable).toBe(0);
    expect(stats.choices).toBe(2);
    expect(stats.branches).toBe(1);
    expect(stats.endings).toBe(2);
    expect(stats.maxDepth).toBeGreaterThanOrEqual(2);
    expect(stats.characters).toBeGreaterThan(0);
  });
});
