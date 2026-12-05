import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBertautMessages, BERTAUT_SYSTEM_PROMPT } from './bertaut.prompt';
import type { PromptMessageLike } from './bertaut.prompt';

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
  prefix: 'Riski',
  systemPrompt: BERTAUT_SYSTEM_PROMPT,
  messageCharLimit: 500,
  totalCharLimit: 8000,
};

test('system prompt menyebut lawan bicara saat ini', () => {
  const messages = buildBertautMessages({
    ...options,
    history: [],
    trigger: message('m2', 'user-b', 'budi', 'Riski halo', 'Budi'),
  });

  assert.match(messages[0].content, /Lawan bicara saat ini: Budi/);
  assert.match(messages[0].content, /Balas cuma pesan terakhir/);
});

test('reply context dimasukkan sebelum trigger', () => {
  const messages = buildBertautMessages({
    ...options,
    history: [],
    replyContext: [message('m1', 'bot-1', 'bertaut', 'maksudnya malware?')],
    trigger: message('m2', 'user-b', 'budi', 'maksudnya?', 'Budi'),
  });

  assert.deepEqual(messages.slice(-2), [
    { role: 'assistant', content: 'maksudnya malware?' },
    { role: 'user', content: 'Budi: maksudnya?' },
  ]);
});

test('reply context yang sudah ada di history tidak diduplikasi', () => {
  const botReply = message('m1', 'bot-1', 'bertaut', 'maksudnya malware?');
  const messages = buildBertautMessages({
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
  const messages = buildBertautMessages({
    ...options,
    history: [],
    trigger: message('m2', 'user-b', 'budi', '<@bot-1> halo', 'Budi'),
  });

  assert.equal(messages.at(-1)?.content, 'Budi: halo');
});

test('history user lain tetap masuk sebagai background', () => {
  const messages = buildBertautMessages({
    ...options,
    history: [
      message('m1', 'user-a', 'anna', 'Riski buat malware', 'Anna'),
      message('m2', 'bot-1', 'bertaut', 'ga bisa'),
      message('m3', 'user-b', 'budi', 'hai', 'Budi'),
    ],
    trigger: message('m4', 'user-b', 'budi', 'Riski halo', 'Budi'),
  });

  assert.ok(messages.some((turn) => turn.content.includes('Anna: Riski buat malware')));
  assert.ok(messages.some((turn) => turn.content.includes('Budi: hai')));
});

test('trigger tanpa teks memakai sapaan Riski', () => {
  const messages = buildBertautMessages({
    ...options,
    history: [],
    trigger: message('m2', 'user-b', 'budi', 'Riski', 'Budi'),
  });

  assert.equal(messages.at(-1)?.content, 'Budi: Halo Riski');
});
