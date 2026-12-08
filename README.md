# Аудіо ліцею Inventor з Telegram-каналу

Односторінковий адаптивний сайт: зверху плеєр з останнім аудіо-постом каналу, знизу плейлист останніх постів.
Працює безкоштовно на **GitHub Pages**: окремий сервер не потрібен.

## Як це працює

- Кожні ~15 хвилин **GitHub Actions** запускає `scripts/fetch-posts.mjs`. Скрипт питає бота про нові пости,
  завантажує аудіо в `public/media/` і оновлює `public/data/posts.json`.
- **GitHub Pages** публікує папку `public/`, тобто сам сайт.
- Токен бота зберігається в секретах GitHub і на сайт не потрапляє.

## Розміщення на GitHub: покроково

### 1. Бот

1. У Telegram відкрийте @BotFather, надішліть `/newbot` і скопіюйте токен.
2. Додайте бота в канал **адміністратором**.

### 2. Репозиторій

1. Репозиторій `inventor-radio/inventor-radio.github.io` (тип **Public**).
2. **Settings → Secrets and variables → Actions → New repository secret**. Додайте два секрети:
   - `BOT_TOKEN`: токен бота;
   - `CHANNEL`: `@назва_каналу` або числовий id `-100…`.
3. **Settings → Pages → Build and deployment → Source: GitHub Actions**.

### 3. Файли

Завантажте в репозиторій усе з цієї папки, **крім `.env`**:

- `.github/workflows/update.yml`
- `public/` (з `data/posts.json` і `media/.gitkeep`)
- `scripts/fetch-posts.mjs`
- `server.js`, `README.md`, `.gitignore`, `.env.example`

Найпростіше зробити це через **GitHub Desktop**: *File → Add local repository → Publish*.
Через сайт GitHub (**Add file → Upload files**) приховані папки на кшталт `.github` можуть не завантажитися.
Тоді створіть файл вручну: **Add file → Create new file**, назва `.github/workflows/update.yml`, і вставте вміст.

### 4. Запуск

1. Вкладка **Actions** → «Оновлення аудіо з Telegram» → **Run workflow**.
2. Коли з'явиться зелена галочка, сайт буде доступний за адресою https://inventor-radio.github.io/
3. Опублікуйте аудіо в каналі. Воно з'явиться на сайті за 5–20 хвилин або одразу після ручного **Run workflow**.

### 5. Свій домен (за бажанням)

**Settings → Pages → Custom domain**, наприклад `radio.inventorschool.org.ua`.
Адміністратор домену ліцею має додати DNS-запис `CNAME radio → inventor-radio.github.io`.

## Локальний перегляд

```
node server.js --demo   # тестові треки
node server.js          # те, що лежить у public/ (як на GitHub Pages)
node scripts/fetch-posts.mjs   # забрати пости вручну (потрібен .env з BOT_TOKEN і CHANNEL)
```

## Обмеження

- Бот бачить лише пости, опубліковані **після** того, як його додали в канал.
- Файли понад **20 МБ** бот не завантажує, і вони пропускаються.
- На сайті зберігається `MAX_POSTS` останніх аудіо (30, змінюється у `.github/workflows/update.yml`). Старі файли видаляються автоматично.
- Якщо пост видалили в каналі, на сайті він залишиться. Приберіть його з `public/data/posts.json` вручну.
- Не запускайте `fetch-posts.mjs` локально, коли працює GitHub Actions: пости розійдуться між двома копіями.
- Якщо в репозиторії 60 днів немає змін, GitHub може призупинити розклад. Увімкніть його знову у вкладці **Actions**.
- Голосові повідомлення (формат OGG/Opus) можуть не відтворюватися в старих версіях Safari на iPhone.
# inventor-radio.github.io
