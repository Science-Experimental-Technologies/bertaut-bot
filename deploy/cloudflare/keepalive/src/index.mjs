import { createCloudflareWorker } from 'instabox-24-hours/cloudflare';

export default createCloudflareWorker({
  workerName: 'bertaut-instabox-keepalive',
  cron: '*/5 * * * *',
});
