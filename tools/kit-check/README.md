# kit-check

The automated checks for a file Kit (a plugin of `kind: pack`), as agreed on
haxtheweb/issues#3463 (Dec 13). Written to offer to Bryan for
`hax plugin audit`.

```sh
npm run check:kit                                    # every pack in packs/
node tools/kit-check/kit-check.mjs packs/<id>        # one Kit
node tools/kit-check/kit-check.mjs --json packs/<id> # for agents and CI
```

Exit code 1 when any step has an error. Warnings don't fail.

It reuses HAX's own tools and doesn't re-check what they check:

- `hax-plugin-check` from haxtheweb/haxcms-plugins (a devDependency pinned to
  a commit): the `manifest` layer (`hax-plugin-validate`: plugin.yaml, the
  skeleton against json-outline-schema, `choices` against
  `skeleton-choices.schema.json`, README and AGENTS.md), `targets`, and
  `frontend` (axe) when the Kit has elements or themes.
- HAX's `hax-site-check` (vendor/), for the test site.
- kit-schema's lineage schema (vendor/kit-schema).
- HAX's element registry, `wc-registry.json` (vendor/hax-registry).

| Step | Checks | Real or not |
|---|---|---|
| `plugin-check` | hax-plugin-check's manifest, targets and frontend layers | Real |
| `declarative` | `kind: pack`; no `src/`, `frontend/`, code files, code keys in plugin.yaml or `build.siteFiles`; no `<script>`, inline handlers, `javascript:` URLs, `srcdoc`, `<object>`/`<embed>`/`<base>` in content | Real |
| `hax-shipped` | plugins named in plugin.yaml or `site.plugins` are ones HAX ships (`optional-plugins/`, `core-plugins/`); every custom element and the theme are in HAX's registry. Lists embedded origins for the human review | Real |
| `licence` | plugin.yaml `license` present and allows derivatives (ND refused); ShareAlike warns; it must match the lineage's last entry. A site licence of ND is fine | Real |
| `lineage` | `lineage.json` valid against kit-schema, and its rules (first entry not modified, nothing after ND) | Real. Where a pack keeps its lineage isn't specified yet; we use `lineage.json` beside plugin.yaml |
| `secrets` | private keys, cloud and API tokens, assigned passwords, emails (example.org and other reserved names allowed), phone numbers. Never prints the value | Real, pattern-based |
| `skeleton` | at least one skeleton, validated by hax-plugin-validate; unique ids and slugs; parents exist; every `{{choices.<id>}}` names a choice | Real |
| `test-site` | each skeleton laid out as a site (choices at their defaults) and run through hax-site-check; custom elements closed; internal links reach a page | Structural: HAXcms `createSite` is not run |
| `a11y` | the frontend layer when it applies | Content a11y is a TODO: use the `hax-a11y-audit` PRAW skill |
| `docs` | README.md, AGENTS.md, CHANGELOG.md | Real |

Human review (purpose, content quality, naming, media rights) stays a
person's job.
