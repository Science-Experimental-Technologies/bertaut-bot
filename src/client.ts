import {
  ApplicationCommandRegistries,
  container,
  SapphireClient,
  SapphireClientOptions,
} from '@sapphire/framework';
import { ActivityType, Client, ClientOptions, GatewayIntentBits } from 'discord.js';
import { BotConfig } from './config/BotConfig';
import { createServices, Services } from './core/services';
import { resolveLogLevel } from './shared/logger';

export type BertautClientOptions = ClientOptions & SapphireClientOptions;

export function defaultGuildIds(config: BotConfig): string[] {
  return [config.guildId];
}

export function buildClientOptions(config: BotConfig): BertautClientOptions {
  return {
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildVoiceStates,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
    logger: { level: resolveLogLevel(config.logLevel) },
    presence: {
      status: 'dnd',
      activities: [{ name: 'BERTAUT', type: ActivityType.Watching }],
    },
    baseUserDirectory: __dirname,
  };
}

export class BertautClient extends SapphireClient {
  readonly config: BotConfig;
  readonly services: Services;

  constructor(config: BotConfig) {
    super(buildClientOptions(config));
    ApplicationCommandRegistries.setDefaultGuildIds(defaultGuildIds(config));
    this.config = config;
    this.services = createServices(config, this);
  }
}

/**
 * Sapphire mengetik `container.client` sebagai `SapphireClient`, bukan subclass kita.
 * Helper ini satu-satunya tempat cast tersebut, supaya tipe BertautClient tetap dipakai
 * di seluruh piece (command, listener, precondition).
 */
export function currentClient(): BertautClient {
  return container.client as unknown as BertautClient;
}

export type { Client };
