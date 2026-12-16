#!/usr/bin/env node
/**
 * agent-mem-sentinel-auto
 * 
 * Automatic session memory wrapper for AI coding agents.
 * Uses native agent hooks (Claude Code SessionStart/Stop, etc.) to
 * auto-record and auto-load context without manual commands.
 * 
 * This goes beyond the `hook` command which only generates documentation.
 * This script is MEANT TO BE CALLED BY THE AGENT'S HOOK SYSTEM.
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CLI = path.join(__dirname, 'agent-mem-sentinel.js');

/**
 * Parse JSON input from stdin (hook event payload)
 */
function parseHookInput() {
  try {
    const input = fs.readFileSync(0, 'utf8').trim();
    if (!input) return null;
    return JSON.parse(input);
  } catch (e) {
    return null;
  }
}

/**
 * Run agent-mem-sentinel command and return output
 */
function runMemSentinel(args, options = {}) {
  try {
    const output = execSync(`node ${CLI} ${args}`, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 10000,
      cwd: options.cwd || process.cwd(),
      env: { ...process.env, ...options.env }
    });
    return output.trim();
  } catch (e) {
    // Silently fail - we don't want to break the agent's workflow
    return null;
  }
}

/**
 * Extract a meaningful task/query from the session start event
 */
function extractTaskFromSessionStart(event) {
  // session_title is often set by the user or derived from the first message
  if (event.session_title && event.session_title !== 'New Session') {
    return event.session_title;
  }
  // initialUserMessage might contain the actual task
  if (event.initialUserMessage) {
    const msg = event.initialUserMessage;
    // Take first 100 chars as query
    return msg.slice(0, 100);
  }
  // source might indicate resume/compact/etc
  if (event.source && event.source !== 'startup') {
    return `resume: ${event.source}`;
  }
  return 'session start';
}

/**
 * Extract a summary from the stop event
 */
function extractSummaryFromStop(event) {
  // last_assistant_message contains what the agent did
  if (event.last_assistant_message) {
    const msg = event.last_assistant_message;
    // Try to extract a meaningful summary (first sentence or first 150 chars)
    const sentences = msg.match(/[^.!?]+[.!?]/);
    if (sentences && sentences[0].length > 20) {
      return sentences[0].trim().slice(0, 150);
    }
    return msg.slice(0, 150);
  }
  return 'session work completed';
}

/**
 * SessionStart hook: load relevant context and inject it
 */
function handleSessionStart(event) {
  const task = extractTaskFromSessionStart(event);
  
  // Run context command to get relevant memories
  const contextOutput = runMemSentinel(`context --query "${task.replace(/"/g, '\\"')}" --limit 5`);
  
  if (contextOutput && !contextOutput.includes('No memories found')) {
    // Output the memories as context for the agent
    // The stdout of SessionStart hook is added to the agent's context
    console.log(contextOutput);
  }
  // If no memories, output nothing (silent success)
}

/**
 * Stop hook: record a memory of what was done
 */
function handleStop(event) {
  const summary = extractSummaryFromStop(event);
  
  // Run record command to save the memory
  // Use a short summary, content can be the full last message if needed
  const content = event.last_assistant_message 
    ? event.last_assistant_message.slice(0, 500)
    : summary;
  
  runMemSentinel(
    `record --summary "${summary.replace(/"/g, '\\"')}" ` +
    `--content "${content.replace(/"/g, '\\"')}" ` +
    `--tags "auto,session"`
  );
  
  // Exit 0 = success, exit 2 = block (we don't want to block)
  process.exit(0);
}

/**
 * Main entry point
 */
function main() {
  const event = parseHookInput();
  
  if (!event) {
    // No event data - might be called manually for testing
    console.error('Usage: called by agent hook system with JSON event on stdin');
    console.error('Events: SessionStart, Stop');
    process.exit(1);
  }
  
  const hookEvent = event.hook_event || event.event || event.type;
  
  switch (hookEvent) {
    case 'SessionStart':
    case 'session_start':
    case 'sessionStart':
      handleSessionStart(event);
      break;
    case 'Stop':
    case 'stop':
      handleStop(event);
      break;
    default:
      // Unknown event - silent success
      break;
  }
}

main();