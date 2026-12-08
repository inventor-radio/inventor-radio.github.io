// Локальний перегляд сайту (на GitHub Pages цей файл не потрібен).
//   node server.js          — показує те, що лежить у public/ (як на GitHub Pages)
//   node server.js --demo   — показує тестові треки, без Telegram

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const DEMO = process.argv.includes('--demo');
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.flac': 'audio/flac',
};

function demoPosts() {
  const names = [
    ['Ранковий ефір', 'Редакція', 'Головні новини дня за 20 секунд'],
    ['Інтерв’ю тижня', 'Олена Коваль', 'Розмова про технології та освіту'],
    ['Музична пауза', 'DJ Demo', ''],
    ['Голосова замітка', '', 'Коротке голосове повідомлення'],
    ['Підсумки місяця', 'Редакція', 'Що змінилося за листопад'],
    ['Подкаст #12', 'Андрій Мельник', 'Про штучний інтелект у школі'],
  ];
  const now = Math.floor(Date.now() / 1000);
  return names.map(([title, performer, caption], i) => ({
    id: 100 - i, date: now - i * 86400 - 3600 * (i + 1), kind: i === 3 ? 'voice' : 'audio',
    title, performer, caption, duration: 20, thumb: null, link: null, src: `media/demo-${i}.wav`,
  }));
}

function demoWav(n) {
  const rate = 16000, len = rate * 20;
  const buf = Buffer.alloc(44 + len * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + len * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(len * 2, 40);
  const scale = [0, 2, 4, 7, 9, 12, 9, 7];
  const base = 220 * Math.pow(2, (n % 6) / 12);
  for (let i = 0; i < len; i++) {
    const t = i / rate, step = Math.floor(t * 2), local = t * 2 - step;
    const f = base * Math.pow(2, scale[(step + n) % scale.length] / 12);
    const env = Math.min(1, local * 20) * Math.exp(-local * 3);
    const s = (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t)) * env * 0.35;
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);

  if (DEMO && p === '/data/posts.json') {
    res.writeHead(200, { 'content-type': MIME['.json'] });
    return res.end(JSON.stringify({ channel: 'Демо-канал', demo: true, posts: demoPosts() }));
  }
  let m;
  if (DEMO && (m = p.match(/^\/media\/demo-(\d+)\.wav$/))) {
    const wav = demoWav(Number(m[1]));
    res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length });
    return res.end(wav);
  }

  const file = path.normalize(path.join(PUBLIC_DIR, p.endsWith('/') ? p + 'index.html' : p));
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end('Not found');
  }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const size = fs.statSync(file).size;
  const range = req.headers.range && req.headers.range.match(/bytes=(\d*)-(\d*)/);
  if (range) { // перемотування аудіо
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Number(range[2]) : size - 1;
    res.writeHead(206, { 'content-type': type, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'content-type': type, 'content-length': size, 'accept-ranges': 'bytes' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => {
  console.log(`Сайт: http://localhost:${PORT}${DEMO ? '  (демо-режим)' : ''}`);
});
