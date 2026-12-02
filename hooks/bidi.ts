// Invisible Unicode direction marks for markdown that mixes Arabic and English.
//
// The app picks each block's direction from its first strong letter, so a line like
// "React بيستخدم ..." is laid out left to right and reads scrambled. For every line that
// reads as Arabic we add an RLM (the block becomes right-to-left) and an RLI…PDI around the
// line, and an LRI…PDI around each English or code run so its dots and brackets stay put.
//
// Lines are split into markdown-aware units first, so marks never land inside a code span,
// a link address or a code block, never next to an emphasis delimiter where CommonMark would
// stop reading it as one, and never split a pair of brackets.
//
// Every special character in this file is written as a \u escape, on purpose.

const RLM = '\u200F'
const LRI = '\u2066'
const RLI = '\u2067'
const PDI = '\u2069'

// Marks already in the text (ours from an earlier pass, or typed by hand) are dropped first,
// so running the fix twice gives the same result as running it once.
const BIDI_MARKS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g

const ARABIC_SCRIPT = /\p{Script=Arabic}/u
const ARABIC_LETTER = /(?=\p{Script=Arabic})\p{L}/u
const LATIN_LETTER = /\p{Script=Latin}/u
const LATIN_OR_DIGIT = /[\p{Script=Latin}0-9]/u
const SPACE = /\s/

// Markdown that must stay at the start of a line: quotes, headings, list markers, task boxes,
// and a footnote definition's label.
const LINE_PREFIX =
  /^([ \t]*(?:>[ \t]?|(?:#{1,6}|[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?)*(?:\[\^[^\]\s]+\]:[ \t]*)?)/
const LINK_DEFINITION = /^[ \t]{0,3}\[[^\]^][^\]]*\]:/
const FENCE = /^(?:[ \t]*>)*[ \t]*(`{3,}|~{3,})(.*)$/
const TABLE_ROW = /^\s*\|.*\|\s*$/
const TABLE_RULE = /^\s*:?-+:?\s*$/
const UNESCAPED_PIPE = /(?<!\\)\|/

// Lines longer than this are left alone: prose lines are far shorter, and the work per line
// grows faster than its length. Link labels nest at most this deep before reading as text.
const MAX_LINE_LENGTH = 2000
const MAX_LABEL_DEPTH = 2

const SENTENCE_PUNCTUATION = /^[.,;:!?،؛؟…]+$/
const OPENERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' }
const CLOSERS: Record<string, string> = { ')': '(', ']': '[', '}': '{' }
const QUOTES = /^["“”«»]$/
const DASHES = /^[–—]$/

// L: Latin text or an atom that reads left to right (code span, URL, link with a Latin label).
// R: Arabic text, or a link whose label has Arabic. D: an emphasis delimiter run (*, _, ~).
// S: whitespace. N: anything else (punctuation, brackets, digits in other scripts).
type Kind = 'L' | 'R' | 'D' | 'S' | 'N'
type Unit = { text: string; kind: Kind }

const countWords = (text: string, letter: RegExp) => text.split(/\s+/).filter(word => letter.test(word)).length

function closingBackticks(text: string, from: number, length: number): number {
  const runs = /`+/g
  runs.lastIndex = from
  for (let run = runs.exec(text); run; run = runs.exec(text)) {
    if (run[0].length === length) return run.index
  }
  return -1
}

function closingBracket(text: string, open: number): number {
  let depth = 0
  for (let j = open; j < text.length; j++) {
    const c = text[j]
    if (c === '\\') {
      j++
    } else if (c === '`') {
      const run = /^`+/.exec(text.slice(j))?.[0] ?? '`'
      const close = closingBackticks(text, j + run.length, run.length)
      j = (close >= 0 ? close : j) + run.length - 1
    } else if (c === '[') {
      depth++
    } else if (c === ']' && --depth === 0) {
      return j
    }
  }
  return -1
}

// The ")" that ends a link destination: angle-bracket addresses and quoted titles may hold
// spaces and parentheses of their own.
function closingParen(text: string, open: number): number {
  let depth = 0
  let quote = ''
  let isAngle = false
  for (let j = open; j < text.length; j++) {
    const c = text[j]
    if (c === '\\') {
      j++
    } else if (quote !== '') {
      if (c === quote) quote = ''
    } else if (isAngle) {
      if (c === '>') isAngle = false
    } else if (c === '<' && /^\(\s*$/.test(text.slice(open, j))) {
      isAngle = true
    } else if ((c === '"' || c === "'") && SPACE.test(text[j - 1] ?? '')) {
      quote = c
    } else if (c === '(') {
      depth++
    } else if (c === ')' && --depth === 0) {
      return j
    }
  }
  return -1
}

function trimUrl(url: string): string {
  let end = url.length
  for (;;) {
    const c = url[end - 1] ?? ''
    const head = url.slice(0, end)
    if ('.,;:!?\'"*_~'.includes(c)) end--
    else if (c === ')' && head.split('(').length < head.split(')').length) end--
    else return url.slice(0, end)
  }
}

function charKind(c: string): Kind {
  if (SPACE.test(c)) return 'S'
  if (LATIN_OR_DIGIT.test(c)) return 'L'
  if (ARABIC_SCRIPT.test(c)) return 'R'
  return 'N'
}

function tokenize(text: string, depth = 0): Unit[] {
  const units: Unit[] = []
  let i = 0
  const atom = (end: number, kind: Kind) => {
    units.push({ text: text.slice(i, end), kind })
    i = end
  }
  while (i < text.length) {
    const c = text[i] ?? ''
    const rest = text.slice(i)
    const previous = text[i - 1] ?? ' '

    if (c === '\\' && i + 1 < text.length) {
      atom(i + 2, 'N')
      continue
    }
    if (c === '`') {
      const run = /^`+/.exec(rest)?.[0] ?? '`'
      const close = closingBackticks(text, i + run.length, run.length)
      if (close >= 0) atom(close + run.length, 'L')
      else atom(i + run.length, 'N')
      continue
    }
    if (c === '[' || (c === '!' && text[i + 1] === '[')) {
      const open = c === '!' ? i + 1 : i
      const labelEnd = closingBracket(text, open)
      const after = text[labelEnd + 1]
      const end =
        labelEnd < 0 ? -1
        : after === '(' ? closingParen(text, labelEnd + 1)
        : after === '[' ? closingBracket(text, labelEnd + 1)
        : -1
      if (end > 0) {
        const label = text.slice(open + 1, labelEnd)
        const hasArabic = ARABIC_LETTER.test(label)
        const fixedLabel = hasArabic && depth < MAX_LABEL_DEPTH ? isolateLatin(tokenize(label, depth + 1)) : label
        units.push({
          text: text.slice(i, open + 1) + fixedLabel + text.slice(labelEnd, end + 1),
          kind: hasArabic ? 'R' : 'L',
        })
        i = end + 1
        continue
      }
    }
    if (c === '<') {
      const tag = /^<(?:[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*|[^\s<>@]+@[^\s<>]+|\/?[A-Za-z][^<>]*)>/.exec(rest)
      if (tag) {
        atom(i + tag[0].length, 'L')
        continue
      }
    }
    if ((c === 'h' || c === 'w') && !LATIN_OR_DIGIT.test(previous)) {
      const url = /^(?:https?:\/\/|www\.)[^\s<]+/.exec(rest)
      if (url) {
        atom(i + trimUrl(url[0]).length, 'L')
        continue
      }
    }
    if (c === '*' || c === '_' || c === '~') {
      atom(i + (new RegExp(`^\\${c}+`).exec(rest)?.[0].length ?? 1), 'D')
      continue
    }
    const char = String.fromCodePoint(text.codePointAt(i) ?? 0)
    atom(i + char.length, charKind(char))
  }
  return units
}

function isUnmatchedCloser(units: Unit[], start: number, end: number): boolean {
  const opener = CLOSERS[units[end]?.text ?? '']
  if (opener === undefined) return false
  const span = units.slice(start, end + 1).map(unit => unit.text)
  return span.filter(t => t === opener).length < span.filter(t => t === units[end]?.text).length
}

function isUnmatchedOpener(units: Unit[], start: number, end: number): boolean {
  const closer = OPENERS[units[start]?.text ?? '']
  if (closer === undefined) return false
  const span = units.slice(start, end + 1).map(unit => unit.text)
  return span.filter(t => t === closer).length < span.filter(t => t === units[start]?.text).length
}

function hasOddQuotes(units: Unit[], start: number, end: number): boolean {
  return units.slice(start, end + 1).filter(unit => QUOTES.test(unit.text)).length % 2 === 1
}

// Wraps each stretch of left-to-right units between Arabic units in LRI…PDI. A stretch takes
// punctuation glued to it (.env, init(), 40%) but leaves outside: sentence punctuation at its
// end, brackets, quotes and dashes whose partner is outside it, and emphasis delimiters.
function isolateLatin(units: Unit[]): string {
  const out: string[] = []
  let a = 0
  while (a < units.length) {
    if (units[a]?.kind === 'R') {
      out.push(units[a]?.text ?? '')
      a++
      continue
    }
    let b = a
    while (b < units.length && units[b]?.kind !== 'R') b++
    let first = -1
    let last = -1
    for (let k = a; k < b; k++) {
      if (units[k]?.kind === 'L') {
        if (first < 0) first = k
        last = k
      }
    }
    if (first < 0) {
      out.push(...units.slice(a, b).map(unit => unit.text))
      a = b
      continue
    }
    let start = first
    let end = last
    while (start - 1 >= a && units[start - 1]?.kind === 'N') start--
    while (end + 1 < b && units[end + 1]?.kind === 'N') end++
    for (;;) {
      const tail = units[end]?.text ?? ''
      const head = units[start]?.text ?? ''
      if (units[end]?.kind === 'N' && SENTENCE_PUNCTUATION.test(tail)) end--
      else if (isUnmatchedCloser(units, start, end)) end--
      else if (isUnmatchedOpener(units, start, end)) start++
      else if (units[end]?.kind === 'N' && (DASHES.test(tail) || (QUOTES.test(tail) && hasOddQuotes(units, start, end)))) end--
      else if (units[start]?.kind === 'N' && (DASHES.test(head) || (QUOTES.test(head) && hasOddQuotes(units, start, end)))) start++
      else break
    }
    out.push(...units.slice(a, start).map(unit => unit.text))
    out.push(LRI, ...units.slice(start, end + 1).map(unit => unit.text), PDI)
    out.push(...units.slice(end + 1, b).map(unit => unit.text))
    a = b
  }
  return out.join('')
}

// Technical Arabic sentences carry many English words ("API بيرجع JSON فيه status و data"),
// so a line counts as Arabic once its Arabic words are at least half its English ones.
function readsAsArabic(line: string, isArabicMessage: boolean): boolean {
  const arabicWords = countWords(line, ARABIC_LETTER)
  if (arabicWords === 0) return false
  if (isArabicMessage) return true
  const firstLetter = /\p{L}/u.exec(line)?.[0] ?? ''
  return ARABIC_LETTER.test(firstLetter) || arabicWords * 2 >= countWords(line, LATIN_LETTER)
}

// The app lays a whole list out in the direction of its first item, so in an Arabic message a
// list item, heading or quote with no Arabic word ("- **Backend:**", "- `npm test`") is made
// right-to-left too, its English kept whole in one left-to-right isolate. Plain lines, HTML
// and table cells with no Arabic word stay as they are.
function isLabelInArabicBlock(prefix: string, units: Unit[], isArabicMessage: boolean): boolean {
  return isArabicMessage && prefix.trim() !== '' && units.some(unit => unit.kind === 'L')
}

function fixLine(line: string, isArabicMessage: boolean, isTableCell = false): string {
  if (line.length > MAX_LINE_LENGTH || LINK_DEFINITION.test(line)) return line
  const prefix = LINE_PREFIX.exec(line)?.[1] ?? ''
  const body = line.slice(prefix.length).replace(BIDI_MARKS, '')
  const units = tokenize(body)
  if (!readsAsArabic(body, isArabicMessage) && (isTableCell || !isLabelInArabicBlock(prefix, units, isArabicMessage))) {
    return line
  }

  const inner = isolateLatin(units)
  // Emphasis delimiters and trailing spaces at the edges stay outside the line's marks, so
  // CommonMark still reads "**…**" at the start or end of a line as emphasis.
  const lead = /^[*_~]+/.exec(inner)?.[0] ?? ''
  const trail = /(?<!\\)[*_~]*[ \t]*$/.exec(inner.slice(lead.length))?.[0] ?? ''
  const middle = inner.slice(lead.length, inner.length - trail.length)
  return prefix + lead + RLM + RLI + middle + PDI + trail
}

function fixTableRow(row: string, isArabicMessage: boolean): string {
  return row
    .split(UNESCAPED_PIPE)
    .map((cell, i, cells) =>
      i === 0 || i === cells.length - 1 || TABLE_RULE.test(cell) ? cell : fixLine(cell, isArabicMessage, true))
    .join('|')
}

// Which lines sit inside a fenced code block. A fence closes only with the same character,
// at least as long, and nothing after it, so a ``` inside a ```` block stays code.
function codeLines(lines: string[]): boolean[] {
  let fence: { char: string; length: number } | undefined
  return lines.map(line => {
    const match = FENCE.exec(line)
    const marker = match?.[1] ?? ''
    const info = match?.[2] ?? ''
    if (fence !== undefined) {
      if (marker[0] === fence.char && marker.length >= fence.length && info.trim() === '') fence = undefined
      return true
    }
    if (match && !(marker[0] === '`' && info.includes('`'))) {
      fence = { char: marker[0] ?? '`', length: marker.length }
      return true
    }
    return false
  })
}

export function fixBidi(markdown: string): string {
  if (!ARABIC_LETTER.test(markdown)) return markdown
  const lines = markdown.split('\n')
  const isCode = codeLines(lines)
  const prose = lines.filter((_, i) => !isCode[i]).join('\n')
  const isArabicMessage = countWords(prose, ARABIC_LETTER) >= countWords(prose, LATIN_LETTER)

  return lines
    .map((line, i) => {
      if (isCode[i]) return line
      if (TABLE_ROW.test(line)) return fixTableRow(line, isArabicMessage)
      return fixLine(line, isArabicMessage)
    })
    .join('\n')
}
