const ALLOWED_ENV_KEYS = [
  'PATH',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'TERM',
  'LANG',
  'LC_ALL',
  'TZ',
  'TMPDIR',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'XDG_CACHE_HOME',
  'XDG_STATE_HOME',
  'HTTPS_PROXY',
  'HTTP_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'NODE_EXTRA_CA_CERTS',
] as const;

/**
 * Child process OpenCode tidak boleh mewarisi seluruh environment bot:
 * DISCORD_TOKEN/BERTAUT_API_KEY/INSTABOX_API_KEY akan ikut terbaca CLI pihak ketiga.
 * Allowlist ini cukup untuk auth OpenCode (HOME/XDG) dan jaringan (proxy/CA).
 */
export function pickChildEnv(source: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {};

  for (const key of ALLOWED_ENV_KEYS) {
    const value = source[key]?.trim();

    if (value) {
      env[key] = value;
    }
  }

  return env;
}
