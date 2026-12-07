'use client';

import type { MapEditorReferences } from '@/lib/types';

export function MapReferenceDatalists({
  references,
}: {
  references: MapEditorReferences;
}) {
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
      <datalist id="map-ref-flags">
        {references.flags.map((flag) => (
          <option key={flag} value={flag} />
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
