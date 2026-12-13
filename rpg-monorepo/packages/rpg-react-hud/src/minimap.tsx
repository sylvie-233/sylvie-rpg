import { useTranslate } from '@sylvie/rpg-react';

export interface MinimapMarker {
  id?: string;
  /** 地图像素坐标（与 mapWidth/mapHeight 同一坐标系） */
  x: number;
  y: number;
  label?: string;
  kind?: 'player' | 'quest' | 'npc' | 'custom';
}

export interface MinimapProps {
  /** 地图缩略图 URL */
  src: string;
  mapWidth: number;
  mapHeight: number;
  player: { x: number; y: number };
  markers?: MinimapMarker[];
  /** 显示宽度（像素）；高度按地图比例自动计算 */
  width?: number;
  className?: string;
  alt?: string;
}

/** 通用小地图：底图 + 玩家/任务/NPC 标记，不依赖具体游戏或渲染框架 */
export function Minimap({
  src,
  mapWidth,
  mapHeight,
  player,
  markers = [],
  width = 180,
  className,
  alt,
}: MinimapProps) {
  const t = useTranslate();
  if (!src || mapWidth <= 0 || mapHeight <= 0) {
    return null;
  }
  const markerStyle = (x: number, y: number) => ({
    left: `${((Math.max(0, Math.min(mapWidth - 1, x)) + 0.5) / mapWidth) * 100}%`,
    top: `${((Math.max(0, Math.min(mapHeight - 1, y)) + 0.5) / mapHeight) * 100}%`,
  });
  const label = alt ?? t('小地图');
  const allMarkers: MinimapMarker[] = [
    ...markers,
    { id: 'player', x: player.x, y: player.y, kind: 'player', label: t('当前位置') },
  ];
  return (
    <div
      className={`rpg-minimap${className ? ` ${className}` : ''}`}
      style={{ width }}
      aria-label={label}
      role="img"
    >
      <img src={src} alt={label} draggable={false} />
      {allMarkers.map((marker, index) => (
        <span
          key={marker.id ?? `${marker.kind ?? 'marker'}-${index}`}
          className={`rpg-minimap-marker rpg-minimap-${marker.kind ?? 'custom'}`}
          style={markerStyle(marker.x, marker.y)}
          title={marker.label ? t(marker.label) : undefined}
        />
      ))}
    </div>
  );
}
