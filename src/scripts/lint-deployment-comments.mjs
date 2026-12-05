import { globSync, readFileSync } from 'node:fs';
import { parseSync } from 'oxc-parser';
import { CST, Lexer } from 'yaml';

const scripts = globSync(['alchemy.run.{js,mjs,ts}', 'astro*.{js,mjs,ts}', 'src/platform/**/*.{js,jsx,mjs,ts,tsx}']);
const workflows = globSync('.github/workflows/*.{yml,yaml}');
const message = 'Comments are not allowed in deployment code or workflows.';

function report(file, line) {
  process.stderr.write(`${file}:${line}: ${message}\n`);
  process.exitCode = 1;
}

for (const file of [...scripts, ...globSync('wrangler.jsonc')].toSorted()) {
  const source = readFileSync(file, 'utf8');
  const json = file.endsWith('.jsonc');
  const input = json ? `(${source})` : source;
  const { comments } = parseSync(json ? 'config.js' : file, input);
  for (const comment of comments) {
    report(file, input.slice(0, comment.start).split('\n').length);
  }
}

for (const file of workflows.toSorted()) {
  let line = 1;
  for (const token of new Lexer().lex(readFileSync(file, 'utf8'))) {
    if (CST.tokenType(token) === 'comment') {
      report(file, line);
    }
    line += token.split('\n').length - 1;
  }
}
