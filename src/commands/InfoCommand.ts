import { ChatInputCommandInteraction, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { BotCommand } from './BotCommand';
import { staffOnly } from './CommandAccess';

export class InfoCommand implements BotCommand {
  readonly data = staffOnly(
    new SlashCommandBuilder()
      .setName('info')
      .setDescription('Show bot information'),
  );

  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const uptime = process.uptime();
    const hours = Math.floor(uptime / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);
    const seconds = Math.floor(uptime % 60);
    const memory = Math.round(process.memoryUsage().heapUsed / 1024 / 1024);

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🤖 BERTAUT Bot')
      .addFields(
        { name: 'Uptime', value: `${hours}h ${minutes}m ${seconds}s`, inline: true },
        { name: 'Memory', value: `${memory} MB`, inline: true },
        { name: 'Node.js', value: process.version, inline: true },
        { name: 'discord.js', value: '14.x', inline: true },
        { name: 'Guilds', value: `${interaction.client.guilds.cache.size}`, inline: true },
      )
      .setTimestamp();

    await interaction.reply({ embeds: [embed] });
  }
}
