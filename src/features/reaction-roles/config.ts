import { getEnv } from "#/config.ts";

export interface ReactionRoleOption {
  readonly description?: string;
  readonly emoji: string;
  readonly label: string;
  readonly roleId: string;
}

export interface ReactionRolePanel {
  readonly color: number;
  readonly description: string;
  readonly enabled: boolean;
  readonly key: string;
  readonly options: readonly ReactionRoleOption[];
  readonly title: string;
}

export const reactionRolesChannelId = getEnv("DISCORD_REACTION_ROLES_CHANNEL_ID");

/** Replace every option's role ID with the corresponding Discord role ID. */
export const reactionRolePanels = [
  {
    key: "activities",
    title: "Activities",
    description: "Get pinged for invites for games or other activities.",
    color: 0x5865f2,
    enabled: true,
    options: [
      {
        emoji: "🧱",
        label: "Roblox Party Games",
        description: "adventure, horror, etc.",
        roleId: "1553062033694662656",
      },
      {
        emoji: "🎭",
        label: "Roblox Larp",
        description: "Gakuran, Ishin, Kizuna, etc.",
        roleId: "1577457267668815912",
      },
      {
        emoji: "🔫",
        label: "Valorant/CS2",
        description: "or any other FPS games",
        roleId: "1577457678114885864",
      },
      {
        emoji: "🎮",
        label: "Random Steam/PC games",
        description: "any PC games you want to party up for",
        roleId: "1577457710637649970",
      },
      { emoji: "⛏️", label: "Minecraft", roleId: "1553062082918883499" },
      { emoji: "🎬", label: "Movie Nights", roleId: "1553062127504330793" },
    ],
  },
] as const satisfies readonly ReactionRolePanel[];

const snowflakePattern = /^\d{17,20}$/;

export function getEnabledReactionRolePanels(): readonly ReactionRolePanel[] {
  return reactionRolePanels.filter((panel) => panel.enabled);
}

export function getReactionRoleConfigurationProblems(): readonly string[] {
  const problems: string[] = [];

  if (!snowflakePattern.test(reactionRolesChannelId)) {
    problems.push("the reaction-role channel ID");
  }

  for (const panel of getEnabledReactionRolePanels()) {
    for (const option of panel.options) {
      if (!snowflakePattern.test(option.roleId)) {
        problems.push(`the ${option.label} role ID`);
      }
    }
  }

  return problems;
}

export function isConfiguredRoleId(roleId: string): boolean {
  return snowflakePattern.test(roleId);
}
