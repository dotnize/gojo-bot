import { getEnv } from "#/config.ts";

export const serverInfoChannelId = getEnv("DISCORD_SERVER_INFO_CHANNEL_ID");

/** Edit this markdown, then run `/server-info` to publish the changes. */
export const serverInfoMarkdown = `
## Yunnity

### :video_game: We usually play
Roblox • Minecraft • Steam games • whatever looks fun

### :pushpin: Rules
- Don't take everything too seriously, banter and dark jokes are part of the fun
- But don't be an asshole either. If something feels like too much, call it out or reach out to the mods/admins
- Any language welcome, but be considerate and speak English when needed
- Don't be a stranger, join VC sometimes
`.trim();

export const gojoGuideMarkdown = `
## using @Gojo

most members here are Asian and sometimes chat in their own languages, but this is still a global group of friends so we want everyone to feel included. Gojo helps with that

### can't follow the chat?
- **Translate a message:** right-click a message (or hold on mobile) → Apps → Gojo → Translate to English
- \`/catch-up\` command: translates + summarizes recent messages, defaults to the last 50 (up to 100)

these are private by default, so don't be shy. Nobody will know you used them, unless you click the Share button after :)

### talk to Gojo
- \`/ask\`, mention @Gojo, or reply to one of Gojo's messages to ask anything
- \`/help\` lists everything else Gojo can do
`.trim();

const snowflakePattern = /^\d{17,20}$/;

export function isServerInfoConfigured(): boolean {
  return snowflakePattern.test(serverInfoChannelId);
}
