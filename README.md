# arabic-bidi

A Claude Code mod that makes mixed Arabic and English text readable.

When a reply mixes Arabic with English words, file names or code, Claude Code lays each line out by its first letter. A line such as `React بيستخدم useState عشان يحفظ الحالة.` starts with an English word, so it is laid out left to right and reads scrambled. Smaller breakage shows up even in Arabic-first lines: `.env` turns into `env.`, `init()` into `()init`.

This mod fixes how Claude's replies and your own messages are drawn. For each line that reads as Arabic, it adds invisible Unicode direction marks:

- a right-to-left mark (RLM) at the start, so the line reads and aligns right to left even when it opens with an English word;
- a right-to-left isolate around the whole line;
- a left-to-right isolate around each English word, path or code span, so dots, brackets and numbers stay where they belong.

Only the drawing changes: the stored conversation stays exactly as written. Text you select and copy by hand from an Arabic line carries the invisible marks with it. Code blocks, inline code, link addresses, English-only text and English-only table cells are never marked, so commands copied from them stay clean.

| Before | After |
|---|---|
| Lines that start with English read scrambled and sit on the left | Every Arabic line reads right to left, aligned right |
| `.env` → `env.`, `init()` → `()init` | `.env`, `init()`, `40%` drawn correctly |

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install arabic-bidi --marketplace amElnagdy/claude-arabic-bidi
```

Answer `y` to add the marketplace, then press Enter to install for your user, so it is active in every session.

From a shell:

```bash
claude plugin install arabic-bidi --marketplace amElnagdy/claude-arabic-bidi
```

In the Claude desktop app, where `/plugin` does not run: click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `amElnagdy/claude-arabic-bidi`, then **Add plugin**.

A mod installed from the terminal at the user scope also loads in the desktop app's Code tab.

## Markdown it keeps intact

Marks are placed so that bold, italic and strikethrough still render (`**مرحبا.**`, `**init()**`, `_useState_`), a pair of brackets is never split (`(مثل React)`), link labels are fixed inside the link, and nothing is added inside code spans, code blocks (including nested and `~~~` fences), link addresses, or reference-link definitions.

## How a line is judged Arabic

- In a reply that is mostly Arabic, every line that has an Arabic word is treated as Arabic.
- Otherwise a line counts as Arabic when its first letter is Arabic, or when its Arabic words are at least half its English words (technical Arabic sentences carry many English terms).
- Only letters count: Arabic punctuation such as `،` or `؟` alone does not make a line Arabic.

An English reply that quotes one Arabic word stays left to right.

## Known limits

- In a terminal, how isolate marks render depends on the terminal emulator; the desktop app's Code tab renders them fully.
- Indented (four-space) code blocks are not detected; fenced blocks are.

## Develop

```bash
claude plugin validate .
claude plugin test .
```

The logic lives in `hooks/bidi.ts`; `hooks/register.ts` hooks it into the drawing of messages.

## License

MIT
