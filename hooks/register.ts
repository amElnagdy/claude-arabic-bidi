import type { Register } from 'claude-code'
import { fixBidi } from './bidi'

// Rewrites only what is drawn; the stored message stays as Claude or the person wrote it.
export const register: Register = on => {
  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) =>
    next({ ...e, props: { ...e.props, text: fixBidi(e.props.text) } }))

  on('ui.render', { component: 'UserMessage' }, ($, e, next) =>
    next({ ...e, props: { ...e.props, text: fixBidi(e.props.text) } }))
}
