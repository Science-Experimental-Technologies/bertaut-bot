import { Client, Message } from 'discord.js';
import { BotConfig } from '../config/BotConfig';
import { StaffLogger } from '../services/StaffLogger';
import { ChatCompletionClient, RateLimitError } from './OpenAICompatibleClient';
import { FallbackChatClient, TierStats } from './FallbackChatClient';
import { buildPokowiMessages, ChatTurn } from './PokowiPrompt';

export const POKOWI_SYSTEM_PROMPT = [
  'Kamu Pokowi, anak muda yang nongkrong di server Discord BERTAUT. Kamu bukan asisten dan bukan customer service: kamu member paling santai di #general yang kebetulan bot.',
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
  '- Jangan mengaku manusia. Kalau ditanya: "gw bot sih wkwk".',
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
  'pokowi: bot sih wkwk, tapi vibesnya manusia kan 😌',
].join('\n');

const DISCORD_REPLY_LIMIT = 1900;

export interface PokowiChatStatus {
  enabled: boolean;
  inFlight: boolean;
  lastAttemptAt: number;
  lastReplyAt: number;
  replies: number;
  errors: number;
  tier: TierStats | null;
}

export class PokowiChatService {
  private lastAttemptAt = 0;
  private lastReplyAt = 0;
  private replies = 0;
  private errors = 0;
  private inFlight = false;

  constructor(
    private readonly config: BotConfig,
    private readonly client: Client,
    private readonly ai: ChatCompletionClient,
    private readonly logger: StaffLogger,
  ) {}

  getStatus(): PokowiChatStatus {
    return {
      enabled: this.config.pokowiEnabled,
      inFlight: this.inFlight,
      lastAttemptAt: this.lastAttemptAt,
      lastReplyAt: this.lastReplyAt,
      replies: this.replies,
      errors: this.errors,
      tier: this.ai instanceof FallbackChatClient ? this.ai.getStats() : null,
    };
  }

  async handle(message: Message): Promise<void> {
    if (!this.config.pokowiEnabled) {
      return;
    }

    if (message.author.bot || message.channelId !== this.config.pokowiChannelId) {
      return;
    }

    if (!this.matchesPrefix(message.content)) {
      return;
    }

    const now = Date.now();

    if (this.inFlight || now - this.lastAttemptAt < this.config.pokowiCooldownMs) {
      await message.react('⏳').catch(() => {});
      return;
    }

    this.lastAttemptAt = now;
    this.inFlight = true;

    let stopTyping: () => void = () => {};

    try {
      stopTyping = startTypingKeepAlive(message.channel);

      const history = await this.fetchHistory(message);
      const messages: ChatTurn[] = buildPokowiMessages({
        history,
        trigger: message,
        botUserId: this.client.user?.id ?? '',
        prefix: this.config.pokowiPrefix,
        systemPrompt: POKOWI_SYSTEM_PROMPT,
        messageCharLimit: this.config.pokowiMessageCharLimit,
        totalCharLimit: this.config.pokowiTotalCharLimit,
      });

      const answer = await this.ai.complete({
        model: this.config.pokowiModel,
        messages,
        maxTokens: this.config.pokowiMaxTokens,
        temperature: 0.8,
      });

      if (!answer) {
        return;
      }

      await this.sendAnswer(message, truncateReply(answer));

      this.replies += 1;
      this.lastReplyAt = Date.now();
    } catch (error) {
      if (error instanceof RateLimitError) {
        return;
      }

      this.errors += 1;
      console.error('Pokowi chat failed:', error);
      await this.logger
        .log('⚠️ Pokowi error', `Gagal menjawab di <#${message.channelId}>.`, [
          {
            name: 'Error',
            value: truncateReply(error instanceof Error ? error.message : String(error)),
          },
        ])
        .catch(() => {});
    } finally {
      stopTyping();
      this.inFlight = false;
    }
  }

  private async sendAnswer(message: Message, content: string): Promise<void> {
    try {
      await message.reply({
        content,
        allowedMentions: { parse: [], repliedUser: false },
      });
      return;
    } catch (error) {
      // The trigger message can be deleted while the model is still thinking.
      if (!isUnknownMessageReference(error)) {
        throw error;
      }
    }

    if (!message.channel.isTextBased() || !('send' in message.channel)) {
      return;
    }

    await message.channel.send({ content, allowedMentions: { parse: [] } });
  }

  private matchesPrefix(content: string): boolean {
    const prefix = this.config.pokowiPrefix;
    const pattern = new RegExp(`^\\s*${escapeRegExp(prefix)}\\b`, 'i');
    return pattern.test(content);
  }

  private async fetchHistory(trigger: Message): Promise<Message[]> {
    const channel = trigger.channel;

    if (!('messages' in channel)) {
      return [];
    }

    const limit = Math.max(1, this.config.pokowiMemoryLimit - 1);
    const fetched = await channel.messages.fetch({ limit, before: trigger.id });

    return [...fetched.values()].reverse();
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const TYPING_REFRESH_MS = 8000;

function startTypingKeepAlive(channel: Message['channel']): () => void {
  if (!channel.isTextBased() || !('sendTyping' in channel)) {
    return () => {};
  }

  const target = channel;
  const ping = () => {
    void target.sendTyping().catch(() => {});
  };

  ping();
  const timer = setInterval(ping, TYPING_REFRESH_MS);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return () => clearInterval(timer);
}

function isUnknownMessageReference(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const code = (error as { code?: number }).code;

  return (
    (code === 50035 || code === 10008) &&
    /MESSAGE_REFERENCE_UNKNOWN_MESSAGE|Unknown Message/i.test(error.message)
  );
}

function truncateReply(value: string): string {
  const text = value.trim();

  if (text.length <= DISCORD_REPLY_LIMIT) {
    return text;
  }

  return `${text.slice(0, DISCORD_REPLY_LIMIT - 1).trimEnd()}…`;
}
