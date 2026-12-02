import { expect, test } from 'claude-code/testing'
import { fixBidi } from './bidi'

const MARKS = /[\u200F\u2066\u2067\u2069]/g

// Marks spelled out, so a failure shows where they landed.
const show = (text: string) =>
  text.replace(/\u200F/g, '{M}').replace(/\u2067/g, '{R}').replace(/\u2066/g, '{L}').replace(/\u2069/g, '{P}')

const fixed = (text: string) => show(fixBidi(text))

// Whether each * or _ delimiter run can open and close emphasis, per CommonMark's flanking
// rules, with the marks read as the ordinary characters CommonMark takes them for.
function emphasis(text: string): string[] {
  const isSpace = (c: string) => c === '' || /\s/u.test(c)
  const isPunct = (c: string) => /[\p{P}\p{S}]/u.test(c)
  const runs: string[] = []
  for (const run of text.matchAll(/(?<!\\)(\*+|_+)/g)) {
    const before = text[run.index - 1] ?? ''
    const after = text[run.index + run[0].length] ?? ''
    const left = !isSpace(after) && (!isPunct(after) || isSpace(before) || isPunct(before))
    const right = !isSpace(before) && (!isPunct(before) || isSpace(after) || isPunct(after))
    const opens = run[0][0] === '*' ? left : left && (!right || isPunct(before))
    const closes = run[0][0] === '*' ? right : right && (!left || isPunct(after))
    runs.push(`${run[0]}:${opens ? 'o' : '-'}${closes ? 'c' : '-'}`)
  }
  return runs
}

// Every left-to-right isolate holds whole bracket pairs, so none is split across directions.
function isolatesKeepBracketsPaired(text: string): boolean {
  return [...text.matchAll(/\u2066([^\u2069]*)\u2069/g)].every(([, inner = '']) =>
    [['(', ')'], ['[', ']'], ['{', '}']].every(
      ([open = '', close = '']) => inner.split(open).length === inner.split(close).length))
}

test('a line that opens with an English word becomes right-to-left', () => {
  expect(fixed('React بيستخدم useState عشان يحفظ الحالة.'))
    .toBe('{M}{R}{L}React{P} بيستخدم {L}useState{P} عشان يحفظ الحالة.{P}')
})

test('dots, brackets and percent signs stay with their word; the sentence period stays outside', () => {
  expect(fixed('افتح الملف .env وغيّر init() إلى 8080.'))
    .toBe('{M}{R}افتح الملف {L}.env{P} وغيّر {L}init(){P} إلى {L}8080{P}.{P}')
  expect(fixed('الأداء اتحسن 40% و foo[0] هنا')).toBe('{M}{R}الأداء اتحسن {L}40%{P} و {L}foo[0]{P} هنا{P}')
})

test('a technical sentence with more English words than Arabic still reads right-to-left', () => {
  expect(fixed('- API بيرجع JSON فيه status و data.'))
    .toBe('- {M}{R}{L}API{P} بيرجع {L}JSON{P} فيه {L}status{P} و {L}data{P}.{P}')
})

test('an English reply that quotes one Arabic word stays left-to-right', () => {
  const reply = 'The word مرحبا means hello in Arabic, used as a greeting.'
  expect(fixBidi(reply)).toBe(reply)
})

test('Arabic punctuation alone does not make a line Arabic', () => {
  expect(fixBidi('React، Vue، Angular')).toBe('React، Vue، Angular')
})

const EMPHASIS_CASES = [
  '**مرحبا.**',
  '**(ملاحظة)** نص عربي هنا',
  'استخدم **`npm install`** هنا',
  'استخدم **init()** هنا',
  'استخدم _useState_ هنا',
  '**Docker** أداة لتشغيل التطبيقات في containers.',
  '1. **مهم:** الـ API بيرجع JSON',
  'نص **مهم** و ~~قديم~~ و *React* هنا.',
]

test('bold, italic and strikethrough still open and close where they did', () => {
  for (const line of EMPHASIS_CASES) {
    expect(emphasis(fixBidi(line))).toEqual(emphasis(line))
  }
  expect(fixed('**مرحبا.**')).toBe('**{M}{R}مرحبا.{P}**')
  expect(fixed('استخدم **init()** هنا')).toBe('{M}{R}استخدم **{L}init(){P}** هنا{P}')
  expect(fixed('استخدم _useState_ هنا')).toBe('{M}{R}استخدم _{L}useState{P}_ هنا{P}')
})

const BRACKET_CASES = [
  'هذا مهم (مثل React) جداً',
  '- `PORT` = 3000 (المنفذ)',
  'اختار React (الإصدار 19) دلوقتي',
  'الملف src/app.ts فيه 3 دوال: init() و render() و cleanup().',
  'جرّب (React و Vue) الأول',
]

test('a pair of brackets is never split between directions; dashes stay outside', () => {
  for (const line of BRACKET_CASES) expect(isolatesKeepBracketsPaired(fixBidi(line))).toBe(true)
  expect(fixed('هذا مهم (مثل React) جداً')).toBe('{M}{R}هذا مهم (مثل {L}React{P}) جداً{P}')
  expect(fixed('- `PORT` = 3000 (المنفذ)')).toBe('- {M}{R}{L}`PORT` = 3000{P} (المنفذ){P}')
  expect(fixed('التحديث تم على branch `feat/auth` — تمام'))
    .toBe('{M}{R}التحديث تم على {L}branch `feat/auth`{P} — تمام{P}')
})

test('link labels are fixed inside the link; addresses and titles are left whole', () => {
  expect(fixed('اقرأ [توثيق React](https://react.dev) الأول'))
    .toBe('{M}{R}اقرأ [توثيق {L}React{P}](https://react.dev) الأول{P}')
  expect(fixed('اقرأ [React توثيق](https://react.dev) الأول'))
    .toBe('{M}{R}اقرأ [{L}React{P} توثيق](https://react.dev) الأول{P}')
  expect(fixed('اقرأ [التوثيق](https://react.dev "React Docs") الأول'))
    .toBe('{M}{R}اقرأ [التوثيق](https://react.dev "React Docs") الأول{P}')
  expect(fixed('اقرأ [التوثيق](<https://example.com/a b>) الأول'))
    .toBe('{M}{R}اقرأ [التوثيق](<https://example.com/a b>) الأول{P}')
  expect(fixed('شوف https://react.dev/learn. وبعدين كمّل'))
    .toBe('{M}{R}شوف {L}https://react.dev/learn{P}. وبعدين كمّل{P}')
})

test('nothing is added inside code blocks, nested or tilde fences included', () => {
  const nested = 'شرح عربي هنا:\n````md\n```ts\nconst x = 1 // تعليق\n```\n````\nوبعدين React هنا'
  expect(fixed(nested)).toBe(
    '{M}{R}شرح عربي هنا:{P}\n````md\n```ts\nconst x = 1 // تعليق\n```\n````\n{M}{R}وبعدين {L}React{P} هنا{P}')
  const tilde = 'شرح عربي:\n```\n~~~\nconst y = 2 // تعليق\n```'
  expect(fixed(tilde)).toBe('{M}{R}شرح عربي:{P}\n```\n~~~\nconst y = 2 // تعليق\n```')
  const tildeFence = 'شرح:\n~~~bash\nnpm run dev # تشغيل\n~~~'
  expect(fixed(tildeFence)).toBe('{M}{R}شرح:{P}\n~~~bash\nnpm run dev # تشغيل\n~~~')
})

test('markdown block syntax at the start of a line keeps working', () => {
  expect(fixed('### Git: أهم الأوامر')).toBe('### {M}{R}{L}Git{P}: أهم الأوامر{P}')
  expect(fixed('>نص عربي هنا')).toBe('>{M}{R}نص عربي هنا{P}')
  expect(fixed('>> نص عربي هنا')).toBe('>> {M}{R}نص عربي هنا{P}')
  expect(fixed('- [ ] راجع React هنا')).toBe('- [ ] {M}{R}راجع {L}React{P} هنا{P}')
  expect(fixBidi('[الرابط]: https://example.com')).toBe('[الرابط]: https://example.com')
  expect(fixed('[^1]: ملاحظة عن React هنا')).toBe('[^1]: {M}{R}ملاحظة عن {L}React{P} هنا{P}')
  expect(fixed('نص عربي في آخره مسافتين  ')).toBe('{M}{R}نص عربي في آخره مسافتين{P}  ')
})

// The app lays a list out in the direction of its first item, so an item with no Arabic word
// (a bold label, a lone code span) would turn the whole list left to right.
const LIST_LABEL_CASES = [
  '- **Backend:**',
  '- `npm run build`',
  '  - `GET /users/:id`',
  '1. **Frontend**',
  '### Results',
  '> **Note:**',
]

test('in an Arabic message, a list item, heading or quote with no Arabic word is right-to-left too', () => {
  const message = (line: string) => `${line}\nنص عربي بعده هنا.`
  const firstLine = (line: string) => fixed(message(line)).split('\n')[0]
  expect(firstLine('- **Backend:**')).toBe('- **{M}{R}{L}Backend{P}:{P}**')
  expect(firstLine('- `npm run build`')).toBe('- {M}{R}{L}`npm run build`{P}{P}')
  expect(firstLine('  - `GET /users/:id`')).toBe('  - {M}{R}{L}`GET /users/:id`{P}{P}')
  expect(firstLine('1. **Frontend**')).toBe('1. **{M}{R}{L}Frontend{P}{P}**')
  expect(firstLine('### Results')).toBe('### {M}{R}{L}Results{P}{P}')
  expect(firstLine('> **Note:**')).toBe('> **{M}{R}{L}Note{P}:{P}**')
  for (const line of LIST_LABEL_CASES) {
    expect(emphasis(fixBidi(message(line)))).toEqual(emphasis(message(line)))
    const once = fixBidi(message(line))
    expect(show(fixBidi(once))).toBe(show(once))
  }
})

test('outside a list item, heading or quote, a line with no Arabic word is left alone', () => {
  const message = 'نص عربي هنا عن الموضوع.\nPlain English line\n<details>\n| git pull | git push |'
  const lines = fixBidi(message).split('\n')
  expect(lines.slice(1)).toEqual(['Plain English line', '<details>', '| git pull | git push |'])
})

test('an English message with a list keeps its English items left-to-right', () => {
  const reply = 'Steps to follow:\n- **Build:** run the build\n- مرحبا means hello in Arabic, keep it.'
  expect(fixBidi(reply).split('\n').slice(0, 2)).toEqual(['Steps to follow:', '- **Build:** run the build'])
})

test('tables are fixed cell by cell, splitting only where GitHub does', () => {
  expect(fixed('| git pull | بيجيب آخر تعديلات |')).toBe('| git pull | {M}{R}بيجيب آخر تعديلات{P} |')
  expect(fixed('| a \\| ب | شرح |')).toBe('| {M}{R}{L}a{P} \\| ب{P} | {M}{R}شرح{P} |')
})

test('icon-font glyphs and double-backtick code spans come through unchanged', () => {
  expect(fixBidi('أيقونة \uE000 في `code` هنا').replace(MARKS, '')).toBe('أيقونة \uE000 في `code` هنا')
  expect(fixed('استخدم ``a`b`` هنا')).toBe('{M}{R}استخدم {L}``a`b``{P} هنا{P}')
})

test('fixing text twice, or text already marked by hand, gives the same result as once', () => {
  for (const line of [...EMPHASIS_CASES, ...BRACKET_CASES]) {
    const once = fixBidi(line)
    expect(show(fixBidi(once))).toBe(show(once))
  }
})

test('pathological lines finish quickly; very long lines are left alone', () => {
  const started = Date.now()
  fixBidi('نص عربي ' + '('.repeat(1900) + 'React' + ')'.repeat(90))
  fixBidi('نص عربي ' + '['.repeat(1900) + 'x](y)')
  fixBidi('نص عربي ' + '[[[[[[[[React](a)](b)](c)](d)](e)](f)](g)](h)')
  expect(Date.now() - started).toBeLessThan(1000)
  const long = 'نص عربي React ' + 'x'.repeat(2100)
  expect(fixBidi(long)).toBe(long)
})

for (const surface of ['desktop', 'terminal'] as const) {
  for (const component of ['AssistantMessage', 'UserMessage'] as const) {
    test(`${component} on ${surface}: Arabic is marked, English passes through untouched`, async ($, on) => {
      const drawn: string[] = []
      on('ui.render', { component } as { component: 'AssistantMessage' }, (_, e, next) => {
        drawn.push(e.props.text)
        return next(e)
      })
      const props = (text: string) =>
        component === 'AssistantMessage'
          ? { text, isFirstOfReply: true }
          : { text, origin: { kind: 'composer' }, isExpanded: true }
      for (const text of ['React بيستخدم useState عشان يحفظ الحالة.', 'Plain English stays as it is.']) {
        const ui = await $.ui.mount({ plugin: 'arabic-bidi', surface, component, props: props(text) } as never)
        await ui.unmount()
      }
      expect(drawn.map(show)).toEqual([
        '{M}{R}{L}React{P} بيستخدم {L}useState{P} عشان يحفظ الحالة.{P}',
        'Plain English stays as it is.',
      ])
    })
  }
}
