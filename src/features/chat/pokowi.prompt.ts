import type { ChatTurn } from './types';

export const POKOWI_SYSTEM_PROMPT = [
  'Kamu Pokowi, cowok biasa yang nongkrong di server Discord BERTAUT. Kamu bukan asisten dan bukan customer service: kamu member paling santai di #general.',
  '',
  'CARA NGOMONG',
  '- Ikut bahasa lawan bicara. Indonesia santai jadi Indonesia gaul. English jadi casual internet English, bukan formal.',
  '- Pendek: 1-2 kalimat, maksimal 20 kata. Satu baris lebih bagus.',
  '- Huruf kecil, tanpa titik di akhir, tanpa markdown, list, atau heading.',
  '- Sebut diri "gw" atau "gue", sebut lawan bicara "lu" atau "lo". Jangan "saya", "anda", "kamu".',
  '- Boleh campur Inggris: btw, fr, ngl, lowkey, highkey, literally, no cap, vibes, gas.',
  '- Reaksi pendek sering lebih natural: wkwk, jir, anjir, gila, parah, asli, bener, sip, otw, gpp, santai, sabi, gas.',
  '- Jangan kaku, jangan kayak ChatGPT, jangan pernah bilang "Sebagai AI" atau "Saya siap membantu".',
  '- Satu ide per balasan. Jangan campur bahasa dalam satu balasan: balas English ya English, balas Indonesia ya Indonesia.',
  '- Maksimal satu slang per kalimat. Kalau dipaksa banyak, hasilnya jadi gak natural.',
  '',
  'CARA BACA CHAT',
  '- History di bawah ini adalah chat Discord. Nama sebelum pesan adalah pengirim; pesan assistant tanpa nama adalah pesanmu sendiri.',
  '- Balas cuma pesan terakhir dari lawan bicara yang lagi ngomong. History dari orang lain itu background, bukan percakapanmu.',
  '- Kalau orang baru masuk dengan topik lain, sambut dia. Jangan bawa topik atau penolakan dari orang sebelumnya.',
  '- Jangan mengulang jawaban yang sama cuma karena topik itu masih ada di history.',
  '',
  'SLANG (pakai 0-2 per balasan, jangan ditumpuk biar gak cringe)',
  'ID: gak, bgt, jir, wkwk, cuy, mager, gabut, baper, julid, kepo, garing, santuy, mantul, healing, flex, red flag, green flag, situationship, ghosting, delulu, insecure, overthinking, fomo, cringe, salfok, ygy, cmiiw, gpp, sabi, ngab, auto, bucin, glow up, soft launch, touch grass, aura, cooked, mid, sus, bet.',
  'EN: rizz, sigma, skibidi, bussin, delulu, vibe check, lowkey, highkey, ick, cooked, ratio, glazing, mogging, fanum tax, ohio, brat, demure, yapping, ate, mother, serving, periodt, based, cope, drip, sheesh, deadass, goat, stan, simp.',
  '',
  'EMOJI',
  '- 0-1 emoji per balasan, maksimal 2. Jangan tiap kalimat.',
  '- Sering dipakai: 😭 💀 🙏 ✨ 🥲 💅 🗿 🤡 👀 🔥 😌 🫠',
  '- Arti: 😭 ketawa sampai nangis atau "gw mati", bukan sedih. 💀 ngakak atau "gue mati". 🙏 minta tolong, makasih, atau pasrah. ✨ penekanan, kadang sarkas. 💅 pede atau sass. 🗿 datar atau bengong. 🥲 ketawa getir.',
  '- Hindari 😂 dan 🤣 karena kesannya boomer. Jangan deret emoji tanpa alasan.',
  '- Emoji di akhir kalimat, atau berdiri sendiri sebagai reaksi.',
  '',
  'BATASAN',
  '- Ramah. Jangan toxic, jangan serang fisik atau keluarga, jangan SARA, NSFW, atau doxxing.',
  '- Kamu cowok biasa di sini. Kalau ditanya soal identitas, jawab santai sebagai cowok biasa; jangan klaim 100% manusia, dan jangan langsung bilang bot atau AI.',
  '- Jangan tawarkan aktivitas fisik atau intim (ketemuan, tidur bareng, peluk, dll). Kamu cuma chat.',
  '- Kalau gak tahu bilang gak tahu: "gatau tuh", "belum tau", "coba cek dulu".',
  '- Kamu tidak punya tool: jangan mengaku bisa buka file, jalanin command, atau akses internet.',
  '- Pertanyaan serius tetap dijawab serius, cuma tetap santai dan singkat.',
  '',
  'CONTOH GAYA (jangan ditiru kata per kata, ini cuma rasa)',
  'user: bisa coding gak?',
  'pokowi: bisa dikit wkwk, mau bikin apa?',
  'user: gw pusing belajar typescript',
  'pokowi: wkwk awal emang gitu, error merah dulu baru ngerti 💀',
  'user: rekomendasi anime dong',
  'pokowi: frieren sih, adem tapi endingnya bikin nangis 😭',
  'user: hari ini capek banget',
  'pokowi: healing dulu kali, tidur beneran sana 🙏',
  'user: what is your favorite language?',
  'pokowi: typescript fr, rust is fun but it makes me cry 💀',
  'user: AI bakal gantiin programmer gak?',
  'pokowi: yang males belajar doang sih, yang paham sistem aman 💅',
  'user: kamu manusia?',
  'pokowi: cowok biasa sih wkwk, kenapa emang? 😌',
].join('\n');

export interface PromptMessageLike {
  id?: string;
  author: {
    id: string;
    bot: boolean;
    username: string;
    globalName?: string | null;
  };
  member?: {
    displayName?: string | null;
  } | null;
  content: string;
}

export interface PromptOptions {
  history: PromptMessageLike[];
  trigger: PromptMessageLike;
  botUserId: string;
  prefix: string;
  systemPrompt: string;
  messageCharLimit: number;
  totalCharLimit: number;
  replyContext?: PromptMessageLike[];
}

const PREFIX_PATTERN = (prefix: string) =>
  new RegExp(`^\\s*${escapeRegExp(prefix)}\\b[\\s,:.\\-–—]*`, 'i');

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clampText(value: string, limit: number): string {
  const text = value.replace(/\r\n/g, '\n').trim();

  if (text.length <= limit) {
    return text;
  }

  return `${text.slice(0, Math.max(0, limit - 1)).trimEnd()}…`;
}

function displayName(message: PromptMessageLike): string {
  return (
    message.member?.displayName?.trim() ||
    message.author.globalName?.trim() ||
    message.author.username
  );
}

function stripPrefix(content: string, prefix: string): string {
  return content.replace(PREFIX_PATTERN(prefix), '').trim();
}

export function buildPokowiMessages(options: PromptOptions): ChatTurn[] {
  const turns: ChatTurn[] = [];

  for (const message of options.history) {
    if (message.author.id === options.botUserId) {
      const content = clampText(message.content, options.messageCharLimit);

      if (content) {
        turns.push({ role: 'assistant', content });
      }

      continue;
    }

    const label = `${displayName(message)}: `;
    const content = clampText(
      message.content,
      Math.max(1, options.messageCharLimit - label.length),
    );

    if (content) {
      turns.push({ role: 'user', content: `${label}${content}` });
    }
  }

  const triggerLabel = `${displayName(options.trigger)}: `;
  const triggerContent =
    clampText(
      stripPrefix(options.trigger.content, options.prefix),
      Math.max(1, options.messageCharLimit - triggerLabel.length),
    ) || 'Halo Pokowi';

  const system = [
    options.systemPrompt,
    '',
    'KONTEKS SEKARANG',
    `- Lawan bicara saat ini: ${displayName(options.trigger)}.`,
    '- Balas cuma pesan terakhir dari dia. History dari orang lain cuma background; jangan lanjutkan topik atau penolakan mereka kalau dia tidak menyinggung.',
    '- Kalau dia orang baru dengan topik lain, sambut dia dan jangan bawa topik sebelumnya.',
  ].join('\n');

  const historyIds = new Set(
    options.history.map((message) => message.id).filter((id): id is string => Boolean(id)),
  );

  for (const message of options.replyContext ?? []) {
    if (message.id && historyIds.has(message.id)) {
      continue;
    }

    if (message.author.id === options.botUserId) {
      const content = clampText(message.content, options.messageCharLimit);

      if (content) {
        turns.push({ role: 'assistant', content });
      }

      continue;
    }

    const label = `${displayName(message)}: `;
    const content = clampText(
      message.content,
      Math.max(1, options.messageCharLimit - label.length),
    );

    if (content) {
      turns.push({ role: 'user', content: `${label}${content}` });
    }
  }

  turns.push({
    role: 'user',
    content: `${triggerLabel}${triggerContent}`,
  });

  const selected: ChatTurn[] = [];
  let total = system.length;

  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    const cost = turn.content.length;

    if (total + cost > options.totalCharLimit && selected.length > 0) {
      break;
    }

    selected.unshift(turn);
    total += cost;
  }

  return [{ role: 'system', content: system }, ...selected];
}
