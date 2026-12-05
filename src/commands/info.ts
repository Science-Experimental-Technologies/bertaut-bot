import { Command } from '@sapphire/framework';
import { ChatInputCommandInteraction } from 'discord.js';
import { currentClient } from '../client';
import {
  buildInfoEmbed,
  collectHostSnapshot,
  fetchKeepaliveStatus,
} from '../features/system/info.embed';

export class InfoCommand extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'info', preconditions: ['StaffOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('info')
        .setDescription('Info bot, host VPS, keepalive Cloudflare, dan chat')
        .setDefaultMemberPermissions(8),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const client = currentClient();
    const config = client.config;

    await interaction.deferReply();

    const guild = interaction.client.guilds.cache.get(config.guildId);

    const [host, keepalive] = await Promise.all([
      collectHostSnapshot().catch(() => null),
      fetchKeepaliveStatus(config.keepaliveStatusUrl, config.keepaliveStatusToken),
    ]);

    const embed = buildInfoEmbed({
      config,
      bot: {
        uptimeMs: interaction.client.uptime ?? process.uptime() * 1000,
        memoryMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        pingMs: Math.round(interaction.client.ws.ping),
        guilds: interaction.client.guilds.cache.size,
        commands: interaction.client.application?.commands.cache.size ?? 0,
      },
      host,
      keepalive,
      discord: guild
        ? {
            members: guild.memberCount,
            channels: guild.channels.cache.size,
            roles: guild.roles.cache.size,
            boosts: guild.premiumSubscriptionCount ?? 0,
          }
        : null,
      chat: client.services.bertaut.getStatus(),
    });

    await interaction.editReply({ embeds: [embed] });
  }
}
