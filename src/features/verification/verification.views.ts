import {
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { button, row } from '../../shared/components.kit';
import { ids } from '../../shared/ids';
import { colors } from '../../shared/theme';

export class VerificationViews {
  panel(): ContainerBuilder {
    return new ContainerBuilder()
      .setAccentColor(colors.success)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          "**Verify to unlock BERTAUT.**\nClick the button below to confirm you're human and get the Member role.",
        ),
      )
      .addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Large),
      )
      .addActionRowComponents(this.row());
  }

  row() {
    return row(button({ id: ids.verifyStart, label: 'Verify', style: ButtonStyle.Success }));
  }
}
