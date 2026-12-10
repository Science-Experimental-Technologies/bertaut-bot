import type { Client } from 'discord.js';

export interface SelfVoiceFlags {
  selfMute: boolean;
  selfDeaf: boolean;
}

/**
 * Bot kelihatan "hidup" (mic nyala, nggak deaf) selama lagu diputar.
 * Begitu idle, balik ke state default: mute + deaf biar natural.
 */
export function selfVoiceFlags(live: boolean): SelfVoiceFlags {
  return { selfMute: !live, selfDeaf: !live };
}

export function applySelfVoiceState(client: Client, guildId: string, live: boolean): void {
  const guild = client.guilds.cache.get(guildId);
  const channelId = guild?.members.me?.voice.channelId;

  if (!guild || !channelId) {
    return;
  }

  const flags = selfVoiceFlags(live);

  client.ws.shards.get(guild.shardId)?.send({
    op: 4,
    d: {
      guild_id: guildId,
      channel_id: channelId,
      self_mute: flags.selfMute,
      self_deaf: flags.selfDeaf,
    },
  });
}
