// Synthetic title fixtures, not collected browsing history. Each row has 10 useful
// and 10 off-topic cards. A slash separates title from optional description.
import assert from 'node:assert/strict'
import { createPhraseMatcher } from '../src/classifier.ts'
import { compileScorer } from '../src/scoring.ts'

const cases = [
  ['Learn Python for data science', 'educational', 'Pandas|NumPy|Scikit-learn|Matplotlib', 'Python|data analysis|machine learning', 'statistics', 'snake|game development',
    'Pandas basics|NumPy arrays|Scikit-learn tricks|Python data analysis|Matplotlib plots|Python machine learning|Statistics in Pandas|First notebook/NumPy|Dataframes with Pandas|Python statistics explained',
    'Python basics|My pet Python snake|Python game development|NBA statistics|Music mix|Machine learning news|Python web apps|Data analysis careers|Red pandas at play|Funny cats'],
  ['Fix PostgreSQL replication lag', 'troubleshooting', 'WAL replay|standby lag|replication slots|replication lag', 'PostgreSQL|replication|WAL', 'standby', 'MySQL|gaming',
    'WAL replay delay|Fix standby lag|Replication slots explained|PostgreSQL replication|PostgreSQL WAL tuning|Lag metrics/WAL replay|Debug replication lag|Monitor standby lag|Replication slots filling disk|Postgres replica delay',
    'PostgreSQL basics|WAL archives|DNA replication|MySQL replication lag|Standby flights|Gaming latency|PostgreSQL jobs|MySQL replication|SQL syntax|Lag in games'],
  ['Bake sourdough bread', 'creative', 'sourdough|levain|bread scoring', 'bread|starter|fermentation', 'flour', 'pizza|pancakes',
    'Sourdough guide|Mix levain|Bread scoring patterns|Bread starter recipe|Sourdough hydration|Feed your levain|Bread fermentation|Crust tricks/Sourdough|Starter for bread|Wild yeast loaves',
    'Pizza dough|Sourdough pancakes|Starter cars|Flour brands|Banana bread|Beer fermentation|Sourdough pizza|Bread prices|Starter homes|Pancakes for two'],
  ['Learn jazz guitar', 'educational', 'jazz guitar|chord melody|gypsy jazz guitar', 'jazz|guitar|bebop', 'voicings', 'piano|drums',
    'Jazz guitar lesson|Chord melody for beginners|Bebop guitar lines|Guitar jazz standards|Jazz guitar scales|Gypsy jazz guitar|Autumn Leaves/Chord melody|Jazz guitar voicings|Guitar bebop enclosures|Jazz comping on guitar',
    'Jazz piano|Guitar basics|Pop guitar|Bebop history|Jazz radio|Piano voicings|Rock drums|Guitar shopping|Jazz guitar vs piano|Chord melody on piano'],
  ['Research solar panel efficiency', 'research', 'solar efficiency|photovoltaic efficiency|perovskite cells', 'solar|efficiency|photovoltaic', 'panels', 'car|gaming',
    'Solar efficiency records|Photovoltaic efficiency data|Perovskite cells|Solar panel efficiency|Efficiency of photovoltaic modules|Solar cell efficiency|New results/Perovskite cells|Solar efficiency analysis|Photovoltaic module efficiency|PV conversion losses',
    'Solar eclipse|Fuel efficiency|Solar system|Car efficiency|Wood panels|Solar stocks|Photovoltaic jobs|Gaming efficiency|Solar lights|Kitchen makeover'],
  ['Design a Blender character', 'creative', 'character modeling|Blender sculpting|Blender character', 'Blender|character|sculpting', 'mesh', 'smoothie|mixer',
    'Blender character tutorial|Character modeling workflow|Blender sculpting brushes|Character rig in Blender|Blender stylized character|Blender character hair|My process/Character modeling|Character in Blender|Blender character mesh|Sculpting faces in Blender',
    'Blender smoothie|Best blender mixer|Character analysis|Blender lighting|Wire mesh|Clay sculpting|Blender cars|Character rankings|Blender news|Fruit smoothie'],
  ['Train for a marathon', 'educational', 'marathon training|marathon pace|long run', 'marathon|running|training', 'endurance', 'movie|gaming',
    'Marathon training week|Marathon pace guide|Long run fuel|Running a marathon|Training for the marathon|Long run recovery|Marathon training tips|Running your first marathon|Marathon pace calculator|26.2 mile prep',
    'Movie marathon|Gaming marathon|Dog training|Running a company|Endurance racing|Running news|Marathon history|Training parrots|Long run economics|Walking tour'],
  ['Fix React hydration errors', 'troubleshooting', 'hydration mismatch|hydration errors|hydration failed', 'React|hydration|SSR', 'server', 'water|sports',
    'React hydration mismatch|Hydration errors explained|SSR hydration failed|React hydration debugging|Hydration in SSR|Fix hydration errors|Hydration mismatch in Next|Server hydration failed|React client hydration|Why rendering differs/Hydration mismatch',
    'React basics|Sports hydration|Water and hydration|SSR news|Server shopping|React to music|Hydration drinks|React jobs|React CSS|Coding vlog'],
  ['Learn portrait photography', 'educational', 'portrait lighting|portrait photography|headshots', 'portrait|photography|lighting', 'lens', 'painting|drawing',
    'Portrait lighting setup|Portrait photography basics|Outdoor headshots|Photography portrait tips|Lighting a portrait|Portrait photography lens|Studio walkthrough/Headshots|Portrait lighting at night|Corporate headshots|Posing for portraits',
    'Portrait painting|Landscape photography|Lighting a kitchen|Lens reviews|Portrait drawing|Photography news|Lighting for film|Pet drawing|Headshots in games|Abstract art'],
  ['Study chess openings', 'educational', 'Sicilian defense|Queens gambit|chess openings|London system', 'chess|opening|gambit', 'theory', 'Netflix|movie',
    'Sicilian defense traps|Queens gambit lines|Chess openings ranked|London system setup|Chess opening tips|Opening ideas in chess|Chess gambit guide|My repertoire/Sicilian defense|London system theory|Chess opening principles',
    'Netflix Queens gambit|Movie opening|Chess finals|Opening a store|Game theory|Chess drama|Gambit movie|Chess history|Opening presents|London buses'],
]
for (const [split, rows] of [['development', cases.slice(0, 5)], ['held-out', cases.slice(5)]]) {
  const totals = { flat: [0, 0], scored: [0, 0] }
  for (const [objective, intent, ...columns] of rows) {
    const [core, related, supporting, exclusions, good, bad] = columns.map(column => column.split('|'))
    const flat = createPhraseMatcher([...core, ...related, ...supporting])
    const score = compileScorer({ core, related, supporting, exclusions, intent }, [])
    for (const [index, cards] of [good, bad].entries()) {
      assert.equal(cards.length, 10, objective)
      for (const card of cards) {
        const [title, description = ''] = card.split('/')
        totals.flat[index] += Number((flat(title) || flat(description)) === (index === 0))
        totals.scored[index] += Number(score(title, description).visible === (index === 0))
      }
    }
  }
  console.log(split, '[useful shown, distractions covered] out of 50 each', totals)
  assert.ok(totals.scored[0] >= 43 && totals.scored[1] >= 45)
}
