import { cp, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const source = resolve(here, '../src/db/migrations');
const target = resolve(here, '../dist/db/migrations');

await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });
console.log(`Copied SQL migrations to ${target}`);
