import assert from 'node:assert/strict';
import test from 'node:test';
import type { Guild } from 'discord.js';
import { createReadyRunner, type ReadyDependencies } from './ready';

function fakes() {
  const calls = {
    ticket: 0,
    verification: 0,
    cleanup: 0,
    invites: 0,
    memberCount: 0,
    stayVc: 0,
    presence: 0,
  };

  const deps: ReadyDependencies = {
    ticketPanel: {
      async ensure() {
        calls.ticket += 1;
      },
    },
    verificationPanel: {
      async ensure() {
        calls.verification += 1;
      },
    },
    tickets: {
      async cleanupStale() {
        calls.cleanup += 1;
        return 0;
      },
    },
    invites: {
      async seed() {
        calls.invites += 1;
      },
    },
    memberCount: {
      async ensure() {
        calls.memberCount += 1;
      },
    },
    stayVc: {
      async restore() {
        calls.stayVc += 1;
        return null;
      },
    },
    presence: {
      start() {
        calls.presence += 1;
      },
    },
  };

  return { deps, calls };
}

test('ready menjalankan panel dan cleanup sekali', async () => {
  const { deps, calls } = fakes();

  await createReadyRunner()(deps, {} as Guild);

  assert.deepEqual(calls, {
    ticket: 1,
    verification: 1,
    cleanup: 1,
    invites: 1,
    memberCount: 1,
    stayVc: 1,
    presence: 1,
  });
});

test('ready berikutnya tidak mengulang pekerjaan boot', async () => {
  const { deps, calls } = fakes();
  const run = createReadyRunner();

  await run(deps, {} as Guild);
  await run(deps, {} as Guild);

  assert.deepEqual(calls, {
    ticket: 1,
    verification: 1,
    cleanup: 1,
    invites: 1,
    memberCount: 1,
    stayVc: 1,
    presence: 1,
  });
});
