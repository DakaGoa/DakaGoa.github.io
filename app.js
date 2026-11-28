// Renders tabs and holographic project cards from data/repos.json.
const tabsEl = document.querySelector('.tabs');
const grid = document.querySelector('.grid');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const date = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const mb = (bytes) => `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;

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

function card(p, i) {
  const initials = p.name.replace(/^G-/, '').slice(0, 2);
  const shot = p.image
    ? `<img src="${esc(p.image)}" alt="${esc(p.name)} screenshot" loading="lazy" decoding="async">`
    : `<span class="shot-mark" aria-hidden="true">${esc(initials)}</span>`;
  const dl = p.release?.download;
  const actions = [
    dl && `<a class="btn btn-holo" href="${esc(dl.url)}" title="${esc(dl.name)}, ${mb(dl.size)}">Download ${esc(p.release.tag)}</a>`,
    !dl && p.homepage && `<a class="btn btn-holo" href="${esc(p.homepage)}">Open site</a>`,
    dl && p.homepage && `<a class="btn" href="${esc(p.homepage)}">Website</a>`,
    p.release && `<a class="btn" href="${esc(p.release.url)}">All downloads</a>`,
    `<a class="btn" href="${esc(p.url)}">Source</a>`,
  ].filter(Boolean).join('');
  const meta = [
    p.language && `<span class="lang"><i style="background:${esc(p.language.color)}"></i>${esc(p.language.name)}</span>`,
    `<span>Updated ${date(p.pushedAt)}</span>`,
    p.stars ? `<span>${p.stars} ${p.stars === 1 ? 'star' : 'stars'}</span>` : '',
  ].filter(Boolean).join('');
  return `
  <article class="card${i === 0 ? ' card--lead' : ''}" style="--i:${i}">
    <div class="card-inner">
      <figure class="shot">${shot}</figure>
      <div class="card-body">
        <h2 class="card-title">${esc(p.name)}</h2>
        <p class="card-blurb">${esc(p.blurb)}</p>
        <p class="meta">${meta}</p>
        <div class="actions">${actions}</div>
      </div>
      <span class="foil" aria-hidden="true"></span>
    </div>
  </article>`;
}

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
  if (location.hash.slice(1) !== tab.id && (tab.id !== 'all' || location.hash)) {
    history.replaceState(null, '', tab.id === 'all' ? location.pathname : `#${tab.id}`);
  }
}

tabsEl.addEventListener('click', (e) => {
  const b = e.target.closest('[role=tab]');
  if (b) show(b.dataset.tab);
});
tabsEl.addEventListener('keydown', (e) => {
  const keys = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity };
  if (!(e.key in keys)) return;
  e.preventDefault();
  const i = tabs.findIndex((t) => t.id === document.activeElement.dataset.tab);
  const next = Math.abs(keys[e.key]) === Infinity
    ? (keys[e.key] < 0 ? 0 : tabs.length - 1)
    : (i + keys[e.key] + tabs.length) % tabs.length;
  show(tabs[next].id, true);
});
addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1));

// 3D tilt with a holographic foil that follows the pointer.
if (finePointer && !reduced) {
  grid.addEventListener('pointermove', (e) => {
    const inner = e.target.closest('.card-inner');
    if (!inner) return;
    const r = inner.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    inner.style.setProperty('--rx', `${(0.5 - y) * 14}deg`);
    inner.style.setProperty('--ry', `${(x - 0.5) * 18}deg`);
    inner.style.setProperty('--mx', `${x * 100}%`);
    inner.style.setProperty('--my', `${y * 100}%`);
    inner.classList.add('is-tilting');
  });
  grid.addEventListener('pointerout', (e) => {
    const inner = e.target.closest('.card-inner');
    if (inner && !inner.contains(e.relatedTarget)) {
      inner.classList.remove('is-tilting');
      inner.style.removeProperty('--rx');
      inner.style.removeProperty('--ry');
    }
  });
}
