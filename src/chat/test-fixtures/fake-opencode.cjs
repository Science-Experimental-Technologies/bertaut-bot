const fs = require('node:fs');

if (process.argv[2] === 'session') {
  const log = process.env.FAKE_OPENCODE_DELETE_LOG;

  if (log) {
    fs.appendFileSync(log, `${process.argv.slice(2).join(' ')}\n`);
  }

  process.exit(0);
}

let input = '';

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  input += chunk;
});
process.stdin.on('end', () => {
  const mode = process.env.FAKE_OPENCODE_MODE || 'ok';

  if (mode === 'probe') {
    process.stdout.write(
      `${JSON.stringify({
        type: 'text',
        sessionID: 'ses_fake123',
        part: {
          type: 'text',
          text: JSON.stringify({
            argv: process.argv.slice(2),
            discord: process.env.DISCORD_TOKEN || 'unset',
            pokowi: process.env.POKOWI_API_KEY || 'unset',
            config: process.env.OPENCODE_CONFIG_CONTENT || 'unset',
          }),
        },
      })}\n`,
    );
    return;
  }

  if (mode === 'limit') {
    process.stdout.write(
      `${JSON.stringify({
        type: 'error',
        error: {
          type: 'provider.free-limit',
          message: 'Free usage limit reached',
          status: 429,
        },
      })}\n`,
    );
    process.exitCode = 1;
    return;
  }

  process.stdout.write(
    `${JSON.stringify({ type: 'step_start', sessionID: 'ses_fake123' })}\n`,
  );

  if (mode === 'ok') {
    process.stdout.write(
      `${JSON.stringify({
        type: 'text',
        sessionID: 'ses_fake123',
        part: { type: 'text', text: 'Halo dari fake' },
      })}\n`,
    );
    process.stdout.write(
      `${JSON.stringify({ type: 'step_finish', sessionID: 'ses_fake123' })}\n`,
    );
  }
});
