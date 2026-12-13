import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, 'pixelloom-image-to-video.json');
const raw = await readFile(file, 'utf8');
const workflow = JSON.parse(raw);

const errors = [];
const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
const names = new Set(nodes.map((node) => node.name));
if (nodes.length === 0) errors.push('workflow has no nodes');
if (names.size !== nodes.length) errors.push('node names must be unique');

for (const [source, outputs] of Object.entries(workflow.connections ?? {})) {
  if (!names.has(source)) errors.push(`connection source does not exist: ${source}`);
  for (const outputGroup of Object.values(outputs ?? {})) {
    for (const branch of outputGroup ?? []) {
      for (const edge of branch ?? []) {
        if (!names.has(edge.node)) errors.push(`connection target does not exist: ${edge.node}`);
      }
    }
  }
}

if (/webhook[_]url/i.test(raw)) errors.push('workflow must not include a webhook field');
if (/\b(?:sk|pk|api|key)[-_][A-Za-z0-9_-]{16,}\b/i.test(raw)) errors.push('possible secret/token found');
if (/c_[A-Za-z0-9_-]+|n_ai_[A-Za-z0-9_-]+/.test(raw)) errors.push('bench image path found');
for (const node of nodes) {
  const credentialJson = JSON.stringify(node.credentials ?? {});
  if (/"(?:value|password|apiKey|token)"\s*:\s*"(?!\s*")[^"]{8,}"/i.test(credentialJson)) {
    errors.push(`credential value appears embedded in node ${node.name}`);
  }
}

if (errors.length) {
  console.error(`Validation failed:\n- ${errors.join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log(`Validated ${nodes.length} nodes and all workflow connections; no secrets or webhook fields found.`);
}
