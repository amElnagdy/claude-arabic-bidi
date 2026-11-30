import { expect, test } from 'claude-code/testing'
import { fixBidi } from './bidi'

// Marks spelled out, so a failure shows where they landed.
const show = (text: string) =>
  text.replace(/‏/g, '{M}').replace(/⁧/g, '{R}').replace(/⁦/g, '{L}').replace(/⁩/g, '{P}')

test('a line that opens with an English word becomes right-to-left', () => {
  expect(show(fixBidi('React بيستخدم useState عشان يحفظ الحالة.')))
    .toBe('{M}{R}{L}React{P} بيستخدم {L}useState{P} عشان يحفظ الحالة.{P}')
})

test('dots and brackets stay with their word, the sentence period stays outside', () => {
  expect(show(fixBidi('افتح الملف .env وغيّر init() إلى 8080.')))
    .toBe('{M}{R}افتح الملف {L}.env{P} وغيّر {L}init(){P} إلى {L}8080{P}.{P}')
})

test('markdown markers, inline code and link targets are left whole', () => {
  expect(show(fixBidi('### Git: أهم الأوامر'))).toBe('### {M}{R}{L}Git{P}: أهم الأوامر{P}')
  expect(show(fixBidi('- `npm install` بيثبت الحزم'))).toBe('- {M}{R}{L}`npm install`{P} بيثبت الحزم{P}')
  expect(show(fixBidi('اقرأ [التوثيق](https://react.dev/learn) الأول')))
    .toBe('{M}{R}اقرأ [التوثيق](https://react.dev/learn) الأول{P}')
})

test('code blocks, English-only text and English-only table cells are untouched', () => {
  const code = 'شغّل ده:\n```bash\nnpm run dev # تشغيل\n```'
  expect(show(fixBidi(code))).toBe('{M}{R}شغّل ده:{P}\n```bash\nnpm run dev # تشغيل\n```')
  expect(fixBidi('Plain English stays as it is.')).toBe('Plain English stays as it is.')
  expect(show(fixBidi('| git pull | بيجيب التعديلات |'))).toBe('| git pull | {M}{R}بيجيب التعديلات {P}|')
})

test('an English reply with one Arabic word keeps its English lines left-to-right', () => {
  const reply = 'The word مرحبا means hello in Arabic, used as a greeting.'
  expect(fixBidi(reply)).toBe(reply)
})

test('a technical sentence with more English words than Arabic still reads right-to-left', () => {
  expect(show(fixBidi('- API بيرجع JSON فيه status و data.')))
    .toBe('- {M}{R}{L}API{P} بيرجع {L}JSON{P} فيه {L}status{P} و {L}data{P}.{P}')
})

test('fixing text twice, or text already marked by hand, gives the same result as once', () => {
  const once = fixBidi('افتح الملف .env وغيّر init() إلى 8080.')
  expect(show(fixBidi(once))).toBe(show(once))
})

for (const surface of ['desktop', 'terminal'] as const) {
  test(`the reply handed to the app carries the marks on ${surface}`, async ($, on) => {
    const drawn: string[] = []
    on('ui.render', { component: 'AssistantMessage' }, (_, e, next) => {
      drawn.push(e.props.text)
      return next(e)
    })
    const ui = await $.ui.mount({
      plugin: 'arabic-bidi',
      surface,
      component: 'AssistantMessage',
      props: { text: 'React بيستخدم useState عشان يحفظ الحالة.', isFirstOfReply: true },
    })
    expect(drawn.map(show)).toEqual(['{M}{R}{L}React{P} بيستخدم {L}useState{P} عشان يحفظ الحالة.{P}'])
    await ui.unmount()
  })
}
