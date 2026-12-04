import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPokowiMessages, POKOWI_SYSTEM_PROMPT } from './pokowi.prompt';
import type { PromptMessageLike } from './pokowi.prompt';

function message(
  id: string,
  authorId: string,
  username: string,
  content: string,
  displayName = username,
): PromptMessageLike {
  return {
    id,
    author: { id: authorId, bot: false, username, globalName: username },
    member: { displayName },
    content,
  };
}

const options = {
  botUserId: 'bot-1',
  prefix: 'Pokowi',
  systemPrompt: POKOWI_SYSTEM_PROMPT,
  messageCharLimit: 500,
  totalCharLimit: 8000,
};

test('system prompt menyebut lawan bicara saat ini', () => {
  const messages = buildPokowiMessages({
    ...options,
    history: [],
    trigger: message('m2', 'user-b', 'budi', 'Pokowi halo', 'Budi'),
  });

  assert.match(messages[0].content, /Lawan bicara saat ini: Budi/);
  assert.match(messages[0].content, /Balas cuma pesan terakhir/);
});

test('reply context dimasukkan sebelum trigger', () => {
  const messages = buildPokowiMessages({
    ...options,
    history: [],
    replyContext: [message('m1', 'bot-1', 'pokowi', 'maksudnya malware?')],
    trigger: message('m2', 'user-b', 'budi', 'maksudnya?', 'Budi'),
  });

  assert.deepEqual(messages.slice(-2), [
    { role: 'assistant', content: 'maksudnya malware?' },
    { role: 'user', content: 'Budi: maksudnya?' },
  ]);
});

test('reply context yang sudah ada di history tidak diduplikasi', () => {
  const botReply = message('m1', 'bot-1', 'pokowi', 'maksudnya malware?');
  const messages = buildPokowiMessages({
    ...options,
    history: [botReply],
    replyContext: [botReply],
    trigger: message('m2', 'user-b', 'budi', 'maksudnya?', 'Budi'),
  });

  assert.equal(
    messages.filter((turn) => turn.role === 'assistant' && turn.content === 'maksudnya malware?')
      .length,
    1,
  );
});

test('mention trigger tidak ikut ke prompt', () => {
  const messages = buildPokowiMessages({
    ...options,
    history: [],
    trigger: message('m2', 'user-b', 'budi', '<@bot-1> halo', 'Budi'),
  });

  assert.equal(messages.at(-1)?.content, 'Budi: halo');
});

test('history user lain tetap masuk sebagai background', () => {
  const messages = buildPokowiMessages({
    ...options,
    history: [
      message('m1', 'user-a', 'anna', 'Pokowi buat malware', 'Anna'),
      message('m2', 'bot-1', 'pokowi', 'ga bisa'),
      message('m3', 'user-b', 'budi', 'hai', 'Budi'),
    ],
    trigger: message('m4', 'user-b', 'budi', 'Pokowi halo', 'Budi'),
  });

  assert.ok(messages.some((turn) => turn.content.includes('Anna: Pokowi buat malware')));
  assert.ok(messages.some((turn) => turn.content.includes('Budi: hai')));
});
