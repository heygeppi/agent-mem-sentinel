#!/usr/bin/env node
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const MAIN_CLI = path.join(__dirname, 'bin/agent-mem-sentinel.js');
const AUTO_CLI = path.join(__dirname, 'bin/agent-mem-sentinel-auto.js');
const TEST_WORKSPACE = path.join(__dirname, 'test-workspace');

function runMain(args, cwd = TEST_WORKSPACE) {
  return execSync(`node "${MAIN_CLI}" ${args}`, {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe'
  }).trim();
}

function runAuto(input) {
  return execSync(`node "${AUTO_CLI}"`, {
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 10000,
    cwd: TEST_WORKSPACE
  }).trim();
}

// Clean up previous test
const memDir = path.join(TEST_WORKSPACE, '.agent-mem');
if (fs.existsSync(memDir)) fs.rmSync(memDir, { recursive: true });

try {
  console.log('Init:', runMain('init'));
} catch (e) {
  console.log('Init failed:', e.message);
}

try {
  console.log('Record:', runMain('record -s "Fixed auth bug in login.ts by replacing jwt.verify with jose" -c "Replaced jwt.verify with jose library for better security" -t "auth,bugfix"'));
} catch (e) {
  console.log('Record failed:', e.message);
}

// Test SessionStart
const sessionStartInput = JSON.stringify({
  hook_event: "SessionStart",
  session_title: "Fix auth bug",
  source: "startup",
  initialUserMessage: "I need to fix the authentication bug in login.ts"
});

try {
  const output = runAuto(sessionStartInput);
  console.log('SessionStart output:', output || '(empty)');
  console.log('SessionStart exit: 0');
} catch (e) {
  console.log('SessionStart error:', e.message);
  console.log('SessionStart exit:', e.status);
}

// Test Stop
const stopInput = JSON.stringify({
  hook_event: "Stop",
  last_assistant_message: "I have fixed the authentication bug in login.ts by replacing jwt.verify with jose. The changes are in commit abc123.",
  stop_hook_active: false
});

try {
  const output = runAuto(stopInput);
  console.log('Stop output:', output || '(empty)');
  console.log('Stop exit: 0');
} catch (e) {
  console.log('Stop error:', e.message);
  console.log('Stop exit:', e.status);
}

// Verify the memory was recorded
try {
  console.log('List after Stop:', runMain('list'));
} catch (e) {
  console.log('List failed:', e.message);
}

// Cleanup
if (fs.existsSync(memDir)) fs.rmSync(memDir, { recursive: true });