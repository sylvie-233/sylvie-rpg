'use client';

import type { MapEditorReferences } from '@/lib/types';

export function MapReferenceDatalists({
  references,
}: {
  references: MapEditorReferences;
}) {
  const frames = [
    ...new Set(
      Object.values(references.atlasFrames ?? {}).flatMap((entries) => entries),
    ),
  ].sort((left, right) => left.localeCompare(right));

  return (
    <>
      <datalist id="map-ref-items">
        {references.items.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </datalist>
      <datalist id="map-ref-sprites">
        {references.sprites.map((sprite) => (
          <option key={sprite} value={sprite} />
        ))}
      </datalist>
      <datalist id="map-ref-animations">
        {(references.animations ?? []).map((animation) => (
          <option key={animation} value={animation} />
        ))}
      </datalist>
      <datalist id="map-ref-frames">
        {frames.map((frame) => (
          <option key={frame} value={frame} />
        ))}
      </datalist>
      <datalist id="map-ref-flags">
        {references.flags.map((flag) => (
          <option key={flag} value={flag} />
        ))}
      </datalist>
      <datalist id="map-ref-minigames">
        {(references.miniGames ?? []).map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </datalist>
      <datalist id="map-ref-weathers">
        {(references.weathers ?? []).map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </datalist>
      <datalist id="map-ref-cutscenes">
        {(references.cutscenes ?? []).map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </datalist>
      <datalist id="map-ref-encounters">
        {references.encounters.map((encounter) => (
          <option key={encounter.id} value={encounter.id}>
            {encounter.name}
          </option>
        ))}
      </datalist>
    </>
  );
}
