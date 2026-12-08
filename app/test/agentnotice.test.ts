// The agent's message in the top bar and the desktop tab bar (US-129).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AgentNotice } from '../src/agentnotice.tsx'

const render = (failed: boolean) => renderToStaticMarkup(createElement(AgentNotice, { agent: { tool: 'build', summary: 'The build failed', failed }, onDismiss: () => undefined }))

describe('the agent message', () => {
  it('has a button to dismiss a failed action, which the keyboard can reach', () => {
    const html = render(true)
    expect(html).toContain('The build failed')
    expect(html).toMatch(/<button[^>]*tabindex="0"[^>]*aria-label="Dismiss agent message"/)
  })

  it('has none for an action that succeeded, which goes by itself', () => {
    expect(render(false)).not.toContain('<button')
  })
})
