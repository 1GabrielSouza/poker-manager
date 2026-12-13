/**
 * Garante contraste WCAG 2.1 AA dos pares de cor do tema (CLAUDE.md, seção 9).
 * Lê os tokens direto do CSS: qualquer mudança de cor que quebre o contraste
 * falha aqui, antes de chegar à interface.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { contrastRatio } from '../../src/lib/contrast'

// Lê o arquivo-fonte (não o CSS processado pelo Tailwind, que remove tokens não usados).
const css = readFileSync(join(import.meta.dirname, '../../src/styles/index.css'), 'utf8')

function token(name: string): string {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)
  if (!match?.[1]) throw new Error(`Token --color-${name} não encontrado em index.css`)
  return match[1]
}

/** Texto normal: 4,5:1. Componentes de interface e foco: 3:1. */
const TEXT = 4.5
const NON_TEXT = 3

describe('contraste do tema', () => {
  it.each([
    ['texto do botão de ação', 'on-action', 'action'],
    ['texto do botão de ação (hover)', 'on-action', 'action-hover'],
    ['texto secundário no fundo', 'muted', 'surface-950'],
    ['texto secundário no card', 'muted', 'surface-900'],
    ['destaque dourado no fundo', 'gold-400', 'surface-950'],
    ['destaque verde no fundo', 'felt-400', 'surface-950'],
    ['botão de perigo', 'on-danger', 'danger'],
    ['botão de perigo (hover)', 'on-danger', 'danger-hover'],
    ['texto de erro no fundo', 'danger-text', 'surface-950'],
    ['texto de erro no card', 'danger-text', 'surface-900'],
    ['texto de aviso no fundo', 'warning-text', 'surface-950'],
    ['texto de aviso no card', 'warning-text', 'surface-900'],
    ['texto do botão secundário', 'zinc-100', 'surface-800'],
  ])('%s atinge 4,5:1', (_label, foreground, background) => {
    expect(contrastRatio(token(foreground), token(background))).toBeGreaterThanOrEqual(TEXT)
  })

  it.each([
    ['contorno de foco no fundo', 'focus-ring', 'surface-950'],
    ['contorno de foco no card', 'focus-ring', 'surface-900'],
  ])('%s atinge 3:1', (_label, foreground, background) => {
    expect(contrastRatio(token(foreground), token(background))).toBeGreaterThanOrEqual(NON_TEXT)
  })
})
