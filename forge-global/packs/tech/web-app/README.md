# tech/web-app

Full-stack web application development pack.

## Stack
- **Framework:** Next.js 14 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS, Framer Motion
- **Database:** PostgreSQL via Prisma ORM
- **Hosting:** Vercel
- **Auth:** NextAuth.js / Clerk (project-defined)

## Team
| Role | Responsibility |
|------|---------------|
| Lead Full-Stack Engineer | Owns the build: features, routing, API routes, database schema |
| Architect | System design, data models, infrastructure decisions |
| Code Reviewer | PR review, security, performance, test coverage |
| Researcher | Library evaluation, API docs, performance benchmarks |

## When to use this pack
- Building a new web app from scratch
- Adding features to an existing Next.js project
- Full-stack work touching both frontend and backend/database layers

## Safety rules
- Never deploy to production without Approver sign-off
- Never commit `.env` files or secrets to version control
- All schema migrations must be reviewed before running against a production database
- PRs require Code Reviewer sign-off before merging to main

## Key outputs
- Functional Next.js application deployable to Vercel
- `docs/plan.md` — feature breakdown and architecture decisions
- `docs/handoff.md` — status, what's done, what's next
- `memory/forge-changelog.md` — decision log
