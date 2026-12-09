#!/usr/bin/env node
// Gate de artefatos: PRD, spec/plano/contrato por feature, rastreabilidade e arquivo de estado.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const fail = (msg) => errors.push(msg);

// PRD
const prd = read('docs/PRD.md');
const criteriaSection = prd.slice(prd.indexOf('## 6. Critérios de aceite'), prd.indexOf('### Rastreabilidade'));
for (let i = 1; i <= 13; i++) {
  const r = `R${String(i).padStart(2, '0')}`;
  if (!criteriaSection.includes(r)) fail(`PRD: regra ${r} não é citada em nenhum critério`);
}
if (!/## 7\. Fora de escopo/.test(prd)) fail('PRD: falta seção Fora de escopo');
const featureIds = [...new Set([...prd.matchAll(/^### (F\d\d) — /gm)].map((m) => m[1]))];
if (featureIds.length < 5) fail(`PRD: só ${featureIds.length} features`);
const criteria = [...new Set([...criteriaSection.matchAll(/\*\*((F\d\d-C\d+)|(X\d\d))/g)].map((m) => m[1]))];
const crossIds = criteria.filter((c) => c.startsWith('X'));
const edges = [...prd.matchAll(/^\| (F\d\d) → (F\d\d) \| (X\d\d) \|/gm)];
if (!edges.length) fail('PRD: tabela de arestas do grafo vazia');
for (const [, , , x] of edges) if (!crossIds.includes(x)) fail(`PRD: aresta cita ${x}, que não está nos critérios`);

// Features
const featDir = path.join(root, 'docs/features');
const folders = readdirSync(featDir).filter((d) => /^F\d\d-/.test(d)).sort();
const contracts = {};
for (const id of featureIds) {
  const folder = folders.find((f) => f.startsWith(id + '-'));
  if (!folder) { fail(`${id}: pasta docs/features/${id}-* ausente`); continue; }
  for (const f of ['spec.md', 'plan.md', 'contract.md']) {
    if (!existsSync(path.join(featDir, folder, f))) fail(`${id}: falta ${f}`);
  }
  const contract = existsSync(path.join(featDir, folder, 'contract.md')) ? read(`docs/features/${folder}/contract.md`) : '';
  contracts[id] = contract;
  const mapping = contract.slice(contract.indexOf('## Mapeamento'));
  for (const c of criteria.filter((c) => c.startsWith(id + '-'))) {
    if (!new RegExp(String.raw`^\| ${c} \|.*T\d+`, 'm').test(mapping)) fail(`${id}: critério ${c} sem item no mapeamento do contrato`);
  }
}
for (const x of crossIds) {
  const found = Object.values(contracts).some((c) => new RegExp(String.raw`^\| ${x}\b.*\|.*T\d+`, 'm').test(c.slice(c.indexOf('## Mapeamento'))));
  if (!found) fail(`critério cross-feature ${x} não aparece no mapeamento de nenhum contrato`);
}

// Estado
const state = JSON.parse(read('project-state.json'));
for (const id of featureIds) {
  const f = state.features?.[id];
  if (!f) { fail(`project-state.json: ${id} ausente`); continue; }
  if (f.latestEvaluation && !existsSync(path.join(root, f.latestEvaluation))) fail(`project-state.json: ${id} aponta para ${f.latestEvaluation}, que não existe`);
  if (f.status === 'done' && !f.latestEvaluation) fail(`project-state.json: ${id} done sem relatório`);
}

for (const f of ['AGENTS.md', 'README.md']) if (!existsSync(path.join(root, f))) fail(`falta ${f}`);

if (errors.length) {
  console.error('Artefatos com problemas:\n - ' + errors.join('\n - '));
  process.exit(1);
}
console.log(`artefatos OK: ${featureIds.length} features, ${criteria.length} critérios (${crossIds.length} cross-feature), R01–R13 rastreadas`);
