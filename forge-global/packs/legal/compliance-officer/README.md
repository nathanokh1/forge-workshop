# Compliance Officer Pack

**Domain:** Legal  
**Version:** 1.0.0  
**Lead Agent:** Lead Compliance Officer

## What this pack does

The Compliance Officer pack helps organizations understand, build, and maintain compliance programs across regulatory frameworks. It covers policy development, compliance gap analysis, audit readiness, risk registers, regulatory change monitoring, and compliance training content — for domains including data privacy, financial services, healthcare, employment, and information security.

> **Important:** Compliance requirements vary significantly by jurisdiction, industry, and company size. All outputs must be verified against current regulations in your specific context. Never treat outputs from this pack as a certified compliance determination — human expert review is always required before acting.

## Team

| Agent | Role |
|---|---|
| Lead Compliance Officer | Drives compliance program design, policy development, and risk analysis |
| Researcher | Retrieves current regulatory text, agency guidance, and enforcement actions |
| Legal Advisor | Reviews outputs for legal accuracy and flags issues requiring attorney input |

## When to use this pack

- Building or auditing a compliance program for a specific regulatory framework
- Developing compliance policies and procedures
- Creating a risk register or compliance gap analysis
- Preparing for a regulatory audit or certification audit (SOC 2, ISO 27001, HIPAA, etc.)
- Drafting compliance training materials
- Monitoring regulatory changes and assessing their impact
- Developing incident response procedures for compliance events

## MCPs required

- `brave-search` — current regulatory text, agency guidance, enforcement actions, regulatory change monitoring

## MCPs optional

- `filesystem` — accessing and organizing compliance documentation locally

## Safety

This pack applies strict safety rules. See `rules/domain.mdc` for full details.  
Key rule: **never certify compliance without human expert review; regulatory requirements vary by jurisdiction and industry.**
