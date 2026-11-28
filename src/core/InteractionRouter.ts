import { Interaction, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { BotCommand } from '../commands/BotCommand';
import { TicketService } from '../services/TicketService';
import { VerificationService } from '../services/VerificationService';

export class InteractionRouter {
  private readonly commands = new Map<string, BotCommand>();

  constructor(
    private readonly ticketService: TicketService,
    private readonly verificationService: VerificationService,
  ) {}

  register(...commands: BotCommand[]): void {
    for (const command of commands) {
      this.commands.set(command.data.name, command);
    }
  }

  get commandData(): SlashCommandBuilder[] {
    return [...this.commands.values()].map((command) => command.data);
  }

  get commandCount(): number {
    return this.commands.size;
  }

  async handle(interaction: Interaction): Promise<void> {
    try {
      if (interaction.isChatInputCommand()) {
        const command = this.commands.get(interaction.commandName);

        if (!command) {
          return;
        }

        await command.execute(interaction);
        return;
      }

      if (interaction.isButton()) {
        switch (interaction.customId) {
          case 'ticket_open':
            await this.ticketService.open(interaction);
            break;
          case 'verify_start':
            await this.verificationService.handle(interaction);
            break;
          case 'ticket_close':
            await this.ticketService.askClose(interaction);
            break;
          case 'ticket_close_confirm':
            await this.ticketService.confirmClose(interaction);
            break;
          case 'ticket_close_cancel':
            await interaction.update({
              content: 'Dibatalkan.',
              embeds: [],
              components: [],
            });
            break;
          default:
            break;
        }
      }
    } catch (error) {
      console.error('Interaction failed:', error);

      if (!interaction.isRepliable()) {
        return;
      }

      const message = '❌ Terjadi kesalahan. Coba lagi atau hubungi staff.';

      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: message }).catch(() => {});
      } else {
        await interaction
          .reply({ content: message, flags: MessageFlags.Ephemeral })
          .catch(() => {});
      }
    }
  }
}
