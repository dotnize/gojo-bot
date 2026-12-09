import {
  entersState,
  getVoiceConnection,
  joinVoiceChannel,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import type { Client, VoiceBasedChannel } from "discord.js";

import { voiceChannelId } from "#/features/voice-presence/config.ts";

const checkIntervalMs = 30_000;

/** Joins a voice channel and waits for the connection to become ready. */
async function connectToVoiceChannel(channel: VoiceBasedChannel): Promise<void> {
  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: channel.guild.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
  });

  // An unhandled "error" event would crash the process.
  if (connection.listenerCount("error") === 0) {
    connection.on("error", (error) => console.error("Voice connection error:", error));
  }

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  } catch (error) {
    console.error("Failed to join a voice channel:", error);
    if (connection.state.status !== VoiceConnectionStatus.Destroyed) {
      connection.destroy();
    }
  }
}

/** Keeps the bot in the configured voice channel. */
export class VoicePresence {
  readonly #client: Client;
  #timer: NodeJS.Timeout | undefined;
  #isChecking = false;

  constructor(client: Client) {
    this.#client = client;
  }

  start(): void {
    if (this.#timer) {
      return;
    }

    this.#timer = setInterval(() => this.#check(), checkIntervalMs);
    this.#check();
  }

  stop(): void {
    clearInterval(this.#timer);
  }

  #check(): void {
    if (this.#isChecking) {
      return;
    }

    this.#isChecking = true;
    void this.#ensureConnected()
      .catch((error: unknown) => {
        console.error("Failed to keep the voice connection:", error);
      })
      .finally(() => {
        this.#isChecking = false;
      });
  }

  async #ensureConnected(): Promise<void> {
    const channel = await this.#client.channels.fetch(voiceChannelId);

    if (!channel?.isVoiceBased() || channel.isDMBased()) {
      throw new Error("The configured channel is not a server voice channel.");
    }

    // Any live connection is left alone, including one that was moved to another channel.
    const connection = getVoiceConnection(channel.guild.id);

    if (connection && connection.state.status !== VoiceConnectionStatus.Disconnected) {
      return;
    }

    connection?.destroy();

    if (!channel.joinable) {
      throw new Error("Missing permission to join the configured voice channel, or it's full.");
    }

    await connectToVoiceChannel(channel);
  }
}
