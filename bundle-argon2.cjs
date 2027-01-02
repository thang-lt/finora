// Regenerate the checked-in browser dependency with npm ci && npm run build:argon2.
const {buildSync} = require('esbuild')
const {readFileSync} = require('node:fs')
const {dirname, join} = require('node:path')
const dependency = dirname(require.resolve('@noble/hashes/argon2.js'))
const license = readFileSync(join(dependency, 'LICENSE'), 'utf8').trim()
const {version} = require(join(dependency, 'package.json'))

buildSync({
  absWorkingDir: __dirname,
  stdin: {
    contents: "import {argon2idAsync} from '@noble/hashes/argon2.js'; globalThis.FinoraArgon2id = argon2idAsync",
    resolveDir: __dirname
  },
  banner: {js: '/* Bundled @noble/hashes ' + version + ' via bundle-argon2.cjs\n' + license + '\n*/'},
  outfile: 'argon2id.js',
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022'
})
