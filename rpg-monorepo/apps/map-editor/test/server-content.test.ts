import { existsSync } from 'node:fs';
import path from 'node:path';

import { VersionConflictError } from '@sylvie/rpg-content-tools/editor-io';
import { describe, expect, it } from 'vitest';

import {
  buildMapGraph,
  combineVersions,
  createMap,
  createObject,
  setObjectProperty,
  validateMapContent,
} from '../src/lib/map-utils';
import {
  loadEditorBootstrap,
  loadMapMetaListWithVersion,
  MAPS_DIR,
  MapContentValidationError,
  saveMapToContentPack,
} from '../src/lib/server-content';

describe('服务端内容与版本', () => {
  it('读取真实运行时资源并校验现有地图无贴图/动画/帧/日程错误', async () => {
    const bootstrap = await loadEditorBootstrap();
    expect(bootstrap.versions.metaVersion).toMatch(/^[a-f0-9]+$/);
    expect(bootstrap.versions.mapFiles['starlit_lake.json']).toMatch(/^[a-f0-9]+$/);
    expect(bootstrap.references.animations).toContain('future-visitor-idle');
    expect(bootstrap.references.atlasFrames?.['star-seer-atlas']).toContain(
      'star-seer_000',
    );
    expect(bootstrap.references.enemyTextures).toContain('shadow_knight');
    // 敌人 id（eclipse_guardian）对应 shadow_knight 纹理，不应作为纹理名
    expect(bootstrap.references.enemyTextures).not.toContain('eclipse_guardian');
    expect(bootstrap.references.sprites).toContain('enemy:shadow_knight');
    expect(bootstrap.references.sprites).toContain('star-seer-atlas');

    for (const file of bootstrap.maps) {
      const id = file.fileName.replace(/\.json$/i, '');
      const meta = bootstrap.metaList.find((entry) => entry.id === id);
      const issues = validateMapContent(file.map, bootstrap.references, meta);
      const visualIssues = issues.filter((issue) =>
        /NPC (贴图|动画|图集帧|frame|日程)/.test(issue.message),
      );
      expect(visualIssues, file.fileName).toEqual([]);
    }
  });

  it('maps.json 元数据可读出内容版本', async () => {
    const { metaList, version } = await loadMapMetaListWithVersion();
    expect(metaList.length).toBeGreaterThan(0);
    expect(metaList.some((entry) => entry.id === 'village')).toBe(true);
    expect(version).toMatch(/^[a-f0-9]+$/);
  });

  it('bootstrap 提供对话数据，现有地图可达性与连接图谱无异常', async () => {
    const bootstrap = await loadEditorBootstrap();
    expect(Object.keys(bootstrap.dialogues).length).toBeGreaterThan(0);
    const graph = buildMapGraph(bootstrap.maps, bootstrap.metaList, {
      dialogues: bootstrap.dialogues,
      references: bootstrap.references,
    });
    expect(graph.stats.mapCount).toBe(bootstrap.maps.length);
    expect(graph.stats.transitionEdgeCount).toBeGreaterThan(0);
    expect(graph.stats.brokenEdgeCount).toBe(0);
    expect(graph.stats.orphanMapCount).toBe(0);
    expect(graph.stats.duplicateGroupCount).toBe(0);
    expect(graph.issues).toEqual([]);

    for (const file of bootstrap.maps) {
      const id = file.fileName.replace(/\.json$/i, '');
      const meta = bootstrap.metaList.find((entry) => entry.id === id);
      const reachabilityWarnings = validateMapContent(
        file.map,
        bootstrap.references,
        meta,
      ).filter(
        (issue) =>
          issue.severity === 'warning' && issue.message.includes('可达性'),
      );
      expect(reachabilityWarnings, file.fileName).toEqual([]);
    }
  });

  it('写盘前拒绝 error 级内容问题且不写入文件', async () => {
    const bootstrap = await loadEditorBootstrap();
    const fileName = `__editor_invalid_${process.pid}.json`;
    const map = createMap({
      width: 4,
      height: 4,
      baseTileIndex: 0,
      meta: bootstrap.tilesetMeta,
    });
    const chest = createObject(map, 'chest', 1, 1)!;
    setObjectProperty(chest, 'itemId', 'missing_item_for_test');
    await expect(
      saveMapToContentPack(
        fileName,
        map,
        { id: fileName.replace(/\.json$/i, ''), name: '测试', safe: true },
        { baseVersion: combineVersions('stale-map', 'stale-meta') },
      ),
    ).rejects.toBeInstanceOf(MapContentValidationError);
    expect(existsSync(path.join(MAPS_DIR, fileName))).toBe(false);
  });

  it('baseVersion 过期时抛出冲突且不写入文件', async () => {
    const bootstrap = await loadEditorBootstrap();
    const fileName = `__editor_conflict_${process.pid}.json`;
    const map = createMap({
      width: 4,
      height: 4,
      baseTileIndex: 0,
      meta: bootstrap.tilesetMeta,
    });
    await expect(
      saveMapToContentPack(
        fileName,
        map,
        { id: fileName.replace(/\.json$/i, ''), name: '测试', safe: true },
        { baseVersion: combineVersions('stale-map', 'stale-meta') },
      ),
    ).rejects.toBeInstanceOf(VersionConflictError);
    expect(existsSync(path.join(MAPS_DIR, fileName))).toBe(false);
  });
});
