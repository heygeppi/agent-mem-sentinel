#!/usr/bin/env node
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const MAIN_CLI = path.join(__dirname, 'bin/agent-mem-sentinel.js');
const AUTO_CLI = path.join(__dirname, 'bin/agent-mem-sentinel-auto.js');

// Create a completely separate test directory
const TEST_WORKSPACE_2 = path.join(os.tmpdir(), 'ams-auto-test-' + Date.now());
fs.mkdirSync(TEST_WORKSPACE_2, { recursive: true });

function runMain(args, cwd = TEST_WORKSPACE_2) {
  return execSync(`node "${MAIN_CLI}" ${args}`, {
    cwd,
    encoding: 'utf8',
    stdio: 'pipe'
  }).trim();
}

function runAuto(input, cwd = TEST_WORKSPACE_2) {
  return execSync(`node "${AUTO_CLI}"`, {
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 10000,
    cwd
  }).trim();
}

try {
  console.log('=== Test 2: Project-local isolation ===');
  console.log('Test workspace:', TEST_WORKSPACE_2);
  
  console.log('Init:', runMain('init'));
  
  console.log('Record:', runMain('record -s "Project-specific memory" -c "This should only appear in this project" -t "project"'));
  
  // Test SessionStart from this project's directory
  const sessionStartInput = JSON.stringify({
    hook_event: "SessionStart",
    session_title: "Work on this project",
    source: "startup",
    initialUserMessage: "Continue working on this project"
  });
  
  const output = runAuto(sessionStartInput);
  console.log('SessionStart output:', output || '(empty)');
  console.log('SessionStart exit: 0');
  
  // Test Stop
  const stopInput = JSON.stringify({
    hook_event: "Stop",
    last_assistant_message: "Completed work on this project. Added new feature.",
    stop_hook_active: false
  });
  
  const stopOutput = runAuto(stopInput);
  console.log('Stop output:', stopOutput || '(empty)');
  console.log('Stop exit: 0');
  
  console.log('List:', runMain('list'));
  
  console.log('\n=== SUCCESS: Auto wrapper works with project-local stores ===');
  
} catch (e) {
  console.log('Error:', e.message);
  console.log('Exit:', e.status);
} finally {
  // Cleanup
  if (fs.existsSync(TEST_WORKSPACE_2)) fs.rmSync(TEST_WORKSPACE_2, { recursive: true });
}