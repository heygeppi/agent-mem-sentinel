# agent-mem-sentinel

> **Simple, local-first memory for AI coding agents. No accounts. No telemetry. No cloud.**

## What

`agent-mem-sentinel` is a CLI that gives any AI coding agent a persistent, searchable memory across sessions. It stores memories as plain Markdown files in your project and indexes them locally with SQLite (FTS5). No API keys. No subscriptions. No cloud sync.

## Why

AI coding agents forget everything between sessions. Existing solutions are either:
- **Cloud-dependent** (require accounts, API keys, subscriptions)
- **Heavy** (require complex setup, external services, or large dependencies)
- **Proprietary** (locked to one agent or harness)

`agent-mem-sentinel` is **zero-config, local-first, and agent-agnostic**. It works with Claude Code, Codex, Cursor, OpenCode, and any agent that can run a shell command.

## How it works

1. **Record**: after a session, run `agent-mem-sentinel record` — it writes a Markdown summary to `.agent-mem/` in your project
2. **Index**: a SQLite FTS5 index is rebuilt automatically from the Markdown files
3. **Recall**: at the start of the next session, run `agent-mem-sentinel context` — it returns the most relevant memories for your current task

Memory is stored as **plain text** — readable, diffable, version-controllable, and editable by hand.

## Automated session hooks (recommended)

Instead of manually running `record` and `context` every session, use the built-in session wrapper:

```bash
# One-time setup in your project
agent-mem-sentinel init
agent-mem-sentinel hook claude-code >> CLAUDE.md
```

Then your agent will:
1. **Auto-record** a summary when you tell it "remember this session"
2. **Auto-load** context at the start of each new session

### How the hook works

The `hook` command generates instructions for your agent to:
- Run `agent-mem-sentinel context --query "<current task>"` at session start
- Run `agent-mem-sentinel record --summary "<what you did>"` when you say "remember this"

### For agents that support native hooks (Claude Code, Cursor)

The generated config includes both manual commands and a suggested workflow:
- Start of session: `agent-mem-sentinel context --query "<task>"` 
- End of session: `agent-mem-sentinel record --summary "<summary>"`

### For other agents

Use `agent-mem-sentinel hook generic` and adapt the commands to your agent's hook system.

## Install

```bash
npm install -g agent-mem-sentinel
```

## Quick start

```bash
# Initialize in your project
agent-mem-sentinel init

# Record a memory after a work session
agent-mem-sentinel record --summary "Fixed auth bug in login.ts by replacing jwt.verify with jose"

# Get context for your next session
agent-mem-sentinel context --query "auth login"

# Search memories
agent-mem-sentinel search "bug fix"

# List all memories
agent-mem-sentinel list
```

## Integration with AI agents (automated)

Generate ready-to-copy configuration for your agent:

```bash
# For Claude Code
agent-mem-sentinel hook claude-code

# For Cursor
agent-mem-sentinel hook cursor

# For OpenCode
agent-mem-sentinel hook opencode

# For Codex
agent-mem-sentinel hook codex

# Generic (any agent)
agent-mem-sentinel hook generic

# Save to file
agent-mem-sentinel hook claude-code -o CLAUDE.md
```

The hook command outputs Markdown you can paste directly into your agent's configuration file (`CLAUDE.md`, `AGENTS.md`, or system prompt).

## Commands

| Command | Description |
|---------|-------------|
| `init` | Initialize `.agent-mem/` in current project |
| `record` | Record a new memory |
| `context` | Get relevant memories for current task |
| `search` | Full-text search across all memories |
| `list` | List all memories |
| `show <id>` | Show a specific memory |
| `delete <id>` | Delete a memory |
| `export` | Export memories to JSON |
| `import` | Import memories from JSON |
| `hook <agent>` | Generate integration config for AI agents (Claude Code, Cursor, OpenCode, Codex, generic) |

## Integration with AI agents (automated)

Generate ready-to-copy configuration for your agent:

```bash
# For Claude Code
agent-mem-sentinel hook claude-code

# For Cursor
agent-mem-sentinel hook cursor

# For OpenCode
agent-mem-sentinel hook opencode

# For Codex
agent-mem-sentinel hook codex

# Generic (any agent)
agent-mem-sentinel hook generic

# Save to file
agent-mem-sentinel hook claude-code -o CLAUDE.md
```

## Storage

- **Location**: `.agent-mem/` in your project (or `~/.agent-mem/` for global)
- **Format**: Markdown files with YAML frontmatter
- **Index**: SQLite FTS5 (rebuildable, cache only)
- **Version control**: `.agent-mem/` is designed to be committed to git

## Privacy

- **No telemetry** — no data leaves your machine
- **No accounts** — no sign-up, no API keys
- **No cloud** — everything is local files
- **Open source** — MIT license

## Comparison

| Feature | agent-mem-sentinel | claude-mem | agentmemory | agent-memory |
|---------|-------------------|------------|-------------|--------------|
| Local-first | ✅ | ❌ (cloud optional) | ❌ (server required) | ✅ |
| No accounts | ✅ | ❌ | ❌ | ✅ |
| No telemetry | ✅ | ❌ (default on) | ❌ | ✅ |
| Agent-agnostic | ✅ | ❌ (Claude-centric) | ❌ (SDK-dependent) | ✅ |
| Plain text storage | ✅ | ❌ (proprietary) | ❌ (database) | ✅ |
| Zero dependencies | ✅ | ❌ | ❌ | ✅ |
| Free forever | ✅ | ❌ (30-day trial) | ✅ | ✅ |

## License

MIT
