// Self-check for the bulk import parser: node scripts/check-endpoint-import.mjs (Node 22.6+ strips the TS types)
import assert from 'node:assert/strict'
import { parseImport } from '../lib/endpoint-io.ts'

const [a] = parseImport('[{"path":"users"}]')
assert.equal(a.method, 'GET'); assert.equal(a.path, '/users'); assert.equal(a.name, 'GET /users')
assert.equal(a.response?.status_code, 200); assert.deepEqual(a.response?.body, {})

const [b] = parseImport(JSON.stringify({ version: 1, endpoints: [{ name: 'x', method: 'post', path: '/a', response: { status_code: 201, delay_ms: 99999 }, rules: [{ condition: { type: 'query' } }] }] }))
assert.equal(b.method, 'POST'); assert.equal(b.response?.delay_ms, 30000); assert.equal(b.rules?.length, 1)

for (const [input, msg] of [
    ['nope', /Not valid JSON/], ['{}', /Expected an array/], ['[]', /no endpoints/],
    ['[{"method":"GET"}]', /"path" is required/], ['[{"path":"/a","method":"HEAD"}]', /method must be/],
    ['[{"path":"/a"},{"path":"a"}]', /appears twice/], ['[{"path":"/a","response":{"status_code":42}}]', /status_code/],
    ['[{"path":"/a","rules":[{}]}]', /condition/],
]) assert.throws(() => parseImport(input), msg)

assert.equal(parseImport('```json\n[{"path":"/x"}]\n```')[0].path, '/x')

console.log('endpoint import parser: ok')
