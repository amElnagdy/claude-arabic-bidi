import type { Register } from 'claude-code'
import { fixBidi } from './bidi'

// Rewrites only what is drawn; the stored message stays as Claude or the person wrote it.
// A message the fix leaves alone, or one it fails on, is passed on untouched, props and all.
const fixOrKeep = (text: string): string => {
  try {
    return fixBidi(text)
  } catch {
    return text
  }
}

export const register: Register = on => {
  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    const text = fixOrKeep(e.props.text)
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  })

  on('ui.render', { component: 'UserMessage' }, ($, e, next) => {
    const text = fixOrKeep(e.props.text)
    return text === e.props.text ? next(e) : next({ ...e, props: { ...e.props, text } })
  })
}
