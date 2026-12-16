const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CLI = path.join(__dirname, '..', 'bin/agent-mem-sentinel.js');
const TEST_DIR = __dirname;
// Isolated working dir for the "global" store tests, so the walk-up from a
// project subdirectory cannot inherit it.
const GLOBAL_CWD = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-global-'));
const HOME_STORE = path.join(os.homedir(), '.agent-mem');

let failures = 0;
function check(cond, msg) {
  if (!cond) {
    failures++;
    console.error(`✗ ${msg}`);
  }
}

function run(args, cwd = TEST_DIR) {
  return execSync(`node ${CLI} ${args}`, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
}

// Test 1: init
console.log('Test 1: init');
let out = run('init');
check(out.includes('Initialized'), 'init should work');
check(/\.agent-mem/.test(out), 'init should report the .agent-mem store it uses');
console.log('✓ init works');

// Test 2: record
console.log('\nTest 2: record');
out = run('record -s "Test summary" -c "Test content" -t "tag1,tag2"');
check(out.includes('Recorded memory'), 'record should work');
const idMatch = out.match(/Recorded memory ([a-f0-9]+)/);
check(idMatch, 'record should print the memory id');
const id = idMatch ? idMatch[1] : null;
console.log(`✓ record works (id: ${id})`);

// Test 3: list
console.log('\nTest 3: list');
out = run('list');
check(id && out.includes(id), 'list should show the memory');
check(out.includes('Test summary'), 'list should show summary');
console.log('✓ list works');

// Test 4: show
console.log('\nTest 4: show');
out = run(`show ${id}`);
check(out.includes('Test summary'), 'show should show summary');
check(out.includes('Test content'), 'show should show content');
check(out.includes('tag1'), 'show should show tags');
console.log('✓ show works');

// Test 5: search
console.log('\nTest 5: search');
out = run('search "Test"');
check(out.includes(id), 'search should find the memory');
console.log('✓ search works');

// Test 6: context with query
console.log('\nTest 6: context with query');
out = run('context -q "Test"');
check(out.includes('Test summary'), 'context should find the memory');
console.log('✓ context works');

// Test 7: context without query
console.log('\nTest 7: context without query');
out = run('context');
check(out.includes('Test summary'), 'context should show recent');
console.log('✓ context without query works');

// Test 8: export
console.log('\nTest 8: export');
out = run('export');
check(out.includes(id), 'export should include the memory');
console.log('✓ export works');

// Test 9: delete
console.log('\nTest 9: delete');
out = run(`delete ${id}`);
check(out.includes(`Deleted memory ${id}`), 'delete should work');
console.log('✓ delete works');

// Test 10: verify deleted
console.log('\nTest 10: verify deleted');
out = run('list');
check(!out.includes(id), 'deleted memory should not appear');
console.log('✓ delete verified');

// Test 11: import into the GLOBAL store (must be explicit with --global)
console.log('\nTest 11: import');
const exportFile = path.join(TEST_DIR, 'test-export.json');
run('record -s "Exportable memory" -c "body"');
run(`export -o ${exportFile}`);
out = run('init --global', GLOBAL_CWD);
check(out.includes(HOME_STORE), `global init should target ${HOME_STORE}`);
out = run(`import ${exportFile} --global`, GLOBAL_CWD);
check(out.includes('Imported'), 'import should work');
console.log('✓ import works');

// Test 12: verify imported
console.log('\nTest 12: verify imported');
out = run('list --global', GLOBAL_CWD);
check(out.includes('Exportable memory'), 'imported memory should appear in the global store');
console.log('✓ import verified');

// Test 13: hook command
console.log('\nTest 13: hook command');
const hookOut = run('hook cursor');
check(hookOut.includes('Cursor'), 'hook cursor should mention Cursor');
check(hookOut.includes('agent-mem-sentinel record'), 'hook output should include the record command');
const hookOut2 = run('hook claude-code');
check(hookOut2.includes('CLAUDE.md'), 'hook claude-code should mention CLAUDE.md');
let hookExit = null;
try {
  execSync(`node ${CLI} hook notanagent`, { cwd: TEST_DIR, encoding: 'utf8', stdio: 'pipe' });
  hookExit = 0;
} catch (e) {
  hookExit = e.status;
}
check(hookExit === 1, 'hook with an unknown agent should exit 1');
const hookFile = path.join(GLOBAL_CWD, 'AGENTS.md');
run(`hook opencode -o ${hookFile}`);
check(fs.existsSync(hookFile) && fs.readFileSync(hookFile, 'utf8').includes('OpenCode'), 'hook -o should write the file');
console.log('✓ hook works');

// Test 14: a project under a directory holding a store must NOT inherit ~/.agent-mem
console.log('\nTest 14: no silent attachment to the global store');
const projDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-isolation-'));
const isoOut = run('init', projDir);
check(fs.existsSync(path.join(projDir, '.agent-mem')), 'init must create a project-local .agent-mem');
check(!isoOut.includes(HOME_STORE), 'init must not silently attach to the global store in the home directory');
console.log('✓ local store isolated from global store');

// Cleanup
if (fs.existsSync(exportFile)) fs.unlinkSync(exportFile);
for (const d of [GLOBAL_CWD, projDir]) {
  if (fs.existsSync(d)) fs.rmSync(d, { recursive: true });
}
const localStore = path.join(TEST_DIR, '.agent-mem');
if (fs.existsSync(localStore)) fs.rmSync(localStore, { recursive: true });
if (failures > 0) {
  console.error(`\n❌ ${failures} check(s) failed`);
  process.exit(1);
}

console.log('\n✅ All tests passed!');
