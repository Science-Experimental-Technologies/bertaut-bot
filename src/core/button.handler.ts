import { InteractionHandler, InteractionHandlerTypes } from '@sapphire/framework';
import type { ButtonInteraction } from 'discord.js';
import type { CustomId } from '../shared/ids';
import { handlerFor } from './interaction-registry';

/**
 * Satu handler per tombol. `parse` hanya meloloskan custom id milik handler ini,
 * sehingga penambahan tombol baru cukup menambah class, tanpa switch terpusat.
 */
export abstract class ButtonHandler extends InteractionHandler {
  protected constructor(context: InteractionHandler.LoaderContext, id: CustomId) {
    super(context, { name: id, interactionHandlerType: InteractionHandlerTypes.Button });
  }

  public override parse(interaction: ButtonInteraction) {
    return handlerFor(interaction.customId) === this.name ? this.some() : this.none();
  }
}
