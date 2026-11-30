import { z } from 'zod';

export const ticketSchema = z.object({
  channelId: z.string().min(1),
  userId: z.string().min(1),
  username: z.string(),
  // Data lama menyimpan ISO string; data baru menyimpan epoch milliseconds.
  openedAt: z.union([z.number(), z.string()]),
});

export type TicketRecord = z.infer<typeof ticketSchema>;
