# Native Hooks Documentation for AI Coding Agents

This document provides ready-to-use native hook configurations for `agent-mem-sentinel-auto` across different AI coding agents.

## Overview

`agent-mem-sentinel-auto` is a companion binary that reads JSON events from stdin and automatically:
- **On session start**: loads relevant memories into the agent's context
- **On session stop**: records a summary of what was done

No manual commands needed once configured.

---

## Claude Code

**Config file**: `.claude/settings.json` (project) or `~/.claude/settings.json` (global)

```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|resume",
        "hooks": [
          {
            "type": "command",
            "command": "agent-mem-sentinel-auto"
          }
        ]
      }
    ],
    "Stop": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "agent-mem-sentinel-auto"
          }
        ]
      }
    ]
  }
}
```

**Events used**:
- `SessionStart`: fired on startup or resume — loads memories
- `Stop`: fired when the agent stops — records memory

**Source**: https://code.claude.com/docs/en/hooks

---

## Cursor

**Config file**: `.cursor/hooks.json` (project) or `~/.cursor/hooks.json` (global)

```json
{
  "version": 1,
  "hooks": {
    "sessionStart": [
      {
        "type": "command",
        "command": "agent-mem-sentinel-auto"
      }
    ],
    "sessionEnd": [
      {
        "type": "command",
        "command": "agent-mem-sentinel-auto"
      }
    ]
  }
}
```

**Events used**:
- `sessionStart`: fired when a new conversation starts — loads memories
- `sessionEnd`: fired when a conversation ends — records memory

**Notes**:
- `sessionStart` is fire-and-forget (non-blocking)
- `sessionEnd` includes `session_id` and `reason` (completed, aborted, error, window_close, user_close)
- Script paths are relative to project root (project hooks) or `~/.cursor/` (user hooks)
- Cloud agents do NOT support `sessionStart`/`sessionEnd`

**Source**: https://cursor.com/docs/hooks

---

## Codex (OpenAI)

**Config file**: `.codex/hooks.json` (project) or `~/.codex/hooks.json` (global)

```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|resume",
        "hooks": [
          {
            "type": "command",
            "command": "agent-mem-sentinel-auto"
          }
        ]
      }
    ],
    "SessionEnd": [
      {
        "matcher": "",
        "hooks": [
          {
            "type": "command",
            "command": "agent-mem-sentinel-auto"
          }
        ]
      }
    ]
  }
}
```

**Events used**:
- `SessionStart`: fired on startup, resume, clear, compact, or fork — loads memories
- `SessionEnd`: fired when the session ends — records memory

**Notes**:
- `SessionStart` matcher filters on `source` field: `startup`, `resume`, `clear`, `compact`, `fork`
- `SessionEnd` has a default timeout of 1 second
- Hooks must be reviewed and approved before execution (managed vs unmanaged)
- Use `/hooks` in the CLI to inspect and manage hooks

**Source**: https://learn.chatgpt.com/docs/hooks

---

## OpenCode

**Config file**: `.opencode/hooks.json` (project) or via plugin

OpenCode uses a **plugin system** rather than declarative hooks.json for session events.

### Option A: Plugin (recommended for full control)

Create a plugin file `.opencode/plugins/agent-mem-sentinel.js`:

```javascript
export default function agentMemSentinelPlugin(ctx) {
  return {
    setup() {
      // Session start: load memories
      const { execSync } = require('child_process');
      try {
        const output = execSync('agent-mem-sentinel context --limit 5', {
          encoding: 'utf8',
          timeout: 5000
        });
        if (output && !output.includes('No memories found')) {
          console.log(output);
        }
      } catch (e) {
        // Silent fail
      }
    },
    hooks: {
      'session.idle': () => {
        // Session end: record memory
        const { execSync } = require('child_process');
        try {
          execSync('agent-mem-sentinel record --summary "Session completed" --tags "auto,opencode"', {
            encoding: 'utf8',
            timeout: 5000
          });
        } catch (e) {
          // Silent fail
        }
      }
    }
  };
}
```

### Option B: Manual AGENTS.md (fallback)

Add to your `AGENTS.md`:

```markdown
## Agent Memory (agent-mem-sentinel)

After each work session, run:
```bash
agent-mem-sentinel record --summary "<what you did>"
```

At the start of each session, run:
```bash
agent-mem-sentinel context --query "<current task>"
```
```

**Events used**:
- `setup()`: plugin initialization (equivalent to session start)
- `session.idle`: fired when session becomes inactive (equivalent to session end)

**Notes**:
- OpenCode V1 uses `session.created`, `session.idle`, `session.deleted` events
- V2 uses `ctx.session.hook()` API with different event names
- No native `SessionStart`/`Stop` hooks like Claude Code — requires plugin approach
- `opencode-hooks-plugin` (community) bridges Claude Code hooks to OpenCode

**Sources**:
- https://open-code.ai/en/docs/build/plugins/server
- https://dev.opencode.ai/v1/docs/plugins/

---

## Generic / Any Agent

If your agent supports running shell commands but doesn't have native hooks:

### Manual integration

Add to your agent's system prompt or instructions:

```markdown
## Agent Memory (agent-mem-sentinel)

After each work session, run:
```bash
agent-mem-sentinel record --summary "<what you did>"
```

At the start of each session, run:
```bash
agent-mem-sentinel context --query "<current task>"
```

For global memory (across projects), add `--global` flag.
```

### Wrapper script

Create a wrapper script that calls your agent and records memories:

```bash
#!/bin/bash
# agent-with-memory.sh

# Load context at start
agent-mem-sentinel context --query "$1" --limit 5

# Run your agent
your-agent-command "$@"

# Record memory at end
agent-mem-sentinel record --summary "Worked on: $1" --tags "auto,wrapper"
```

---

## Event Payload Format

`agent-mem-sentinel-auto` expects JSON on stdin with one of these event types:

```json
{
  "hook_event": "SessionStart",
  "session_title": "Fix auth bug",
  "initialUserMessage": "Help me fix the authentication bug in login.ts",
  "source": "startup"
}
```

```json
{
  "hook_event": "Stop",
  "last_assistant_message": "I fixed the auth bug by replacing jwt.verify with jose..."
}
```

**Supported event names** (case-insensitive):
- `SessionStart`, `session_start`, `sessionStart`
- `Stop`, `stop`

---

## Troubleshooting

### Memories not loading

1. Verify the hook is being called: add `console.error('Hook fired')` temporarily
2. Check JSON payload format matches expected schema
3. Ensure `agent-mem-sentinel-auto` is in PATH: `which agent-mem-sentinel-auto`
4. Test manually: `echo '{"hook_event":"SessionStart"}' | agent-mem-sentinel-auto`

### Memories not recording

1. Check that the Stop/SessionEnd hook is configured
2. Verify write permissions on `.agent-mem/` directory
3. Test manually: `echo '{"hook_event":"Stop","last_assistant_message":"test"}' | agent-mem-sentinel-auto`

### Agent-specific issues

- **Cursor**: Cloud agents don't support sessionStart/End — use local agent only
- **Codex**: Hooks must be approved via `/hooks` command before first use
- **OpenCode**: Plugin API varies between V1 and V2 — check your version

---

## See Also

- Main README: https://github.com/heygeppi/agent-mem-sentinel
- CLI documentation: `agent-mem-sentinel --help`
- Generate configs: `agent-mem-sentinel hook <agent>`
