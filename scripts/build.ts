// Builds the package (dist/) and the page (dist-page/index.html, one file that needs no other).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { type BuildOptions, build } from 'esbuild';

// Windows shells write other characters wrongly into a file, and the hashes would no longer fit.
const NOT_ASCII = /[^\t\n\x20-\x7e]/;

rmSync('dist', { recursive: true, force: true });
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.build.json'], {
  stdio: 'inherit',
});

const script = plain(await bundle({ entryPoints: ['src/page/page.ts'], format: 'iife' }));
const style = await bundle({ entryPoints: ['src/page/page.css'] });
if (/<\/script/i.test(script) || /<\/style/i.test(style)) {
  throw new Error('The script or style holds a closing tag and cannot stand inside the page.');
}

const policy = [
  "default-src 'none'",
  `script-src '${hash(script)}'`,
  `style-src '${hash(style)}'`,
  'img-src data:',
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
].join('; ');

let page = readFileSync('src/page/index.html', 'utf8');
fill('POLICY', `<meta http-equiv="Content-Security-Policy" content="${policy}" />`);
fill('STYLE', `<style>${style}</style>`);
fill('SCRIPT', `<script>${script}</script>`);
if (NOT_ASCII.test(page)) throw new Error('The page holds a character beyond ASCII.');
mkdirSync('dist-page', { recursive: true });
writeFileSync('dist-page/index.html', page);

async function bundle(options: BuildOptions): Promise<string> {
  const { outputFiles } = await build({
    ...options,
    bundle: true,
    minify: true,
    write: false,
    target: 'es2022',
    legalComments: 'none',
  });
  const [file] = outputFiles ?? [];
  if (file === undefined) throw new Error('esbuild returned nothing.');
  return file.text;
}

/** The same script in ASCII: esbuild leaves other characters in regular expressions as they are. */
function plain(text: string): string {
  return text.replace(
    /[\u0080-\uffff]/g,
    (sign) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

function fill(name: string, content: string): void {
  const mark = `<!-- ${name} -->`;
  if (!page.includes(mark)) throw new Error(`src/page/index.html has no ${mark}`);
  page = page.replace(mark, () => content);
}

function hash(content: string): string {
  return `sha256-${createHash('sha256').update(content).digest('base64')}`;
}
