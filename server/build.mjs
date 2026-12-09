// Bundle server + logika game bersama (../src/systems, ../src/data) jadi satu file dist/index.js.
import * as esbuild from 'esbuild';
import { spawn } from 'node:child_process';

const watch = process.argv.includes('--watch');
const opts = {
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  outfile: 'dist/index.js',
  sourcemap: true,
  packages: 'external', // dependency npm tetap di node_modules
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
  logLevel: 'info',
};

if (!watch) {
  await esbuild.build(opts);
} else {
  let child;
  const ctx = await esbuild.context({
    ...opts,
    plugins: [
      {
        name: 'restart',
        setup(b) {
          b.onEnd((r) => {
            if (r.errors.length) return;
            child?.kill();
            child = spawn('node', ['--enable-source-maps', 'dist/index.js'], { stdio: 'inherit' });
          });
        },
      },
    ],
  });
  await ctx.watch();
}
