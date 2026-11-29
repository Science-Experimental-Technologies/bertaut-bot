import { ChatInputCommandInteraction, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { BotCommand } from './BotCommand';
import { staffOnly } from './CommandAccess';

export class PingCommand implements BotCommand {
  readonly data = staffOnly(
    new SlashCommandBuilder()
      .setName('ping')
      .setDescription('Check bot latency'),
  );

  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    const before = Date.now();
    await interaction.reply({ content: '🏓 Pinging...' });
    const latency = Date.now() - before;

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle('🏓 Pong!')
      .addFields(
        { name: 'Round-trip', value: `\`${latency}ms\``, inline: true },
        { name: 'WebSocket', value: `\`${interaction.client.ws.ping}ms\``, inline: true },
      )
      .setTimestamp();

    await interaction.editReply({ content: '', embeds: [embed] });
  }
}
