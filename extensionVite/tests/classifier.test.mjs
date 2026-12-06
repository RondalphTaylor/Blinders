import test from 'node:test'
import assert from 'node:assert/strict'
import { classify } from '../src/classifier.ts'

const session = { id: 'session', objective: 'Study databases', keywords: ['SQL', 'B-tree indexes'], endsAt: 2000 }
const video = { url: new URL('https://www.youtube.com/watch?v=123'), metadataId: '123', title: 'SQL lecture' }
for (const [name, title, expected] of [
  ['case independent keyword', 'Introduction to Sql', null],
  ['whole phrase', 'B-tree indexes explained', null],
  ['unrelated video', 'Music compilation', 'unrelated'],
  ['whole word only', 'NoSQL history', 'unrelated'],
  ['no metadata yet', '', null],
]) {
  test(name, () => assert.equal(classify({ ...video, title }, session, 1000), expected))
}
test('stale metadata waits for the new video', () => {
  assert.equal(classify({ ...video, metadataId: 'previous', title: 'Unrelated' }, session, 1000), null)
})
test('objective provides default terms', () => {
  assert.equal(classify({ ...video, title: 'Databases explained' }, { ...session, keywords: [] }, 1000), null)
  assert.equal(classify(video, { ...session, keywords: [] }, 1000), 'unrelated')
})
for (const [href, expected] of [
  ['https://www.youtube.com/shorts/123', 'shorts'],
  ['https://www.youtube.com/results?search_query=shorts', null],
  ['https://www.youtube.com/shortstuff', null],
  ['https://youtube.com.example.org/shorts/123', null],
]) {
  test(href, () => assert.equal(classify({ ...video, url: new URL(href) }, session, 1000), expected))
}
test('expiry applies to Shorts too', () => assert.equal(classify({
  ...video, url: new URL('https://www.youtube.com/shorts/123'),
}, session, 2000), null))
