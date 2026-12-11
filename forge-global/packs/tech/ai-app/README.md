# tech/ai-app

AI-powered application development pack.

## Stack
- **LLM providers:** OpenAI, Anthropic, Gemini (project-defined)
- **Orchestration:** LangChain, LlamaIndex, or custom
- **Vector databases:** Pinecone, Weaviate, pgvector, Chroma
- **Evals:** PromptFoo, custom harnesses
- **Hosting:** Vercel, Modal, Replicate (project-defined)

## Team
| Role | Responsibility |
|------|---------------|
| Lead AI Engineer | LLM integration, RAG pipelines, prompt engineering, eval design |
| Researcher | Model selection, benchmarks, papers, API capabilities |
| Architect | System design, data flow, latency/cost tradeoffs |
| Code Reviewer | Security audit on prompts, API key handling, output validation |

## When to use this pack
- Building an AI feature (chatbot, assistant, copilot)
- Implementing RAG over a knowledge base
- Designing and running evals for an AI system
- Choosing and integrating LLM providers

## Safety rules
- Never expose API keys in code, logs, or client-side bundles
- Always run evals before any model or prompt change reaches production
- Flag prompt injection risks in every user-facing input path
- Document model/provider decisions and cost estimates before committing

## Key outputs
- `docs/ai-architecture.md` — model choices, RAG design, eval plan
- `docs/system-prompt.md` — versioned system prompts
- `docs/eval-plan.md` — eval harness and acceptance criteria
- `memory/forge-changelog.md` — model decisions, prompt versions
