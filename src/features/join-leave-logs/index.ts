import { setTimeout as delay } from "node:timers/promises";

import {
  AuditLogEvent,
  EmbedBuilder,
  GuildMemberFlags,
  PermissionFlagsBits,
  TimestampStyles,
  time,
  type Client,
  type Guild,
  type GuildAuditLogsEntry,
  type GuildMember,
  type GuildTextBasedChannel,
  type Invite,
  type PartialGuildMember,
  type PartialUser,
  type User,
} from "discord.js";

import {
  isJoinLeaveLogsConfigured,
  joinLeaveLogsChannelId,
} from "#/features/join-leave-logs/config.ts";
import { InviteTracker, type InviteMatch } from "#/features/join-leave-logs/invites.ts";

const colors = { joined: 0x57f287, left: 0x99aab5, kicked: 0xfee75c, banned: 0xed4245 } as const;

// Lets invite counts settle and groups simultaneous joins into one comparison.
const joinDelayMs = 1500;
// Audit log entries can arrive after the removal itself.
const auditLogDelaysMs = [1500, 3500] as const;
const recentEntryMs = 60_000;
const newAccountMs = 7 * 24 * 60 * 60_000;
const fieldValueLimit = 1024;

type Removal =
  | { readonly kind: "banned" | "kicked" | "pruned"; readonly entry: GuildAuditLogsEntry }
  | { readonly kind: "left" }
  | { readonly kind: "unknown" };

function formatUser(id: string, username: string | null | undefined): string {
  return username ? `<@${id}> (\`${username}\`)` : `<@${id}>`;
}

function formatExecutor(entry: GuildAuditLogsEntry): string {
  return entry.executorId ? formatUser(entry.executorId, entry.executor?.username) : "Unknown";
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return `${time(date, TimestampStyles.LongDateShortTime)}\n${time(date, TimestampStyles.RelativeTime)}`;
}

function truncate(value: string): string {
  return value.length <= fieldValueLimit ? value : `${value.slice(0, fieldValueLimit - 1)}…`;
}

function formatInviteMatch(match: InviteMatch | undefined): string {
  if (!match) {
    return "Unknown (couldn't compare invite uses)";
  }
  if (match.candidates.length === 0) {
    return "Unknown (no tracked invite was used)";
  }

  const lines = match.candidates.map((invite) => {
    const inviter = invite.inviterId
      ? formatUser(invite.inviterId, invite.inviterName)
      : "Unknown inviter";
    const channel = invite.channelId ? ` in <#${invite.channelId}>` : "";
    return `${inviter}\nInvite \`${invite.code}\`${channel}`;
  });

  return truncate(
    match.certain ? lines.join("\n") : `**Possible match, not certain:**\n${lines.join("\n")}`,
  );
}

function formatRoles(member: GuildMember | PartialGuildMember): string {
  const roles = member.roles.cache
    .filter((role) => role.id !== member.guild.id)
    .sort((left, right) => right.comparePositionTo(left));
  const shown = roles.first(30).map((role) => `<@&${role.id}>`);
  const hidden = roles.size - shown.length;

  return [...shown, ...(hidden > 0 ? [`+${hidden} more`] : [])].join(" ") || "None";
}

function buildMemberEmbed(user: User | PartialUser, guild: Guild): EmbedBuilder {
  return new EmbedBuilder()
    .setAuthor({ name: user.tag ?? user.id, iconURL: user.displayAvatarURL() })
    .setThumbnail(user.displayAvatarURL())
    .setDescription(formatUser(user.id, user.username))
    .setFooter({ text: `User ID: ${user.id} • ${guild.memberCount} members` })
    .setTimestamp();
}

function buildJoinEmbed(member: GuildMember, invitedBy: string): EmbedBuilder {
  const embed = buildMemberEmbed(member.user, member.guild)
    .setColor(colors.joined)
    .setTitle(member.user.bot ? "Bot added" : "Member joined")
    .addFields(
      { name: member.user.bot ? "Added by" : "Invited by", value: invitedBy },
      {
        name: "Account created",
        value: formatTimestamp(member.user.createdTimestamp),
        inline: true,
      },
    );

  const notes = [
    ...(Date.now() - member.user.createdTimestamp < newAccountMs ? ["⚠️ New account"] : []),
    ...(member.flags.has(GuildMemberFlags.DidRejoin) ? ["Has been in this server before"] : []),
  ];
  if (notes.length > 0) {
    embed.addFields({ name: "Notes", value: notes.join("\n"), inline: true });
  }

  return embed;
}

function buildLeaveEmbed(
  member: GuildMember | PartialGuildMember,
  roles: string,
  removal: Removal,
): EmbedBuilder {
  const embed = buildMemberEmbed(member.user, member.guild);

  switch (removal.kind) {
    case "banned":
      embed.setColor(colors.banned).setTitle("Member banned");
      break;
    case "kicked":
      embed.setColor(colors.kicked).setTitle("Member kicked");
      break;
    case "pruned":
      embed.setColor(colors.kicked).setTitle("Member likely pruned");
      break;
    case "left":
      embed
        .setColor(colors.left)
        .setTitle("Member left")
        .addFields({ name: "How", value: "Left on their own (no kick or ban in the audit log)" });
      break;
    case "unknown":
      embed
        .setColor(colors.left)
        .setTitle("Member left or was removed")
        .addFields({ name: "How", value: "Unknown (couldn't read the audit log)" });
      break;
  }

  if ("entry" in removal) {
    embed.addFields(
      { name: "By", value: formatExecutor(removal.entry), inline: true },
      { name: "Reason", value: truncate(removal.entry.reason || "None given"), inline: true },
    );
  }

  return embed.addFields(
    {
      name: "Joined",
      value: member.joinedTimestamp ? formatTimestamp(member.joinedTimestamp) : "Unknown",
      inline: true,
    },
    {
      name: "Account created",
      value: formatTimestamp(member.user.createdTimestamp),
      inline: true,
    },
    { name: "Roles", value: roles },
  );
}

async function findRemoval(
  member: GuildMember | PartialGuildMember,
  removedAt: number,
): Promise<Removal> {
  const { entries } = await member.guild.fetchAuditLogs({ limit: 100 });
  // A kick or ban since the member's latest join must be what removed them.
  const since = member.joinedTimestamp ?? removedAt - recentEntryMs;

  for (const entry of entries.values()) {
    if (entry.targetId !== member.id || entry.createdTimestamp < since) {
      continue;
    }
    if (entry.action === AuditLogEvent.MemberBanAdd) {
      return { kind: "banned", entry };
    }
    if (entry.action === AuditLogEvent.MemberKick) {
      return { kind: "kicked", entry };
    }
  }

  // Prune entries don't say who was removed.
  const prune = entries.find(
    (entry) =>
      entry.action === AuditLogEvent.MemberPrune &&
      Math.abs(entry.createdTimestamp - removedAt) < recentEntryMs,
  );
  return prune ? { kind: "pruned", entry: prune } : { kind: "left" };
}

async function resolveRemoval(member: GuildMember | PartialGuildMember): Promise<Removal> {
  const removedAt = Date.now();
  let removal: Removal = { kind: "unknown" };

  for (const delayMs of auditLogDelaysMs) {
    await delay(delayMs);
    try {
      removal = await findRemoval(member, removedAt);
    } catch (error) {
      console.error("Failed to read the audit log for a departed member:", error);
      removal = { kind: "unknown" };
    }
    if (removal.kind === "banned" || removal.kind === "kicked") {
      break;
    }
  }

  return removal;
}

async function findBotAdder(member: GuildMember): Promise<string> {
  try {
    const { entries } = await member.guild.fetchAuditLogs({ type: AuditLogEvent.BotAdd });
    const entry = entries.find(
      (candidate) =>
        candidate.targetId === member.id &&
        Math.abs(candidate.createdTimestamp - (member.joinedTimestamp ?? Date.now())) <
          recentEntryMs,
    );
    return entry ? formatExecutor(entry) : "Unknown (not in the audit log)";
  } catch (error) {
    console.error("Failed to read the audit log for an added bot:", error);
    return "Unknown (couldn't read the audit log)";
  }
}

async function fetchLogChannel(client: Client): Promise<GuildTextBasedChannel> {
  const channel = await client.channels.fetch(joinLeaveLogsChannelId);

  if (!channel?.isTextBased() || channel.isDMBased() || !channel.isSendable()) {
    throw new Error("The configured join-leave-logs channel is not a sendable guild channel.");
  }

  return channel;
}

export class JoinLeaveLogs {
  private readonly client: Client;
  private readonly enabled = isJoinLeaveLogsConfigured();
  private readonly invites = new InviteTracker();
  private readonly pending = new Set<Promise<void>>();
  private joinBatch: GuildMember[] = [];
  private joinQueue: Promise<void> = Promise.resolve();

  constructor(client: Client) {
    this.client = client;
  }

  /** Run for every new gateway session, since events may have been missed before it. */
  start(): void {
    if (!this.enabled) {
      return;
    }
    this.track(this.initialize(), "Failed to initialize join/leave logs:");
  }

  handleInviteCreate(invite: Invite): void {
    if (this.enabled) {
      this.invites.handleCreate(invite);
    }
  }

  handleInviteDelete(invite: Invite): void {
    if (this.enabled) {
      this.invites.handleDelete(invite);
    }
  }

  handleJoin(member: GuildMember): void {
    if (!this.enabled) {
      return;
    }
    if (member.user.bot) {
      this.track(this.logBotJoin(member), "Failed to log an added bot:");
      return;
    }

    this.joinBatch.push(member);
    if (this.joinBatch.length === 1) {
      this.track(this.processJoinBatch(), "Failed to log member joins:");
    }
  }

  handleLeave(member: GuildMember | PartialGuildMember): void {
    if (this.enabled) {
      this.track(this.logLeave(member), "Failed to log a member leaving:");
    }
  }

  /** Finish logging events already received. */
  async stop(): Promise<void> {
    await Promise.all(this.pending);
  }

  private track(work: Promise<void>, errorMessage: string): void {
    const tracked = work
      .catch((error: unknown) => console.error(errorMessage, error))
      .finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
  }

  private async initialize(): Promise<void> {
    const channel = await fetchLogChannel(this.client);
    const { guild } = channel;
    const me = await guild.members.fetchMe();

    const missing = [
      ...channel
        .permissionsFor(me)
        .missing([
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
        ]),
      ...me.permissions.missing([
        PermissionFlagsBits.ManageChannels,
        PermissionFlagsBits.ManageGuild,
        PermissionFlagsBits.ViewAuditLog,
      ]),
    ];
    if (missing.length > 0) {
      console.warn(`Join/leave logs are missing permissions: ${missing.join(", ")}.`);
    }

    // Cached members keep their roles and join date available after they leave.
    const results = await Promise.allSettled([this.invites.refresh(guild), guild.members.fetch()]);
    for (const result of results) {
      if (result.status === "rejected") {
        console.error("Failed to load join/leave log data:", result.reason);
      }
    }
  }

  private async processJoinBatch(): Promise<void> {
    await delay(joinDelayMs);
    const members = this.joinBatch;
    this.joinBatch = [];

    // Batches must compare against the snapshot left by the one before.
    const matching = this.joinQueue.then(() => this.matchInvites(members));
    this.joinQueue = matching.then(() => {});
    const match = await matching;

    for (const member of members) {
      try {
        await this.send(member.guild, buildJoinEmbed(member, formatInviteMatch(match)));
      } catch (error) {
        console.error(`Failed to log ${member.id} joining:`, error);
      }
    }
  }

  private async matchInvites(members: readonly GuildMember[]): Promise<InviteMatch | undefined> {
    const guild = members[0]?.guild;
    if (!guild) {
      return undefined;
    }
    try {
      return await this.invites.match(guild, members.length);
    } catch (error) {
      console.error("Failed to compare invite uses:", error);
      return undefined;
    }
  }

  private async logBotJoin(member: GuildMember): Promise<void> {
    await delay(joinDelayMs);
    const addedBy = await findBotAdder(member);
    await this.send(member.guild, buildJoinEmbed(member, addedBy));
  }

  private async logLeave(member: GuildMember | PartialGuildMember): Promise<void> {
    // Uncached members arrive without role data.
    const roles = member.partial ? "Unknown" : formatRoles(member);
    const removal = await resolveRemoval(member);
    await this.send(member.guild, buildLeaveEmbed(member, roles, removal));
  }

  private async send(guild: Guild, embed: EmbedBuilder): Promise<void> {
    const channel = await fetchLogChannel(this.client);
    if (channel.guildId === guild.id) {
      await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
    }
  }
}
