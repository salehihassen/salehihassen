# Editing this profile

The root `README.md` is the profile. This guide is for maintaining it.

## Local preview

Use Node.js 24 or newer:

```sh
cd ~/oss/salehihassen
npm ci
npm run preview
```

Open <http://localhost:4173>, then edit `README.md` in your editor. The preview
reloads automatically when the README or generated chart changes. Stop the server
with Ctrl+C. Set `PORT=4174 npm run preview` if the default port is busy.

The preview uses Markdown-it and GitHub's Markdown stylesheet. It approximates
GitHub's layout; GitHub's own Markdown rendering remains the final check.
Raw HTML in the README is enabled in the local preview, so preview trusted files.

## Customize the profile

- Edit the introduction and technology icons directly in `README.md`.
- Add project groups using headings and links. For collaborations, explain your
  contribution and link to a relevant pull request, feature, or project page.
- Add smaller experiments inside the expandable section.
- Keep manual edits outside the `ACTIVITY:START` and `ACTIVITY:END` comments.
  The automation replaces everything between those markers.
- To remove activity, delete the section and `.github/workflows/activity.yml`.

## Refresh the activity locally

```sh
gh auth status
npm run activity
npm test
```

The script uses `GH_TOKEN`, then `GITHUB_TOKEN`, then your local `gh` login.
It does not need npm dependencies and does not save the token. In Actions, the
built-in repository token is sufficient for commit collection. The public PR
search uses GitHub's unauthenticated endpoint to cover PRs across repositories.

Activity covers the seven completed UTC days ending at midnight on the run date.
It counts your GitHub-attributed authored commits by committer timestamp on
default branches. It excludes merge commits and deduplicates shared commit SHAs.
Coauthor credits, unmerged branches, and private repositories are not included.
Archived repositories and forks are skipped during automatic discovery.

The AI credits chart uses the `Co-Authored-By` footer in the descriptions of
public PRs you authored and merged during the same UTC window. List each model
on its own footer line or separate multiple models with commas on one line.
The chart counts a PR once per model and links to each credited PR. It recognizes
model names with versions, such as `Claude Opus 5.5` and `GPT-6.2 Sol`.

Language shares use added lines, with deletions displayed separately. Large
removals therefore don't dominate the chart. Large imports and formatting changes
still can. This measures code changes, not hours or skill. Language classification
uses the explicit file extension/name rules in `activity.config.json`; it does
not try to infer every language supported by GitHub Linguist.

Configuration in `activity.config.json`:

- `extraRepositories`: explicit public `owner/repo` names for organization work,
  upstream contributions, or forks you want included. Only your authored commits
  on each repository's default branch count. A fork's unmerged default-branch
  work can be included this way. Use the upstream repository for merged work.
- `excludeRepositories`: repositories to skip in both charts. This profile excludes itself so
  automated profile updates don't distort its own statistics.
- `ignorePaths`: regular expressions excluding lockfiles, generated paths, and
  other noisy files from language totals. Add project-specific generated paths here.
- `languages`: filename/extension rules and chart colors. Unmapped file types
  are omitted from line counts; documentation-only commits still count toward
  the commit and repository totals.

The raw aggregate is saved in `assets/weekly-activity.json`. Both static charts
are committed alongside the README. API failures, incomplete PR searches and
incomplete commit diffs abort collection before replacing the existing statistics.
The API's 3,000-file diff limit is treated as an error.

## Automation

- **Update weekly activity** runs daily at 08:37 UTC, when collection code or
  settings are pushed to `main`, or manually from Actions. It commits only the
  generated README section and activity assets. It needs `contents: write`;
  repository policies and branch protection must permit its bot commits.
- **Check profile** runs on pushes, pull requests, daily at 09:23 UTC, and manually.
  It tests activity calculations and runs Lychee against README links, images,
  local asset paths, and this guide's links. Broken links fail the job and appear
  in its Actions summary. Network blocks or rate limits also fail rather than
  being silently accepted. It does not prove that a page's content is still relevant.
- Bot pushes made with `GITHUB_TOKEN` don't trigger another push workflow; the
  daily check covers automated updates too. Scheduled runs may start later than
  their cron time. Public-repository scheduled workflows can be disabled after
  60 days without activity; re-enable them in the Actions tab if needed.

To run the same link check locally with Lychee installed:

```sh
lychee --config lychee.toml --verbose --no-progress README.md docs/SETUP.md
```

The workflow uses Lychee 0.24.2. `GITHUB_TOKEN` can be set locally if GitHub
link checks need authenticated API requests. Do not add the token to a file.

## Publish when ready

No GitHub repository is required for local editing. Once the content is ready,
create the public repository named exactly `salehihassen` under your account and
push the root `README.md` to it:

```sh
git add .
git commit -m "Create profile README and automation"
gh repo create salehihassen/salehihassen --public --source=. --remote=origin --push
```

GitHub will display that README on your profile. Then check the Actions tab and
run **Update weekly activity** manually to verify its first hosted execution.

References:

- [GitHub profile READMEs](https://docs.github.com/en/account-and-profile/how-tos/profile-customization/managing-your-profile-readme)
- [GitHub commit API and pagination limits](https://docs.github.com/en/rest/commits/commits)
- [Scheduled workflow behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)
- [Events triggered by the repository token](https://docs.github.com/en/actions/how-tos/writing-workflows/choosing-when-your-workflow-runs/triggering-a-workflow#triggering-a-workflow-from-a-workflow)
- [Lychee Action](https://github.com/lycheeverse/lychee-action)
- [Skill Icons](https://github.com/tandpfun/skill-icons)
