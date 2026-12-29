import esbuild from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * esbuild plugin that minifies the static `const CSS = \`...\`;` template literal
 * inside `src/client/styles.ts` at build time without changing source readability.
 */
export function createInlineStylesMinifyPlugin() {
  return {
    name: 'sap-lens-inline-styles-minify',
    setup(build) {
      build.onLoad({ filter: /[\\/]src[\\/]client[\\/]styles\.ts$/ }, async (args) => {
        const raw = await fs.readFile(args.path, 'utf8');
        const match = raw.match(/(const\s+CSS\s*=\s*`)([\s\S]*?)(`;)/);
        if (!match) {
          return { contents: raw, loader: 'ts' };
        }
        const cssBody = match[2];
        // Safety guard: never transform if dynamic template interpolations exist
        if (cssBody.includes('${')) {
          return { contents: raw, loader: 'ts' };
        }
        const transformed = await esbuild.transform(cssBody, {
          loader: 'css',
          minify: true,
        });
        const escapedCss = transformed.code
          .trim()
          .replace(/\\/g, '\\\\')
          .replace(/`/g, '\\`')
          .replace(/\$\{/g, '\\${');
        const nextSource =
          raw.slice(0, match.index) +
          match[1] +
          escapedCss +
          match[3] +
          raw.slice(match.index + match[0].length);
        return {
          contents: nextSource,
          loader: 'ts',
          resolveDir: path.dirname(args.path),
        };
      });
    },
  };
}
