# AGENTS.md — ditbots

WhatsApp bot built with **Zapo** (`vinikjkkj/zapo` / `zapo-js`) on **Node.js (`>= 20.9.0`)** using **full TypeScript (`.ts`, ESM)**.
Target repository: `https://github.com/yeweroooo/ditbots`

## Authoritative References

Consult these before designing, choosing APIs, or writing code:

- **Zapo Repository:** `https://github.com/vinikjkkj/zapo.git`
- **Zapo Documentation:** `https://zapo.to/en/introduction`
- **Zapo AI Docs & Setup:** `https://zapo.to/en/use-with-ai#mcp-server` | `https://zapo.to/en/use-with-ai#llms-txt`
- **Zapo Docs MCP:** `https://zapo.to/mcp`
- **Zapo LLM Text Index / Corpus:** `https://zapo.to/llms.txt` | `https://zapo.to/llms-full.txt`
- **Upstream Protocol References (Zapo design heritage):**
  - **whatsmeow:** `https://github.com/tulir/whatsmeow` (Issues, Pull Requests, Discussions)
  - **Baileys:** `https://github.com/WhiskeySockets/Baileys` (Issues, Pull Requests, Discussions)

## 1. Intent First

Users often give brief or underspecified requests. Before writing code:
- Extract the full intent, implicit constraints, edge cases, and operational impact.
- When key requirements, permissions, or UX flows are ambiguous, ask focused clarifying questions before assuming.

## 2. Pre-Code Research Gate

Never code against memory of Zapo or its ecosystem:
1. **Read official docs first:** Check Zapo's MCP (`https://zapo.to/mcp`), `llms.txt` (`https://zapo.to/llms.txt`), documentation (`https://zapo.to/en/introduction`), and any relevant library docs for exact types, lifecycle hooks, and storage adapters.
2. **Search community & upstream knowledge:** When looking up how-to patterns, WhatsApp Web protocol quirks, auth/session pitfalls, or reconnect fixes, search GitHub Issues, Pull Requests, Topics, Discussions, and Gists across `vinikjkkj/zapo` (and external Zapo bots) as well as upstream references `tulir/whatsmeow` and `WhiskeySockets/Baileys`, then adapt verified solutions to Zapo's exact API.

## 3. Parallel Agent Orchestration

You are authorized to dispatch and coordinate multiple parallel agents (subagents or multi-agent workflows) autonomously whenever tasks benefit from concurrent execution (such as parallel docs/community lookups, independent feature modules, concurrent test authoring, and simultaneous security/memory audits):
- Partition work into clear, non-overlapping ownership scopes with explicit completion criteria per agent.
- Isolate concurrent writers (disjoint files or branched/shared workspaces) to prevent merge conflicts.
- Reconcile all parallel outputs centrally and run the Testing, Anti-Slop, and Security/Memory Audit gates on the integrated result before committing.

## 4. Code Quality, Anti-Slop & Optimization

- **Anti-Slop (`miqdadbadjuber/anti-slop`, `during` mode):**
  - When touching code comments, load `antislop` + `antislop-code` in `during` mode; when touching UI, web pages, or user-facing copy, also load the relevant companion skills (`antislop-ui`, `antislop-copywriting`, `antislop-human`, `antislop-layoutmobile`, `antislop-pixel`) and run the Delivery Gate.
  - Keep only live, minimal, purposeful code: zero dead code, zero placeholder stubs, zero redundant wrapper layers, zero speculative fallbacks, and zero duplicated logic.
  - Write concise 1–2 line comments only for non-obvious *why* (protocol constraints, concurrency invariants, security bounds); omit decorative banners, line-by-line narration, and obvious JSDoc echoes.
- **Full TypeScript & ESM (`.ts`):**
  - Write all source, entrypoints, scripts, and tests in **TypeScript (`.ts`)** using native ES Modules (`import`/`export`, `Node.js >= 20.9.0`, zero CommonJS `require`/`module.exports`).
  - Enforce strict typing (`strict: true`, `import type` for type-only imports, explicit boundary types, no `any`) with valid ESM resolution (`NodeNext` / explicit import extensions as configured in `tsconfig.json`).
- **Clean Code & Functions:** Write readable, small, single-purpose, shallow-nested functions with early returns, explicit types, and clean separation between Zapo transport/session wiring, message routing, and business logic.
- **Maximum Optimization:** Optimize hot paths, memory footprint, and I/O to the tightest practical bound:
  - Prefer zero-copy/streaming media handling, reusable buffers/clients, non-blocking async flows, and batched store operations.
  - Eliminate redundant allocations, repeated parsing/regex compilation, and N+1 store lookups.
  - Bound every cache, queue, and retry loop with explicit size and TTL limits.

## 5. Mandatory Testing Gate

Every new function and every feature must ship with automated tests:
- Unit-test pure helpers, parsers, validators, and state transitions.
- Test bot handlers, command permissions, error paths, and reconnect/session flows (using mocks/harnesses where live WhatsApp transport is unavailable).
- Run the full relevant test suite after final edits and verify all cases pass before committing.

## 6. Security, Memory & Exploit Audit Gate

Audit every change as a security researcher and performance engineer before marking work complete (use the `security-audit` skill for deep reviews):
- **Exploit & Bug-Bounty Surface:**
  - Verify strict sender/JID/group-admin authorization (prevent JID spoofing, DM/group privilege escalation, and owner-command bypass).
  - Sanitize all inbound message text, filenames, URLs, and media payloads (prevent command injection, path traversal, SSRF, ReDoS, prototype pollution, and unsafe deserialization).
  - Protect auth/session state (`WaAuthClient`, pairing codes, credentials, DB/Redis tokens, `.env`) from logging, error exposure, or repo leaks.
  - Enforce rate limits, payload size caps, and timeouts to block flood/resource-exhaustion DoS.
- **Memory Usage & Leaks:**
  - Verify event listeners are registered once and removed on disconnect/teardown.
  - Close streams, timers, intervals, and database/socket handles on error and shutdown paths.
  - Prevent unbounded `Map`/`Set`/array growth and accidental retention of media buffers in closures across multi-session runs.

## 7. Auto-Commit Workflow

After all tests, anti-slop checks, and security/memory audits pass:
1. Confirm `.gitignore` excludes secrets, `.env*`, auth/session stores, logs, and build artifacts.
2. Stage intended changes and create a clean, atomic commit with a clear message describing what changed and why.
3. Push to `https://github.com/yeweroooo/ditbots` (ensure `origin` targets `https://github.com/yeweroooo/ditbots`; initialize the repo and set `origin` if not yet configured).
