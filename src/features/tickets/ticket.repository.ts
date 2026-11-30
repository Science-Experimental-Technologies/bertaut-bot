import type { JsonRepository } from '../../core/repository';
import type { TicketRecord } from './ticket.schema';

export class TicketRepository {
  constructor(private readonly repository: JsonRepository<TicketRecord>) {}

  all(): Promise<TicketRecord[]> {
    return this.repository.getAll();
  }

  get(userId: string): Promise<TicketRecord | null> {
    return this.repository.get(userId);
  }

  async set(userId: string, record: TicketRecord): Promise<void> {
    await this.repository.save(userId, record);
  }

  async delete(userId: string): Promise<void> {
    await this.repository.delete(userId);
  }

  async findByChannel(channelId: string): Promise<[string, TicketRecord] | null> {
    const records = await this.repository.getAll();
    const found = records.find((record) => record.channelId === channelId);

    return found ? [found.userId, found] : null;
  }
}
