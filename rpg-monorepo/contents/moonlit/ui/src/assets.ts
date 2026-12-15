const iconModules = import.meta.glob('../assets/icons/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

const portraitModules = import.meta.glob('../assets/portraits/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

const minimapModules = import.meta.glob('../assets/minimaps/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;
const cutsceneVideoModules = {
  ...(import.meta.glob('../assets/cutscenes/*.webm', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>),
  ...(import.meta.glob('../assets/cutscenes/*.mp4', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>),
};
const minigameModules = import.meta.glob('../assets/minigames/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const cutsceneImageModules = {
  ...(import.meta.glob('../assets/cutscenes/*.png', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>),
  ...(import.meta.glob('../assets/cutscenes/*.jpg', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>),
  ...(import.meta.glob('../assets/cutscenes/*.jpeg', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>),
  ...(import.meta.glob('../assets/cutscenes/*.webp', {
    eager: true,
    query: '?url',
    import: 'default',
  }) as Record<string, string>),
};

function toMap(modules: Record<string, string>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [path, url] of Object.entries(modules)) {
    const name = path.split('/').pop()?.replace('.png', '') ?? path;
    map[name] = url;
  }
  return map;
}

function toMediaMap(modules: Record<string, string>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [path, url] of Object.entries(modules)) {
    const file = path.split('/').pop() ?? path;
    const key = file.replace(/\.[^.]+$/, '');
    map[key] = url;
    map[file] = url;
  }
  return map;
}

const ICONS = toMap(iconModules);
const PORTRAITS = toMap(portraitModules);
const MINIMAPS = toMap(minimapModules);
const CUTSCENE_VIDEOS = toMediaMap(cutsceneVideoModules);
const CUTSCENE_IMAGES = toMediaMap(cutsceneImageModules);
const MINIGAME_ASSETS = toMediaMap(minigameModules);

export function iconUrl(name: string): string {
  return ICONS[name] ?? ICONS.herb ?? '';
}

export function portraitUrl(name: string | null | undefined): string {
  if (!name) {
    return PORTRAITS.hero ?? '';
  }
  return PORTRAITS[name] ?? PORTRAITS.hero ?? '';
}

export function minimapUrl(mapId: string | null | undefined): string {
  return mapId ? (MINIMAPS[mapId] ?? '') : '';
}

export function minigameAssetUrl(name: string): string {
  const key = name.replace(/\.[^.]+$/, '');
  return MINIGAME_ASSETS[name] ?? MINIGAME_ASSETS[key] ?? '';
}

export function cutsceneAssetUrl(kind: 'video' | 'image', src: string): string {
  const value = src.trim();
  if (!value) {
    return '';
  }
  if (/^(data:|blob:|https?:|\/)/i.test(value)) {
    return value;
  }
  const file = value.split('/').pop() ?? value;
  const key = file.replace(/\.[^.]+$/, '');
  const map = kind === 'video' ? CUTSCENE_VIDEOS : CUTSCENE_IMAGES;
  return map[file] ?? map[key] ?? '';
}
