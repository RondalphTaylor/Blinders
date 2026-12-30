import test from 'node:test'
import assert from 'node:assert/strict'
import { classify, createFallbackMatcher } from '../src/classifier.ts'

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

import { compileScorer } from '../src/scoring.ts'
import { parseRules } from '../src/rules.ts'

const rules = {
  core: ['Python data science', 'Pandas', 'NumPy'],
  related: ['Python', 'data analysis', 'machine learning'],
  supporting: ['statistics', 'data cleaning', 'Jupyter'],
  exclusions: ['snake', 'game development'], intent: 'educational',
}
test('strict scoring, explanations and keyword boosts', () => {
  const score = compileScorer(rules, ['Python', 'SQL'])
  assert.equal(score('Python basics').score, 45)
  assert.equal(score('SQL lecture').visible, false)
  assert.equal(score('My pet python snake').score, 0)
  assert.equal(score('Python game development').matches.find(m => m.group === 'exclusions').points, -70)
  assert.equal(score('PYTHON statistics').visible, true)
  assert.equal(score('NoSQL statistics').score, 0)
  assert.equal(score('Python data science').score, 75)
  assert.equal(score('What is this?', 'Pandas').score, 60)
  assert.equal(score('NumPy course', 'snake').score, 50)
})
test('deduplication, caps and field priority', () => {
  const score = compileScorer(rules, [])
  assert.equal(score('Python Python', 'Python').score, 35)
  assert.equal(score('Python data analysis machine learning').score, 70)
  assert.equal(score('Python statistics data cleaning Jupyter').score, 65)
  assert.equal(score('Pandas NumPy tutorial course').score, 85)
  assert.equal(score('Pandas Python statistics').score, 100)
  assert.equal(score('Python', 'data analysis tutorial').score, 60)
  assert.equal(score('Pandas snake', 'game development').score, 5)
})
test('worker rejects malformed rules', () => {
  assert.equal(parseRules(rules), rules)
  assert.equal(parseRules(null), null)
  assert.equal(parseRules({}), null)
  for (const bad of [{ core: [] }, { related: [1] }, { exclusions: ['!'] },
    { intent: 'wrong' }, { supporting: Array(80).fill('more') }]) {
    assert.equal(parseRules({ ...rules, ...bad }), null)
  }
})

test('only supplied rules determine which prerequisites count as core', () => {
  for (const term of ['data engineering', 'chord voicings', 'soil testing']) {
    const title = term + ' course'
    assert.equal(compileScorer({ ...rules, core: [term] }, [])(title).visible, true)
    assert.equal(compileScorer({ ...rules, related: [term] }, [])(title).visible, false)
    assert.equal(compileScorer({ ...rules, exclusions: [term] }, [])(title).visible, false)
  }
})

test('Gemini fallback requires distinct evidence across topics', () => {
  const fallback = objective => createFallbackMatcher({ ...session, objective, keywords: [] })
  const match = fallback('Learn Python for data science')
  assert.equal(match('Python Python', 'Python basics'), false)
  assert.equal(match('ETL', 'PySpark'), false)
  assert.equal(match('Data engineering', ''), false)
  assert.equal(match('Python', 'Data analysis'), true)
  assert.equal(fallback('Learn jazz guitar')('Jazz radio', ''), false)
  assert.equal(fallback('Learn jazz guitar')('Guitar lesson', 'Jazz chords'), true)
  assert.equal(fallback('Learn chess')('Chess openings', ''), true)
  assert.equal(createFallbackMatcher(session)('SQL', ''), true)
})
