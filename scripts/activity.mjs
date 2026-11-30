import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const START = '<!-- ACTIVITY:START -->';
const END = '<!-- ACTIVITY:END -->';
const fmt = n => n.toLocaleString('en-US');
const xml = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));

export function languageFor(filename, config) {
  if (config.ignorePaths.some(pattern => new RegExp(pattern).test(filename))) return null;
  return Object.entries(config.languages).find(([, rule]) =>
    rule.extensions?.includes(extname(filename).toLowerCase()) || rule.filenames?.includes(basename(filename))
  )?.[0] || null;
}

export function summarize(commits, config) {
  const languages = {};
  const repositories = new Set();
  const seen = new Set();
  let counted = 0;
  for (const commit of commits) {
    if (seen.has(commit.sha) || commit.parents.length > 1) continue;
    seen.add(commit.sha);
    counted++;
    repositories.add(commit.repository);
    for (const file of commit.files) {
      const language = languageFor(file.filename, config);
      if (!language) continue;
      languages[language] ||= { additions: 0, deletions: 0, color: config.languages[language].color };
      languages[language].additions += file.additions;
      languages[language].deletions += file.deletions;
    }
  }
  return {
    commits: counted,
    repositories: [...repositories].sort(),
    languages: Object.entries(languages).map(([name, values]) => ({ name, ...values }))
      .sort((a, b) => b.additions - a.additions || a.name.localeCompare(b.name)),
    additions: Object.values(languages).reduce((n, item) => n + item.additions, 0),
    deletions: Object.values(languages).reduce((n, item) => n + item.deletions, 0)
  };
}

export function replaceActivity(readme, content) {
  if (readme.split(START).length !== 2 || readme.split(END).length !== 2 || readme.indexOf(START) > readme.indexOf(END)) {
    throw new Error('README must contain exactly one ordered pair of ACTIVITY markers.');
  }
  return readme.slice(0, readme.indexOf(START) + START.length) + '\n' + content + '\n' + readme.slice(readme.indexOf(END));
}

function activityCard({ title, description, heading, subtitle, rows, empty }) {
  const height = Math.max(152, 92 + rows.length * 42);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="840" height="${height}" viewBox="0 0 840 ${height}" role="img" aria-labelledby="title desc">
  <title id="title">${xml(title)}</title>
  <desc id="desc">${xml(description || empty)}</desc>
  <style>
    .card{fill:#f6f8fa;stroke:#d1d9e0}.text{fill:#1f2328}.muted{fill:#59636e}.track{fill:#d1d9e0}
    text{font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;font-size:13px}
    @media(prefers-color-scheme:dark){.card{fill:#161b22;stroke:#30363d}.text{fill:#e6edf3}.muted{fill:#9198a1}.track{fill:#30363d}}
  </style>
  <rect class="card" x="0.5" y="0.5" width="839" height="${height-1}" rx="10"/>
  <text class="text" x="24" y="32" style="font-size:15px;font-weight:600">${xml(heading)}</text>
  <text class="muted" x="24" y="54">${xml(subtitle)}</text>
  ${rows.length ? rows.join('\n') : `<text class="muted" x="24" y="98">${xml(empty)}</text>`}
</svg>\n`;
}

export function chart(summary) {
  const rows = summary.languages.map((l, i) => {
    const y = 86 + i * 42;
    const pct = summary.additions ? l.additions / summary.additions * 100 : 0;
    const color = /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : '#888888';
    return `<text class="text" x="24" y="${y}">${xml(l.name)}</text>
    <rect class="track" x="150" y="${y-10}" width="420" height="10" rx="5"/>
    <rect x="150" y="${y-10}" width="${(pct*4.2).toFixed(1)}" height="10" rx="5" fill="${color}"/>
    <text class="text" x="596" y="${y}">${pct.toFixed(1)}%</text>
    <text class="muted" x="816" y="${y}" text-anchor="end">+${fmt(l.additions)} / −${fmt(l.deletions)}</text>`;
  });
  return activityCard({
    title: 'Languages in my past seven days of public commits',
    description: summary.languages.map(l => `${l.name}: ${fmt(l.additions)} lines added, ${fmt(l.deletions)} deleted`).join('; '),
    heading: 'Language activity · past 7 days',
    subtitle: 'Share of lines added · deletions tracked separately',
    rows,
    empty: 'No eligible code changes in this period.'
  });
}

export function modelChart({ total, credited, models }) {
  const rows = models.map(({ name, pullRequests }, i) => {
    const y = 86 + i * 42;
    const count = pullRequests.length;
    const width = (count / total * 420).toFixed(1);
    return `<text class="text" x="24" y="${y}">${xml(name)}</text>
    <rect class="track" x="310" y="${y-10}" width="420" height="10" rx="5"/>
    <rect x="310" y="${y-10}" width="${width}" height="10" rx="5" fill="#4f85df"/>
    <text class="text" x="816" y="${y}" text-anchor="end">${fmt(count)}</text>`;
  });
  return activityCard({
    title: 'AI model credits in my past seven days of public pull requests',
    description: models.map(({ name, pullRequests }) => `${name}: ${fmt(pullRequests.length)} PRs`).join('; '),
    heading: 'AI model credits · past 7 days',
    subtitle: `${fmt(credited)} of ${fmt(total)} merged public PRs name an AI model`,
    rows,
    empty: total ? 'No AI models were named in this period’s PR footers.' : 'No public PRs merged in this period.'
  });
}

function modelMarkdown({ models }) {
  if (models.length === 0) return '';
  const rows = models.map(({ name, pullRequests }) => {
    const links = pullRequests.map(({ repository, number }) =>
      `[${repository}#${number}](https://github.com/${repository}/pull/${number})`);
    return `| ${xml(name)} | ${links.join(', ')} |`;
  });
  return `<details>\n<summary>Pull requests by model</summary>\n\n` +
    `| Model | Pull requests |\n| --- | --- |\n${rows.join('\n')}\n\n</details>\n\n`;
}

export function activityMarkdown(summary, since, until) {
  const date = d => new Date(d).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  return `**${fmt(summary.commits)} commits across ${summary.repositories.length} public repositories** · ${fmt(summary.additions)} lines added / ${fmt(summary.deletions)} deleted in tracked languages.\n\n` +
    `![Weekly language activity](assets/weekly-activity.svg)\n\n` +
    `![Weekly AI model credits](assets/weekly-ai-activity.svg)\n\n` +
    modelMarkdown(summary.aiCredits) +
    `<details>\n<summary>How this is measured</summary>\n\n` +
    `Rolling seven-day window: **${date(since)} → ${date(until)}**. Updated daily.\n\n` +
    `My authored, non-merge commits on default branches of public repositories I own, plus any explicitly included public projects. Forks are excluded unless explicitly included. Shared commits are counted once. Commit time determines the window; unmerged branches and coauthor credits are not included.\n\n` +
    `Percentages use **added lines only**. Deletions are shown separately, so large removals don't inflate the language mix. Lockfiles, common generated directories, notebooks, SVGs, and unconfigured file types (including Markdown, JSON, and YAML) are excluded from line counts. Commits and repository totals still include documentation-only activity.\n\n` +
    `AI credits come from the \`Co-Authored-By\` footer in the descriptions of my public PRs merged during the same window. A PR can credit multiple models. A missing credit leaves the model unknown.\n\n` +
    `This is a snapshot of public code changes, not time spent or a measure of proficiency. Imports, formatting, and generated files outside the configured exclusions can affect it.\n\n` +
    `[Collection settings](activity.config.json)\n\n</details>`;
}

export async function pages(path, request) {
  const results = [];
  let url = new URL(path, 'https://api.github.com');
  url.searchParams.set('per_page', '100');
  while (url) {
    if (url.origin !== 'https://api.github.com') throw new Error('Unexpected pagination host.');
    const response = await request(url);
    const data = await response.json();
    results.push(data);
    const next = response.headers.get('link')?.match(/<([^>]+)>; rel="next"/);
    url = next ? new URL(next[1]) : null;
  }
  return results;
}

function modelsInFooter(body) {
  const models = new Map();
  const footer = /^(?:\*\*|__)?co[- ]authored[- ]by(?:\*\*|__)?:\s*(.+)$/i;
  const modelName = /^(?=.*\d)(?:Claude|ChatGPT|GPT|o[1-9]|Gemini|Grok|DeepSeek|Qwen|Llama|Mistral|Codestral|Kimi|MiniMax)(?=[ -]|$|\d)[a-z0-9 ._+()/-]*$/i;
  for (const line of (body ?? '').replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const credit = line.trim().match(footer)?.[1];
    if (!credit) continue;
    for (const value of credit.split(',')) {
      const name = value.trim().replace(/^[*_`]+|[*_`]+$/g, '').trim().replace(/\s+<[^<>]+>$/, '').replace(/\s+/g, ' ');
      if (name.length > 40 || !modelName.test(name)) continue;
      const normalized = name.replace(/^(?:chatgpt|gpt)[ -]?(\d[\d.]*)(?:[ -](sol|astra|terra|luna))?$/i,
        (_, version, variant) => `GPT-${version}${variant ? ` ${variant[0].toUpperCase()}${variant.slice(1).toLowerCase()}` : ''}`);
      models.set(normalized.toLowerCase(), normalized);
    }
  }
  return models;
}

export async function collectModelCredits(config, since, until, request) {
  const day = date => date.toISOString().slice(0, 10);
  const lastDay = day(new Date(until.getTime() - 1));
  const query = new URLSearchParams({ q: `is:pr is:merged is:public author:${config.username} merged:${day(since)}..${lastDay}` });
  const results = await pages(`/search/issues?${query}`, request);
  const matches = new Map(results.flatMap(page => page.items.map(pr => [pr.html_url, pr])));
  if (results.some(page => page.incomplete_results || page.total_count > matches.size)) {
    throw new Error('Incomplete public PR search; refusing to publish partial AI credits.');
  }

  const excluded = new Set(config.excludeRepositories.map(repository => repository.toLowerCase()));
  const models = new Map();
  let total = 0;
  let credited = 0;
  for (const [url, pr] of [...matches].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))) {
    const match = url.match(/^https:\/\/github\.com\/([a-z0-9-]+\/[a-z0-9_.-]+)\/pull\/([1-9]\d*)$/i);
    const merged = Date.parse(pr.pull_request?.merged_at);
    if (!match || !(merged >= since && merged < until)) continue;
    const [, repository, number] = match;
    if (excluded.has(repository.toLowerCase())) continue;
    total++;

    const credits = modelsInFooter(pr.body);
    if (credits.size) credited++;
    for (const [key, name] of credits) {
      if (!models.has(key)) models.set(key, { name, pullRequests: [] });
      models.get(key).pullRequests.push({ repository, number: Number(number) });
    }
  }
  return { total, credited, models: [...models.values()]
    .sort((a, b) => b.pullRequests.length - a.pullRequests.length || a.name.localeCompare(b.name)) };
}

export function completeFiles(details) {
  const files = details.flatMap(d => d.files || []);
  // GitHub caps commit file pagination at 3,000. Fail instead of publishing partial data.
  if (files.length >= 3000 || ['additions', 'deletions'].some(key =>
    files.reduce((n, f) => n + f[key], 0) !== details[0].stats[key]
  )) throw new Error('Incomplete commit diff; refusing to publish partial statistics.');
  return files;
}

export async function collect(config, until, request) {
  const since = new Date(until.getTime() - config.days * 86400000);
  const owned = (await pages(`/users/${config.username}/repos?type=owner`, request)).flat();
  const repositories = new Map(owned.filter(r => !r.private && !r.fork && !r.archived && r.size > 0).map(r => [r.full_name, r]));
  for (const name of config.extraRepositories) {
    const repo = await (await request(new URL(`/repos/${name}`, 'https://api.github.com'))).json();
    if (repo.private || repo.visibility === 'private') throw new Error(`Only public repositories are allowed: ${name}`);
    repositories.set(repo.full_name, repo);
  }
  const commits = [];
  const seen = new Set();
  for (const [name, repo] of repositories) {
    if (config.excludeRepositories.some(r => r.toLowerCase() === name.toLowerCase())) continue;
    const query = new URLSearchParams({author: config.username, sha: repo.default_branch, since: since.toISOString(), until: until.toISOString()});
    const recent = (await pages(`/repos/${name}/commits?${query}`, request)).flat();
    for (const commit of recent) {
      const time = new Date(commit.commit.committer.date);
      if (commit.parents.length > 1 || seen.has(commit.sha) || time < since || time > until ||
          commit.author?.login?.toLowerCase() !== config.username.toLowerCase()) continue;
      seen.add(commit.sha);
      const details = await pages(`/repos/${name}/commits/${commit.sha}`, request);
      commits.push({sha: commit.sha, repository: name, parents: commit.parents, files: completeFiles(details)});
    }
    console.log(`${name}: ${recent.length} candidate commits`);
  }
  return { ...summarize(commits, config), since: since.toISOString(), until: until.toISOString() };
}

async function main() {
  const config = JSON.parse(await readFile(resolve(root, 'activity.config.json'), 'utf8'));
  if (config.days !== 7) throw new Error('This renderer expects a seven-day window.');
  const until = new Date();
  // Use completed UTC days so rerunning a job on the same day produces the same window.
  until.setUTCHours(0, 0, 0, 0);
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || execFileSync('gh', ['auth', 'token'], {encoding:'utf8'}).trim();
  const request = async (url, accessToken = token) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2026-03-10',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
        },
        signal: AbortSignal.timeout(30000)
      });
      if (response.ok) return response;
      if ([429, 502, 503, 504].includes(response.status) && attempt < 2) {
        await new Promise(r => setTimeout(r, 1000 * 2 ** attempt));
        continue;
      }
      throw new Error(`GitHub API ${response.status}: ${url.pathname}. Existing statistics were left unchanged.`);
    }
  };
  const since = new Date(until.getTime() - config.days * 86400000);
  const [commits, aiCredits] = await Promise.all([
    collect(config, until, request),
    // Public search can reach PRs across repositories regardless of the workflow token's scope.
    collectModelCredits(config, since, until, url => request(url, null))
  ]);
  const summary = { ...commits, aiCredits };
  const readme = await readFile(resolve(root, 'README.md'), 'utf8');
  const updated = replaceActivity(readme, activityMarkdown(summary, summary.since, summary.until));
  await mkdir(resolve(root, 'assets'), {recursive:true});
  await writeFile(resolve(root, 'assets/weekly-activity.svg'), chart(summary));
  await writeFile(resolve(root, 'assets/weekly-ai-activity.svg'), modelChart(aiCredits));
  await writeFile(resolve(root, 'assets/weekly-activity.json'), JSON.stringify(summary, null, 2) + '\n');
  await writeFile(resolve(root, 'README.md'), updated);
  console.log(`Updated profile: ${summary.commits} commits, ${summary.repositories.length} repositories.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
