import {
  joinVoiceChannel,
  type VoiceConnection,
  type VoiceConnectionState,
} from '@discordjs/voice';
import type { Client } from 'discord.js';
import sodium from 'libsodium-wrappers';
import type { StayVcConnection, StayVcConnector } from './stay-vc.types';

class DiscordVoiceConnection implements StayVcConnection {
  constructor(private readonly connection: VoiceConnection) {}

  get status(): string {
    return this.connection.state.status;
  }

  destroy(): void {
    // @discordjs/voice throws on a second destroy; the adapter can destroy
    // the connection on its own when the socket dies, so treat it as a no-op.
    if (this.connection.state.status === 'destroyed') {
      return;
    }

    this.connection.destroy();
  }

  onStateChange(listener: (status: string) => void): () => void {
    const handler = (_oldState: VoiceConnectionState, newState: VoiceConnectionState): void => {
      listener(newState.status);
    };

    this.connection.on('stateChange', handler);

    return () => {
      this.connection.off('stateChange', handler);
    };
  }
}

export class DiscordVoiceConnector implements StayVcConnector {
  constructor(private readonly client: Client) {}

  async connect(guildId: string, channelId: string): Promise<StayVcConnection> {
    await sodium.ready;
    const guild = await this.client.guilds.fetch(guildId);
    const connection = joinVoiceChannel({
      guildId,
      channelId,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: true,
      selfMute: true,
    });

    return new DiscordVoiceConnection(connection);
  }
}
