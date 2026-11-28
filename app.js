// Renders tabs, holographic project cards and the in-site detail view from data/repos.json.
// URLs: #plugins (a tab), #app/G-Master (an app's details, deep-linkable; Back closes it).
const tabsEl = document.querySelector('.tabs');
const grid = document.querySelector('.grid');
const dlg = document.querySelector('.detail');
const panel = dlg.querySelector('.detail-panel');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
const baseTitle = document.title;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const date = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const mb = (bytes) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`);
const ext = (url) => `href="${esc(url)}" target="_blank" rel="noopener"`;
const appHash = (p) => `#app/${encodeURIComponent(p.name)}`;

// Pointer position drives the hero wordmark's 3D rotation axes (Tilt Prism XROT/YROT).
if (!reduced) {
  const root = document.documentElement.style;
  addEventListener('pointermove', (e) => {
    const px = (e.clientX / innerWidth) * 2 - 1;
    const py = (e.clientY / innerHeight) * 2 - 1;
    root.setProperty('--px', px.toFixed(3));
    root.setProperty('--xrot', (py * -40).toFixed(1));
    root.setProperty('--yrot', (px * 40).toFixed(1));
  });
}

let data;
try {
  data = await (await fetch('data/repos.json')).json();
} catch {
  grid.innerHTML = `<p class="empty">Projects could not be loaded. See them all on <a href="https://github.com/DakaGoa?tab=repositories">GitHub</a>.</p>`;
  throw new Error('data/repos.json missing: run scripts/fetch-repos.mjs');
}

document.querySelector('.refreshed').textContent = `, refreshed ${date(data.generatedAt)}`;

const tabs = [{ id: 'all', label: 'All' }, ...data.tabs].map((t) => ({
  ...t,
  items: t.id === 'all' ? data.projects : data.projects.filter((p) => p.tab === t.id),
})).filter((t) => t.items.length);

tabsEl.innerHTML = tabs.map((t) => `
  <button role="tab" id="tab-${t.id}" data-tab="${t.id}" aria-selected="false" tabindex="-1">
    ${esc(t.label)} <span class="count">${t.items.length}</span>
  </button>`).join('');

const mark = (p) => `<span class="shot-mark" aria-hidden="true">${esc(p.name.replace(/^G-/, '').slice(0, 2))}</span>`;
const primary = (p) => {
  const dl = p.release?.download;
  if (dl) return `<a class="btn btn-holo" href="${esc(dl.url)}" title="${esc(dl.name)}, ${mb(dl.size)}">Download ${esc(p.release.tag)}</a>`;
  if (p.homepage) return `<a class="btn btn-holo" ${ext(p.homepage)}>Open site</a>`;
  return '';
};

// ---------- Cards ----------
function card(p, i) {
  const shot = p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)} screenshot" loading="lazy" decoding="async">` : mark(p);
  const meta = [
    p.language && `<span class="lang"><i style="background:${esc(p.language.color)}"></i>${esc(p.language.name)}</span>`,
    `<span>Updated ${date(p.pushedAt)}</span>`,
    p.stars ? `<span>${p.stars} ${p.stars === 1 ? 'star' : 'stars'}</span>` : '',
  ].filter(Boolean).join('');
  return `
  <article class="card${i === 0 ? ' card--lead' : ''}" data-name="${esc(p.name)}" style="--i:${i}">
    <div class="card-inner tilt">
      <figure class="shot">${shot}</figure>
      <div class="card-body">
        <h2 class="card-title">${esc(p.name)}</h2>
        <p class="card-blurb">${esc(p.blurb)}</p>
        <p class="meta">${meta}</p>
        <div class="actions">
          ${primary(p)}
          <a class="btn" href="${appHash(p)}">Details</a>
          <a class="btn" ${ext(p.url)}>Source</a>
        </div>
      </div>
      <span class="foil" aria-hidden="true"></span>
    </div>
  </article>`;
}

let current = '';
function show(id, focus = false) {
  const tab = tabs.find((t) => t.id === id) || tabs[0];
  for (const b of tabsEl.children) {
    const on = b.dataset.tab === tab.id;
    b.setAttribute('aria-selected', on);
    b.tabIndex = on ? 0 : -1;
    if (on) tabsEl.scrollLeft = b.offsetLeft - (tabsEl.clientWidth - b.offsetWidth) / 2; // keep it visible on phones
    if (on && focus) b.focus();
  }
  grid.setAttribute('aria-labelledby', `tab-${tab.id}`);
  grid.innerHTML = tab.items.map(card).join('');
  current = tab.id;
}
function pickTab(id, focus) {
  show(id, focus);
  history.replaceState(null, '', id === 'all' ? location.pathname + location.search : `#${id}`);
}

tabsEl.addEventListener('click', (e) => {
  const b = e.target.closest('[role=tab]');
  if (b) pickTab(b.dataset.tab);
});
tabsEl.addEventListener('keydown', (e) => {
  const keys = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity };
  if (!(e.key in keys)) return;
  e.preventDefault();
  const i = tabs.findIndex((t) => t.id === document.activeElement.dataset.tab);
  const next = Math.abs(keys[e.key]) === Infinity
    ? (keys[e.key] < 0 ? 0 : tabs.length - 1)
    : (i + keys[e.key] + tabs.length) % tabs.length;
  pickTab(tabs[next].id, true);
});
// The whole card opens its details; links and buttons inside it keep their own job.
grid.addEventListener('click', (e) => {
  const c = e.target.closest('.card');
  if (c && !e.target.closest('a, button')) location.hash = `app/${encodeURIComponent(c.dataset.name)}`;
});

// ---------- Detail view ----------
// GitHub renders READMEs with repo-relative paths; point them at the repo and drop GitHub-only chrome.
function prepare(html, repo) {
  const t = document.createElement('template');
  t.innerHTML = html;
  const c = t.content;
  const raw = `https://raw.githubusercontent.com/${data.user.login}/${repo}/HEAD/`;
  const blob = `https://github.com/${data.user.login}/${repo}/blob/HEAD/`;
  c.querySelectorAll('script, style, iframe').forEach((e) => e.remove());
  c.querySelector('h1')?.closest('.markdown-heading')?.remove(); // the header already shows the name
  for (const a of c.querySelectorAll('a.anchor')) {
    a.closest('.markdown-heading')?.querySelector('.heading-element')?.setAttribute('id', a.id);
    a.remove();
  }
  for (const a of c.querySelectorAll('a')) {
    const img = a.querySelector('img');
    if (img && a.getAttribute('href') === img.getAttribute('src')) a.replaceWith(...a.childNodes); // "open image" links
  }
  for (const img of c.querySelectorAll('img[src]')) {
    img.src = new URL(img.getAttribute('src'), raw).href;
    img.loading = 'lazy';
    img.removeAttribute('style');
  }
  for (const a of c.querySelectorAll('a[href]')) {
    const href = a.getAttribute('href');
    if (href.startsWith('#')) continue;
    a.href = new URL(href, blob).href;
    a.target = '_blank';
    a.rel = 'noopener';
  }
  return c;
}

function detailHtml(p) {
  const r = p.release;
  const dl = r?.download;
  const facts = [
    r && ['Version', `${r.tag}, released ${date(r.date)}`],
    ...Object.entries(p.facts || {}),
    p.language && ['Written in', p.language.name],
    p.license && ['License', p.license],
    dl && ['Download size', mb(dl.size)],
    ['First published', date(p.createdAt)],
    ['Last updated', date(p.pushedAt)],
    p.stars && ['Stars on GitHub', p.stars],
  ].filter(Boolean);
  const files = (r?.assets || []).slice().sort((a, b) => /sha256|sums/i.test(a.name) - /sha256|sums/i.test(b.name));
  return `
    <button class="detail-close" type="button" autofocus aria-label="Close ${esc(p.name)} details">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
    <header class="detail-head">
      <div class="gallery">
        <figure class="gallery-main tilt" data-tilt=".45">
          ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)} screenshot">` : mark(p)}
          <span class="foil" aria-hidden="true"></span>
        </figure>
        <div class="thumbs"></div>
      </div>
      <div class="detail-intro">
        <h2 class="detail-title" id="detail-title">${esc(p.name)}</h2>
        <p class="detail-blurb">${esc(p.blurb)}</p>
        <div class="actions">
          ${primary(p)}
          ${dl && p.homepage ? `<a class="btn" ${ext(p.homepage)}>Website</a>` : ''}
          <a class="btn" ${ext(p.url)}>Source</a>
        </div>
      </div>
    </header>
    <div class="detail-body">
      <div class="detail-main">
        <section class="detail-notes" hidden>
          <h3>What’s new in ${esc(r?.tag)}</h3>
          <div class="md"></div>
        </section>
        <section class="detail-readme">
          <h3>About ${esc(p.name)}</h3>
          <div class="md"><p class="loading">Loading details…</p></div>
        </section>
      </div>
      <aside class="detail-side">
        <section>
          <h3>Details</h3>
          <dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        </section>
        ${r ? `
        <section>
          <h3>Downloads</h3>
          <ul class="files">
            ${files.map((f) => `<li><a href="${esc(f.url)}"><span class="file-name">${esc(f.name)}</span><span class="file-size">${mb(f.size)}</span></a></li>`).join('')}
          </ul>
          <a class="side-link" ${ext(r.url)}>Release page on GitHub</a>
        </section>` : ''}
      </aside>
    </div>`;
}

function setMain(src, alt) {
  const fig = panel.querySelector('.gallery-main');
  fig.querySelector('img, .shot-mark')?.remove();
  fig.insertAdjacentHTML('afterbegin', `<img src="${esc(src)}" alt="${esc(alt)}">`);
  for (const t of panel.querySelectorAll('.thumb')) t.setAttribute('aria-pressed', t.dataset.src === src);
}

async function loadDetails(p) {
  const d = await fetch(`data/details/${encodeURIComponent(p.name)}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (dlg.dataset.app !== p.name) return; // another app was opened meanwhile
  const readme = panel.querySelector('.detail-readme .md');
  if (!d) {
    readme.innerHTML = `<p>Details could not be loaded. Reload the page to try again.</p>`;
    return;
  }
  if (d.releaseNotes) {
    const notes = panel.querySelector('.detail-notes');
    notes.querySelector('.md').replaceChildren(prepare(d.releaseNotes, p.name));
    notes.hidden = false;
  }
  if (!d.readme) {
    readme.innerHTML = `<p>${esc(p.blurb)}</p>`;
    return;
  }
  const doc = prepare(d.readme, p.name);
  // Gallery: the card image plus every screenshot in the README (skipping badges, icons and logos).
  const shots = [p.image && { src: p.image, alt: `${p.name} screenshot` }, ...[...doc.querySelectorAll('img')]
    .filter((i) => !/badge|shields\.io|icon|logo|\.svg(\?|$)/i.test(i.src) && !(+i.getAttribute('width') && +i.getAttribute('width') < 300))
    .map((i) => ({ src: i.src, alt: i.alt || `${p.name} image` }))]
    .filter((s, i, all) => s && all.findIndex((x) => x?.src === s.src) === i);
  readme.replaceChildren(doc);
  if (shots.length > 1) {
    panel.querySelector('.thumbs').innerHTML = shots.map((s) => `
      <button class="thumb" type="button" data-src="${esc(s.src)}" data-alt="${esc(s.alt)}" aria-label="Show ${esc(s.alt)}">
        <img src="${esc(s.src)}" alt="" loading="lazy">
      </button>`).join('');
  }
  if (shots.length) setMain(shots[0].src, shots[0].alt);
}

let pushed = false; // the open detail added a history entry, so closing it goes Back
function openDetail(p, fromNav) {
  pushed = fromNav;
  dlg.dataset.app = p.name;
  panel.innerHTML = detailHtml(p);
  document.title = `${p.name} by ${data.user.login}`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  loadDetails(p);
}

dlg.addEventListener('close', () => {
  document.title = baseTitle;
  delete dlg.dataset.app;
  if (!location.hash.startsWith('#app/')) return; // closed by navigation already
  if (pushed) history.back();
  else history.replaceState(null, '', current === 'all' ? location.pathname + location.search : `#${current}`);
  pushed = false;
});
dlg.addEventListener('click', (e) => {
  if (e.target === dlg || e.target.closest('.detail-close')) return dlg.close();
  const thumb = e.target.closest('.thumb');
  if (thumb) return setMain(thumb.dataset.src, thumb.dataset.alt);
  const jump = e.target.closest('.md a[href^="#"]');
  if (jump) {
    e.preventDefault();
    panel.querySelector(`#user-content-${CSS.escape(decodeURIComponent(jump.getAttribute('href').slice(1)))}`)
      ?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  }
});

// ---------- Routing ----------
function route(fromNav) {
  const h = decodeURIComponent(location.hash.slice(1));
  const p = h.startsWith('app/') && data.projects.find((x) => x.name === h.slice(4));
  if (p) {
    if (!current) show('all');
    return openDetail(p, fromNav);
  }
  if (dlg.open) dlg.close();
  const id = tabs.some((t) => t.id === h) ? h : 'all';
  if (id !== current) show(id);
}
addEventListener('hashchange', () => route(true));
route(false);

// ---------- 3D tilt with a holographic foil that follows the pointer ----------
if (finePointer && !reduced) {
  addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('.tilt');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    const k = +(el.dataset.tilt || 1);
    el.style.setProperty('--rx', `${(0.5 - y) * 14 * k}deg`);
    el.style.setProperty('--ry', `${(x - 0.5) * 18 * k}deg`);
    el.style.setProperty('--mx', `${x * 100}%`);
    el.style.setProperty('--my', `${y * 100}%`);
    el.classList.add('is-tilting');
  });
  addEventListener('pointerout', (e) => {
    const el = e.target.closest?.('.tilt');
    if (el && !el.contains(e.relatedTarget)) {
      el.classList.remove('is-tilting');
      el.style.removeProperty('--rx');
      el.style.removeProperty('--ry');
    }
  });
}
