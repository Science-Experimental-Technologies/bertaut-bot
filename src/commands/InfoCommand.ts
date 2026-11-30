import { ChatInputCommandInteraction, SlashCommandBuilder } from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { PokowiChatService } from '../chat/PokowiChatService';
import {
  buildInfoEmbed,
  collectHostSnapshot,
  collectKeepaliveState,
  fetchWatchdogSnapshot,
} from '../system/SystemStatus';
import { BotCommand } from './BotCommand';
import { staffOnly } from './CommandAccess';

const WATCHDOG_REPO = 'Science-Experimental-Technologies/bertaut-bot';
const WATCHDOG_WORKFLOW = 'instabox-watchdog.yml';

export class InfoCommand implements BotCommand {
  readonly data = staffOnly(
    new SlashCommandBuilder()
      .setName('info')
      .setDescription('Info lengkap bot, host VPS, keepalive, dan watchdog'),
  );

  constructor(
    private readonly config: BotConfig,
    private readonly chat: PokowiChatService,
  ) {}

  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply();

    const client = interaction.client;
    const guild = client.guilds.cache.get(this.config.guildId);

    const [host, keepalive, watchdog] = await Promise.all([
      collectHostSnapshot().catch(() => null),
      collectKeepaliveState(this.config.keepaliveUnit),
      fetchWatchdogSnapshot(WATCHDOG_REPO, WATCHDOG_WORKFLOW),
    ]);

    const embed = buildInfoEmbed({
      config: this.config,
      bot: {
        uptimeMs: client.uptime ?? process.uptime() * 1000,
        memoryMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        pingMs: Math.round(client.ws.ping),
        guilds: client.guilds.cache.size,
        commands: client.application?.commands.cache.size ?? 0,
      },
      host,
      keepalive,
      watchdog,
      discord: guild
        ? {
            members: guild.memberCount,
            channels: guild.channels.cache.size,
            roles: guild.roles.cache.size,
            boosts: guild.premiumSubscriptionCount ?? 0,
          }
        : null,
      chat: this.chat.getStatus(),
    });

    await interaction.editReply({ embeds: [embed] });
  }
}
