/** 队伍编组：出战成员 + 后备成员，不依赖具体角色数据。 */
export interface PartyRoster<T extends { id: string }> {
  active: T[];
  reserve: T[];
}

export interface PartyRosterLimits {
  maxActive: number;
  maxReserve: number;
}

export type PartyPlacement = 'active' | 'reserve' | null;

export interface PartyAddResult<T extends { id: string }> {
  roster: PartyRoster<T>;
  placement: PartyPlacement;
}

export interface PartySwapResult<T extends { id: string }> {
  roster: PartyRoster<T>;
  swapped: boolean;
}

export function createPartyRoster<T extends { id: string }>(
  active: T[] = [],
  reserve: T[] = [],
): PartyRoster<T> {
  return { active: [...active], reserve: [...reserve] };
}

export function findPartyMember<T extends { id: string }>(
  roster: PartyRoster<T>,
  id: string,
): { location: 'active' | 'reserve'; index: number; member: T } | null {
  const activeIndex = roster.active.findIndex((member) => member.id === id);
  if (activeIndex >= 0) {
    return { location: 'active', index: activeIndex, member: roster.active[activeIndex]! };
  }
  const reserveIndex = roster.reserve.findIndex((member) => member.id === id);
  if (reserveIndex >= 0) {
    return {
      location: 'reserve',
      index: reserveIndex,
      member: roster.reserve[reserveIndex]!,
    };
  }
  return null;
}

/** 优先进入出战队伍；出战满时进入后备，容量都满则返回 null。 */
export function addToParty<T extends { id: string }>(
  roster: PartyRoster<T>,
  member: T,
  limits: PartyRosterLimits,
): PartyAddResult<T> {
  if (findPartyMember(roster, member.id)) {
    return { roster, placement: null };
  }
  if (roster.active.length < Math.max(1, limits.maxActive)) {
    return {
      roster: { active: [...roster.active, member], reserve: [...roster.reserve] },
      placement: 'active',
    };
  }
  if (roster.reserve.length < Math.max(0, limits.maxReserve)) {
    return {
      roster: { active: [...roster.active], reserve: [...roster.reserve, member] },
      placement: 'reserve',
    };
  }
  return { roster, placement: null };
}

/** 用后备成员替换出战成员；替换后沿用原出战位置。 */
export function swapPartyMembers<T extends { id: string }>(
  roster: PartyRoster<T>,
  activeId: string,
  reserveId: string,
): PartySwapResult<T> {
  const activeIndex = roster.active.findIndex((member) => member.id === activeId);
  const reserveIndex = roster.reserve.findIndex((member) => member.id === reserveId);
  if (activeIndex < 0 || reserveIndex < 0) {
    return { roster, swapped: false };
  }
  const active = [...roster.active];
  const reserve = [...roster.reserve];
  const activeMember = active[activeIndex]!;
  const reserveMember = reserve[reserveIndex]!;
  active[activeIndex] = reserveMember;
  reserve[reserveIndex] = activeMember;
  return { roster: { active, reserve }, swapped: true };
}

/** 将任意出战成员提升为首领（队伍第一位）。 */
export function promotePartyLeader<T extends { id: string }>(
  roster: PartyRoster<T>,
  memberId: string,
): { roster: PartyRoster<T>; promoted: boolean } {
  const index = roster.active.findIndex((member) => member.id === memberId);
  if (index <= 0) {
    return { roster, promoted: false };
  }
  const active = [...roster.active];
  const [member] = active.splice(index, 1);
  if (!member) {
    return { roster, promoted: false };
  }
  active.unshift(member);
  return { roster: { active, reserve: [...roster.reserve] }, promoted: true };
}

export function removeFromParty<T extends { id: string }>(
  roster: PartyRoster<T>,
  memberId: string,
): { roster: PartyRoster<T>; removed: boolean } {
  const found = findPartyMember(roster, memberId);
  if (!found) {
    return { roster, removed: false };
  }
  if (found.location === 'active') {
    return {
      roster: {
        active: roster.active.filter((member) => member.id !== memberId),
        reserve: [...roster.reserve],
      },
      removed: true,
    };
  }
  return {
    roster: {
      active: [...roster.active],
      reserve: roster.reserve.filter((member) => member.id !== memberId),
    },
    removed: true,
  };
}
