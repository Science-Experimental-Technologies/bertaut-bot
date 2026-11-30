import { MessageFlags } from 'discord.js';

export interface ReplyTarget {
  reply(payload: { content: string; flags: MessageFlags.Ephemeral }): Promise<unknown>;
}

export interface UpdateTarget {
  update(payload: { content: string; embeds: never[]; components: never[] }): Promise<unknown>;
}

export interface EditReplyTarget {
  editReply(payload: { content: string }): Promise<unknown>;
}

export async function replyEphemeral(target: ReplyTarget, content: string): Promise<void> {
  await target.reply({ content, flags: MessageFlags.Ephemeral });
}

export async function updateEphemeral(target: UpdateTarget, content: string): Promise<void> {
  await target.update({ content, embeds: [], components: [] });
}

export async function editReply(target: EditReplyTarget, content: string): Promise<void> {
  await target.editReply({ content });
}
