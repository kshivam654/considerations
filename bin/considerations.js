#!/usr/bin/env node
'use strict';
// considerations collect [base]          -> PR/MR section from commits in base..HEAD
// considerations pr-body <body-file>     -> body with the section upserted; commits as JSON lines on stdin
//                                           ({"sha": "...", "message": "..."} per line)

const fs = require('fs');
const { render, upsert, defaultBase, commitsSince } = require('../lib/considerations');

const [cmd, arg] = process.argv.slice(2);

if (cmd === 'collect') {
  const section = render(commitsSince(arg || defaultBase(process.cwd()), process.cwd()));
  process.stdout.write(section ? section + '\n' : '');
} else if (cmd === 'pr-body' && arg) {
  const commits = fs.readFileSync(0, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
  process.stdout.write(upsert(fs.readFileSync(arg, 'utf8'), render(commits)));
} else {
  process.stderr.write('usage: considerations collect [base] | considerations pr-body <body-file> < commits.jsonl\n');
  process.exit(2);
}
