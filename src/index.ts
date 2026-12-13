import { ActivityType, Client, Events, GatewayIntentBits, Partials } from "discord.js";

import { handleAskMessage } from "#/commands/general/ask.ts";
import { getBotConfig } from "#/config.ts";
import { AutomatedCatchUp } from "#/features/automated-catch-up/index.ts";
import { isJoinLeaveLogsConfigured } from "#/features/join-leave-logs/config.ts";
import { JoinLeaveLogs } from "#/features/join-leave-logs/index.ts";
import { handleReactionRoleChange } from "#/features/reaction-roles/index.ts";
import { VoicePresence } from "#/features/voice-presence/index.ts";
import { handleInteraction } from "#/handle-interaction.ts";
import { createCommandRegistry, loadCommands } from "#/lib/commands.ts";

const { token } = getBotConfig();
const commandRegistry = createCommandRegistry(await loadCommands());
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    // Login fails if the privileged members intent isn't enabled in the Developer Portal.
    ...(isJoinLeaveLogsConfigured()
      ? [GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildInvites]
      : []),
  ],
  partials: [
    Partials.User,
    Partials.Channel,
    Partials.GuildMember,
    Partials.Message,
    Partials.Reaction,
  ],
  presence: {
    activities: [
      { type: ActivityType.Custom, name: "Custom Status", state: "stop bullying me pls" },
    ],
  },
});
const automatedCatchUp = new AutomatedCatchUp(client);
const joinLeaveLogs = new JoinLeaveLogs(client);
const voicePresence = new VoicePresence(client);

client.once(Events.ClientReady, (readyClient) => {
  console.info(`Ready as ${readyClient.user.tag}.`);
  automatedCatchUp.start();
  voicePresence.start();
});

client.on(Events.InteractionCreate, (interaction) => {
  void handleInteraction(interaction, commandRegistry).catch((error: unknown) => {
    console.error("Failed to handle an interaction:", error);
  });
});

client.on(Events.MessageCreate, (message) => {
  automatedCatchUp.handleMessage(message);
  void handleAskMessage(message).catch((error: unknown) => {
    console.error("Failed to handle an ask message:", error);
  });
});

client.on(Events.MessageReactionAdd, (reaction, user) => {
  void handleReactionRoleChange(reaction, user, true).catch((error: unknown) => {
    console.error("Failed to add a reaction role:", error);
  });
});

client.on(Events.MessageReactionRemove, (reaction, user) => {
  void handleReactionRoleChange(reaction, user, false).catch((error: unknown) => {
    console.error("Failed to remove a reaction role:", error);
  });
});

client.on(Events.ShardReady, () => joinLeaveLogs.start());
client.on(Events.GuildMemberAdd, (member) => joinLeaveLogs.handleJoin(member));
client.on(Events.GuildMemberRemove, (member) => joinLeaveLogs.handleLeave(member));
client.on(Events.InviteCreate, (invite) => joinLeaveLogs.handleInviteCreate(invite));
client.on(Events.InviteDelete, (invite) => joinLeaveLogs.handleInviteDelete(invite));

async function shutDown(signal: NodeJS.Signals): Promise<void> {
  console.info(`Received ${signal}; disconnecting.`);
  voicePresence.stop();
  await Promise.all([automatedCatchUp.stop(), joinLeaveLogs.stop()]);
  await client.destroy();
}

function handleShutDownSignal(signal: NodeJS.Signals): void {
  void shutDown(signal).catch((error: unknown) => {
    console.error("Failed to disconnect cleanly:", error);
    process.exitCode = 1;
  });
}

process.once("SIGINT", () => handleShutDownSignal("SIGINT"));
process.once("SIGTERM", () => handleShutDownSignal("SIGTERM"));

await client.login(token);
