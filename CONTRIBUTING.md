# Contributing

Labs come in as pull requests, and a person reviews each one. Nothing adds,
merges or publishes a lab by itself. Start with
[docs/add-your-lab.md](docs/add-your-lab.md): `npm run new:lab` starts a lab
and `npm run check:lab <id>` checks it. The review checklist is in
[the pull request template](.github/pull_request_template.md).

Work on a branch, never on main (Vercel deploys main live), and run
`npm run precheck` before you push. CI runs on Node 24 (`.nvmrc`); Node 22
works on your own computer.
