const iconModules = import.meta.glob('../assets/icons/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

const portraitModules = import.meta.glob('../assets/portraits/*.png', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

function toMap(modules: Record<string, string>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const [path, url] of Object.entries(modules)) {
    const name = path.split('/').pop()?.replace('.png', '') ?? path;
    map[name] = url;
  }
  return map;
}

const ICONS = toMap(iconModules);
const PORTRAITS = toMap(portraitModules);

export function iconUrl(name: string): string {
  return ICONS[name] ?? ICONS.herb ?? '';
}

export function portraitUrl(name: string | null | undefined): string {
  if (!name) {
    return PORTRAITS.hero ?? '';
  }
  return PORTRAITS[name] ?? PORTRAITS.hero ?? '';
}
