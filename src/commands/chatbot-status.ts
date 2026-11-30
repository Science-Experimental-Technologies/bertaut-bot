import { Command } from '@sapphire/framework';
import { ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { currentClient } from '../client';
import { buildChatbotStatusEmbed, ChatbotStatusRuntime } from '../features/chat/status.embed';

export class ChatbotStatusCommand extends Command {
  public constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'chatbot-status', preconditions: ['StaffOnly'] });
  }

  public override registerApplicationCommands(registry: Command.Registry): void {
    registry.registerChatInputCommand((builder) =>
      builder
        .setName('chatbot-status')
        .setDescription('Status chatbot Pokowi: provider, rantai model, dan aktivitas')
        .setDefaultMemberPermissions(8),
    );
  }

  public override async chatInputRun(interaction: ChatInputCommandInteraction): Promise<void> {
    const client = currentClient();
    const runtime: ChatbotStatusRuntime = {
      ...client.services.pokowi.getStatus(),
      uptimeMs: Math.round(process.uptime() * 1000),
      memoryMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      pingMs: Math.round(interaction.client.ws.ping),
    };

    await interaction.reply({
      embeds: [buildChatbotStatusEmbed(client.config, runtime)],
      flags: MessageFlags.Ephemeral,
    });
  }
}
