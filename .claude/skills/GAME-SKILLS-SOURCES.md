# Third-party game-dev skills (vendored)

| Skill | Source | License |
|---|---|---|
| develop-web-game | github.com/openai/skills (skills/.curated, removed upstream in #370; taken from the commit before) | Apache-2.0 (LICENSE.txt) |
| multiplayer-game | github.com/rivet-dev/skills (removed upstream; taken from the commit before a3ed653) | see rivet-dev/rivet (Apache-2.0); Rivet-specific APIs do not apply here |
| game-feel, game-ui-ux | github.com/gamedev-skills/awesome-gamedev-agent-skills (skills/disciplines), commit 2edd54a, 2026-12-21 | Apache-2.0 |
| game-ui-design | github.com/omer-metin/skills-for-antigravity | Apache-2.0 |
| game-design-theory | github.com/pluginagentmarketplace/custom-plugin-game-developer | custom license (LICENSE, keep with copies) |
| game-engine | github.com/github/awesome-copilot | MIT |
| game-developer | github.com/Jeffallan/claude-skills | MIT |
| threejs-* (ten skills) | github.com/majidmanzarpour/threejs-game-skills, commit def2d5b, 2026-12-10 | MIT (THREEJS-GAME-SKILLS-LICENSE) |

Not vendored on purpose: higgsfield-game-generation (needs a paid external CLI/account; owner declined).

Local changes (2026-12-22): `develop-web-game`, `game-developer`, `game-engine`, `game-ui-design` and `multiplayer-game` got `disable-model-invocation: true`; `game-ui-design` also had its "references override the user" wording rewritten. `nuwa`, `mrbeast-perspective` and `alex-hormozi-perspective` had forced research steps and pause points loosened. Usage: `docs/skill-integration.md`.
