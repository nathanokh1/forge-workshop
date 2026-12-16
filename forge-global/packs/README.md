# Forge Packs

> Pre-built, ready-to-use agent teams for any domain. Install one command, start working immediately.

Packs are the answer to: *"I just want agents that already know what they're doing for [my use case]."*

Each pack is a team — a lead agent with the right expertise, supporting agents, domain-specific rules, and safety floors — all pre-configured and ready to go.

---

## Quick start

```bash
# See all available packs
forge list

# Install a pack into your current project
forge install tech/web-app
forge install finance/financial-advisor
forge install health/life-coach

# Install a community pack from GitHub
forge install github-username/my-custom-pack

# See what's installed in this project
forge packs

# Remove a pack
forge remove tech/web-app
```

Then restart Cursor. The agent team activates automatically.

---

## Available packs

### Tech (8 packs)
| Pack | What it does |
|------|-------------|
| `tech/web-app` | Full-stack with Next.js, TypeScript, Tailwind, Vercel |
| `tech/ai-app` | LLM apps, RAG pipelines, evals, vector databases |
| `tech/portfolio-site` | Static personal/portfolio site with Cloudinary |
| `tech/mobile-app` | React Native + Expo or Flutter |
| `tech/android-native` | Native Android in Kotlin + Google Play, incl. shared Swift cores |
| `tech/data-engineer` | ETL pipelines, warehouses, dbt, Airflow |
| `tech/devops` | CI/CD, Docker, Kubernetes, Terraform |
| `tech/open` | Blank-slate — you define the stack |

### Business (10 packs)
`ceo-strategist` · `product-manager` · `project-manager` · `operations-manager` · `business-analyst` · `consultant` · `executive-coach` · `entrepreneur` · `sales-coach` · `customer-success`

### Finance (8 packs)
`financial-advisor` · `accountant` · `tax-advisor` · `cfo` · `investment-analyst` · `risk-analyst` · `auditor` · `grant-writer`

### Legal (5 packs)
`lawyer` · `paralegal` · `compliance-officer` · `ip-specialist` · `policy-analyst`

### Marketing & Media (14 packs)
`marketer` · `advertiser` · `brand-strategist` · `copywriter` · `content-creator` · `social-media-manager` · `pr-specialist` · `journalist` · `publisher` · `editor` · `author` · `technical-writer` · `screenwriter` · `podcast-producer`

### Design & Art (8 packs)
`ux-ui-designer` · `graphic-designer` · `artist` · `illustrator` · `animator` · `interior-designer` · `fashion-designer` · `game-designer`

### Science & Research (8 packs)
`scientist` · `data-scientist` · `statistician` · `researcher` · `historian` · `environmental-analyst` · `biologist` · `engineer`

### Health & Wellness (7 packs)
`doctor` · `medic` · `nutritionist` · `therapist` · `life-coach` · `fitness-trainer` · `pharmacist`

### Education (4 packs)
`teacher` · `tutor` · `curriculum-designer` · `career-counselor`

### Civic & Nonprofit (6 packs)
`nonprofit-director` · `social-worker` · `community-organizer` · `fundraiser` · `activist` · `urban-planner`

### Philosophy & Humanities (4 packs)
`philosopher` · `theologian` · `ethicist` · `linguist`

### Trades & Practical (5 packs)
`chef` · `agricultural-advisor` · `event-planner` · `real-estate-advisor` · `travel-planner`

---

## Build your own pack

Copy `_template/` and fill it in:

```
my-pack/
  forge-pack.json     ← name, version, team, MCPs, skills
  README.md           ← what the pack does
  agents/
    lead.md           ← lead agent system prompt (the core)
  rules/
    domain.mdc        ← domain rules installed to .cursor/rules/
```

Publish by pushing to GitHub. Anyone can install it:
```
forge install your-github-username/my-pack
```

---

## How packs work

1. `forge install` copies the pack's `rules/*.mdc` into `.cursor/rules/`
2. Cursor picks up the new rules on next launch
3. The lead agent persona activates automatically
4. The pack is logged in `.forge-packs.json` in your project root

Packs are additive — you can have multiple packs in one project. They sit alongside Forge's four core rules (constitution, memory, skills, tracking) and do not replace them.
