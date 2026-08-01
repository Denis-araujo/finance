// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { InlineScript } from './InlineScript'

const HTML = 'document.documentElement.setAttribute("data-theme","dark")'

/**
 * O ambiente é `node` (e não o jsdom padrão) porque o que este componente
 * decide depende de `typeof window`: só sem window dá para exercitar o ramo
 * do servidor, que é o que de fato executa o script.
 */
describe('InlineScript', () => {
  afterEach(() => {
    delete (globalThis as { window?: unknown }).window
  })

  it('renderiza um script executável no servidor, para rodar durante o parse do HTML', () => {
    const markup = renderToStaticMarkup(<InlineScript html={HTML} />)

    expect(markup).toContain('type="text/javascript"')
    expect(markup).toContain(HTML)
  })

  it('renderiza um script inerte no cliente, onde o React nunca o executaria', () => {
    ;(globalThis as { window?: unknown }).window = {}

    const markup = renderToStaticMarkup(<InlineScript html={HTML} />)

    expect(markup).toContain('type="text/plain"')
  })
})
