/* KAIII — routing, chapter rendering, reading progress, text size and theme. */
const $ = id => document.getElementById(id);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const SITE_TITLE = 'Parallel Love — a novel by Kaiii';
const WORDS_PER_MINUTE = 220;

let CHAPTERS = [];
let currentChapter = 0;

// ---------- saved preferences and progress (all optional; the site works without storage) ----------
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* ignore */ } },
};
const readSet = () => new Set(store.get('kaiii-read', []));
const markRead = n => { const s = readSet(); if (!s.has(n)) { s.add(n); store.set('kaiii-read', [...s]); refreshProgressUI(); } };

const minutesFor = ch => Math.max(1, Math.round(ch.html.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length / WORDS_PER_MINUTE));
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- load ----------
async function loadChapters() {
  try {
    const res = await fetch('/api/chapters');
    if (!res.ok) throw new Error('bad response ' + res.status);
    CHAPTERS = await res.json();
    buildChapterList();
    refreshProgressUI();
    route();
  } catch (e) {
    console.error('Failed to fetch chapters from /api/chapters:', e);
    $('tocGrid').innerHTML = '<li class="chapter-error">The story could not be loaded. Check your connection, then <button class="btn btn-outline" type="button" id="retryBtn">Try again</button></li>';
    $('retryBtn').addEventListener('click', loadChapters);
  }
}

function buildChapterList() {
  $('tocGrid').innerHTML = CHAPTERS.map(c => `
    <li><a href="#ch-${c.n}" data-n="${c.n}">
      <span class="cnum">${c.n}</span>
      <span class="ctitle">${escapeHtml(c.title)}</span>
      <span class="cmeta"><span>${minutesFor(c)} min</span></span>
    </a></li>`).join('');
  const total = CHAPTERS.reduce((sum, c) => sum + minutesFor(c), 0);
  $('factChapters').textContent = CHAPTERS.length + ' chapters';
  $('factTime').textContent = 'About ' + total + ' minutes';
  $('chaptersTitle').textContent = (CHAPTERS.length === 12 ? 'Twelve' : CHAPTERS.length) + ' chapters';
}

const CHECK = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

// reflects what the visitor has read: check marks, the note above the list, and the "Continue" button
function refreshProgressUI() {
  if (!CHAPTERS.length) return;
  const done = readSet();
  document.querySelectorAll('#tocGrid a').forEach(a => {
    const n = +a.dataset.n, isRead = done.has(n), meta = a.querySelector('.cmeta');
    a.classList.toggle('is-read', isRead);
    a.setAttribute('aria-label', 'Chapter ' + n + ': ' + CHAPTERS[n - 1].title + (isRead ? ', read' : ''));
    meta.innerHTML = '<span>' + minutesFor(CHAPTERS[n - 1]) + ' min</span>' + (isRead ? CHECK : '');
  });
  const count = [...done].filter(n => n >= 1 && n <= CHAPTERS.length).length;
  $('progressNote').textContent = count ? 'You have read ' + count + ' of ' + CHAPTERS.length + '.' : 'Read them in order, or jump to any chapter.';

  const last = store.get('kaiii-last', 0), btn = $('continueBtn'), start = $('startBtn');
  if (last >= 1 && last <= CHAPTERS.length) {
    btn.hidden = false; btn.href = '#ch-' + last; btn.textContent = 'Continue with chapter ' + last;
    start.textContent = 'Start from the beginning';
    start.classList.replace('btn-primary', 'btn-outline');
    btn.classList.replace('btn-outline', 'btn-primary');
  }
}

// ---------- reader ----------
function showChapter(n) {
  const ch = CHAPTERS.find(c => c.n === n);
  if (!ch) { location.hash = '#chapters'; return; }
  currentChapter = n;
  $('chapNum').textContent = 'Chapter ' + ch.n + ' of ' + CHAPTERS.length;
  $('chapTitle').textContent = ch.title;
  $('chapMeta').textContent = minutesFor(ch) + ' minute read';
  $('chapBody').innerHTML = ch.html;
  const prev = CHAPTERS.find(c => c.n === n - 1), next = CHAPTERS.find(c => c.n === n + 1);
  const prevBtn = $('prevBtn'), nextBtn = $('nextBtn');
  prevBtn.disabled = !prev; nextBtn.disabled = !next;
  $('prevLbl').textContent = prev ? prev.title : 'This is the first chapter';
  $('nextLbl').textContent = next ? next.title : 'You have reached the end';
  prevBtn.onclick = () => { if (prev) location.hash = '#ch-' + prev.n; };
  nextBtn.onclick = () => { if (next) location.hash = '#ch-' + next.n; };
  document.title = 'Chapter ' + ch.n + ': ' + ch.title + ' — Parallel Love';
  store.set('kaiii-last', n);
  window.scrollTo({ top: 0, behavior: 'auto' });
  $('chapTitle').focus({ preventScroll: true });
  requestAnimationFrame(updateProgress);
  refreshProgressUI();
}

function updateProgress() {
  const bar = $('progressBar');
  if (!currentChapter || $('view-reader').classList.contains('hidden')) { bar.style.width = '0%'; return; }
  const h = document.documentElement, scrollable = h.scrollHeight - h.clientHeight;
  const pct = scrollable > 0 ? Math.min(100, (h.scrollTop / scrollable) * 100) : 100;
  bar.style.width = pct + '%';
  if (pct >= 92) markRead(currentChapter);
}
addEventListener('scroll', updateProgress, { passive: true });

// ---------- routing: home sections are anchors on one page; chapters are their own view ----------
const HOME_ANCHORS = { home: 'top', novel: 'novel', chapters: 'chapters', toc: 'chapters', writer: 'writer' };

function route() {
  const hash = decodeURIComponent(location.hash.slice(1)) || 'home';
  const m = /^ch-(\d+)$/.exec(hash);
  const reader = $('view-reader'), home = $('view-home');
  if (m) {
    if (!CHAPTERS.length) return;
    home.classList.add('hidden'); reader.classList.remove('hidden');
    showChapter(parseInt(m[1], 10));
    return;
  }
  currentChapter = 0;
  reader.classList.add('hidden'); home.classList.remove('hidden');
  document.title = SITE_TITLE;
  updateProgress();
  const target = $(HOME_ANCHORS[hash] || 'top');
  requestAnimationFrame(() => {
    if (hash === 'home' || !HOME_ANCHORS[hash]) window.scrollTo({ top: 0, behavior: 'auto' });
    else target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  });
}
addEventListener('hashchange', route);

// ---------- reading text size ----------
const SIZES = [1.05, 1.15, 1.25, 1.4, 1.55];
let sizeIdx = Math.min(SIZES.length - 1, Math.max(0, store.get('kaiii-size', 2)));
function applySize() {
  document.documentElement.style.setProperty('--read-size', SIZES[sizeIdx] + 'rem');
  $('sizeDown').disabled = sizeIdx === 0;
  $('sizeUp').disabled = sizeIdx === SIZES.length - 1;
  store.set('kaiii-size', sizeIdx);
}
$('sizeDown').addEventListener('click', () => { if (sizeIdx > 0) { sizeIdx--; applySize(); } });
$('sizeUp').addEventListener('click', () => { if (sizeIdx < SIZES.length - 1) { sizeIdx++; applySize(); } });
applySize();

// ---------- theme ----------
const themeBtn = $('themeBtn');
function syncThemeLabel() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  document.querySelector('meta[name="theme-color"]').setAttribute('content', dark ? '#08191c' : '#08191c');
}
themeBtn.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  store.set('kaiii-theme', next);
  syncThemeLabel();
});
syncThemeLabel();

loadChapters();
