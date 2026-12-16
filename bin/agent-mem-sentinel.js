#!/usr/bin/env node

const { program } = require('commander');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { v4: uuidv4 } = require('uuid');
const initSqlJs = require('sql.js');
const yaml = require('js-yaml');

const CONFIG_DIR = '.agent-mem';
const MEMORIES_DIR = 'memories';
const INDEX_FILE = 'index.db';

let dbCache = null;

// Find config directory (project local or global)
function getConfigDir(global = false) {
  const home = path.resolve(os.homedir());
  const cwd = path.resolve(process.cwd());

  if (global) {
    return path.join(home, '.agent-mem');
  }

  // Walk up from cwd looking for .agent-mem, but never use the global store in
  // the home directory: it must not silently capture every project underneath it.
  let current = cwd;
  while (true) {
    const atHome = current === home;
    if (!atHome) {
      const candidate = path.join(current, CONFIG_DIR);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;      // reached filesystem root
    if (atHome) break;                  // reached home: stop, do not use ~/.agent-mem
    current = parent;
  }

  return path.join(cwd, CONFIG_DIR);
}

// Ensure config directory exists
function ensureConfigDir(global = false) {
  const configDir = getConfigDir(global);
  const memoriesDir = path.join(configDir, MEMORIES_DIR);
  
  if (!fs.existsSync(configDir)) {
    fs.mkdirSync(configDir, { recursive: true });
  }
  if (!fs.existsSync(memoriesDir)) {
    fs.mkdirSync(memoriesDir, { recursive: true });
  }
  
  return { configDir, memoriesDir };
}

// Get or create database
async function getDatabase(configDir) {
  if (dbCache) return dbCache;
  
  const dbPath = path.join(configDir, INDEX_FILE);
  const SQL = await initSqlJs();
  
  let db;
  if (fs.existsSync(dbPath)) {
    const filebuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(filebuffer);
  } else {
    db = new SQL.Database();
  }
  
  db.exec(`
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      file TEXT NOT NULL,
      created TEXT NOT NULL,
      updated TEXT NOT NULL,
      tags TEXT,
      summary TEXT NOT NULL,
      content TEXT NOT NULL
    )
  `);
  
  dbCache = { db, dbPath, SQL };
  return dbCache;
}

// Save database to disk
function saveDatabase(dbCache) {
  const data = dbCache.db.export();
  fs.writeFileSync(dbCache.dbPath, Buffer.from(data));
}

// Simple search using LIKE
function searchMemories(db, query, limit) {
  const terms = query.toLowerCase().split(' ').filter(t => t.length > 0);
  if (terms.length === 0) return [];
  
  let whereClause = '';
  const params = [];
  
  for (let i = 0; i < terms.length; i++) {
    if (i > 0) whereClause += ' AND ';
    whereClause += '(LOWER(summary) LIKE ? OR LOWER(content) LIKE ? OR LOWER(tags) LIKE ?)';
    params.push(`%${terms[i]}%`, `%${terms[i]}%`, `%${terms[i]}%`);
  }
  
  params.push(limit);
  
  const results = db.exec(`
    SELECT id, summary, content, created, tags
    FROM memories
    WHERE ${whereClause}
    ORDER BY created DESC
    LIMIT ?
  `, params);
  
  if (results.length === 0 || results[0].values.length === 0) return [];
  
  const cols = results[0].columns;
  return results[0].values.map(row => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
}

// Rebuild index from markdown files
async function rebuildIndex(configDir, memoriesDir) {
  const { db, dbPath, SQL } = await getDatabase(configDir);
  const files = fs.readdirSync(memoriesDir).filter(f => f.endsWith('.md'));
  
  // Clear existing index
  db.exec('DELETE FROM memories');
  
  for (const file of files) {
    const filePath = path.join(memoriesDir, file);
    const content = fs.readFileSync(filePath, 'utf8');
    const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    
    if (!match) continue;
    
    try {
      const frontmatter = yaml.load(match[1]);
      const body = match[2].trim();
      
      db.run(
        'INSERT INTO memories (id, file, created, updated, tags, summary, content) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [frontmatter.id, file, frontmatter.created, frontmatter.updated, JSON.stringify(frontmatter.tags || []), frontmatter.summary, body]
      );
    } catch (e) {
      console.error(`Error parsing ${file}:`, e.message);
    }
  }
  
  saveDatabase({ db, dbPath, SQL });
}

// Hook configurations for different agents
const HOOK_CONFIGS = {
  'claude-code': {
    name: 'Claude Code (CLAUDE.md)',
    config: `# agent-mem-sentinel integration for Claude Code

**Option 1: Fully automatic (recommended)**
Use native hooks with \`agent-mem-sentinel-auto\` — no manual commands needed.

Add this to your \`.claude/settings.json\` (project) or \`~/.claude/settings.json\` (global):

\`\`\`json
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
\`\`\`

Your agent will automatically load relevant memories at session start and record a summary when it stops.

**Option 2: Manual commands (legacy)**

Add this to your \`CLAUDE.md\` (project) or \`~/.claude/CLAUDE.md\` (global):

\`\`\`markdown
## Agent Memory (agent-mem-sentinel)

After each work session, run:
\`\`\`bash
agent-mem-sentinel record --summary "<what you did>"
\`\`\`

At the start of each session, run:
\`\`\`bash
agent-mem-sentinel context --query "<current task>"
\`\`\`

For global memory (across projects), add \`--global\` flag.
\`\`\``
  },
  'cursor': {
    name: 'Cursor (AGENTS.md)',
    config: `# agent-mem-sentinel integration for Cursor

Add this to your \`AGENTS.md\` (project) or Cursor settings:

\`\`\`markdown
## Agent Memory (agent-mem-sentinel)

After each work session, run:
\`\`\`bash
agent-mem-sentinel record --summary "<what you did>"
\`\`\`

At the start of each session, run:
\`\`\`bash
agent-mem-sentinel context --query "<current task>"
\`\`\`

For global memory (across projects), add \`--global\` flag.
\`\`\``
  },
  'opencode': {
    name: 'OpenCode (AGENTS.md)',
    config: `# agent-mem-sentinel integration for OpenCode

Add this to your \`AGENTS.md\` (project):

\`\`\`markdown
## Agent Memory (agent-mem-sentinel)

After each work session, run:
\`\`\`bash
agent-mem-sentinel record --summary "<what you did>"
\`\`\`

At the start of each session, run:
\`\`\`bash
agent-mem-sentinel context --query "<current task>"
\`\`\`

For global memory (across projects), add \`--global\` flag.
\`\`\``
  },
  'codex': {
    name: 'Codex (AGENTS.md)',
    config: `# agent-mem-sentinel integration for Codex

Add this to your \`AGENTS.md\` (project):

\`\`\`markdown
## Agent Memory (agent-mem-sentinel)

After each work session, run:
\`\`\`bash
agent-mem-sentinel record --summary "<what you did>"
\`\`\`

At the start of each session, run:
\`\`\`bash
agent-mem-sentinel context --query "<current task>"
\`\`\`

For global memory (across projects), add \`--global\` flag.
\`\`\``
  },
  'generic': {
    name: 'Generic (any agent that runs shell commands)',
    config: `# agent-mem-sentinel integration for any AI coding agent

**Option 1: Fully automatic (if your agent supports native hooks)**
Use \`agent-mem-sentinel-auto\` with your agent's hook system:

\`\`\`bash
# SessionStart hook command:
agent-mem-sentinel-auto

# Stop hook command:
agent-mem-sentinel-auto
\`\`\`

The auto binary reads JSON events from stdin and automatically loads/records memories.

**Option 2: Manual commands**

Add this to your agent's system prompt or instructions:

\`\`\`markdown
## Agent Memory (agent-mem-sentinel)

After each work session, run:
\`\`\`bash
agent-mem-sentinel record --summary "<what you did>"
\`\`\`

At the start of each session, run:
\`\`\`bash
agent-mem-sentinel context --query "<current task>"
\`\`\`

For global memory (across projects), add \`--global\` flag.
\`\`\``
  }
};

// Commands
program
  .name('agent-mem-sentinel')
  .description('Simple, local-first memory for AI coding agents')
  .version(require('../package.json').version);

program
  .command('init')
  .description('Initialize .agent-mem/ in current project')
  .option('-g, --global', 'Initialize globally in home directory')
  .action(async (options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    console.log(`Initialized agent-mem-sentinel in ${configDir}`);
    await rebuildIndex(configDir, memoriesDir);
    console.log('Index created.');
  });

program
  .command('record')
  .description('Record a new memory')
  .requiredOption('-s, --summary <summary>', 'Summary of the memory')
  .option('-c, --content <content>', 'Full content (defaults to summary)')
  .option('-t, --tags <tags>', 'Comma-separated tags')
  .option('-g, --global', 'Use global memory')
  .action(async (options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    
    const id = uuidv4().slice(0, 8);
    const now = new Date().toISOString();
    const tags = options.tags ? options.tags.split(',').map(t => t.trim()) : [];
    
    const frontmatter = {
      id,
      created: now,
      updated: now,
      tags,
      summary: options.summary
    };
    
    const content = `---\n${yaml.dump(frontmatter)}---\n\n${options.content || options.summary}\n`;
    
    const filename = `${now.replace(/[:.]/g, '-')}_${id}.md`;
    fs.writeFileSync(path.join(memoriesDir, filename), content);
    
    await rebuildIndex(configDir, memoriesDir);
    console.log(`Recorded memory ${id}`);
  });

program
  .command('context')
  .description('Get relevant memories for current task')
  .option('-q, --query <query>', 'Search query')
  .option('-n, --limit <limit>', 'Maximum results', '5')
  .option('-g, --global', 'Use global memory')
  .action(async (options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    const { db } = await getDatabase(configDir);
    
    let results;
    if (options.query) {
      results = searchMemories(db, options.query, parseInt(options.limit));
    } else {
      const res = db.exec(`
        SELECT id, summary, content, created, tags
        FROM memories
        ORDER BY created DESC
        LIMIT ?
      `, [parseInt(options.limit)]);
      
      if (res.length === 0 || res[0].values.length === 0) {
        console.log('No memories found.');
        return;
      }
      
      const cols = res[0].columns;
      results = res[0].values.map(row => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
    }
    
    if (results.length === 0) {
      console.log('No memories found.');
      return;
    }
    
    console.log(`\n# Relevant Memories (${results.length})\n`);
    for (const r of results) {
      console.log(`## ${r.summary}`);
      console.log(`ID: ${r.id} | Created: ${r.created}`);
      console.log(`${r.content}\n`);
    }
  });

program
  .command('search')
  .description('Full-text search across all memories')
  .argument('<query>', 'Search query')
  .option('-n, --limit <limit>', 'Maximum results', '10')
  .option('-g, --global', 'Use global memory')
  .action(async (query, options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    const { db } = await getDatabase(configDir);
    
    const results = searchMemories(db, query, parseInt(options.limit));
    
    if (results.length === 0) {
      console.log('No memories found.');
      return;
    }
    
    for (const r of results) {
      console.log(`[${r.id}] ${r.summary}`);
      console.log(`  Created: ${r.created}`);
      console.log(`  Tags: ${r.tags}`);
      console.log();
    }
  });

program
  .command('list')
  .description('List all memories')
  .option('-n, --limit <limit>', 'Maximum results', '20')
  .option('-g, --global', 'Use global memory')
  .action(async (options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    const { db } = await getDatabase(configDir);
    
    const res = db.exec(`
      SELECT id, summary, created, tags
      FROM memories
      ORDER BY created DESC
      LIMIT ?
    `, [parseInt(options.limit)]);
    
    if (res.length === 0 || res[0].values.length === 0) {
      console.log('No memories found.');
      return;
    }
    
    const cols = res[0].columns;
    const rows = res[0].values;
    
    for (const row of rows) {
      const r = Object.fromEntries(cols.map((c, i) => [c, row[i]]));
      console.log(`[${r.id}] ${r.summary}`);
      console.log(`  Created: ${r.created} | Tags: ${r.tags}`);
      console.log();
    }
  });

program
  .command('show')
  .description('Show a specific memory')
  .argument('<id>', 'Memory ID')
  .option('-g, --global', 'Use global memory')
  .action(async (id, options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    const { db } = await getDatabase(configDir);
    
    const results = db.exec('SELECT file FROM memories WHERE id = ?', [id]);
    
    if (results.length === 0 || results[0].values.length === 0) {
      console.log('Memory not found.');
      return;
    }
    
    const file = results[0].values[0][0];
    const content = fs.readFileSync(path.join(memoriesDir, file), 'utf8');
    console.log(content);
  });

program
  .command('delete')
  .description('Delete a memory')
  .argument('<id>', 'Memory ID')
  .option('-g, --global', 'Use global memory')
  .action(async (id, options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    const { db, dbPath, SQL } = await getDatabase(configDir);
    
    const results = db.exec('SELECT file FROM memories WHERE id = ?', [id]);
    
    if (results.length === 0 || results[0].values.length === 0) {
      console.log('Memory not found.');
      return;
    }
    
    const file = results[0].values[0][0];
    fs.unlinkSync(path.join(memoriesDir, file));
    
    await rebuildIndex(configDir, memoriesDir);
    console.log(`Deleted memory ${id}`);
  });

program
  .command('export')
  .description('Export memories to JSON')
  .option('-o, --output <file>', 'Output file (defaults to stdout)')
  .option('-g, --global', 'Use global memory')
  .action(async (options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    const { db } = await getDatabase(configDir);
    
    const results = db.exec(`
      SELECT id, summary, content, created, updated, tags
      FROM memories
      ORDER BY created DESC
    `);
    
    let memories = [];
    if (results.length > 0 && results[0].values.length > 0) {
      const cols = results[0].columns;
      const rows = results[0].values;
      memories = rows.map(row => Object.fromEntries(cols.map((c, i) => [c, row[i]])));
    }
    
    const json = JSON.stringify(memories, null, 2);
    
    if (options.output) {
      fs.writeFileSync(options.output, json);
      console.log(`Exported ${memories.length} memories to ${options.output}`);
    } else {
      console.log(json);
    }
  });

program
  .command('import')
  .description('Import memories from JSON')
  .argument('<file>', 'JSON file to import')
  .option('-g, --global', 'Use global memory')
  .action(async (file, options) => {
    const { configDir, memoriesDir } = ensureConfigDir(options.global);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    
    for (const m of data) {
      const frontmatter = {
        id: m.id,
        created: m.created,
        updated: m.updated,
        tags: m.tags,
        summary: m.summary
      };
      
      const content = `---\n${yaml.dump(frontmatter)}---\n\n${m.content}\n`;
      const filename = `${m.created.replace(/[:.]/g, '-')}_${m.id}.md`;
      fs.writeFileSync(path.join(memoriesDir, filename), content);
    }
    
    await rebuildIndex(configDir, memoriesDir);
    console.log(`Imported ${data.length} memories`);
  });

program
  .command('hook')
  .description('Generate integration config for AI agents (Claude Code, Cursor, etc.)')
  .argument('<agent>', 'Target agent: claude-code, cursor, opencode, codex, generic')
  .option('-o, --output <file>', 'Output file (defaults to stdout)')
  .action(async (agent, options) => {
    const config = HOOK_CONFIGS[agent];
    
    if (!config) {
      console.error(`Unknown agent: ${agent}`);
      console.error(`Available agents: ${Object.keys(HOOK_CONFIGS).join(', ')}`);
      process.exit(1);
    }
    
    if (options.output) {
      fs.writeFileSync(options.output, config.config);
      console.log(`Hook config for ${config.name} written to ${options.output}`);
    } else {
      console.log(config.config);
    }
  });

program.parseAsync();