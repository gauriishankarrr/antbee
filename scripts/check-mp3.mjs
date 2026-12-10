// Self-check for the MP3 header parser: node scripts/check-mp3.mjs
import assert from 'node:assert/strict'
import { mp3Info } from '../lib/mp3.ts'

const frame = (b2) => Buffer.from([0xff, 0xfb, b2, 0x00]) // MPEG1 Layer III
// 128 kbps frame (index 9), preceded by a 10-byte ID3v2 tag with 4 bytes of body, followed by an ID3v1 tag.
const id3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([4, 0, 0, 0, 0, 0, 4]), Buffer.alloc(4)])
const v1 = Buffer.concat([Buffer.from('TAG'), Buffer.alloc(125)])
const file = Buffer.concat([id3, frame(0x90), Buffer.alloc(200), v1])
const info = mp3Info(file)
assert.equal(info.kbps, 128)
assert.equal(info.audio.length, 4 + 200) // tags stripped
assert.equal(mp3Info(Buffer.from('not an mp3 at all')), null)
assert.equal(mp3Info(Buffer.concat([frame(0xf0), Buffer.alloc(8)])), null) // bitrate index 15 is invalid
console.log('mp3 ok')
