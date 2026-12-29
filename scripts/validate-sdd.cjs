#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const {
  MILESTONES, TDD_APIS, EVENTS_14, AC_ITEMS, E2E_ITEMS, NFR_ITEMS,
  PERMISSION_CATALOG, ADR_IDS, BD_IDS
} = require('./lib/sdd-constants.cjs');
const { renderAll, DOC_PATHS, ROOT } = require('./build-backlog.cjs');

const PERMISSION_SET = new Set(PERMISSION_CATALOG);
const TASK_STATUSES = new Set(['todo', 'in_progress', 'blocked', 'done']);
const TASK_TYPES = new Set(['docs', 'feature', 'backend', 'database', 'devops', 'test', 'frontend', 'security', 'websocket']);
const DELIBERATION_PATTERNS = [
  /\bLet's\b/i,
  /\bWait:/,
  /\bPrefer\s+(?:to|the|using)\b/i,
  /\bor canonical\b/i,
  /\bCanonical:/,
  /\?\s+(?:or|canonical|Wait|maybe)\b/i
];

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function isStringArray(v) {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

function isNonEmptyStringArray(v) {
  return Array.isArray(v) && v.length > 0 && v.every((x) => isNonEmptyString(x));
}

function milestoneNumber(id) {
  return Number.parseInt(String(id).slice(1), 10);
}

function parsePermissionCell(cell) {
  const rawPerm = String(cell).replace(/`/g, '').replace(/platformPermission:\s*/g, '').replace(/\(.*?\)/g, '').trim();
  return rawPerm.split(/\s*(?:\/|\bor\b)\s*/).map((s) => s.trim()).filter(Boolean);
}

function validate(backlog, rootDir = ROOT) {
  const errors = [];
  const add = (msg) => { errors.push(msg); };

  if (!backlog || typeof backlog !== 'object' || Array.isArray(backlog)) {
    return { valid: false, errors: ['backlog/backlog.json must be a JSON object'], summary: {} };
  }

  // ---- Milestones ----
  const milestoneIds = MILESTONES.map((m) => m.id);
  const msById = new Map();
  if (!Array.isArray(backlog.milestones)) {
    add('milestones must be an array');
  } else {
    if (backlog.milestones.length !== MILESTONES.length) add('milestones must contain exactly ' + MILESTONES.length + ' entries (M0..M10)');
    for (const m of backlog.milestones) {
      if (!m || !isNonEmptyString(m.id)) { add('milestone missing id'); continue; }
      if (msById.has(m.id)) add('duplicate milestone ' + m.id);
      msById.set(m.id, m);
      if (!isNonEmptyString(m.title)) add('milestone ' + m.id + ' missing title');
      if (!isNonEmptyString(m.tddPhase)) add('milestone ' + m.id + ' missing tddPhase');
      if (!isNonEmptyString(m.exitCriteria)) add('milestone ' + m.id + ' missing exitCriteria');
      if (!isNonEmptyString(m.demo)) add('milestone ' + m.id + ' missing demo');
      if (!Array.isArray(m.dependsOnMilestones)) add('milestone ' + m.id + ' dependsOnMilestones must be an array');
      for (const d of m.dependsOnMilestones || []) {
        if (!milestoneIds.includes(d)) add('milestone ' + m.id + ' depends on unknown milestone ' + d);
        if (d === m.id) add('milestone ' + m.id + ' depends on itself');
        if (milestoneIds.includes(d) && milestoneNumber(d) >= milestoneNumber(m.id)) add('milestone ' + m.id + ' must depend only on earlier milestones');
      }
    }
    for (const id of milestoneIds) if (!msById.has(id)) add('missing milestone ' + id);
  }

  // ---- Epics ----
  const epics = Array.isArray(backlog.epics) ? backlog.epics : [];
  if (!Array.isArray(backlog.epics) || epics.length === 0) add('epics must be a non-empty array');
  const epicById = new Map();
  const parsedApiSpecs = new Map(); // api key -> { epicId, permission }
  for (const e of epics) {
    if (!e || !isNonEmptyString(e.id)) { add('epic missing id'); continue; }
    if (!/^E\d{2}$/.test(e.id)) add('epic id has invalid format: ' + e.id);
    if (epicById.has(e.id)) add('duplicate epic ' + e.id);
    epicById.set(e.id, e);
    if (!isNonEmptyString(e.title)) add('epic ' + e.id + ' missing title');
    if (!isNonEmptyString(e.slug)) add('epic ' + e.id + ' missing slug');
    else if (!/^\d{2}-[a-z0-9-]+$/.test(e.slug)) add('epic ' + e.id + ' slug has invalid format: ' + e.slug);
    if (!isNonEmptyString(e.milestone) || !msById.has(e.milestone)) add('epic ' + e.id + ' has unknown milestone ' + e.milestone);
    if (!isNonEmptyString(e.spec) || e.spec !== 'specs/' + e.slug + '/spec.md') add('epic ' + e.id + ' spec path must equal specs/' + e.slug + '/spec.md');
    if (!isNonEmptyString(e.plan) || e.plan !== 'specs/' + e.slug + '/plan.md') add('epic ' + e.id + ' plan path must equal specs/' + e.slug + '/plan.md');
    if (!isNonEmptyStringArray(e.tddRefs)) add('epic ' + e.id + ' tddRefs must be a non-empty string array');
    if (!isNonEmptyStringArray(e.adrs)) add('epic ' + e.id + ' adrs must be a non-empty string array');
    for (const a of e.adrs || []) if (!ADR_IDS.includes(a)) add('epic ' + e.id + ' references unknown ADR ' + a);
    if (!Array.isArray(e.businessDecisions)) add('epic ' + e.id + ' businessDecisions must be an array');
    for (const b of e.businessDecisions || []) if (!BD_IDS.includes(b)) add('epic ' + e.id + ' references unknown business decision ' + b);

    const specPath = path.join(rootDir, e.spec || '');
    const planPath = path.join(rootDir, e.plan || '');
    if (!fs.existsSync(specPath)) {
      add('epic ' + e.id + ' spec file missing: ' + e.spec);
    } else {
      const specText = fs.readFileSync(specPath, 'utf8');
      const matches = Array.from(specText.matchAll(/^### (FR-\d{2}) — (.+)$/gm));
      const seenFr = new Set();
      for (const m of matches) {
        if (seenFr.has(m[1])) add('epic ' + e.id + ' duplicate requirement heading ' + m[1] + ' in spec');
        seenFr.add(m[1]);
        if (!isNonEmptyString(m[2])) add('epic ' + e.id + ' requirement ' + m[1] + ' has empty title');
      }
      e._specFrs = seenFr;
      const rowRe = /^\|\s*(GET|POST|PUT|PATCH|DELETE)\s*\|\s*`([^`]+)`\s*\|\s*((?:\\.|[^|])*)\|\s*((?:\\.|[^|])*)\|\s*((?:\\.|[^|])*)\|\s*((?:\\.|[^|])*)\|\s*$/gm;
      for (const m of specText.matchAll(rowRe)) {
        const method = m[1];
        const apiPath = m[2].trim();
        const permissionCell = m[4];
        if (!apiPath.startsWith('/api/v1/')) add('epic ' + e.id + ' API path must start with /api/v1/: ' + apiPath);
        const key = method + ' ' + apiPath;
        if (parsedApiSpecs.has(key)) add('API ' + key + ' declared in both ' + parsedApiSpecs.get(key).epicId + ' and ' + e.id);
        parsedApiSpecs.set(key, { epicId: e.id, permission: permissionCell });
        const parts = parsePermissionCell(permissionCell);
        if (parts.length === 0) add('epic ' + e.id + ' API ' + key + ' has empty permission cell');
        for (const p of parts) {
          if (!PERMISSION_SET.has(p)) add('epic ' + e.id + ' API ' + key + ' permission token not in catalog: ' + p);
        }
      }
    }
    if (!fs.existsSync(planPath)) {
      add('epic ' + e.id + ' plan file missing: ' + e.plan);
    }
  }

  // ---- Tasks ----
  const tasks = Array.isArray(backlog.tasks) ? backlog.tasks : [];
  if (!Array.isArray(backlog.tasks) || tasks.length === 0) add('tasks must be a non-empty array');
  const taskById = new Map();
  for (const t of tasks) {
    if (!t || !isNonEmptyString(t.id)) { add('task missing id'); continue; }
    if (!/^E\d{2}-T\d{2}$/.test(t.id)) add('task id has invalid format: ' + t.id);
    if (taskById.has(t.id)) add('duplicate task ' + t.id);
    taskById.set(t.id, t);
    const epic = epicById.get(t.epic);
    if (!epic) add('task ' + t.id + ' belongs to unknown epic ' + t.epic);
    if (!t.id.startsWith(String(t.epic) + '-')) add('task ' + t.id + ' id prefix does not match epic ' + t.epic);
    if (!isNonEmptyString(t.milestone) || !msById.has(t.milestone)) add('task ' + t.id + ' has unknown milestone ' + t.milestone);
    if (epic && t.milestone !== epic.milestone) add('task ' + t.id + ' milestone ' + t.milestone + ' differs from epic home milestone ' + epic.milestone);
    if (epic && (t.spec !== epic.spec || t.plan !== epic.plan)) add('task ' + t.id + ' spec/plan paths must match epic ' + epic.id);
    if (!isNonEmptyString(t.title)) add('task ' + t.id + ' missing title');
    if (!isNonEmptyString(t.description)) add('task ' + t.id + ' missing description');
    if (!TASK_TYPES.has(t.type)) add('task ' + t.id + ' has unknown type ' + t.type);
    if (!TASK_STATUSES.has(t.status)) add('task ' + t.id + ' has invalid status ' + t.status);
    if (typeof t.estimateDays !== 'number' || !Number.isFinite(t.estimateDays) || t.estimateDays <= 0) add('task ' + t.id + ' estimateDays must be a positive number');
    if (!Array.isArray(t.dependsOn)) add('task ' + t.id + ' dependsOn must be an array');
    else {
      const seenDeps = new Set();
      for (const d of t.dependsOn) {
        if (seenDeps.has(d)) add('task ' + t.id + ' duplicate dependency ' + d);
        seenDeps.add(d);
        if (d === t.id) add('task ' + t.id + ' depends on itself');
      }
    }
    if (!isNonEmptyStringArray(t.requirements)) add('task ' + t.id + ' requirements must be a non-empty string array');
    else {
      for (const r of t.requirements) {
        if (!/^E\d{2}-FR-\d{2}$/.test(r)) add('task ' + t.id + ' requirement has invalid format: ' + r);
        else if (!r.startsWith(String(t.epic) + '-')) add('task ' + t.id + ' requirement ' + r + ' does not belong to its epic');
      }
    }
    if (!isNonEmptyStringArray(t.verification)) add('task ' + t.id + ' verification must be a non-empty array of non-empty strings');
    if (t.status === 'done') {
      if (!isNonEmptyString(t.evidence)) add('done task ' + t.id + ' requires non-empty evidence');
      if (!isNonEmptyString(t.completedAt) || Number.isNaN(Date.parse(t.completedAt))) add('done task ' + t.id + ' requires valid completedAt timestamp');
    } else {
      if (t.evidence != null) add('non-done task ' + t.id + ' must not have evidence');
      if (t.completedAt != null) add('non-done task ' + t.id + ' must not have completedAt');
    }

    for (const [field, label] of [
      ['apiRefs', 'apiRefs'], ['eventRefs', 'eventRefs'], ['acceptanceCriteria', 'acceptanceCriteria'],
      ['e2eScenarios', 'e2eScenarios'], ['nfrRefs', 'nfrRefs']
    ]) {
      if (!isStringArray(t[field])) add('task ' + t.id + ' ' + label + ' must be an array of strings');
    }
    if (t.businessDecisions != null) {
      if (!isStringArray(t.businessDecisions)) add('task ' + t.id + ' businessDecisions must be an array of strings');
      else for (const b of t.businessDecisions) {
        if (!BD_IDS.includes(b)) add('task ' + t.id + ' references unknown business decision ' + b);
        if (epic && !(epic.businessDecisions || []).includes(b)) add('task ' + t.id + ' business decision ' + b + ' is not listed in epic ' + epic.id);
      }
    }
    for (const a of t.acceptanceCriteria || []) if (!Object.prototype.hasOwnProperty.call(AC_ITEMS, a)) add('task ' + t.id + ' references unknown AC ' + a);
    for (const id of t.e2eScenarios || []) if (!Object.prototype.hasOwnProperty.call(E2E_ITEMS, id)) add('task ' + t.id + ' references unknown E2E ' + id);
    for (const n of t.nfrRefs || []) if (!Object.prototype.hasOwnProperty.call(NFR_ITEMS, n)) add('task ' + t.id + ' references unknown NFR ' + n);
    for (const ev of t.eventRefs || []) {
      if (!EVENTS_14.includes(ev) && ev !== 'internal.display.refresh') add('task ' + t.id + ' references unknown event ' + ev);
    }
  }

  // Dependencies, milestone ordering, status and cycles
  for (const t of tasks) {
    for (const d of t.dependsOn || []) {
      const dep = taskById.get(d);
      if (!dep) { add('task ' + t.id + ' depends on unknown task ' + d); continue; }
      if (msById.has(t.milestone) && msById.has(dep.milestone) && milestoneNumber(dep.milestone) > milestoneNumber(t.milestone)) {
        add('task ' + t.id + ' (' + t.milestone + ') depends on later milestone task ' + d + ' (' + dep.milestone + ')');
      }
      if (t.status === 'done' && dep.status !== 'done') add('done task ' + t.id + ' depends on non-done task ' + d);
    }
  }
  const visitState = new Map();
  function dfs(id, stack) {
    const st = visitState.get(id);
    if (st === 2) return;
    if (st === 1) { add('dependency cycle: ' + stack.concat(id).join(' -> ')); return; }
    visitState.set(id, 1);
    const task = taskById.get(id);
    for (const d of task && task.dependsOn ? task.dependsOn : []) {
      if (taskById.has(d)) dfs(d, stack.concat(id));
    }
    visitState.set(id, 2);
  }
  for (const id of taskById.keys()) dfs(id, []);

  // ---- Requirements bi-directional + plan task listing ----
  const taskIdsByEpic = new Map();
  for (const t of tasks) {
    if (!taskIdsByEpic.has(t.epic)) taskIdsByEpic.set(t.epic, []);
    taskIdsByEpic.get(t.epic).push(t);
  }
  for (const e of epics) {
    const epicTasks = taskIdsByEpic.get(e.id) || [];
    const specFrs = e._specFrs || new Set();
    if (epicTasks.length === 0) add('epic ' + e.id + ' has no tasks');
    const referenced = new Set();
    for (const t of epicTasks) {
      for (const req of t.requirements || []) {
        if (!req.startsWith(e.id + '-')) continue;
        const local = req.slice(e.id.length + 1);
        referenced.add(local);
        if (!specFrs.has(local)) add('task ' + t.id + ' requires ' + req + ' but spec.md has no ### ' + local + ' heading');
      }
    }
    for (const fr of specFrs) if (!referenced.has(fr)) add('epic ' + e.id + ' spec requirement ' + fr + ' is not referenced by any task');
    const planPath = path.join(rootDir, e.plan || '');
    if (fs.existsSync(planPath)) {
      const planText = fs.readFileSync(planPath, 'utf8');
      for (const t of epicTasks) {
        if (!planText.includes('`' + t.id + '`')) add('epic ' + e.id + ' plan.md does not list backticked task ID ' + t.id);
      }
    }
  }

  // ---- API table vs task tags vs apiCoverage / supportingApis ----
  const specApiKeys = new Set(parsedApiSpecs.keys());
  const apiCoverage = backlog.apiCoverage && typeof backlog.apiCoverage === 'object' && !Array.isArray(backlog.apiCoverage) ? backlog.apiCoverage : null;
  if (!apiCoverage) add('apiCoverage must be an object map');
  const covKeys = apiCoverage ? Object.keys(apiCoverage) : [];
  const covKeySet = new Set(covKeys);

  for (const key of TDD_APIS) {
    if (!specApiKeys.has(key)) add('TDD API missing from all epic spec API tables: ' + key);
    if (!covKeySet.has(key)) add('TDD API missing from apiCoverage: ' + key);
  }
  for (const key of specApiKeys) if (!covKeySet.has(key)) add('API in spec table missing from apiCoverage: ' + key);
  for (const key of covKeys) if (!specApiKeys.has(key)) add('API in apiCoverage has no matching spec table row: ' + key);

  for (const [key, entry] of Object.entries(apiCoverage || {})) {
    const ids = entry && Array.isArray(entry.tasks) ? entry.tasks : null;
    if (!ids || ids.length === 0) { add('apiCoverage ' + key + ' must have non-empty tasks array'); continue; }
    const seen = new Set();
    for (const id of ids) {
      if (!taskById.has(id)) add('apiCoverage ' + key + ' references unknown task ' + id);
      if (seen.has(id)) add('apiCoverage ' + key + ' duplicates task ' + id);
      seen.add(id);
      const ownerEpic = parsedApiSpecs.get(key) && parsedApiSpecs.get(key).epicId;
      if (ownerEpic && taskById.has(id) && taskById.get(id).epic !== ownerEpic) add('apiCoverage ' + key + ' task ' + id + ' is not in owning epic ' + ownerEpic);
    }
  }
  for (const t of tasks) {
    const epic = epicById.get(t.epic);
    for (const key of t.apiRefs || []) {
      if (!specApiKeys.has(key)) add('task ' + t.id + ' apiRefs key not present in any spec API table: ' + key);
      else if (epic && parsedApiSpecs.get(key).epicId !== epic.id) add('task ' + t.id + ' tags API ' + key + ' owned by ' + parsedApiSpecs.get(key).epicId);
      const entry = apiCoverage && apiCoverage[key];
      if (entry && Array.isArray(entry.tasks) && !entry.tasks.includes(t.id)) add('task ' + t.id + ' tags API ' + key + ' but apiCoverage does not list the task');
    }
  }
  for (const key of covKeys) {
    const entry = apiCoverage[key];
    for (const id of entry && Array.isArray(entry.tasks) ? entry.tasks : []) {
      const t = taskById.get(id);
      if (t && !(t.apiRefs || []).includes(key)) add('apiCoverage ' + key + ' lists task ' + id + ' but task apiRefs lacks the API');
    }
  }
  const tddSet = new Set(TDD_APIS);
  const expectedSupporting = covKeys.filter((k) => !tddSet.has(k)).sort();
  if (!Array.isArray(backlog.supportingApis)) add('supportingApis must be an array');
  else {
    const actualSupporting = backlog.supportingApis.slice().sort();
    if (actualSupporting.length !== expectedSupporting.length || actualSupporting.some((k, i) => k !== expectedSupporting[i])) {
      add('supportingApis must exactly equal the sorted non-TDD API keys from apiCoverage');
    }
  }

  // ---- Trace maps ----
  function checkTraceMap(name, sourceItems, taskField) {
    const map = backlog[name];
    if (!map || typeof map !== 'object' || Array.isArray(map)) { add(name + ' must be an object map'); return; }
    const expectedKeys = Object.keys(sourceItems).sort();
    const actualKeys = Object.keys(map).sort();
    if (expectedKeys.length !== actualKeys.length || expectedKeys.some((k, i) => k !== actualKeys[i])) {
      add(name + ' keys must exactly match expected: ' + expectedKeys.join(', '));
    }
    for (const k of expectedKeys) {
      const entry = map[k];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { add(name + ' ' + k + ' must be an entry object'); continue; }
      if (entry.description !== sourceItems[k]) add(name + ' ' + k + ' description must match canonical text');
      const ids = entry.tasks;
      if (!Array.isArray(ids) || ids.length === 0) { add(name + ' ' + k + ' must have non-empty tasks array'); continue; }
      const seen = new Set();
      for (const id of ids) {
        if (!taskById.has(id)) add(name + ' ' + k + ' references unknown task ' + id);
        if (seen.has(id)) add(name + ' ' + k + ' duplicates task ' + id);
        seen.add(id);
      }
    }
    for (const t of tasks) {
      for (const k of t[taskField] || []) {
        if (map[k] && Array.isArray(map[k].tasks) && !map[k].tasks.includes(t.id)) add('task ' + t.id + ' tags ' + taskField + ' ' + k + ' but ' + name + ' does not list the task');
      }
      const tagged = new Set(t[taskField] || []);
      for (const k of expectedKeys) {
        if (map[k] && Array.isArray(map[k].tasks) && map[k].tasks.includes(t.id) && !tagged.has(k)) {
          add(name + ' ' + k + ' lists task ' + t.id + ' but task ' + taskField + ' lacks it');
        }
      }
    }
  }
  checkTraceMap('acceptanceCriteria', AC_ITEMS, 'acceptanceCriteria');
  checkTraceMap('e2eScenarios', E2E_ITEMS, 'e2eScenarios');
  checkTraceMap('nfrCoverage', NFR_ITEMS, 'nfrRefs');

  const eventCatalog = backlog.eventCatalog && typeof backlog.eventCatalog === 'object' && !Array.isArray(backlog.eventCatalog) ? backlog.eventCatalog : null;
  if (!eventCatalog) add('eventCatalog must be an object map');
  else {
    const actual = Object.keys(eventCatalog).sort();
    const expected = EVENTS_14.slice().sort();
    if (actual.length !== expected.length || actual.some((k, i) => k !== expected[i])) {
      add('eventCatalog keys must be exactly the 14 TDD §10.2 event names');
    }
    for (const ev of EVENTS_14) {
      const entry = eventCatalog[ev];
      if (!entry || !Array.isArray(entry.tasks) || entry.tasks.length === 0) { add('eventCatalog ' + ev + ' must have non-empty tasks array'); continue; }
      const seen = new Set();
      for (const id of entry.tasks) {
        if (!taskById.has(id)) add('eventCatalog ' + ev + ' references unknown task ' + id);
        if (seen.has(id)) add('eventCatalog ' + ev + ' duplicates task ' + id);
        seen.add(id);
        const t = taskById.get(id);
        if (t && !(t.eventRefs || []).includes(ev)) add('eventCatalog ' + ev + ' lists task ' + id + ' but task eventRefs lacks it');
      }
    }
    if (Object.prototype.hasOwnProperty.call(eventCatalog, 'internal.display.refresh')) add('eventCatalog must not include internal.display.refresh');
    for (const t of tasks) {
      for (const ev of t.eventRefs || []) {
        if (!EVENTS_14.includes(ev)) {
          if (ev !== 'internal.display.refresh') add('task ' + t.id + ' references unknown event ' + ev);
          continue;
        }
        if (eventCatalog[ev] && !eventCatalog[ev].tasks.includes(t.id)) add('task ' + t.id + ' eventRefs includes ' + ev + ' but eventCatalog does not list it');
      }
    }
  }

  // ---- ADRs, BDs, docs format, deliberation ----
  const adrReadmePath = path.join(rootDir, 'docs', 'ADR', 'README.md');
  const adrReadme = fs.existsSync(adrReadmePath) ? fs.readFileSync(adrReadmePath, 'utf8') : '';
  if (!adrReadme) add('docs/ADR/README.md missing');
  for (const id of ADR_IDS) {
    if (!adrReadme.includes('| ' + id + ' |')) add('ADR ' + id + ' not listed in docs/ADR/README.md');
    const file = path.join(rootDir, 'docs', 'ADR', id + '.md');
    if (!fs.existsSync(file)) { add('missing ADR file docs/ADR/' + id + '.md'); continue; }
    const text = fs.readFileSync(file, 'utf8');
    for (const section of ['## Context', '## Alternatives', '## Decision', '## Consequences']) {
      if (!text.includes(section)) add(id + '.md missing required section ' + section);
    }
  }
  const bdPath = path.join(rootDir, 'docs', 'business-decisions.md');
  const bdText = fs.existsSync(bdPath) ? fs.readFileSync(bdPath, 'utf8') : '';
  if (!bdText) add('docs/business-decisions.md missing');
  for (const id of BD_IDS) {
    if (!new RegExp('^### ' + id + ' — ', 'm').test(bdText)) add('business decision ' + id + ' heading missing in docs/business-decisions.md');
  }

  const backlogPath = path.join(rootDir, 'backlog', 'backlog.json');
  if (fs.existsSync(backlogPath)) {
    const raw = fs.readFileSync(backlogPath, 'utf8');
    try {
      const parsed = JSON.parse(raw);
      const expected = JSON.stringify(parsed, null, 2) + '\n';
      if (raw !== expected) add('backlog/backlog.json must use 2-space indentation, LF line endings and a trailing newline');
    } catch (err) {
      add('backlog/backlog.json is not valid JSON: ' + err.message);
    }
  }

  let expectedDocs = null;
  try { expectedDocs = renderAll(backlog); } catch (err) { add('failed to render generated docs: ' + err.message); }
  if (expectedDocs) {
    for (const rel of DOC_PATHS) {
      const file = path.join(rootDir, rel);
      if (!fs.existsSync(file)) add('generated doc missing: ' + rel);
      else if (fs.readFileSync(file, 'utf8') !== expectedDocs[rel]) add('generated doc is stale: ' + rel + ' (run `npm run sdd:build`)');
    }
  }

  const specsDir = path.join(rootDir, 'specs');
  if (fs.existsSync(specsDir)) {
    for (const entry of fs.readdirSync(specsDir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === '_shared') continue;
      for (const name of ['spec.md', 'plan.md']) {
        const file = path.join(specsDir, entry.name, name);
        if (!fs.existsSync(file)) { add('missing spec artifact specs/' + entry.name + '/' + name); continue; }
        const text = fs.readFileSync(file, 'utf8');
        for (const re of DELIBERATION_PATTERNS) {
          if (re.test(text)) add('deliberation marker ' + re + ' found in specs/' + entry.name + '/' + name);
        }
      }
    }
  }

  const counts = { done: 0, in_progress: 0, todo: 0, blocked: 0 };
  for (const t of tasks) if (Object.prototype.hasOwnProperty.call(counts, t.status)) counts[t.status] += 1;
  const summary = {
    milestones: msById.size,
    epics: epicById.size,
    tasks: taskById.size,
    done: counts.done,
    inProgress: counts.in_progress,
    todo: counts.todo,
    blocked: counts.blocked,
    apis: covKeys.length,
    tddApis: TDD_APIS.length,
    supportingApis: Array.isArray(backlog.supportingApis) ? backlog.supportingApis.length : 0,
    acceptanceCriteria: backlog.acceptanceCriteria ? Object.keys(backlog.acceptanceCriteria).length : 0,
    e2eScenarios: backlog.e2eScenarios ? Object.keys(backlog.e2eScenarios).length : 0,
    nfrCoverage: backlog.nfrCoverage ? Object.keys(backlog.nfrCoverage).length : 0,
    eventCatalog: eventCatalog ? Object.keys(eventCatalog).length : 0
  };
  return { valid: errors.length === 0, errors, summary };
}

function main(argv = process.argv.slice(2)) {
  const rootDir = ROOT;
  const backlogPath = path.join(rootDir, 'backlog', 'backlog.json');
  let backlog;
  try {
    backlog = JSON.parse(fs.readFileSync(backlogPath, 'utf8'));
  } catch (err) {
    console.error('Cannot read backlog/backlog.json: ' + err.message);
    return 1;
  }
  const result = validate(backlog, rootDir);
  if (result.errors.length) {
    console.error('SDD validation failed with ' + result.errors.length + ' error(s):');
    for (const e of result.errors) console.error('- ' + e);
    return 1;
  }
  console.log('SDD validation passed: ' + JSON.stringify(result.summary));
  if (argv.includes('--quiet')) return 0;
  console.log('All milestones, epics, tasks, FR links, API/event/AC/E2E/NFR trace maps, permissions, ADRs, business decisions and generated docs are consistent.');
  return 0;
}

module.exports = { validate, main };

if (require.main === module) {
  process.exitCode = main();
}
