// Explicitly invoked deployment command. Never run as a lifecycle script.
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const keys = ['DATA_GOV_IN_API_KEY', 'OPENAQ_API_KEY']
const cli = resolve('node_modules/@aws-amplify/backend-cli/lib/ampx.js')
const env = { ...process.env, AWS_REGION: 'ap-south-1', AWS_DEFAULT_REGION: 'ap-south-1' }
function run(args, input) {
  const result = spawnSync(process.execPath, args, {
    env,
    input,
    stdio: [input ? 'pipe' : 'inherit', 'inherit', 'inherit'],
  })
  if (result.status !== 0) process.exit(result.status || 1)
}
for (const key of keys) {
  if (!env[key]?.trim()) throw Error('Set ' + key + ' in .env before deployment.')
}
run(['--import', 'tsx', 'scripts/check-sources.ts'])
for (const key of keys) delete env[key]
for (const key of keys) run([cli, 'sandbox', 'secret', 'set', key], process.env[key])
run([cli, 'sandbox', '--once'])
