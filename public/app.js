(() => {
  const $ = id => document.getElementById(id);
  const audio = new Audio();
  audio.preload = 'metadata';

  let posts = [];
  let current = -1;       // індекс у posts
  let currentKey = null;  // src поточного треку, щоб не губити його при оновленні списку
  let seeking = false;
  const SHAPES = ['s-wave', 's-ring', 's-star', 's-half']; // фігури бренду для пунктів плейлиста

  const fmtTime = s => {
    if (!isFinite(s) || s < 0) s = 0;
    s = Math.floor(s);
    const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };
  const fmtDate = ts => new Date(ts * 1000).toLocaleString('uk-UA', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
  const setFill = (el, frac) => el.style.setProperty('--p', `${Math.max(0, Math.min(1, frac)) * 100}%`);

  // ---------- дані ----------
  async function load() {
    try {
      // відносний шлях — працює і на localhost, і на username.github.io/repo/
      const r = await fetch(`data/posts.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = await r.json();
      $('channel').textContent = data.channel || 'Аудіо ліцею Inventor';
      $('demo-badge').hidden = !data.demo;
      const firstLoad = current === -1;
      const wasLatest = current === 0 && audio.paused;
      posts = data.posts || [];
      $('empty').hidden = posts.length > 0;
      document.body.classList.toggle('no-posts', !posts.length);
      if (!posts.length) $('title').textContent = 'Скоро тут з’явиться перший випуск';
      $('count').textContent = posts.length ? `${posts.length} записів` : '';

      if (firstLoad || (wasLatest && posts[0] && posts[0].src !== currentKey)) {
        if (posts.length) select(0, false);
      } else {
        current = posts.findIndex(p => p.src === currentKey);
      }
      renderList();
    } catch (e) {
      console.error(e);
      $('channel').textContent = 'Не вдалося завантажити пости';
    }
  }

  // ---------- плеєр ----------
  function select(i, autoplay = true) {
    const p = posts[i];
    if (!p) return;
    current = i;
    currentKey = p.src;
    audio.src = p.src;
    if (autoplay) audio.play().catch(() => {});

    $('hero-label').textContent = i === 0 ? 'Останній випуск' : 'Зараз у плеєрі';
    $('title').textContent = p.title;
    $('performer').textContent = p.performer || '';
    $('caption').textContent = p.caption || '';
    $('date').textContent = fmtDate(p.date);
    const link = $('tg-link');
    link.hidden = !p.link;
    if (p.link) link.href = p.link;
    const img = $('cover-img');
    img.hidden = !p.thumb;
    if (p.thumb) img.src = p.thumb; else img.removeAttribute('src');
    $('cur').textContent = '0:00';
    $('dur').textContent = fmtTime(p.duration);
    setFill($('seek'), 0); $('seek').value = 0;
    document.title = `${p.title} — ${$('channel').textContent}`;

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: p.title, artist: p.performer || $('channel').textContent,
        artwork: p.thumb ? [{ src: p.thumb }] : [],
      });
    }
    updateNav();
    renderList();
  }

  function toggle(i) {
    if (i === current) audio.paused ? audio.play() : audio.pause();
    else select(i, true);
  }

  function updateNav() {
    $('prev').disabled = current <= 0;
    $('next').disabled = current < 0 || current >= posts.length - 1;
  }

  function renderList() {
    const ol = $('playlist');
    ol.innerHTML = '';
    posts.forEach((p, i) => {
      const li = document.createElement('li');
      li.className = 'item' + (i === current ? ' active' : '') + (i === current && !audio.paused ? ' on' : '');
      li.innerHTML = `
        <svg class="ico" aria-hidden="true"><use href="#${SHAPES[i % SHAPES.length]}"/></svg>
        <div class="t"><div class="name"></div><div class="sub"></div></div>
        <span class="d"></span>
        <button class="btn" aria-label="Відтворити">
          <svg class="i-play" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
          <svg class="i-pause" viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>
        </button>`;
      li.querySelector('.name').textContent = p.title;
      li.querySelector('.sub').textContent =
        [p.performer, fmtDate(p.date)].filter(Boolean).join(' · ');
      li.querySelector('.d').textContent = fmtTime(p.duration);
      li.addEventListener('click', () => toggle(i));
      ol.appendChild(li);
    });
    updateNav();
  }

  function syncPlaying() {
    document.body.classList.toggle('playing', !audio.paused);
    document.querySelectorAll('.item').forEach((li, i) =>
      li.classList.toggle('on', i === current && !audio.paused));
    $('play').setAttribute('aria-label', audio.paused ? 'Відтворити' : 'Пауза');
  }

  // ---------- події ----------
  $('play').addEventListener('click', () => {
    if (current < 0) return;
    audio.paused ? audio.play() : audio.pause();
  });
  $('prev').addEventListener('click', () => current > 0 && select(current - 1));
  $('next').addEventListener('click', () => current < posts.length - 1 && select(current + 1));

  const seek = $('seek');
  seek.addEventListener('input', () => {
    seeking = true;
    const d = audio.duration || posts[current]?.duration || 0;
    $('cur').textContent = fmtTime(seek.value / 1000 * d);
    setFill(seek, seek.value / 1000);
  });
  seek.addEventListener('change', () => {
    const d = audio.duration;
    if (isFinite(d)) audio.currentTime = seek.value / 1000 * d;
    seeking = false;
  });

  const vol = $('vol');
  vol.addEventListener('input', () => { audio.volume = vol.value; setFill(vol, vol.value); });
  setFill(vol, 1);

  audio.addEventListener('play', syncPlaying);
  audio.addEventListener('pause', syncPlaying);
  audio.addEventListener('loadedmetadata', () => {
    if (isFinite(audio.duration)) $('dur').textContent = fmtTime(audio.duration);
  });
  audio.addEventListener('timeupdate', () => {
    if (seeking) return;
    const d = audio.duration;
    $('cur').textContent = fmtTime(audio.currentTime);
    if (isFinite(d) && d > 0) { seek.value = audio.currentTime / d * 1000; setFill(seek, audio.currentTime / d); }
  });
  audio.addEventListener('ended', () => {
    if (current < posts.length - 1) select(current + 1);
  });

  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', () => audio.play());
    navigator.mediaSession.setActionHandler('pause', () => audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => $('prev').click());
    navigator.mediaSession.setActionHandler('nexttrack', () => $('next').click());
  }

  document.addEventListener('keydown', e => {
    if (e.code === 'Space' && !/INPUT|BUTTON/.test(e.target.tagName)) {
      e.preventDefault(); $('play').click();
    }
  });

  load();
  setInterval(load, 60_000); // перевіряємо нові пости щохвилини
})();
