import { JsonStore } from './JsonStore';

export interface PanelState {
  channelId: string;
  messageId: string;
}

export class PanelStateStore {
  private readonly store: JsonStore<PanelState | null>;

  constructor(filePath: string) {
    this.store = new JsonStore(filePath, () => null);
  }

  get(): PanelState | null {
    return this.store.read();
  }

  set(state: PanelState): void {
    this.store.write(state);
  }
}
