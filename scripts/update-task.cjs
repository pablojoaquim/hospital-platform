#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { ROOT, DOC_PATHS, renderAll } = require('./build-backlog.cjs');
const { validate } = require('./validate-sdd.cjs');

const BACKLOG_PATH = path.join(ROOT, 'backlog', 'backlog.json');
const STATUSES = new Set(['todo', 'in_progress', 'blocked', 'done']);

function readBacklog() {
  return JSON.parse(fs.readFileSync(BACKLOG_PATH, 'utf8'));
}

function writeBacklogAndDocs(backlog) {
  fs.writeFileSync(BACKLOG_PATH, JSON.stringify(backlog, null, 2) + '\n', 'utf8');
  const rendered = renderAll(backlog);
  for (const rel of DOC_PATHS) {
    const target = path.join(ROOT, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, rendered[rel], 'utf8');
  }
}

function printSummary(backlog) {
  const { tasks, epics, milestones } = backlog;
  const counts = { done: 0, in_progress: 0, todo: 0, blocked: 0 };
  for (const t of tasks) counts[t.status] += 1;
  console.log('SDD backlog status');
  console.log(`Milestones: ${milestones.length} | Epics: ${epics.length} | Tasks: ${tasks.length} | done: ${counts.done}, in_progress: ${counts.in_progress}, todo: ${counts.todo}, blocked: ${counts.blocked}`);
  console.log('');
  console.log('By milestone:');
  for (const m of milestones) {
    const msTasks = tasks.filter((t) => t.milestone === m.id);
    const msCounts = { done: 0, in_progress: 0, todo: 0, blocked: 0 };
    for (const t of msTasks) msCounts[t.status] += 1;
    console.log(`- ${m.id} ${m.title}: ${msCounts.done}/${msTasks.length} done (in_progress ${msCounts.in_progress}, todo ${msCounts.todo}, blocked ${msCounts.blocked})`);
  }
  console.log('');
  const inProgress = tasks.filter((t) => t.status === 'in_progress');
  console.log('In progress: ' + (inProgress.length ? inProgress.map((t) => t.id).join(', ') : '(none)'));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const ready = tasks.filter((t) => t.status === 'todo' && t.dependsOn.every((d) => byId.has(d) && byId.get(d).status === 'done'));
  console.log('Next ready todo (dependencies done): ' + (ready.length ? ready.slice(0, 5).map((t) => `${t.id} — ${t.title}`).join('; ') : '(none)'));
  const blocked = tasks.filter((t) => t.status === 'blocked');
  if (blocked.length) console.log('Blocked: ' + blocked.map((t) => t.id).join(', '));
}

function main(argv = process.argv.slice(2)) {
  if (argv.length === 0) {
    printSummary(readBacklog());
    return 0;
  }
  const backlog = readBacklog();
  const taskId = argv[0];
  const task = backlog.tasks.find((t) => t.id === taskId);
  if (!task) {
    console.error('Unknown task ID: ' + taskId);
    return 1;
  }
  if (argv.length === 1) {
    console.log(JSON.stringify(task, null, 2));
    return 0;
  }
  const status = argv[1];
  if (!STATUSES.has(status)) {
    console.error('Invalid status: ' + status + ' (expected todo, in_progress, blocked or done)');
    return 1;
  }
  const evidence = argv.slice(2).join(' ').trim();
  if (status === 'done') {
    if (!evidence) {
      console.error('Marking a task done requires concrete evidence as an argument.');
      return 1;
    }
    const byId = new Map(backlog.tasks.map((t) => [t.id, t]));
    const unfinished = task.dependsOn.filter((d) => !byId.has(d) || byId.get(d).status !== 'done');
    if (unfinished.length) {
      console.error('Cannot mark ' + taskId + ' done; unfinished dependencies: ' + unfinished.join(', '));
      return 1;
    }
  } else if (evidence) {
    console.error('Evidence is only recorded when marking a task done.');
    return 1;
  }

  task.status = status;
  if (status === 'done') {
    task.evidence = evidence;
    task.completedAt = new Date().toISOString();
  } else {
    delete task.evidence;
    delete task.completedAt;
  }

  writeBacklogAndDocs(backlog);
  const result = validate(backlog, ROOT);
  if (!result.valid) {
    console.error('Task updated but SDD validation failed:');
    for (const e of result.errors) console.error('- ' + e);
    return 1;
  }
  console.log(`Updated ${taskId} -> ${status}${status === 'done' ? ' (evidence recorded, completedAt set)' : ''}`);
  printSummary(backlog);
  return 0;
}

module.exports = { main, printSummary };

if (require.main === module) {
  process.exitCode = main();
}
