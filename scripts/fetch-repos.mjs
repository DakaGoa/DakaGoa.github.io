// Builds data/repos.json from public GitHub data plus site.config.json.
// Local: GH_TOKEN=$(gh auth token) node scripts/fetch-repos.mjs   (CI passes the workflow token)
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import assert from 'node:assert/strict';

const cfg = JSON.parse(await readFile(new URL('../site.config.json', import.meta.url), 'utf8'));
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!token) throw new Error('Set GH_TOKEN, e.g. GH_TOKEN=$(gh auth token) node scripts/fetch-repos.mjs');

// Best single file for a "Download" button: an installer, then any exe, then an archive/package.
export function pickAsset(assets) {
  const files = assets.filter((a) => !/sha256|sums/i.test(a.name));
  return (
    files.find((a) => /setup.*\.exe$/i.test(a.name)) ||
    files.find((a) => /\.(exe|msi)$/i.test(a.name)) ||
    files.find((a) => /\.(zip|apk|dmg)$/i.test(a.name)) ||
    null
  );
}

export function tabFor(repo, topics) {
  const set = cfg.repos[repo.name]?.tab;
  if (set) return set;
  const text = `${topics.join(' ')} ${repo.description || ''}`;
  return cfg.tabs.find((t) => t.match && new RegExp(t.match, 'i').test(text))?.id || cfg.defaultTab;
}

assert.equal(pickAsset([{ name: 'A.zip' }, { name: 'SHA256SUMS.txt' }, { name: 'A-Setup-1.0.exe' }]).name, 'A-Setup-1.0.exe');
assert.equal(pickAsset([{ name: 'A-win64.zip' }]).name, 'A-win64.zip');
assert.equal(pickAsset([{ name: 'SHA256SUMS.txt' }]), null);
assert.equal(tabFor({ name: 'NewSynth', description: 'A VST3 synth' }, []), 'plugins');
assert.equal(tabFor({ name: 'NewThing', description: 'Something' }, []), cfg.defaultTab);

const query = `query($login: String!) {
  user(login: $login) {
    name login url
    repositories(first: 100, privacy: PUBLIC, ownerAffiliations: OWNER, isFork: false,
                 orderBy: { field: PUSHED_AT, direction: DESC }) {
      nodes {
        name description url homepageUrl stargazerCount pushedAt createdAt isArchived
        primaryLanguage { name color }
        licenseInfo { name spdxId }
        repositoryTopics(first: 20) { nodes { topic { name } } }
        latestRelease {
          tagName publishedAt url descriptionHTML
          releaseAssets(first: 50) { nodes { name downloadUrl size downloadCount } }
        }
      }
    }
  }
}`;

const headers = { Authorization: `bearer ${token}`, 'User-Agent': 'portfolio-site-builder' };
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query, variables: { login: cfg.user } }),
});
const json = await res.json();
if (!res.ok || json.errors) throw new Error(`GitHub API: ${JSON.stringify(json.errors || json)}`);
const user = json.data.user;

const raw = (repo, path) => (/^https?:/.test(path) ? path : `https://raw.githubusercontent.com/${cfg.user}/${repo}/HEAD/${path}`);

const repos = user.repositories.nodes.filter((r) => !cfg.hide.includes(r.name));

const projects = repos.map((r) => {
  const extra = cfg.repos[r.name] || {};
  const topics = r.repositoryTopics.nodes.map((n) => n.topic.name);
  const rel = r.latestRelease;
  const asset = rel && pickAsset(rel.releaseAssets.nodes);
  return {
    name: r.name,
    tab: tabFor(r, topics),
    blurb: extra.blurb || r.description || '',
    url: r.url,
    homepage: extra.homepage || r.homepageUrl || null,
    image: extra.image ? raw(r.name, extra.image) : null,
    facts: extra.facts || {},
    stars: r.stargazerCount,
    pushedAt: r.pushedAt,
    createdAt: r.createdAt,
    archived: r.isArchived,
    language: r.primaryLanguage,
    license: r.licenseInfo && (r.licenseInfo.spdxId === 'NOASSERTION' ? 'Custom license' : r.licenseInfo.name),
    release: rel && {
      tag: rel.tagName,
      date: rel.publishedAt,
      url: rel.url,
      download: asset && { name: asset.name, url: asset.downloadUrl, size: asset.size },
      assets: rel.releaseAssets.nodes.map((a) => ({ name: a.name, url: a.downloadUrl, size: a.size, downloads: a.downloadCount })),
    },
  };
});

// Heavy HTML (README rendered by GitHub, release notes) goes in one file per app, loaded when it is opened.
const detailsDir = new URL('../data/details/', import.meta.url);
await rm(detailsDir, { recursive: true, force: true });
await mkdir(detailsDir, { recursive: true });
await Promise.all(repos.map(async (r) => {
  const res = await fetch(`https://api.github.com/repos/${cfg.user}/${r.name}/readme`, {
    headers: { ...headers, Accept: 'application/vnd.github.html' },
  });
  if (!res.ok && res.status !== 404) throw new Error(`README of ${r.name}: HTTP ${res.status}`);
  const details = { readme: res.ok ? await res.text() : null, releaseNotes: r.latestRelease?.descriptionHTML || null };
  await writeFile(new URL(`${encodeURIComponent(r.name)}.json`, detailsDir), JSON.stringify(details) + '\n');
}));

const out = {
  generatedAt: new Date().toISOString(),
  user: { name: user.name, login: user.login, url: user.url },
  tabs: cfg.tabs.map(({ id, label }) => ({ id, label })),
  projects,
};
await writeFile(new URL('../data/repos.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(`Wrote ${projects.length} projects to data/repos.json`);
