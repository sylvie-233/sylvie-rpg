import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';

export interface RpgAssetResolver {
  iconUrl: (name: string) => string;
  portraitUrl: (name: string | null | undefined) => string;
}

const DEFAULT_RESOLVER: RpgAssetResolver = {
  iconUrl: () => '',
  portraitUrl: () => '',
};

const RpgAssetContext = createContext<RpgAssetResolver>(DEFAULT_RESOLVER);

/** 由具体游戏注入图标/立绘解析器，UI 组件本身不绑定资源目录 */
export function RpgAssetProvider({
  value,
  children,
}: {
  value: RpgAssetResolver;
  children: ReactNode;
}) {
  return <RpgAssetContext.Provider value={value}>{children}</RpgAssetContext.Provider>;
}

export function useRpgAssets(): RpgAssetResolver {
  return useContext(RpgAssetContext);
}
