'use strict';
// Parse "Considerations:" blocks out of commit messages and render them for a PR/MR description.

const { execFileSync } = require('child_process');

const START = '<!-- considerations:start -->';
const END = '<!-- considerations:end -->';
const HEADING = /^considerations:\s*(.*)$/i;
const TRAILER = /^[A-Za-z][\w-]*: \S/; // e.g. "Co-Authored-By: ..." ends the block

// Returns the block's bullet lines, or [] when there is none or it says "none".
function extract(message) {
  const lines = String(message || '').replace(/\r\n/g, '\n').split('\n');
  const at = lines.findIndex((l) => HEADING.test(l.trim()));
  if (at === -1) return [];
  const inline = lines[at].trim().match(HEADING)[1];
  if (/^none\b/i.test(inline)) return [];
  const out = inline ? [inline] : [];
  for (const line of lines.slice(at + 1)) {
    if (!line.trim()) break;
    if (!/^\s/.test(line) && !line.startsWith('-') && TRAILER.test(line)) break;
    if (/^\s/.test(line) && out.length && !line.trim().startsWith('-')) {
      out[out.length - 1] += ' ' + line.trim(); // wrapped continuation of the previous bullet
    } else {
      out.push(line.trim().replace(/^[-*]\s*/, ''));
    }
  }
  return out;
}

// commits: [{ sha, message }] in any order; output keeps the given order.
function render(commits) {
  const parts = [];
  for (const { sha, message } of commits) {
    const items = extract(message);
    if (!items.length) continue;
    const subject = String(message).split('\n')[0].trim();
    parts.push(`**${String(sha).slice(0, 7)}** ${subject}\n` + items.map((i) => `- ${i}`).join('\n'));
  }
  if (!parts.length) return '';
  return `${START}\n## Considerations\n\n_Decisions, rejected options, risks and unchecked areas recorded at commit time. Reviewers: start here._\n\n${parts.join('\n\n')}\n${END}`;
}

// Replace the marked section in a PR body, or append it. An empty section removes the old one.
function upsert(body, section) {
  body = String(body || '');
  const s = body.indexOf(START);
  const e = body.indexOf(END);
  if (s !== -1 && e > s) {
    const rest = (body.slice(0, s) + body.slice(e + END.length)).trim();
    return section ? `${body.slice(0, s)}${section}${body.slice(e + END.length)}` : rest;
  }
  if (!section) return body;
  return body.trim() ? `${body.trimEnd()}\n\n${section}\n` : `${section}\n`;
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

function defaultBase(cwd) {
  try {
    return git(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], cwd).trim();
  } catch (e) {
    return 'main';
  }
}

// Commits on HEAD that are not on base, oldest first.
function commitsSince(base, cwd) {
  const out = git(['log', '--reverse', '--format=%H%x1f%B%x1e', `${base}..HEAD`], cwd);
  return out.split('\x1e').map((r) => r.trim()).filter(Boolean).map((r) => {
    const [sha, message] = r.split('\x1f');
    return { sha, message };
  });
}

module.exports = { START, END, extract, render, upsert, defaultBase, commitsSince };
