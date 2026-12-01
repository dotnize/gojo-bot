import { getEnv } from "#/config.ts";

export const joinLeaveLogsChannelId = getEnv("DISCORD_JOIN_LEAVE_LOGS_CHANNEL_ID");

const snowflakePattern = /^\d{17,20}$/;

/** The feature, including its privileged intent, stays off until a channel ID is set. */
export function isJoinLeaveLogsConfigured(): boolean {
  return snowflakePattern.test(joinLeaveLogsChannelId);
}
