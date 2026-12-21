# CCGU rule (multi-agent work)

Before launching more than 5 agents, or when asked to "run CCGU", load the `ccgu` skill and follow it. Do not improvise a fan-out.

Always, with or without the skill:

- Four models, four jobs. The session model orchestrates. `planner` (opus) plans. `worker-build` (sonnet) builds. `study` (haiku) collects from the web and stores notes in `.ccgu/memory/`.
- Three systems, in order: 1 research, 2 backend, 3 frontend. Each is its own skill. Open only the ones the goal needs.
- Ten agents at a time, never more. Launch, read the results, run the checks, then the next ten.
- Run size = work units. 1 to 5: no run. 6 to 20: up to 20 agents. 21 to 35: about 30. 36 to 55: about 50. 56 to 70: up to 70. More: two runs.
- Contracts first: build and check the shared files in round 1, then do not edit them.
- One owner per file. Anything over 10 lines goes to a file under `.ccgu/`, not into chat.
- Every agent prompt comes from a template in `ccgu-prompts`.
- Show the launch card and wait for a yes before building.
- Close every run with `ccgu-audit-loop`: three rounds at most, stop on no progress.

# Compact instructions

When compacting, keep: the brief, the plan paths, the pack list with each pack's status, blocked units with the reason, and the audit ledger path. Drop tool output and file contents.
