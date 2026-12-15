import type { AtlasDocument, AtlasValidationIssue } from '@sylvie/rpg-content-tools';

import type { AtlasReference } from './atlas-references';

export interface AtlasLibraryEntry {
  name: string;
  jsonName: string;
  imageName: string;
  hasJson: boolean;
  hasPng: boolean;
  json: AtlasDocument | null;
  image: string | null;
  version: string;
  issues: AtlasValidationIssue[];
  references: AtlasReference[];
  meta: {
    width: number;
    height: number;
    frameCount: number;
    animationCount: number;
  } | null;
}

export interface AtlasProjectInfo {
  id: string;
  name: string;
  title?: string;
}

export interface AtlasLibraryResponse {
  ok: boolean;
  atlases?: AtlasLibraryEntry[];
  project?: AtlasProjectInfo;
  error?: string;
}

export interface AtlasSaveResponse {
  ok: boolean;
  code?: string;
  error?: string;
  issues?: AtlasValidationIssue[];
  references?: AtlasReference[];
  name?: string;
  image?: string;
  json?: string;
  version?: string;
  versions?: { image: string; json: string };
  meta?: unknown;
  width?: number;
  height?: number;
  frameCount?: number;
  animationCount?: number;
  overwritten?: boolean;
}
