import { statfs } from 'node:fs/promises';
import os from 'node:os';
import { EmbedBuilder } from 'discord.js';
import { BotConfig } from '../../config/BotConfig';
import { BertautChatStatus } from '../chat/bertaut.service';
import { colors } from '../../shared/theme';

const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

export interface HostSnapshot {
  hostname: string;
  platform: string;
  arch: string;
  uptimeSec: number;
  load: number[];
  memUsedMb: number;
  memTotalMb: number;
  diskUsedGb: number | null;
  diskTotalGb: number | null;
}

export interface KeepaliveMachine {
  state: string;
  free: boolean;
  autoSuspendAfterSeconds: number | null;
  maxRunMinutes: number | null;
  cooldownUntil: string | null;
  autoSuspendedAt: string | null;
  runStartedAt: string | null;
}

export interface KeepaliveSnapshot {
  ok: boolean;
  worker: string;
  cron: string;
  checkedAt: number | null;
  machine: KeepaliveMachine | null;
  error: unknown;
}

export interface InfoEmbedInput {
  config: BotConfig;
  bot: {
    uptimeMs: number;
    memoryMb: number;
    pingMs: number;
    guilds: number;
    commands: number;
  };
  host: HostSnapshot | null;
  keepalive: KeepaliveSnapshot | null;
  discord: { members: number; channels: number; roles: number; boosts: number } | null;
  chat: BertautChatStatus;
}

export async function collectHostSnapshot(): Promise<HostSnapshot> {
  const total = os.totalmem();
  const used = total - os.freemem();
  let diskUsedGb: number | null = null;
  let diskTotalGb: number | null = null;

  try {
    const stats = await statfs(process.cwd());
    const blockSize = Number(stats.bsize);
    const totalBytes = Number(stats.blocks) * blockSize;
    const freeBytes = Number(stats.bavail) * blockSize;
    diskTotalGb = round(totalBytes / GB, 1);
    diskUsedGb = round((totalBytes - freeBytes) / GB, 1);
  } catch {
    diskUsedGb = null;
    diskTotalGb = null;
  }

  return {
    hostname: os.hostname(),
    platform: os.platform(),
    arch: os.arch(),
    uptimeSec: Math.round(os.uptime()),
    load: os.loadavg().map((value) => round(value, 2)),
    memUsedMb: Math.round(used / MB),
    memTotalMb: Math.round(total / MB),
    diskUsedGb,
    diskTotalGb,
  };
}

export async function fetchKeepaliveStatus(
  url: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<KeepaliveSnapshot | null> {
  if (!url) {
    return null;
  }

  try {
    const response = await fetchImpl(url, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      signal: AbortSignal.timeout(5_000),
    });
    const body = (await response.json()) as Partial<KeepaliveSnapshot> & {
      checkedAt?: string | null;
    };
    const checked = body.checkedAt ? Date.parse(body.checkedAt) : Number.NaN;

    return {
      ok: response.ok && body.ok === true,
      worker: body.worker ?? 'nexora-instabox-keepalive',
      cron: body.cron ?? '*/5 * * * *',
      checkedAt: Number.isFinite(checked) ? checked : null,
      machine: body.machine ?? null,
      error: body.error ?? (response.ok ? null : `HTTP ${response.status}`),
    };
  } catch {
    return null;
  }
}

export function buildInfoEmbed(input: InfoEmbedInput, now = Date.now()): EmbedBuilder {
  const { config, bot, host, keepalive, discord, chat } = input;
  const healthy = keepalive?.ok === true && keepalive.machine !== null;

  const embed = new EmbedBuilder()
    .setColor(healthy ? colors.success : colors.warning)
    .setTitle('🛰️ Info BERTAUT')
    .setDescription('Ringkasan bot, host VPS, dan keepalive Cloudflare.')
    .addFields(
      {
        name: 'Bot',
        value: [
          `uptime ${formatDuration(bot.uptimeMs)}`,
          `memori ${bot.memoryMb} MB`,
          `ws ${bot.pingMs} ms`,
        ].join(' · '),
        inline: true,
      },
      {
        name: 'Versi',
        value: `Node ${process.version}\ndiscord.js 14 · ${bot.commands} command`,
        inline: true,
      },
      {
        name: 'Server Discord',
        value: discord
          ? [
              `${discord.members} member · ${discord.channels} channel`,
              `${discord.roles} role · ${discord.boosts} boost`,
            ].join('\n')
          : 'tidak tersedia',
        inline: true,
      },
      {
        name: 'Host',
        value: host ? `${host.hostname}\n${host.platform}/${host.arch}` : 'tidak tersedia',
        inline: true,
      },
      {
        name: 'Host uptime',
        value: host
          ? `${formatDuration(host.uptimeSec * 1000)}\nload ${host.load.join(' / ')}`
          : 'tidak tersedia',
        inline: true,
      },
      {
        name: 'Memori host',
        value: host
          ? `${host.memUsedMb} / ${host.memTotalMb} MB (${percent(host.memUsedMb, host.memTotalMb)}%)`
          : 'tidak tersedia',
        inline: true,
      },
      {
        name: 'Disk',
        value:
          host && host.diskUsedGb !== null && host.diskTotalGb !== null
            ? `${host.diskUsedGb} / ${host.diskTotalGb} GB (${percent(host.diskUsedGb, host.diskTotalGb)}%)`
            : 'tidak tersedia',
        inline: true,
      },
      {
        name: 'Cloudflare Worker',
        value: keepalive
          ? [
              keepalive.ok
                ? `✅ online · cron \`${keepalive.cron}\``
                : `❌ tidak sehat${errorSuffix(keepalive.error)}`,
              `\`${keepalive.worker}\``,
              `dicek ${relative(keepalive.checkedAt, now)}`,
            ].join('\n')
          : '— belum dikonfigurasi',
        inline: true,
      },
      {
        name: 'Mesin Instabox',
        value: keepalive?.machine ? machineValue(keepalive.machine) : '— tidak tersedia',
        inline: true,
      },
      {
        name: 'Provider',
        value: `${config.bertautProvider}${config.bertautEnabled ? '' : ' (nonaktif)'}`,
        inline: true,
      },
      {
        name: 'Rantai model',
        value: modelChain(config)
          .map((model, index) => `\`${index + 1}.\` ${model}`)
          .join('\n'),
      },
      {
        name: 'Chat',
        value: [
          `balasan ${chat.replies} · error ${chat.errors} · rate-limit ${chat.tier?.rateLimits ?? 0}`,
          `tier terakhir: ${chat.tier?.lastTier ?? 'belum ada'}`,
        ].join('\n'),
      },
    )
    .setFooter({ text: `Guild ${bot.guilds} · prefix ${config.bertautPrefix}` })
    .setTimestamp(now);

  return embed;
}

function machineValue(machine: KeepaliveMachine): string {
  const icon =
    machine.state === 'running'
      ? '✅'
      : machine.state === 'suspended'
        ? '⏸️'
        : machine.state === 'stopped'
          ? '⏹️'
          : machine.state === 'error'
            ? '❌'
            : '⚠️';
  const maxRun =
    machine.maxRunMinutes === null
      ? '—'
      : machine.maxRunMinutes < 0
        ? 'unlimited'
        : `${machine.maxRunMinutes} menit`;
  const autoSuspend =
    machine.autoSuspendAfterSeconds === null
      ? '—'
      : machine.autoSuspendAfterSeconds === 0
        ? 'nonaktif'
        : `${Math.round(machine.autoSuspendAfterSeconds / 60)} menit`;
  const lines = [
    `${icon} ${machine.state}${machine.free ? ' · free plan' : ''}`,
    `max-run ${maxRun} · auto-suspend ${autoSuspend}`,
  ];
  const cooldown = machine.cooldownUntil ? Date.parse(machine.cooldownUntil) : Number.NaN;

  if (Number.isFinite(cooldown)) {
    lines.push(`cooldown s.d. <t:${Math.floor(cooldown / 1000)}:t>`);
  }

  return lines.join('\n');
}

function errorSuffix(error: unknown): string {
  if (!error) {
    return '';
  }

  const text = typeof error === 'string' ? error : JSON.stringify(error);

  return ` · ${text.slice(0, 80)}`;
}

function modelChain(config: BotConfig): string[] {
  const chain: string[] = [];

  if (config.bertautProvider === 'opencode') {
    chain.push(config.bertautModel);

    if (config.bertautOpenCodeFallbackModel) {
      chain.push(config.bertautOpenCodeFallbackModel);
    }
  }

  if (config.bertautFallbackProvider === 'pollinations') {
    chain.push(config.bertautFallbackModel);
  }

  return chain.length > 0 ? chain : ['—'];
}

function percent(used: number, total: number): number {
  return total > 0 ? Math.round((used / total) * 100) : 0;
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function relative(timestamp: number | null, now: number): string {
  if (!timestamp) {
    return 'belum pernah';
  }

  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));

  if (seconds < 60) {
    return `${seconds} detik lalu`;
  }

  const minutes = Math.round(seconds / 60);

  if (minutes < 60) {
    return `${minutes} menit lalu`;
  }

  const hours = Math.round(minutes / 60);

  return hours < 48 ? `${hours} jam lalu` : `${Math.round(hours / 24)} hari lalu`;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }

  return `${hours}h ${minutes}m ${seconds}s`;
}
