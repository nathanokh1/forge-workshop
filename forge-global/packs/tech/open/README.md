# tech/open

Blank-slate general development pack.

## Stack
User-defined. No defaults assumed. The Lead Engineer adapts to whatever stack, language, and tooling the Approver specifies.

## Team
| Role | Responsibility |
|------|---------------|
| Lead Engineer | Owns the build; adapts to the specified stack and requirements |
| Researcher | Technology evaluation, documentation lookup, benchmarks |
| Architect | System design, architectural decisions, tradeoff analysis |
| Code Reviewer | Code quality, security, testing, PR review |
| Skill Smith | Captures reusable patterns into skills for future use |

## When to use this pack
- Starting a project with an unusual or custom stack
- Exploring/prototyping where the right approach isn't known yet
- Any technical work that doesn't fit a more specific pack
- Learning projects where the goal is discovery over delivery

## Safety rules
- Follow whatever safety conventions match the stack specified by the Approver
- Default to the Forge constitution's safety floor when no domain rules apply
- Never deploy, delete data, spend money, or rotate secrets without Approver approval
- Log all architectural decisions and stack choices to `memory/forge-changelog.md`

## Key outputs
- Working code in the Approver-specified language and stack
- `docs/plan.md` — approach, architecture, technology rationale
- `docs/handoff.md` — what was built and how to run it
- Promotion candidates flagged for Skill Smith capture
