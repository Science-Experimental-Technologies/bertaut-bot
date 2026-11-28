let input = '';

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  input += chunk;
});
process.stdin.on('end', () => {
  const mode = process.env.FAKE_OPENCODE_MODE || 'ok';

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

  process.stdout.write(`${JSON.stringify({ type: 'step_start' })}\n`);

  if (mode === 'ok') {
    process.stdout.write(
      `${JSON.stringify({
        type: 'text',
        part: { type: 'text', text: 'Halo dari fake' },
      })}\n`,
    );
    process.stdout.write(`${JSON.stringify({ type: 'step_finish' })}\n`);
  }
});
