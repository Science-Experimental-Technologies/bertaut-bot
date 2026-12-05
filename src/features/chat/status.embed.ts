import { EmbedBuilder } from 'discord.js';
import { BotConfig } from '../../config/BotConfig';
import { TierStats } from './clients/fallback.client';
import { colors } from '../../shared/theme';

export interface ChatbotStatusRuntime {
  enabled: boolean;
  inFlight: boolean;
  lastAttemptAt: number;
  lastReplyAt: number;
  replies: number;
  errors: number;
  tier: TierStats | null;
  uptimeMs?: number;
  memoryMb?: number;
  pingMs?: number;
}

export function buildChatbotStatusEmbed(
  config: BotConfig,
  runtime: ChatbotStatusRuntime,
  now = Date.now(),
): EmbedBuilder {
  const chain = modelChain(config);
  const status = runtime.enabled
    ? runtime.inFlight
      ? 'Aktif — sedang menjawab'
      : 'Aktif'
    : 'Nonaktif';

  return new EmbedBuilder()
    .setColor(runtime.enabled ? colors.success : colors.danger)
    .setTitle('🤖 Status Chatbot Riski')
    .addFields(
      { name: 'Status', value: status, inline: true },
      { name: 'Provider', value: config.bertautProvider, inline: true },
      {
        name: 'Cooldown',
        value: `${Math.round(config.bertautCooldownMs / 1000)} detik`,
        inline: true,
      },
      {
        name: 'Rantai model',
        value: chain.map((model, index) => `\`${index + 1}.\` ${model}`).join('\n') || '—',
      },
      {
        name: 'Tier terakhir',
        value: runtime.tier?.lastTier
          ? `${runtime.tier.lastTier}${runtime.tier.lastLatencyMs !== null ? ` (${runtime.tier.lastLatencyMs} ms)` : ''}`
          : 'belum ada',
        inline: true,
      },
      {
        name: 'Hitungan',
        value: `balasan ${runtime.replies} · error ${runtime.errors} · rate-limit ${runtime.tier?.rateLimits ?? 0}`,
        inline: true,
      },
      {
        name: 'Channel',
        value: `<#${config.bertautChannelId}> · prefix \`${config.bertautPrefix}\``,
        inline: true,
      },
      {
        name: 'Aktivitas',
        value: [
          `terakhir dipanggil: ${relative(runtime.lastAttemptAt, now)}`,
          `balasan terakhir: ${relative(runtime.lastReplyAt, now)}`,
        ].join('\n'),
        inline: true,
      },
      {
        name: 'Runtime',
        value:
          [
            runtime.uptimeMs !== undefined ? `uptime ${formatDuration(runtime.uptimeMs)}` : null,
            runtime.memoryMb !== undefined ? `memori ${runtime.memoryMb} MB` : null,
            runtime.pingMs !== undefined ? `ws ${runtime.pingMs} ms` : null,
          ]
            .filter(Boolean)
            .join(' · ') || '—',
        inline: true,
      },
    )
    .setTimestamp(now);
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

  return chain;
}

function relative(timestamp: number, now: number): string {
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

  return `${Math.round(minutes / 60)} jam lalu`;
}

function formatDuration(ms: number): string {
  const hours = Math.floor(ms / 3_600_000);
  const minutes = Math.floor((ms % 3_600_000) / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);

  return `${hours}h ${minutes}m ${seconds}s`;
}
