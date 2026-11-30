// Invisible Unicode direction marks for markdown that mixes Arabic and English.
//
// The app picks each block's direction from its first strong letter, so a line like
// "React بيستخدم ..." is laid out left to right and scrambled. For every line that reads
// as Arabic we add: RLM (makes the block right-to-left), an RLI…PDI around the line, and
// an LRI…PDI around each English or code run so its dots and brackets stay in place.

const RLM = String.fromCharCode(0x200f)
const LRI = String.fromCharCode(0x2066)
const RLI = String.fromCharCode(0x2067)
const PDI = String.fromCharCode(0x2069)

const ARABIC_RANGES = '\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF\\uFB50-\\uFDFF\\uFE70-\\uFEFF'
const ARABIC = new RegExp(`[${ARABIC_RANGES}]`)
const LATIN = /[A-Za-z]/

// Placeholders for markdown that must not be split: inline code and bare URLs count as a
// Latin word; a link destination is neutral and never starts a run.
const CODE_MASK = 0xe000
const LINK_MASK = 0xe800
const MASKED = /[-]/g

// A run starts at a Latin letter, digit or code placeholder, taking punctuation glued to its
// front (.env, (foo), and ends before the next Arabic letter.
const LATIN_RUN = new RegExp(`[^\\s${ARABIC_RANGES}]*?[A-Za-z0-9\\uE000-\\uE7FF][^${ARABIC_RANGES}]*`, 'g')
const RUN_TAIL = /^([\s\S]*?)([\s.,،;:!?؟]*)$/

// Markdown that must stay at the start of a line: headings, quotes, list markers, task boxes.
const LINE_PREFIX = /^(\s*(?:(?:#{1,6}|>|[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)*)/
const FENCE = /^\s*(```|~~~)/
const TABLE_ROW = /^\s*\|.*\|\s*$/
const TABLE_RULE = /^\s*:?-+:?\s*$/

// Marks already in the text (ours from an earlier pass, or typed by hand) are dropped first,
// so running the fix twice gives the same result as running it once.
const BIDI_MARKS = /[‎‏‪-‮⁦-⁩]/g

const countWords = (text: string, letter: RegExp) => text.split(/\s+/).filter(word => letter.test(word)).length

// Technical Arabic sentences carry many English words ("API بيرجع JSON فيه status و data"),
// so a line counts as Arabic once its Arabic words are at least half its English ones.
function readsAsArabic(line: string, isArabicMessage: boolean): boolean {
  const arabicWords = countWords(line, ARABIC)
  if (arabicWords === 0) return false
  if (isArabicMessage) return true
  const firstLetter = line.match(/[A-Za-z؀-ۿ]/)?.[0] ?? ''
  return ARABIC.test(firstLetter) || arabicWords * 2 >= countWords(line, LATIN)
}

function isolateLatinRuns(text: string): string {
  return text.replace(LATIN_RUN, run => {
    const [, core = '', tail = ''] = RUN_TAIL.exec(run) ?? []
    return core === '' ? run : LRI + core + PDI + tail
  })
}

function fixLine(line: string, isArabicMessage: boolean): string {
  const prefix = LINE_PREFIX.exec(line)?.[1] ?? ''
  const body = line.slice(prefix.length).replace(BIDI_MARKS, '')
  if (!readsAsArabic(body, isArabicMessage)) return line

  const saved: string[] = []
  const mask = (base: number) => (piece: string) => {
    saved.push(piece)
    return String.fromCharCode(base + saved.length - 1)
  }
  const masked = body
    .replace(/`[^`\n]+`/g, mask(CODE_MASK))
    .replace(/\]\([^)\s]*\)/g, mask(LINK_MASK))
    .replace(/<https?:[^>]+>|https?:\/\/\S+/g, mask(CODE_MASK))
  const fixed = isolateLatinRuns(masked).replace(MASKED, ch => {
    const code = ch.charCodeAt(0)
    return saved[code >= LINK_MASK ? code - LINK_MASK : code - CODE_MASK] ?? ch
  })
  return prefix + RLM + RLI + fixed + PDI
}

function fixTableRow(row: string, isArabicMessage: boolean): string {
  return row
    .split('|')
    .map((cell, i, cells) =>
      i === 0 || i === cells.length - 1 || TABLE_RULE.test(cell) ? cell : fixLine(cell, isArabicMessage))
    .join('|')
}

export function fixBidi(markdown: string): string {
  if (!ARABIC.test(markdown)) return markdown
  const prose = markdown.replace(/```[\s\S]*?(```|$)/g, '')
  const isArabicMessage = countWords(prose, ARABIC) >= countWords(prose, LATIN)

  let inFence = false
  return markdown
    .split('\n')
    .map(line => {
      if (FENCE.test(line)) {
        inFence = !inFence
        return line
      }
      if (inFence) return line
      if (TABLE_ROW.test(line)) return fixTableRow(line, isArabicMessage)
      return fixLine(line, isArabicMessage)
    })
    .join('\n')
}
