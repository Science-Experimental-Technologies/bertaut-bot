import { z } from 'zod';

export const ticketSchema = z.object({
  channelId: z.string().min(1),
  userId: z.string().min(1),
  username: z.string(),
  openedAt: z.number(),
});

export type TicketRecord = z.infer<typeof ticketSchema>;
