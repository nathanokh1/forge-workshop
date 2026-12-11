# Forge — Live Structure Graph

A visual map of Forge itself: roles, skills, rules, memory, and how they connect.
Updated by the Skill Smith whenever the structure changes (per `30-tracking.mdc`).
Renders in GitHub, VS Code, Cursor, and any Mermaid-compatible viewer.

Last updated: 2026-06-14 (Layer 0 RAG added)

---

## Role → Skill map

```mermaid
graph TD
    %% Approver
    AP([👤 Approver<br/>You])

    %% Roles
    ID[🧠 Ideation]
    RS[🔍 Researcher]
    AR[📐 Architect]
    BL[🔨 Builder]
    CR[🔎 Code Reviewer]
    SS[⚙️ Skill Smith]

    %% Layer 1 Skills
    SKim([interview-me])
    SKir([idea-refine])
    SKsd([spec-driven-dev])
    SKpt([planning-breakdown])
    SKii([incremental-impl])
    SKtd([test-driven-dev])
    SKdb([debugging-recovery])
    SKcq([code-review-quality])
    SKsh([security-hardening])
    SKwp([web-perf-auditor])
    SKcs([code-simplification])
    SKsl([shipping-launch])
    SKua([using-agent-skills])

    %% Layer 2 Skills
    SKas([ai-app-scaffold])
    SKcl([choose-your-llm])
    SKeq([evals-and-quality])
    SKer([error-recovery])

    %% Layer 0 — Always-on RAG
    L0[(🧠 Layer 0<br/>agentmemory<br/>Personal RAG)]

    %% Forge-native Skills
    SKfs([forge-setup])
    SKrs([rag-setup])
    SKex([excalidraw-export])

    %% MCP servers — the hands and eyes
    GH[🐙 GitHub MCP<br/>hands on repos]
    PW[🎭 Playwright MCP<br/>eyes on browser]
    BS[🔍 Brave Search MCP<br/>eyes on web]
    FS[📁 Filesystem MCP<br/>hands on files]

    %% Layer 0 connections (queried by all, indexed continuously)
    RS --> L0
    SS --> L0
    ID -.->|session start| L0
    AR -.->|session start| L0
    BL -.->|session start| L0
    CR -.->|session start| L0

    %% MCP connections (the sense-reason-act-observe loop)
    RS --> BS & GH & FS
    AR --> GH & FS
    BL --> GH & PW & FS
    CR --> GH & PW
    SS --> GH & FS

    %% Approver gates
    AP -->|kickoff| ID
    AP -->|material change| AR
    AP -->|direction decision| AR
    AP -->|safety floor| BL

    %% Role → Role handoff
    ID -->|brief.md| RS
    RS -->|research.md| AR
    AR -->|plan.md| BL
    BL -->|handoff.md| CR
    CR -->|review.md| BL
    SS -.->|new skill| ID & RS & AR & BL & CR

    %% Layer 1: Role → Skill
    ID --> SKim & SKir & SKsd
    RS -.->|web search + registry| SKua
    AR --> SKpt
    BL --> SKii & SKtd & SKdb & SKcs & SKsl
    CR --> SKcq & SKsh & SKwp & SKeq
    SS --> SKua & SKfs & SKrs

    %% Layer 2: Architect → Scaffold → Sub-skills
    AR -->|AI projects| SKas
    SKas --> SKcl
    SKas --> SKer
    SKas --> SKeq

    %% Skill Smith maintains
    SS -->|maintains| SKas & SKcl & SKeq & SKer & SKfs

    %% Styling
    classDef role fill:#1a1a2e,stroke:#c49e44,color:#fff
    classDef skill1 fill:#16213e,stroke:#4a9eff,color:#ddd
    classDef skill2 fill:#0f3460,stroke:#e94560,color:#ddd
    classDef native fill:#1a2a1a,stroke:#4caf50,color:#ddd
    classDef approver fill:#2d1b00,stroke:#c49e44,color:#fff,stroke-width:2px

    classDef mcp fill:#2a1a2e,stroke:#9b59b6,color:#ddd
    class GH,PW,BS,FS mcp
    class ID,RS,AR,BL,CR,SS role
    class SKim,SKir,SKsd,SKpt,SKii,SKtd,SKdb,SKcq,SKsh,SKwp,SKcs,SKsl,SKua skill1
    class SKas,SKcl,SKeq,SKer skill2
    class SKfs native
    class AP approver
```

---

## Memory structure

```mermaid
graph LR
    subgraph memory["📁 memory/"]
        CL[forge-changelog.md<br/>timestamped self-history]
        DL[decisions.md<br/>per-project decisions]
        subgraph learnings["learnings/"]
            LN[LEARNINGS.md]
            ER[ERRORS.md]
            FR[FEATURE_REQUESTS.md]
        end
        subgraph map["map/"]
            CM[capability-map.md]
            DI[doc-index.md]
            FG[forge-graph.md ← you are here]
            AG[app-graph.md]
        end
    end

    subgraph rules["📁 .cursor/rules/"]
        R0[00-constitution.mdc]
        R1[10-memory.mdc]
        R2[20-skills.mdc]
        R3[30-tracking.mdc]
    end

    subgraph agents["📁 .cursor/agents/"]
        A1[ideation.md]
        A2[researcher.md]
        A3[architect.md]
        A4[builder.md]
        A5[code-reviewer.md]
        A6[skill-smith.md]
    end

    subgraph skills["📁 skills/"]
        SR[README.md registry]
        ST[_template/]
        SN[native skills/]
        SP[pulled skills/]
    end

    rules -->|governs| agents
    agents -->|read/write| memory
    agents -->|invoke| skills
    skills -->|registered in| SR
    skills -->|logged in| CL
```

---

## Forge evolution timeline

Add a row here whenever a significant structural change is made.
Full detail lives in `forge-changelog.md`.

| Date | Change | Type |
|------|--------|------|
| 2026-06-14 | Initial Forge platform built | ADDED |
| 2026-06-14 | Layer 1: 6 roles + core skills | ADDED |
| 2026-06-14 | Layer 2: ai-app-scaffold + 3 supporting skills | ADDED |
| 2026-06-14 | forge-setup skill — automated onboarding | ADDED |
| 2026-06-14 | Self-tracking layer: changelog + graphs + rule | ADDED |
| 2026-06-14 | Layer 0: personal RAG (agentmemory) — always installed | ADDED |
| 2026-06-14 | MCP layer: GitHub, Playwright, Brave Search, Filesystem | ADDED |
| 2026-06-14 | sense-reason-act-observe loop + observe-and-iterate skill | ADDED |
| 2026-06-14 | Excalidraw export skill — optional sharing tool | ADDED |

---

## Related files
- [[forge-changelog]] — full timestamped history
- [[capability-map]] — flat list of what exists
- [[app-graph]] — the project's architecture map
- [[doc-index]] — index of all docs

## How to update this file

When the Skill Smith adds a skill:
1. Add a new node in the Role → Skill map under the correct layer
2. Add an edge from the role(s) that run it
3. Add a row to the evolution timeline
4. Log the change in `forge-changelog.md`

When a role changes which skills it runs:
1. Update the edge(s) in the Role → Skill map
2. Log the change in `forge-changelog.md`
