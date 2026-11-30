import type { ILogger } from '@sapphire/framework';
import { type APIEmbedField, type Client, EmbedBuilder } from 'discord.js';

export class StaffLogger {
  constructor(
    private readonly client: Client,
    private readonly channelId: string,
    private readonly logger: Pick<ILogger, 'error'>,
  ) {}

  async log(title: string, description: string, fields: APIEmbedField[] = []): Promise<void> {
    try {
      const channel = await this.client.channels.fetch(this.channelId).catch(() => null);

      if (!channel?.isTextBased() || !('send' in channel)) {
        return;
      }

      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(title)
        .setDescription(description)
        .setTimestamp();

      if (fields.length > 0) {
        embed.addFields(fields);
      }

      await channel.send({ embeds: [embed] });
    } catch (error) {
      this.logger.error('Failed to write staff log', error);
    }
  }
}
