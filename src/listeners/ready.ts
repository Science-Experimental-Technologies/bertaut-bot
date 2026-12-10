import { Listener } from '@sapphire/framework';
import { Events, type Guild } from 'discord.js';
import { currentClient } from '../client';
import type { PanelManager } from '../core/panel.manager';
import { hostUptimeMs, startPresenceUpdater } from '../features/system/presence';

export interface ReadyDependencies {
  ticketPanel: Pick<PanelManager, 'ensure'>;
  verificationPanel: Pick<PanelManager, 'ensure'>;
  tickets: { cleanupStale(guild: Guild): Promise<number> };
  invites: { seed(guild: Guild): Promise<void> };
  memberCount: { ensure(guild: Guild): Promise<void> };
  stayVc: { restore(): Promise<unknown> };
  spotify?: { start(): void };
  presence: { start(): void };
}

export type ReadyRunner = (deps: ReadyDependencies, guild: Guild) => Promise<void>;

/**
 * Guard sekali-per-boot: listener `ready` bisa terpanggil lagi saat reconnect,
 * dan panel harus dibuat ulang hanya sekali.
 */
export function createReadyRunner(): ReadyRunner {
  let ran = false;

  return async (deps, guild) => {
    if (ran) {
      return;
    }

    ran = true;

    deps.presence.start();
    await deps.invites.seed(guild);
    await deps.stayVc.restore();
    deps.spotify?.start();
    await deps.ticketPanel.ensure(false);
    await deps.verificationPanel.ensure(false);
    await deps.tickets.cleanupStale(guild);
    await deps.memberCount.ensure(guild);
  };
}

export const runReadyTasks: ReadyRunner = createReadyRunner();

export class ReadyListener extends Listener {
  constructor(context: Listener.LoaderContext, options: Listener.Options) {
    super(context, { ...options, once: true, event: Events.ClientReady });
  }

  async run(): Promise<void> {
    const client = currentClient();
    const guild = await client.guilds.fetch(client.config.guildId).catch(() => null);

    if (!guild) {
      client.logger.warn(`Guild ${client.config.guildId} tidak ditemukan`);
      return;
    }

    await runReadyTasks(
      {
        ticketPanel: client.services.panels.ticket,
        verificationPanel: client.services.panels.verification,
        tickets: client.services.tickets,
        invites: client.services.invites,
        memberCount: client.services.memberCount,
        stayVc: client.services.stayVc,
        spotify: client.services.spotify,
        presence: {
          start: () => {
            if (client.user) {
              startPresenceUpdater(client.user, hostUptimeMs);
            }
          },
        },
      },
      guild,
    );
  }
}
