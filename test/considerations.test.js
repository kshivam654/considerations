'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const { extract, render, upsert, START, END } = require('../lib/considerations');

const ROOT = path.join(__dirname, '..');
const MSG = `Fix duplicate invoices on retry

Retry reuses the idempotency key.

Considerations:
- Why: the key is on the job row.
- Risk: old jobs have no key and
  can still double-send.
- Unchecked: Stripe sandbox.

Co-Authored-By: Someone <a@b.c>`;

test('extract reads bullets, joins wrapped lines, stops at blank line', () => {
  assert.deepStrictEqual(extract(MSG), [
    'Why: the key is on the job row.',
    'Risk: old jobs have no key and can still double-send.',
    'Unchecked: Stripe sandbox.',
  ]);
});

test('extract stops at a trailer directly after the block', () => {
  assert.deepStrictEqual(extract('s\n\nConsiderations:\n- Why: x\nCo-Authored-By: A <a@b.c>'), ['Why: x']);
});

test('extract: none, missing, inline', () => {
  assert.deepStrictEqual(extract('s\n\nConsiderations: none'), []);
  assert.deepStrictEqual(extract('s\n\nbody'), []);
  assert.deepStrictEqual(extract('s\n\nconsiderations: Why: one-liner'), ['Why: one-liner']);
});

test('render skips commits without considerations', () => {
  const out = render([{ sha: 'abcdef123', message: MSG }, { sha: '999', message: 'chore\n\nConsiderations: none' }]);
  assert.ok(out.startsWith(START) && out.endsWith(END));
  assert.ok(out.includes('**abcdef1** Fix duplicate invoices on retry'));
  assert.ok(!out.includes('chore'));
  assert.strictEqual(render([{ sha: '1', message: 'x' }]), '');
});

test('upsert appends, replaces in place, removes when empty', () => {
  const a = upsert('Intro', `${START}\nold\n${END}`);
  assert.strictEqual(a, `Intro\n\n${START}\nold\n${END}\n`);
  const b = upsert(`${a}after`, `${START}\nnew\n${END}`);
  assert.ok(b.includes('new') && !b.includes('old') && b.startsWith('Intro') && b.endsWith('after'));
  assert.strictEqual(upsert(a, ''), 'Intro');
  assert.strictEqual(upsert('', `${START}\nx\n${END}`), `${START}\nx\n${END}\n`);
});

// --- hooks, run as Claude Code runs them ---

function hook(name, payload, env = {}) {
  const r = spawnSync('node', [path.join(ROOT, 'hooks', name)], {
    input: JSON.stringify(payload), encoding: 'utf8', env: { ...process.env, ...env },
  });
  assert.strictEqual(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null;
}
const bash = (command, cwd) => ({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd });

function repo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cons-'));
  const g = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  g('init', '-q', '-b', 'main');
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
  g('checkout', '-q', '-b', 'feat');
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', MSG);
  return dir;
}

test('guard denies a commit without considerations, allows one with', () => {
  assert.strictEqual(hook('guard.js', bash('git commit -m "fix thing"')).permissionDecision, 'deny');
  assert.strictEqual(hook('guard.js', bash('git add . && git commit -am "fix"')).permissionDecision, 'deny');
  assert.strictEqual(hook('guard.js', bash(`git commit -m "$(cat <<'EOF'\nfix\n\nConsiderations:\n- Why: x\nEOF\n)"`)), null);
  assert.strictEqual(hook('guard.js', bash('git commit -m "fix" -m "Considerations: none"')), null);
});

test('guard lets through what it cannot read and non-commits', () => {
  for (const c of ['git commit', 'git commit -F msg.txt', 'git commit --amend --no-edit', 'git commit-tree x -m y', 'git status', 'npm test']) {
    assert.strictEqual(hook('guard.js', bash(c)), null, c);
  }
  assert.strictEqual(hook('guard.js', { tool_name: 'Edit', tool_input: {} }), null);
  assert.strictEqual(hook('guard.js', bash('git commit -m x'), { CONSIDERATIONS: 'off' }), null);
});

test('guard denies gh pr create without the section and hands it over', () => {
  const dir = repo();
  const out = hook('guard.js', bash('gh pr create --base main --title t --body "hi"', dir));
  assert.strictEqual(out.permissionDecision, 'deny');
  assert.ok(out.permissionDecisionReason.includes(START));
  assert.ok(out.permissionDecisionReason.includes('Risk: old jobs have no key and can still double-send.'));
  assert.strictEqual(hook('guard.js', bash(`gh pr create --base main --body "hi ${START} x"`, dir)), null);
  assert.strictEqual(hook('guard.js', bash('gh pr create --base main --fill', dir)), null);
  assert.strictEqual(hook('guard.js', bash('glab mr create --target-branch main -d "hi"', dir)).permissionDecision, 'deny');
});

test('inject emits the rules for session and subagent starts', () => {
  for (const ev of ['SessionStart', 'SubagentStart']) {
    const out = hook('inject.js', { hook_event_name: ev });
    assert.strictEqual(out.hookEventName, ev);
    assert.ok(out.additionalContext.includes('Considerations:') && !out.additionalContext.startsWith('---'));
    assert.ok(!out.additionalContext.includes('${CLAUDE_PLUGIN_ROOT}'));
  }
});

test('cli collect and pr-body', () => {
  const dir = repo();
  const cli = path.join(ROOT, 'bin', 'considerations.js');
  const section = execFileSync('node', [cli, 'collect', 'main'], { cwd: dir, encoding: 'utf8' });
  assert.ok(section.includes('Unchecked: Stripe sandbox.'));
  const body = path.join(dir, 'body.md');
  fs.writeFileSync(body, 'Summary');
  const out = execFileSync('node', [cli, 'pr-body', body], { input: JSON.stringify({ sha: 'abc1234', message: MSG }) + '\n', encoding: 'utf8' });
  assert.ok(out.startsWith('Summary\n\n' + START));
});
