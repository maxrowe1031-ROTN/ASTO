// Only public game and portfolio documents enter the Pages deployment.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
export const PAGES_PAYLOAD = ['index.html','about.html','styles','src','puzzles','CNAME','.nojekyll','docs/presentation','docs/asto-gdd.html'];
export function buildPages(root, out) {
  if (existsSync(out)) throw new Error('Pages output must be a fresh directory');
  mkdirSync(out, { recursive: true });
  for (const name of PAGES_PAYLOAD) {
    mkdirSync(dirname(resolve(out,name)), { recursive: true });
    cpSync(resolve(root,name), resolve(out,name), { recursive: true });
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) buildPages(resolve('.'),resolve('dist/pages'));
