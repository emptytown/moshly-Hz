// Every text of the interface has its Portuguese in src/lib/pt.ts and its Spanish in src/lib/es.ts, with the same {values}. Run with `pnpm check:lang`.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSync } from 'vite';

const src = join(dirname(fileURLToPath(import.meta.url)), '../src');
const read = (file) => {
  const code = readFileSync(file, 'utf8'), { program, errors } = parseSync(file, code);
  if (errors.length) throw new Error(`${file}: ${errors[0].message}`);
  return { code, program };
};
const each = (node, visit) => {
  if (Array.isArray(node)) { node.forEach((child) => each(child, visit)); return; }
  if (!node || typeof node.type !== 'string') return;
  visit(node);
  for (const key in node) if (node[key] && typeof node[key] === 'object') each(node[key], visit);
};
const textOf = (node) => (node.type === 'Literal' && typeof node.value === 'string' ? node.value : null);

const languages = Object.entries({ Portuguese: 'pt', Spanish: 'es' }).map(([name, file]) => {
  const texts = new Map();
  each(read(join(src, `lib/${file}.ts`)).program, (node) => {
    if (node.type === 'Property' && textOf(node.value) !== null) texts.set(textOf(node.key) ?? node.key.name, textOf(node.value));
  });
  return { name, texts };
});

const used = new Map();
for (const entry of readdirSync(src, { recursive: true, withFileTypes: true })) {
  // The files shared with every tool bring their own texts.
  if (!/\.tsx?$/.test(entry.name) || /^moshly.*\.ts$/.test(entry.name)) continue;
  const file = join(entry.parentPath, entry.name), { code, program } = read(file);
  if (!/from '(\.\/|.*\/lib\/)lang'/.test(code)) continue; // its t(), if any, is another one
  each(program, (node) => {
    if (node.type !== 'CallExpression' || node.callee.name !== 't' || !node.arguments.length) return;
    const text = textOf(node.arguments[0]);
    if (text !== null && !used.has(text)) used.set(text, `${relative(src, file)}:${code.slice(0, node.start).split('\n').length}`);
  });
}

const values = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();
const wrong = languages.flatMap(({ name, texts }) => [...used].flatMap(([text, where]) => (!texts.has(text) ? [`${where}  no ${name} for: ${text}`] : values(text) !== values(texts.get(text)) ? [`${where}  other {values} in: ${texts.get(text)}`] : [])));
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`${used.size} texts, all in Portuguese and Spanish.`);
if (process.argv.includes('--unused')) for (const { name, texts } of languages) console.log([...texts.keys()].filter((text) => !used.has(text)).map((text) => `${name}: ${text}`).join('\n'));
