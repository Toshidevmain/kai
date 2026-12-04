let CHAPTERS = [];

const views = {
  home: document.getElementById('view-home'),
  toc: document.getElementById('view-toc'),
  reader: document.getElementById('view-reader'),
};

async function loadChapters() {
  try {
    const res = await fetch('/api/chapters');
    if (!res.ok) throw new Error('bad response');
    CHAPTERS = await res.json();
    buildTOC();
    route();
  } catch (e) {
    document.getElementById('tocGrid').innerHTML =
      '<p style="color:#f3e4cf;text-align:center;">The story could not be loaded right now. Please refresh.</p>';
    console.error('Failed to fetch chapters from /api/chapters:', e);
  }
}

function buildTOC() {
  const grid = document.getElementById('tocGrid');
  grid.innerHTML = CHAPTERS.map(c => `
    <button class="toc-item" onclick="location.hash='#ch-${c.n}'">
      <div class="num">Chapter ${c.n}</div>
      <div class="ttl">${c.title}</div>
    </button>
  `).join('');
}

function showChapter(n) {
  const ch = CHAPTERS.find(c => c.n === n);
  if (!ch) { location.hash = '#toc'; return; }
  document.getElementById('chapNum').textContent = 'Chapter ' + ch.n + ' of ' + CHAPTERS.length;
  document.getElementById('chapTitle').textContent = ch.title;
  document.getElementById('chapBody').innerHTML = ch.html;
  const prev = CHAPTERS.find(c => c.n === n - 1);
  const next = CHAPTERS.find(c => c.n === n + 1);
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  prevBtn.disabled = !prev;
  nextBtn.disabled = !next;
  document.getElementById('prevLbl').textContent = prev ? prev.title : '';
  document.getElementById('nextLbl').textContent = next ? next.title : 'The End';
  prevBtn.onclick = () => { if (prev) location.hash = '#ch-' + prev.n; };
  nextBtn.onclick = () => { if (next) location.hash = '#ch-' + next.n; };
  window.scrollTo({ top: 0, behavior: 'instant' });
  updateProgress();
}

function updateProgress() {
  const bar = document.getElementById('progressBar');
  if (views.reader.classList.contains('hidden')) { bar.style.width = '0%'; return; }
  const h = document.documentElement;
  const scrollTop = h.scrollTop || document.body.scrollTop;
  const scrollH = (h.scrollHeight || document.body.scrollHeight) - h.clientHeight;
  const pct = scrollH > 0 ? Math.min(100, (scrollTop / scrollH) * 100) : 0;
  bar.style.width = pct + '%';
}
window.addEventListener('scroll', updateProgress, { passive: true });

function route() {
  const hash = location.hash.replace('#', '') || 'home';
  Object.values(views).forEach(v => v.classList.add('hidden'));
  let active = views.home;
  if (hash === 'home') {
    active = views.home;
  } else if (hash === 'toc') {
    active = views.toc;
    window.scrollTo(0, 0);
  } else if (hash.startsWith('ch-')) {
    const n = parseInt(hash.split('-')[1], 10);
    active = views.reader;
    if (CHAPTERS.length) showChapter(n);
  }
  active.classList.remove('hidden');
  active.classList.add('view-entering');
  requestAnimationFrame(() => requestAnimationFrame(() => active.classList.remove('view-entering')));
  initReveal();
}
window.addEventListener('hashchange', route);

// Gently fades in the homepage's About and Featured panels as they scroll into view.
let revealObserver;
function initReveal() {
  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll('.reveal').forEach(el => el.classList.add('in-view'));
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => { if (entry.isIntersecting) entry.target.classList.add('in-view'); });
    }, { threshold: 0.15 });
  }
  document.querySelectorAll('.reveal:not(.in-view)').forEach(el => revealObserver.observe(el));
}

const themeBtn = document.getElementById('themeBtn');
themeBtn.addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('kaiii-theme', next); } catch (e) {}
});
try {
  const saved = localStorage.getItem('kaiii-theme');
  if (saved) document.documentElement.setAttribute('data-theme', saved);
} catch (e) {}

loadChapters();