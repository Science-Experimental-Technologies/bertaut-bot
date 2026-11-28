import { JsonStore } from './JsonStore';

export interface TicketRecord {
  channelId: string;
  userId: string;
  username: string;
  openedAt: string;
}

export type TicketMap = Record<string, TicketRecord>;

export class TicketRepository {
  private tickets: TicketMap;

  constructor(private readonly store: JsonStore<TicketMap>) {
    this.tickets = store.read();
  }

  all(): Readonly<TicketMap> {
    return this.tickets;
  }

  get(userId: string): TicketRecord | undefined {
    return this.tickets[userId];
  }

  set(userId: string, ticket: TicketRecord): void {
    this.tickets[userId] = ticket;
    this.store.write(this.tickets);
  }

  delete(userId: string): boolean {
    if (!(userId in this.tickets)) {
      return false;
    }

    delete this.tickets[userId];
    this.store.write(this.tickets);
    return true;
  }

  findByChannel(channelId: string): [string, TicketRecord] | undefined {
    return Object.entries(this.tickets).find(([, ticket]) => ticket.channelId === channelId);
  }
}
