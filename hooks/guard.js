#!/usr/bin/env node
'use strict';
// PreToolUse on Bash: deny `git commit -m ...` without a Considerations block, and
// `gh pr create` / `glab mr create` whose body lacks the collected section.
// Anything it cannot read (editor, -F file, --body-file, --fill) is let through.

const fs = require('fs');
const path = require('path');
const { START, render, defaultBase, commitsSince } = require('../lib/considerations');

const CLI = path.join(__dirname, '..', 'bin', 'considerations.js');

function deny(reason) {
  fs.writeSync(1, JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
  }));
  process.exit(0);
}

// Value of the first matching flag: "--base x", "--base=x", "-B x".
function flag(cmd, names) {
  for (const n of names) {
    const m = cmd.match(new RegExp(`(?:^|\\s)${n}(?:=|\\s+)(["']?)([^\\s"']+)\\1`));
    if (m) return m[2];
  }
  return null;
}

function check(input) {
  if (input.tool_name !== 'Bash') return;
  const cmd = String((input.tool_input || {}).command || '');
  const cwd = input.cwd || process.cwd();

  if (/\bgit\b(?:\s+-[cC]\s+\S+)*\s+commit(?![\w-])/.test(cmd)) {
    // shortcut: only inline messages are checked; -F/--file messages pass unchecked.
    if (!/(^|\s)(-m|--message)(=|\s|")|(^|\s)-[a-zA-Z]*m(\s|")/.test(cmd)) return;
    if (/(^|["'\s])considerations:/im.test(cmd)) return;
    deny('This commit message has no Considerations block. Add one after the body, before trailers, e.g.\n\n' +
      'Considerations:\n- Why: ...\n- Rejected: ...\n- Risk: ...\n- Unchecked: ...\n\n' +
      'Use only the labels that apply (Why, Rejected, Assumed, Risk, Unchecked, Intuition, Review). ' +
      'For a trivial commit write "Considerations: none". Then run the commit again.');
  }

  const gh = /\bgh\s+pr\s+create\b/.test(cmd);
  const glab = /\bglab\s+mr\s+create\b/.test(cmd);
  if (gh || glab) {
    if (cmd.includes(START)) return;
    if (/(^|\s)(--body-file|-F|--fill|-f|--web|-w)(=|\s|$)/.test(cmd)) return; // body not in the command
    const base = gh ? flag(cmd, ['--base', '-B']) : flag(cmd, ['--target-branch', '-b']);
    let section = '';
    try {
      section = render(commitsSince(base || defaultBase(cwd), cwd));
    } catch (e) {
      return; // no git, unknown base: never block on our own failure
    }
    if (!section) return;
    deny(`The ${gh ? 'PR' : 'MR'} description is missing the Considerations section collected from its commits. ` +
      'Append this block, unchanged, to the end of the body and run the command again:\n\n' + section +
      `\n\n(Regenerate with: node "${CLI}" collect ${base || '<base>'})`);
  }
}

if (process.env.CONSIDERATIONS === 'off') process.exit(0);
let raw = '';
try { raw = fs.readFileSync(0, 'utf8'); } catch (e) { process.exit(0); }
try { check(JSON.parse(raw)); } catch (e) { /* fail open */ }
