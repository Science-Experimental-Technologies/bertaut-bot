import assert from 'node:assert/strict';
import test from 'node:test';
import type { GuildMember } from 'discord.js';
import { WelcomeViews } from './welcome.views';

function member(icon: string | null = 'https://cdn.example/icon.png'): GuildMember {
  return {
    id: '42',
    guild: { memberCount: 12, iconURL: () => icon },
    user: {
      displayAvatarURL: () => 'https://cdn.example/avatar.png',
    },
  } as unknown as GuildMember;
}

test('welcome embed simpel memuat mention, nomor member, dan link verifikasi', () => {
  const views = new WelcomeViews({ verifyChannelId: 'verify' });
  const data = views.welcome(member()).toJSON();

  assert.equal(data.title, 'Welcome to NEXORA OFFICIAL STORE');
  assert.equal(
    data.description,
    [
      'Welcome <@42>! You are member **#12**.',
      '',
      'Read the server rules, then verify your membership in <#verify> to access the community.',
    ].join('\n'),
  );
  assert.equal(data.thumbnail?.url, 'https://cdn.example/icon.png');
  assert.equal(data.fields, undefined);
  assert.equal(data.footer, undefined);
  assert.equal(data.timestamp, undefined);
  assert.equal(data.color, 0x0a84ff);
});

test('welcome tanpa channel verifikasi dan icon tetap rapi', () => {
  const views = new WelcomeViews({ verifyChannelId: '' });
  const data = views.welcome(member(null)).toJSON();

  assert.doesNotMatch(data.description ?? '', /<#/);
  assert.match(data.description ?? '', /verify your membership to access the community/);
  assert.equal(data.thumbnail, undefined);
});
