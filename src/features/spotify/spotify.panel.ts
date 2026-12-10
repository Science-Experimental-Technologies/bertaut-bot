import type { PlaybackView } from './spotify.service';
import { buildPlaybackContainer } from './spotify.view';

export interface PanelLogger {
  warn(message: string): void;
}

export interface PanelService {
  view(): Promise<PlaybackView>;
}

export interface PanelMessage {
  edit(payload: { components: ReturnType<typeof buildPlaybackContainer>[] }): Promise<unknown>;
}

/**
 * Satu pesan panel yang hidup: kartu player di-edit tiap detik selama lagu
 * jalan, supaya progress bar dan timer ikut bergerak tanpa command baru.
 */
export class SpotifyPanel {
  private message: PanelMessage | null = null;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  private failing = false;
  private lastKey = '';

  public constructor(
    private readonly service: PanelService,
    private readonly logger: PanelLogger,
    private readonly intervalMs = 1000,
  ) {}

  public attach(message: PanelMessage): void {
    this.message = message;
    this.lastKey = '';

    if (this.timer) {
      return;
    }

    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  public detach(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    this.message = null;
    this.lastKey = '';
  }

  public async tick(): Promise<void> {
    const message = this.message;

    if (!message || this.busy) {
      return;
    }

    this.busy = true;

    try {
      const view = await this.service.view();
      const key = renderKey(view);

      if (key === this.lastKey) {
        return;
      }

      this.lastKey = key;
      await message.edit({ components: [buildPlaybackContainer(view)] });
      this.failing = false;
    } catch (error) {
      const code = (error as { code?: number }).code;
      const detail = error instanceof Error ? error.message : String(error);
      const gone =
        code === 10008 ||
        code === 10003 ||
        code === 50001 ||
        code === 50013 ||
        /unknown message|missing access|cannot edit a deleted/i.test(detail);

      if (gone) {
        this.logger.warn(`panel player dilepas: ${detail}`);
        this.detach();

        return;
      }

      // Satu kegagalan edit (rate limit sesaat) tidak boleh bikin panel
      // berhenti permanen; log sekali per rentetan.
      this.lastKey = '';

      if (!this.failing) {
        this.failing = true;
        this.logger.warn(`panel player gagal update: ${detail}`);
      }
    } finally {
      this.busy = false;
    }
  }
}

/** Detik berjalan hanya ikut bergerak kalau lagu benar-benar main. */
export function renderKey(view: PlaybackView): string {
  const second = view.playing && !view.paused ? Math.floor(view.positionMs / 1000) : -1;

  return [
    view.label ?? '',
    String(view.playing),
    String(view.paused),
    String(view.ended),
    String(second),
    String(view.repeat),
    String(view.shuffle),
    String(view.liked),
    String(view.canNext),
    String(view.canPrevious),
    String(view.queueLength),
  ].join('|');
}
