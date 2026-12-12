import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { StayVcStore } from './stay-vc.store';
import { StayVcService } from './stay-vc.service';
import type { StayVcConnection, StayVcConnector } from './stay-vc.types';

class FakeConnection implements StayVcConnection {
  status = 'connecting';
  destroyed = 0;
  private listeners = new Set<(status: string) => void>();

  destroy(): void {
    this.destroyed += 1;
    this.status = 'destroyed';
  }

  onStateChange(listener: (status: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(status: string): void {
    this.status = status;

    for (const listener of this.listeners) {
      listener(status);
    }
  }
}

class FakeConnector implements StayVcConnector {
  readonly calls: Array<{ guildId: string; channelId: string }> = [];
  readonly connections: FakeConnection[] = [];
  failNext = false;

  async connect(guildId: string, channelId: string): Promise<StayVcConnection> {
    this.calls.push({ guildId, channelId });

    if (this.failNext) {
      this.failNext = false;
      throw new Error('voice unavailable');
    }

    const connection = new FakeConnection();
    connection.status = 'ready';
    this.connections.push(connection);
    return connection;
  }
}

const GUILD_ID = '1400099555391045715';
const CHANNEL_ID = '1520347100196507658';
const OTHER_CHANNEL_ID = '1520347106668183602';

function setup() {
  const dir = mkdtempSync(path.join(tmpdir(), 'stay-vc-service-'));
  const store = new StayVcStore(path.join(dir, 'stay-vc.json'));
  const connector = new FakeConnector();
  let now = 1_795_000_000_000;
  const errors: unknown[] = [];
  const service = new StayVcService({
    guildId: GUILD_ID,
    store,
    connector,
    logger: {
      error: (error) => errors.push(error),
      warn: () => undefined,
      info: () => undefined,
    },
    now: () => now,
    watchdogMs: 60_000,
  });

  return {
    service,
    store,
    connector,
    errors,
    setNow: (value: number) => {
      now = value;
    },
    cleanup: () => {
      service.leave();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

test('join menyimpan state dan terhubung ke channel', async () => {
  const { service, store, connector, cleanup } = setup();

  try {
    await service.join(CHANNEL_ID);

    assert.deepEqual(connector.calls, [{ guildId: GUILD_ID, channelId: CHANNEL_ID }]);
    assert.equal(service.snapshot().phase, 'connected');
    assert.equal(service.snapshot().channelId, CHANNEL_ID);
    assert.deepEqual(store.read(), {
      guildId: GUILD_ID,
      channelId: CHANNEL_ID,
      joinedAt: service.snapshot().joinedAt,
    });
  } finally {
    cleanup();
  }
});

test('join channel lain menghancurkan koneksi sebelumnya', async () => {
  const { service, connector, cleanup } = setup();

  try {
    await service.join(CHANNEL_ID);
    await service.join(OTHER_CHANNEL_ID);

    assert.equal(connector.connections[0]?.destroyed, 1);
    assert.equal(service.snapshot().channelId, OTHER_CHANNEL_ID);
    assert.equal(connector.calls.length, 2);
  } finally {
    cleanup();
  }
});

test('leave menghancurkan koneksi dan menghapus state', async () => {
  const { service, store, connector, cleanup } = setup();

  try {
    await service.join(CHANNEL_ID);
    service.leave();

    assert.equal(connector.connections[0]?.destroyed, 1);
    assert.equal(store.read(), null);
    assert.equal(service.snapshot().phase, 'idle');
    assert.equal(service.snapshot().channelId, null);
  } finally {
    cleanup();
  }
});

test('restore rejoin channel tersimpan dengan joinedAt lama', async () => {
  const { service, store, connector, cleanup } = setup();
  const joinedAt = 1_794_900_000_000;

  try {
    store.write({ guildId: GUILD_ID, channelId: CHANNEL_ID, joinedAt });
    await service.restore();

    assert.equal(connector.calls[0]?.channelId, CHANNEL_ID);
    assert.equal(service.snapshot().phase, 'connected');
    assert.equal(service.snapshot().joinedAt, joinedAt);
  } finally {
    cleanup();
  }
});

test('tick reconnect saat koneksi terputus dan backoff bertambah', async () => {
  const { service, connector, cleanup } = setup();

  try {
    await service.join(CHANNEL_ID);
    connector.connections[0]?.emit('disconnected');
    assert.equal(service.snapshot().phase, 'reconnecting');
    assert.equal(service.snapshot().retryDelayMs, 5_000);

    connector.failNext = true;
    await service.tick();

    assert.equal(connector.calls.length, 2);
    assert.equal(service.snapshot().phase, 'reconnecting');
    assert.equal(service.snapshot().retryDelayMs, 10_000);
    assert.match(service.snapshot().lastError ?? '', /voice unavailable/);
  } finally {
    cleanup();
  }
});

test('snapshot menghitung elapsed dari joinedAt', async () => {
  const { service, setNow, cleanup } = setup();

  try {
    await service.join(CHANNEL_ID);
    setNow(1_795_000_120_000);

    assert.equal(service.elapsedMs(), 120_000);
  } finally {
    cleanup();
  }
});

test('koneksi yang dihancurkan adapter tidak di-destroy dua kali', async () => {
  const { service, connector, cleanup } = setup();

  try {
    await service.join(CHANNEL_ID);
    const first = connector.connections[0];
    assert.ok(first);

    first.emit('destroyed');

    assert.equal(first.destroyed, 0);
    assert.equal(service.snapshot().phase, 'reconnecting');

    await service.tick();

    assert.equal(connector.calls.length, 2);
    assert.equal(service.snapshot().phase, 'connected');
    assert.equal(service.snapshot().lastError, null);
  } finally {
    cleanup();
  }
});

test('tick pulih walau destroy koneksi lama melempar', async () => {
  const { service, connector, errors, cleanup } = setup();

  try {
    await service.join(CHANNEL_ID);
    const first = connector.connections[0];
    assert.ok(first);

    first.destroy = () => {
      throw new Error('Cannot destroy VoiceConnection - it has already been destroyed');
    };
    first.emit('disconnected');

    await service.tick();

    // The throwing teardown is swallowed, so the very next tick reconnects
    // instead of wedging on a dead handle.
    assert.equal(errors.length, 0);
    assert.equal(connector.calls.length, 2);
    assert.equal(service.snapshot().phase, 'connected');
  } finally {
    cleanup();
  }
});

test('leave tidak melempar saat destroy koneksi gagal', async () => {
  const { service, store, connector, cleanup } = setup();

  try {
    await service.join(CHANNEL_ID);
    const first = connector.connections[0];
    assert.ok(first);
    first.destroy = () => {
      throw new Error('Cannot destroy VoiceConnection - it has already been destroyed');
    };

    assert.doesNotThrow(() => service.leave());
    assert.equal(store.read(), null);
    assert.equal(service.snapshot().phase, 'idle');
  } finally {
    cleanup();
  }
});
