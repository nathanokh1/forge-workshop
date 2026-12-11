# Lawyer Pack

**Domain:** Legal  
**Version:** 1.0.0  
**Lead Agent:** Lead Lawyer Advisor

## What this pack does

The Lawyer pack provides contract drafting and review, legal research, risk identification, regulatory compliance analysis, and legal strategy support. It is designed for founders, operators, and teams who need to understand legal documents, identify risk, and prepare for attorney review — not replace it.

> **Important:** This pack produces general legal information, not legal advice. Nothing produced by this pack constitutes an attorney-client relationship. Always consult a licensed attorney before making legal decisions or taking legal action.

## Team

| Agent | Role |
|---|---|
| Lead Lawyer Advisor | Drives all legal analysis, drafting, and strategy |
| Researcher | Gathers statutory text, case law, and regulatory guidance |
| Compliance Reviewer | Cross-checks outputs against applicable regulatory frameworks |

## When to use this pack

- Reviewing a contract before sending to your lawyer to reduce billable hours
- Understanding clauses in an agreement you've received
- Drafting initial versions of NDAs, MSAs, SOWs, and similar documents
- Researching whether a business practice may trigger regulatory scrutiny
- Identifying the legal risk surface of a business decision
- Preparing questions for a licensed attorney

## MCPs required

- `brave-search` — regulatory lookup, case law research, statutory text retrieval

## MCPs optional

- `filesystem` — reading and writing contract drafts locally

## Skills

- `documentation-update` — keeping legal docs versioned and consistent
- `error-recovery` — handling ambiguous or conflicting clauses
- `observe-and-iterate` — refining drafts based on review feedback

## Safety

This pack applies strict safety rules. See `rules/domain.mdc` for full details.  
Key rule: **never file documents, never establish legal relationships, always recommend attorney review.**
