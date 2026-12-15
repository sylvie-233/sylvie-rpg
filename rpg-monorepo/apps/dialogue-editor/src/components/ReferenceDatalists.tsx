'use client';

import type { DialogueReferences } from '@/lib/dialogue-model';

const LISTS: { id: string; values: keyof DialogueReferences }[] = [
  { id: 'ref-flags', values: 'flags' },
  { id: 'ref-items', values: 'items' },
  { id: 'ref-quests', values: 'quests' },
  { id: 'ref-kills', values: 'kills' },
  { id: 'ref-encounters', values: 'encounters' },
  { id: 'ref-shops', values: 'shops' },
  { id: 'ref-maps', values: 'maps' },
  { id: 'ref-members', values: 'members' },
  { id: 'ref-puzzles', values: 'puzzles' },
  { id: 'ref-cutscenes', values: 'cutscenes' },
  { id: 'ref-minigames', values: 'miniGames' },
  { id: 'ref-speakers', values: 'speakers' },
  { id: 'ref-portraits', values: 'portraits' },
];

export function ReferenceDatalists({
  references,
}: {
  references: DialogueReferences;
}) {
  return (
    <>
      {LISTS.map((list) => (
        <datalist key={list.id} id={list.id}>
          {references[list.values].map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      ))}
    </>
  );
}
