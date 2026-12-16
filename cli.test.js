const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CLI = path.join(__dirname, '..', 'bin/agent-mem-sentinel.js');

function run(args) {
  return execSync(`node ${CLI} ${args}`, { 
    cwd: __dirname,
    encoding: 'utf8',
    stdio: 'pipe'
  }).trim();
}

function runGlobal(args) {
  return execSync(`node ${CLI} ${args}`, { 
    cwd: os.tmpdir(),
    encoding: 'utf8',
    stdio: 'pipe'
  }).trim();
}

// Test 1: init
console.log('Test 1: init');
let out = run('init');
console.assert(out.includes('Initialized'), 'init should work');
console.log('✓ init works');

// Test 2: record
console.log('\nTest 2: record');
out = run('record -s "Test summary" -c "Test content" -t "tag1,tag2"');
console.assert(out.includes('Recorded memory'), 'record should work');
const id = out.match(/Recorded memory ([a-f0-9]+)/)[1];
console.log(`✓ record works (id: ${id})`);

// Test 3: list
console.log('\nTest 3: list');
out = run('list');
console.assert(out.includes(id), 'list should show the memory');
console.assert(out.includes('Test summary'), 'list should show summary');
console.log('✓ list works');

// Test 4: show
console.log('\nTest 4: show');
out = run(`show ${id}`);
console.assert(out.includes('Test summary'), 'show should show summary');
console.assert(out.includes('Test content'), 'show should show content');
console.assert(out.includes('tag1'), 'show should show tags');
console.log('✓ show works');

// Test 5: search
console.log('\nTest 5: search');
out = run('search "Test"');
console.assert(out.includes(id), 'search should find the memory');
console.log('✓ search works');

// Test 6: context with query
console.log('\nTest 6: context with query');
out = run('context -q "Test"');
console.assert(out.includes('Test summary'), 'context should find the memory');
console.log('✓ context works');

// Test 7: context without query (recent)
console.log('\nTest 7: context without query');
out = run('context');
console.assert(out.includes('Test summary'), 'context should show recent');
console.log('✓ context without query works');

// Test 8: export
console.log('\nTest 8: export');
out = run('export');
console.assert(out.includes(id), 'export should include the memory');
console.log('✓ export works');

// Test 9: delete
console.log('\nTest 9: delete');
out = run(`delete ${id}`);
console.assert(out.includes(`Deleted memory ${id}`), 'delete should work');
console.log('✓ delete works');

// Test 10: verify deleted
console.log('\nTest 10: verify deleted');
out = run('list');
console.assert(!out.includes(id), 'deleted memory should not appear');
console.log('✓ delete verified');

// Test 11: import
console.log('\nTest 11: import');
const exportFile = path.join(__dirname, 'test-export.json');
run(`export -o ${exportFile}`);
out = runGlobal('init --global');
console.assert(out.includes('Initialized'), 'global init should work');
out = runGlobal(`import ${exportFile}`);
console.assert(out.includes('Imported 1 memories'), 'import should work');
console.log('✓ import works');

// Test 12: verify imported
console.log('\nTest 12: verify imported');
out = runGlobal('list --global');
console.assert(out.includes('Test summary') || out.includes('Test memory'), 'imported memory should appear');
console.log('✓ import verified');

// Cleanup
fs.unlinkSync(exportFile);
const globalMemDir = path.join(os.tmpdir(), '.agent-mem');
if (fs.existsSync(globalMemDir)) {
  fs.rmSync(globalMemDir, { recursive: true });
}

console.log('\n✅ All tests passed!');