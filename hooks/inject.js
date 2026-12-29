#!/usr/bin/env node
'use strict';
// SessionStart + SubagentStart: give the model the considerations rules.
// Subagents do not see SessionStart context, so they get their own copy.

const fs = require('fs');
const path = require('path');

if (process.env.CONSIDERATIONS === 'off') process.exit(0);

const root = path.join(__dirname, '..');
let event = 'SessionStart';
try {
  event = JSON.parse(fs.readFileSync(0, 'utf8')).hook_event_name || event;
} catch (e) { /* no payload: treat as session start */ }

const body = fs.readFileSync(path.join(root, 'skills', 'considerations', 'SKILL.md'), 'utf8')
  .replace(/^---[\s\S]*?---\s*/, '')
  .split('${CLAUDE_PLUGIN_ROOT}').join(root);

fs.writeSync(1, JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: body } }));
