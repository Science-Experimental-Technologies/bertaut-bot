import { MessageFlags } from 'discord.js';
import type { InteractionReplyOptions, RepliableInteraction } from 'discord.js';

export const GENERIC_ERROR_MESSAGE = '❌ Terjadi kesalahan. Coba lagi atau hubungi staff.';

export type ErrorReplyTarget = Pick<
  RepliableInteraction,
  'replied' | 'deferred' | 'reply' | 'followUp'
>;

/**
 * Error asli sudah dicatat oleh listener; kegagalan membalas (interaksi kedaluwarsa)
 * tidak boleh menutupi error tersebut.
 */
export async function respondWithGenericError(interaction: ErrorReplyTarget): Promise<void> {
  const payload: InteractionReplyOptions = {
    content: GENERIC_ERROR_MESSAGE,
    flags: MessageFlags.Ephemeral,
  };

  try {
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload);
      return;
    }

    await interaction.reply(payload);
  } catch {
    // Abaikan: interaksi bisa kedaluwarsa sebelum balasan sempat dikirim.
  }
}
