import { execFile } from 'node:child_process';
import { statfs } from 'node:fs/promises';
import os from 'node:os';
import { promisify } from 'node:util';
import { EmbedBuilder } from 'discord.js';
import { BotConfig } from '../../config/BotConfig';
import { PokowiChatStatus } from '../../chat/PokowiChatService';
import { colors } from '../../shared/theme';

const run = promisify(execFile);
const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

export type KeepaliveState = 'active' | 'inactive' | 'unknown';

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

export interface WatchdogSnapshot {
  repo: string;
  workflow: string;
  status: string;
  conclusion: string | null;
  updatedAt: number | null;
  htmlUrl: string | null;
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
  keepalive: KeepaliveState;
  watchdog: WatchdogSnapshot | null;
  discord: { members: number; channels: number; roles: number; boosts: number } | null;
  chat: PokowiChatStatus;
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

export async function collectKeepaliveState(
  unit: string,
  runner: (unit: string) => Promise<string> = systemctlIsActive,
): Promise<KeepaliveState> {
  try {
    const output = (await runner(unit)).trim();

    if (output === 'active') {
      return 'active';
    }

    if (output === 'inactive' || output === 'failed' || output === 'deactivating') {
      return 'inactive';
    }

    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function fetchWatchdogSnapshot(
  repo: string,
  workflow: string,
  fetchImpl: typeof fetch = fetch,
): Promise<WatchdogSnapshot | null> {
  const url = `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/runs?per_page=1`;

  try {
    const response = await fetchImpl(url, {
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'bertaut-bot',
      },
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      return null;
    }

    const body = (await response.json()) as {
      workflow_runs?: Array<{
        status?: string;
        conclusion?: string | null;
        updated_at?: string;
        html_url?: string;
      }>;
    };
    const latest = body.workflow_runs?.[0];

    if (!latest) {
      return null;
    }

    const parsed = latest.updated_at ? Date.parse(latest.updated_at) : Number.NaN;

    return {
      repo,
      workflow,
      status: latest.status ?? 'unknown',
      conclusion: latest.conclusion ?? null,
      updatedAt: Number.isFinite(parsed) ? parsed : null,
      htmlUrl: latest.html_url ?? null,
    };
  } catch {
    return null;
  }
}

export function buildInfoEmbed(input: InfoEmbedInput, now = Date.now()): EmbedBuilder {
  const { config, bot, host, keepalive, watchdog, discord, chat } = input;
  const healthy =
    keepalive !== 'inactive' && (watchdog === null || watchdog.conclusion === 'success');

  const embed = new EmbedBuilder()
    .setColor(healthy ? colors.success : colors.warning)
    .setTitle('🛰️ Info BERTAUT')
    .setDescription('Ringkasan bot, host VPS, dan penjaga mesin.')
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
        name: 'Keepalive',
        value: [
          `unit \`${config.keepaliveUnit}\``,
          keepalive === 'active'
            ? '✅ active — lease diperpanjang'
            : keepalive === 'inactive'
              ? '❌ inactive — mesin bisa tidur'
              : '— tidak tersedia',
        ].join('\n'),
        inline: true,
      },
      {
        name: 'Watchdog',
        value: watchdog
          ? [
              `${watchdogIcon(watchdog)} ${watchdog.conclusion ?? watchdog.status} · ${relative(watchdog.updatedAt, now)}`,
              `\`${watchdog.workflow}\``,
            ].join('\n')
          : '— belum ada run / tidak terjangkau',
        inline: true,
      },
      {
        name: 'Provider',
        value: `${config.pokowiProvider}${config.pokowiEnabled ? '' : ' (nonaktif)'}`,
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
    .setFooter({ text: `Guild ${bot.guilds} · prefix ${config.pokowiPrefix}` })
    .setTimestamp(now);

  return embed;
}

function systemctlIsActive(unit: string): Promise<string> {
  return run('systemctl', ['is-active', unit], { timeout: 3_000 }).then((result) => result.stdout);
}

function modelChain(config: BotConfig): string[] {
  const chain: string[] = [];

  if (config.pokowiProvider === 'opencode') {
    chain.push(config.pokowiModel);

    if (config.pokowiOpenCodeFallbackModel) {
      chain.push(config.pokowiOpenCodeFallbackModel);
    }
  }

  if (config.pokowiFallbackProvider === 'pollinations') {
    chain.push(config.pokowiFallbackModel);
  }

  return chain.length > 0 ? chain : ['—'];
}

function watchdogIcon(snapshot: WatchdogSnapshot): string {
  if (snapshot.conclusion === 'success') {
    return '✅';
  }

  if (snapshot.conclusion === null && snapshot.status !== 'completed') {
    return '⏳';
  }

  return '❌';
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
