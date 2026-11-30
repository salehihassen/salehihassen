import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { summarize, replaceActivity, chart, activityMarkdown, modelChart, languageFor, pages, completeFiles, collect, collectModelCredits } from '../scripts/activity.mjs';

const config = JSON.parse(await readFile(new URL('../activity.config.json', import.meta.url), 'utf8'));
const file = (filename, additions, deletions) => ({filename, additions, deletions});
const commit = (sha, files, parents = [{}], repository = 'salehihassen/example') => ({sha, files, parents, repository});

test('large removals stay separate from language share; merges and repeated SHAs are excluded', () => {
  const addition = commit('one', [file('app.py', 100, 2)]);
  const summary = summarize([
    addition,
    {...addition, repository:'upstream/example'},
    commit('two', [file('old.js', 0, 50000)]),
    commit('merge', [file('app.py', 900, 0)], [{}, {}]),
    commit('docs', [file('README.md', 400, 0)])
  ], config);
  assert.equal(summary.additions, 100);
  assert.equal(summary.deletions, 50002);
  assert.equal(summary.commits, 3);
  assert.equal(summary.repositories.length, 1);
  assert.equal(summary.languages.find(l => l.name === 'JavaScript').additions, 0);
  assert.match(chart(summary), /100\.0%/);
  assert.match(chart(summary), /0\.0%/);
});

test('lockfiles, generated paths, and unmapped files are omitted; filename and extension rules work', () => {
  for (const name of ['package-lock.json','flake.lock','dist/bundle.js','x/node_modules/a.ts','src/_generated/api.ts','x.min.js','README.md','compose.yaml']) {
    assert.equal(languageFor(name, config), null, name);
  }
  assert.equal(languageFor('nested/Dockerfile', config), 'Dockerfile');
  assert.equal(languageFor('APP.PY', config), 'Python');
  assert.equal(languageFor('configuration.nix', config), 'Nix');
});

test('manual README content survives replacement; malformed marker pairs fail', () => {
  const before = 'Introduction\n<!-- ACTIVITY:START -->\nold\n<!-- ACTIVITY:END -->\nMy projects';
  const updated = replaceActivity(before, 'new');
  assert.equal(updated, before.replace('\nold\n', '\nnew\n'));
  assert.equal(replaceActivity(updated, 'new'), updated);
  for (const malformed of ['', '<!-- ACTIVITY:START -->', '<!-- ACTIVITY:END --><!-- ACTIVITY:START -->', before + '<!-- ACTIVITY:END -->']) {
    assert.throws(() => replaceActivity(malformed, 'new'));
  }
});

test('zero activity and deletion-only weeks render without NaN or invented activity', () => {
  assert.match(chart(summarize([], config)), /No eligible code changes/);
  const output = chart(summarize([commit('one', [file('app.py', 0, 42)])], config));
  assert.match(output, /0\.0%/);
  assert.doesNotMatch(output, /NaN|Infinity/);
});

test('chart safely escapes language names and rejects arbitrary color attributes', () => {
  const output = chart({additions:1, languages:[{name:'<script>',additions:1,deletions:0,color:'red" onload="bad'}]});
  assert.match(output, /&lt;script&gt;/);
  assert.doesNotMatch(output, /<script>|onload=/);
});

test('API pagination follows next links and refuses other hosts', async () => {
  let calls = 0;
  const result = await pages('/repos/a/b/commits', async url => {
    calls++;
    assert.equal(url.searchParams.get('per_page'), '100');
    return new Response(JSON.stringify([calls]), {headers: calls === 1 ? {link:'<https://api.github.com/repos/a/b/commits?per_page=100&page=2>; rel="next"'} : {}});
  });
  assert.deepEqual(result, [[1], [2]]);
  await assert.rejects(pages('/repos/a/b/commits', async () => new Response('[]', {
    headers: {link:'<https://example.com/token-leak>; rel="next"'}
  })), /pagination host/);
});

test('weekly PR credits use description footers and count each model once per PR', async () => {
  const since = new Date('2026-11-23T00:00:00Z');
  const until = new Date('2026-11-30T00:00:00Z');
  const pr = (repository, number, body, merged = '2026-11-28T16:00:00Z') => ({
    html_url: `https://github.com/${repository}/pull/${number}`,
    pull_request: { merged_at: merged },
    body
  });
  const results = [
    pr('owner/repo', 1, '**Co-Authored-By**: Claude Opus 5.5, gpt-6.1-sol\r\nCo-Authored by: Chatgpt 6.1 Sol'),
    pr('owner/repo', 2, 'Co authored by: GPT-6.1 Sol'),
    pr('owner/repo', 3, '<!--\nCo-Authored-By: Claude Opus 5.5\n-->\nGenerated with Claude Code\nCo-Authored-By: Jane Doe'),
    pr('owner/repo', 4, 'Co-Authored-By: GPT-6.1 Sol', until.toISOString()),
    pr('salehihassen/salehihassen', 1, 'Co-Authored-By: Claude Opus 5.5')
  ];
  const credits = await collectModelCredits(config, since, until, async url => {
    assert.equal(url.pathname, '/search/issues');
    assert.equal(url.searchParams.get('q'), 'is:pr is:merged is:public author:salehihassen merged:2026-11-23..2026-11-29');
    return Response.json({ total_count: results.length, incomplete_results: false, items: results });
  });
  assert.deepEqual(credits, {
    total: 3, credited: 2,
    models: [
      { name: 'GPT-6.1 Sol', pullRequests: [{ repository: 'owner/repo', number: 1 }, { repository: 'owner/repo', number: 2 }] },
      { name: 'Claude Opus 5.5', pullRequests: [{ repository: 'owner/repo', number: 1 }] }
    ]
  });
  const markdown = activityMarkdown({ ...summarize([], config), aiCredits: credits }, since, until);
  assert.match(markdown, /weekly-activity\.svg[\s\S]+weekly-ai-activity\.svg[\s\S]+https:\/\/github\.com\/owner\/repo\/pull\/1/);
  assert.match(modelChart(credits), /2 of 3 merged public PRs/);
  assert.match(modelChart({ total: 1, credited: 0, models: [] }), /No AI models were named/);
  await assert.rejects(collectModelCredits(config, since, until, async () =>
    Response.json({ total_count: 1, incomplete_results: true, items: [] })), /Incomplete public PR search/);
});

test('partial or capped commit diffs fail instead of generating misleading totals', () => {
  assert.equal(completeFiles([{stats:{additions:5,deletions:3},files:[file('a.py',2,1)]}, {files:[file('b.py',3,2)]}]).length, 2);
  assert.throws(() => completeFiles([{stats:{additions:100,deletions:0},files:[file('a.py',1,0)]}]), /Incomplete/);
  assert.throws(() => completeFiles([{stats:{additions:0,deletions:0},files:Array.from({length:3000}, () => file('a.py',0,0))}]), /Incomplete/);
});

test('collection rejects private extras before reading their commits', async () => {
  const visited = [];
  await assert.rejects(collect({...config, extraRepositories:['owner/private']}, new Date('2026-10-16T00:00:00Z'), async url => {
    visited.push(url.pathname);
    return new Response(JSON.stringify(url.pathname.endsWith('/repos') ? [] : {private:true}));
  }), /Only public/);
  assert.deepEqual(visited, ['/users/salehihassen/repos', '/repos/owner/private']);
});

test('collection uses default branches and excludes other authors, merges, and out-of-window commits', async () => {
  const until = new Date('2026-10-16T00:00:00Z');
  const candidate = (sha, date, author = 'salehihassen', parents = [{}]) => ({sha,author:{login:author},parents,commit:{committer:{date}}});
  let detailCalls = 0;
  const output = await collect(config, until, async url => {
    let data;
    if (url.pathname === '/users/salehihassen/repos') {
      data = [
        {full_name:'salehihassen/example',private:false,fork:false,archived:false,size:1,default_branch:'trunk'},
        {full_name:'salehihassen/private',private:true,size:1},
        {full_name:'salehihassen/fork',private:false,fork:true,size:1},
        {full_name:'salehihassen/archive',private:false,archived:true,size:1}
      ];
    } else if (url.pathname.endsWith('/commits')) {
      assert.equal(url.searchParams.get('sha'), 'trunk');
      assert.equal(url.searchParams.get('author'), 'salehihassen');
      assert.equal(url.searchParams.get('since'), '2026-10-09T00:00:00.000Z');
      data = [candidate('ok','2026-10-10T00:00:00Z'),candidate('old','2026-10-08T23:59:59Z'),
        candidate('future','2026-10-16T00:00:01Z'),candidate('other','2026-10-11T00:00:00Z','someone'),
        candidate('merge','2026-10-11T00:00:00Z','salehihassen',[{},{}])];
    } else {
      assert.equal(url.pathname, '/repos/salehihassen/example/commits/ok');
      detailCalls++;
      data = {stats:{additions:12,deletions:7},files:[file('code.py',12,7)]};
    }
    return new Response(JSON.stringify(data));
  });
  assert.equal(output.commits, 1);
  assert.equal(output.additions, 12);
  assert.equal(detailCalls, 1);
});
