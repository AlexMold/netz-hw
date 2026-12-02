# AGENTS.md — instructions for coding agents in this repo

## Project

Full-stack home assessment: a slice of a multi-tenant commerce platform.
Stack: React + TypeScript (frontend), Node/Express + TypeScript (API),
PostgreSQL, Vitest (unit), Playwright (E2E). The repo is reviewed by an
external engineering reviewer — every line must be
explainable and defensible by the author. Do not generate what we cannot
explain.

## Language

Everything committed to this repo — code, comments, commit messages,
documentation — is in English.

## Privacy (hard rule)

- This repo is shared externally. Commit ONLY code and deliverable docs
  (README, BUGS, VERIFICATION, SECURITY, PERF, ON-CALL, `specs/`, `changes/`,
  `docs/`).
- NEVER commit or quote: the assessment brief or fragments of it, private
  notes, personal data, secrets, absolute/local filesystem paths, local
  usernames, or references to local-only sibling folders.
- Gitignored local files (`CONTEXT.local.md`, `*.local.md`, `.env*`) are
  never committed, and their contents never appear in committed files.
- Before every commit: inspect `git status` and the staged diff for leaks.

## Workflow — plan-first, one task at a time

- Follow the plan-first workflow: specify → plan → implement → review →
  converge. Artifacts: `specs/` (living truth), `changes/<id>/` (proposal,
  tasks, delta specs), `docs/decision-log.md`, `docs/adr/`.
- Execute exactly ONE task at a time: implement, pass the review gate, get
  human approval, then start the next. Never batch tasks.
- Ask the user before any architectural or otherwise significant decision.
  An accepted key decision is logged in `docs/decision-log.md` immediately.
- Before deeper reasoning on a task: output a short task summary and ask the
  user for direction.
- No work outside the approved change. Discovered work goes to
  `## Discovered Tasks` in the change's tasks.md and needs explicit approval.
- `specs/` changes only at converge, from verified behavior — never from
  intent.

## Git

- Remote: `git@github.com:AlexMold/netz-hw.git` (origin).
- Incremental, logical commits (minimum 8 for the assessment). English
  conventional-style messages. Never a single dump.
- Do not rewrite published history.

## Quality gates

- A task is done only when its gates are green: typecheck, lint, unit tests
  (Vitest), build; Playwright E2E where applicable.
- Parameterized SQL only. Every query is scoped to the authenticated tenant
  server-side; never trust a client-supplied id.
- No secrets in Git. Configuration via environment variables.
- Mocks are allowed only if documented ("what we would ship next").
