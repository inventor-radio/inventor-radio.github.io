// Забирає нові аудіо-пости з Telegram-каналу через Bot API,
// завантажує файли в public/media і оновлює public/data/posts.json.
// Запускається GitHub Actions за розкладом; можна запустити й локально:
//   node scripts/fetch-posts.mjs        (бере BOT_TOKEN і CHANNEL з .env)

import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadEnv(path.join(ROOT, '.env'));

const BOT_TOKEN = (process.env.BOT_TOKEN || '').trim();
const CHANNEL = (process.env.CHANNEL || '').trim();
const MAX_POSTS = Number(process.env.MAX_POSTS) || 30;
const API_BASE = process.env.TELEGRAM_API || 'https://api.telegram.org';

const STATE_FILE = path.join(ROOT, 'data', 'state.json');          // службове, на сайт не потрапляє
const POSTS_FILE = path.join(ROOT, 'public', 'data', 'posts.json'); // читає сторінка
const MEDIA_DIR = path.join(ROOT, 'public', 'media');

if (!BOT_TOKEN) {
  // не падаємо, щоб сайт усе одно опублікувався (з порожнім списком)
  console.warn('::warning::BOT_TOKEN не задано. Додайте його в Settings → Secrets and variables → Actions.');
  process.exit(0);
}

const readJson = async (f, fallback) => {
  try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return fallback; }
};
const writeJson = async (f, v) => {
  await fs.mkdir(path.dirname(f), { recursive: true });
  await fs.writeFile(f, JSON.stringify(v, null, 2) + '\n');
};

// текст помилки разом із причиною (напр. ENOTFOUND, ECONNRESET)
const describe = e => [e.message, e.cause?.code, e.cause?.message].filter(Boolean).join(' / ');

async function tg(method, params = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(`${API_BASE}/bot${BOT_TOKEN}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
      });
      const j = await r.json();
      if (!j.ok) throw Object.assign(new Error(`${method}: ${j.description}`), { tg: j });
      return j.result;
    } catch (e) {
      if (e.tg) throw e; // Telegram відповів помилкою — повтор не допоможе
      lastErr = e;
      console.warn(`${method}: мережева помилка (${describe(e)}), спроба ${attempt}/3`);
      if (attempt < 3) await new Promise(r => setTimeout(r, 3000 * attempt));
    }
  }
  throw lastErr;
}

async function download(fileId, baseName, fallbackExt) {
  const f = await tg('getFile', { file_id: fileId });
  const ext = path.extname(f.file_path || '').toLowerCase();
  const name = baseName + (EXT_FIX[ext] ?? (ext || fallbackExt));
  const r = await fetch(`${API_BASE}/file/bot${BOT_TOKEN}/${f.file_path}`);
  if (!r.ok) throw new Error(`Не вдалося завантажити файл: HTTP ${r.status}`);
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  await fs.writeFile(path.join(MEDIA_DIR, name), Buffer.from(await r.arrayBuffer()));
  return `media/${name}`;
}
// .oga від Telegram браузери й GitHub Pages краще розуміють як .ogg
const EXT_FIX = { '.oga': '.ogg', '.opus': '.ogg' };

function matchesChannel(chat) {
  if (!CHANNEL) return true;
  const c = CHANNEL.replace(/^@/, '').toLowerCase();
  return String(chat.id) === CHANNEL || (chat.username || '').toLowerCase() === c;
}

function extractAudio(msg) {
  if (msg.audio) return { kind: 'audio', media: msg.audio };
  if (msg.voice) return { kind: 'voice', media: msg.voice };
  const d = msg.document;
  if (d && /^audio\//.test(d.mime_type || '')) return { kind: 'audio', media: d };
  return null;
}

async function main() {
  const state = await readJson(STATE_FILE, { offset: 0 });
  const site = await readJson(POSTS_FILE, { channel: '', posts: [] });
  let posts = site.posts || [];
  let added = 0;

  await tg('deleteWebhook'); // getUpdates не працює, якщо в бота є webhook

  try {
    for (;;) {
      const updates = await tg('getUpdates', {
        offset: state.offset, timeout: 0, limit: 100,
        allowed_updates: ['channel_post', 'edited_channel_post'],
      });
      if (!updates.length) break;

      for (const u of updates) {
        const msg = u.channel_post || u.edited_channel_post;
        if (msg && msg.chat && matchesChannel(msg.chat)) {
          if (msg.chat.title) site.channel = msg.chat.title;
          const found = extractAudio(msg);
          if (found) {
            try {
              if (await upsert(posts, msg, found)) added++;
            } catch (e) {
              if (/too big/i.test(e.message)) {
                console.warn(`Пост ${msg.message_id}: файл більший за 20 МБ — пропускаю.`);
              } else {
                throw e; // offset не зсуваємо — наступний запуск спробує ще раз
              }
            }
          }
        }
        state.offset = u.update_id + 1;
      }
    }
  } finally {
    posts.sort((a, b) => b.date - a.date || b.id - a.id);
    posts = posts.slice(0, MAX_POSTS);
    site.posts = posts;
    site.demo = false;
    await writeJson(POSTS_FILE, site);
    await writeJson(STATE_FILE, state);
    await removeOrphans(posts);
  }
  console.log(`Готово. Нових або змінених аудіо: ${added}. Усього на сайті: ${posts.length}.`);
}

async function upsert(posts, msg, { kind, media }) {
  const key = p => p.chatId === msg.chat.id && p.id === msg.message_id;
  const old = posts.find(key);
  const base = `${String(msg.chat.id).replace('-', '')}-${msg.message_id}`;
  const thumb = media.thumbnail || media.thumb;

  const post = {
    id: msg.message_id,
    chatId: msg.chat.id,
    date: msg.date,
    kind,
    title: media.title || media.file_name?.replace(/\.[^.]+$/, '') || (kind === 'voice' ? 'Голосове повідомлення' : 'Аудіо'),
    performer: media.performer || '',
    caption: msg.caption || '',
    duration: media.duration || 0,
    link: msg.chat.username ? `https://t.me/${msg.chat.username}/${msg.message_id}` : null,
    fileUid: media.file_unique_id,
    src: old?.src,
    thumb: old?.thumb ?? null,
  };

  // файл завантажуємо лише якщо він новий або його замінили при редагуванні
  if (!old || old.fileUid !== media.file_unique_id) {
    post.src = await download(media.file_id, base, kind === 'voice' ? '.ogg' : '.mp3');
    post.thumb = thumb ? await download(thumb.file_id, base + '-cover', '.jpg') : null;
  }

  if (old) posts[posts.indexOf(old)] = post; else posts.push(post);
  console.log(`${old ? 'Оновлено' : 'Додано'}: ${post.title}`);
  return true;
}

// прибирає з public/media файли постів, що випали зі списку
async function removeOrphans(posts) {
  const keep = new Set(posts.flatMap(p => [p.src, p.thumb]).filter(Boolean).map(s => path.basename(s)));
  let files = [];
  try { files = await fs.readdir(MEDIA_DIR); } catch { return; }
  for (const f of files) {
    if (f.startsWith('.') || keep.has(f)) continue;
    await fs.unlink(path.join(MEDIA_DIR, f));
    console.log('Видалено старий файл:', f);
  }
}

function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

main().catch(e => { console.error('Помилка:', describe(e)); process.exit(1); });
