import { entersState, joinVoiceChannel, VoiceConnectionStatus } from "@discordjs/voice";
import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from "discord.js";

import { defineCommand } from "#/lib/commands.ts";

const successColor = 0x57f287;
const errorColor = 0xed4245;

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName("join")
    .setDescription("Have the bot join your current voice channel."),

  async execute(interaction) {
    const channel = interaction.inCachedGuild() ? interaction.member.voice.channel : null;

    if (!channel?.joinable) {
      const embed = new EmbedBuilder()
        .setColor(errorColor)
        .setDescription(
          channel
            ? `I don't have permission to join ${channel.toString()}, or it's full.`
            : "Join a voice channel first.",
        );

      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
      return;
    }

    await interaction.deferReply();

    const connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: channel.guild.id,
      adapterCreator: channel.guild.voiceAdapterCreator,
    });

    // An unhandled "error" event would crash the process.
    if (connection.listenerCount("error") === 0) {
      connection.on("error", (error) => console.error("Voice connection error:", error));
    }

    const embed = new EmbedBuilder();

    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
      embed.setColor(successColor).setDescription(`Joined ${channel.toString()}.`);
    } catch (error) {
      console.error("Failed to join a voice channel:", error);
      if (connection.state.status !== VoiceConnectionStatus.Destroyed) {
        connection.destroy();
      }
      embed.setColor(errorColor).setDescription(`I couldn't connect to ${channel.toString()}.`);
    }

    await interaction.editReply({ embeds: [embed] });
  },
});
