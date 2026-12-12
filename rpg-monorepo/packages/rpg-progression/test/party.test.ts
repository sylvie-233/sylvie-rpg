import { describe, expect, it } from 'vitest';

import {
  addToParty,
  createPartyRoster,
  findPartyMember,
  promotePartyLeader,
  removeFromParty,
  swapPartyMembers,
} from '../src/party';

interface Member {
  id: string;
  name: string;
}

const limits = { maxActive: 2, maxReserve: 2 };

describe('队伍编组', () => {
  it('优先加入出战队伍，满员后进入后备', () => {
    let roster = createPartyRoster<Member>([{ id: 'a', name: 'A' }]);
    roster = addToParty(roster, { id: 'b', name: 'B' }, limits).roster;
    const reserve = addToParty(roster, { id: 'c', name: 'C' }, limits);
    expect(reserve.placement).toBe('reserve');
    expect(reserve.roster.reserve.map((member) => member.id)).toEqual(['c']);
    expect(addToParty(reserve.roster, { id: 'c', name: 'C' }, limits).placement).toBeNull();
    const full = addToParty(
      { ...reserve.roster, reserve: [...reserve.roster.reserve, { id: 'd', name: 'D' }] },
      { id: 'e', name: 'E' },
      limits,
    );
    expect(full.placement).toBeNull();
  });

  it('出战与后备交换保持出战位置', () => {
    const roster = createPartyRoster<Member>(
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
      [{ id: 'c', name: 'C' }],
    );
    const result = swapPartyMembers(roster, 'a', 'c');
    expect(result.swapped).toBe(true);
    expect(result.roster.active.map((member) => member.id)).toEqual(['c', 'b']);
    expect(result.roster.reserve.map((member) => member.id)).toEqual(['a']);
    expect(findPartyMember(result.roster, 'a')?.location).toBe('reserve');
    expect(swapPartyMembers(roster, 'missing', 'c').swapped).toBe(false);
  });

  it('可提升首领与移除成员', () => {
    const roster = createPartyRoster<Member>(
      [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
        { id: 'c', name: 'C' },
      ],
      [{ id: 'd', name: 'D' }],
    );
    const promoted = promotePartyLeader(roster, 'c');
    expect(promoted.promoted).toBe(true);
    expect(promoted.roster.active.map((member) => member.id)).toEqual(['c', 'a', 'b']);
    expect(promotePartyLeader(roster, 'a').promoted).toBe(false);

    const removed = removeFromParty(promoted.roster, 'd');
    expect(removed.removed).toBe(true);
    expect(removed.roster.reserve).toEqual([]);
  });
});
