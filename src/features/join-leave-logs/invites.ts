import type { Guild, Invite } from "discord.js";

const deletedInviteGraceMs = 10_000;

export interface TrackedInvite {
  readonly channelId: string | null;
  readonly code: string;
  readonly expiresTimestamp: number | null;
  readonly inviterId: string | null;
  readonly inviterName: string | null;
  readonly maxUses: number;
  readonly uses: number;
}

export interface InviteMatch {
  /** False when the invite counts don't unambiguously explain the joins. */
  readonly certain: boolean;
  readonly candidates: readonly TrackedInvite[];
}

// Copy values because discord.js updates its cached invites in place.
function toTrackedInvite(invite: Invite): TrackedInvite {
  return {
    channelId: invite.channelId,
    code: invite.code,
    expiresTimestamp: invite.expiresTimestamp,
    inviterId: invite.inviterId,
    inviterName: invite.inviter?.username ?? null,
    maxUses: invite.maxUses ?? 0,
    uses: invite.uses ?? 0,
  };
}

/** Discord doesn't report which invite a member used, so compare use counts around each join. */
export class InviteTracker {
  private known: Map<string, TrackedInvite> | undefined;

  async refresh(guild: Guild): Promise<void> {
    this.known = await this.fetchInvites(guild);
  }

  handleCreate(invite: Invite): void {
    this.known?.set(invite.code, toTrackedInvite(invite));
  }

  handleDelete(invite: Invite): void {
    // A last use deletes the invite, possibly before its join is processed.
    setTimeout(() => this.known?.delete(invite.code), deletedInviteGraceMs).unref();
  }

  /** Returns undefined when there is no earlier snapshot to compare against. */
  async match(guild: Guild, joinCount: number): Promise<InviteMatch | undefined> {
    const previous = this.known;
    // If fetching fails, the old snapshot would blame later joins on invites used in between.
    this.known = undefined;
    const current = await this.fetchInvites(guild);
    this.known = current;

    if (!previous) {
      return undefined;
    }

    const candidates: TrackedInvite[] = [];
    let newUses = 0;

    for (const invite of current.values()) {
      const added = invite.uses - (previous.get(invite.code)?.uses ?? 0);
      if (added > 0) {
        candidates.push(invite);
        newUses += added;
      }
    }

    const usedUp = [...previous.values()].filter(
      (invite) =>
        !current.has(invite.code) &&
        invite.maxUses > 0 &&
        invite.uses + joinCount >= invite.maxUses &&
        (invite.expiresTimestamp === null || invite.expiresTimestamp > Date.now()),
    );

    return {
      // A missing invite may also have been deleted manually, so it's never a certain match.
      certain: candidates.length === 1 && usedUp.length === 0 && newUses === joinCount,
      candidates: [...candidates, ...usedUp],
    };
  }

  private async fetchInvites(guild: Guild): Promise<Map<string, TrackedInvite>> {
    const invites = await guild.invites.fetch();
    return new Map(invites.map((invite) => [invite.code, toTrackedInvite(invite)]));
  }
}
