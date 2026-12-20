import { readFileSync, readdirSync, lstatSync } from 'node:fs'
import { join, relative } from 'node:path'

const keys = ['OPENAQ_API_KEY', 'DATA_GOV_IN_API_KEY'].map((key) => process.env[key])
if (keys.some((key) => !key)) throw Error('Both local keys are required for the prepublication scan.')
const outputs = JSON.parse(readFileSync('amplify_outputs.json', 'utf8'))
const paths = readdirSync('dist', { recursive: true }).map((file) => join('dist', file))
let linked = false,
  count = 0
for (const path of paths) {
  const stat = lstatSync(path)
  if (stat.isDirectory()) continue
  const file = relative('dist', path).replaceAll('\\', '/')
  if (
    !stat.isFile() ||
    !/^(?:index\.html|wind\.svg|oval\.webp|assets\/[\w.-]+\.(?:js|css|woff2))$/.test(file)
  ) {
    throw new Error('Unexpected build file ' + file)
  }
  const data = readFileSync(path)
  if (keys.some((key) => data.includes(key))) throw new Error('Private key present in ' + file)
  if (outputs.data?.url && data.includes(outputs.data.url)) linked = true
  count++
}
if (!linked || outputs.auth?.aws_region !== 'ap-south-1' || outputs.data?.aws_region !== 'ap-south-1')
  throw new Error('Rebuild against the deployed Mumbai backend first.')
console.log('Verified ' + count + ' static assets, Mumbai API reference and no station API keys.')
