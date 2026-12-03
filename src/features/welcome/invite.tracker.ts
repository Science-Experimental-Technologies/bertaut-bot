export interface InviteState {
  code: string;
  uses: number;
  inviterId: string | null;
}

export interface InviteLike {
  code: string;
  uses: number | null;
  inviterId: string | null;
}

export interface InviteGuild {
  invites: {
    fetch(): Promise<Map<string, InviteLike>>;
  };
}

export function toInviteState(invite: InviteLike): InviteState {
  return {
    code: invite.code,
    uses: invite.uses ?? 0,
    inviterId: invite.inviterId ?? null,
  };
}

export function snapshotInvites(invites: Iterable<InviteLike>): Map<string, InviteState> {
  const snapshot = new Map<string, InviteState>();

  for (const invite of invites) {
    snapshot.set(invite.code, toInviteState(invite));
  }

  return snapshot;
}

/**
 * Discord tidak memberi tahu invite mana yang dipakai saat member join.
 * Kita bandingkan `uses` sebelum dan sesudah join, lalu ambil kenaikan terbesar.
 */
export function resolveUsedInvite(
  previous: ReadonlyMap<string, InviteState>,
  current: Iterable<InviteLike>,
): { used: InviteState | null; next: Map<string, InviteState> } {
  const next = snapshotInvites(current);
  let used: InviteState | null = null;
  let bestDelta = 0;

  for (const invite of next.values()) {
    const before = previous.get(invite.code)?.uses ?? 0;
    const delta = invite.uses - before;

    if (delta > bestDelta) {
      bestDelta = delta;
      used = invite;
    }
  }

  return { used, next };
}

export class InviteTracker {
  private state = new Map<string, InviteState>();

  async seed(guild: InviteGuild): Promise<void> {
    const invites = await guild.invites.fetch();
    this.state = snapshotInvites(invites.values());
  }

  handleCreate(invite: InviteLike): void {
    this.state.set(invite.code, toInviteState(invite));
  }

  handleDelete(invite: { code: string }): void {
    this.state.delete(invite.code);
  }

  async resolve(guild: InviteGuild): Promise<InviteState | null> {
    const current = await guild.invites.fetch();
    const { used, next } = resolveUsedInvite(this.state, current.values());
    this.state = next;
    return used;
  }
}
