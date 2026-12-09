/**
 * Motor de poker — No-Limit Texas Hold'em, torneio de mesa única.
 *
 * TypeScript puro, sem dependências de UI, banco ou relógio, para rodar de
 * forma idêntica no navegador (dispositivo administrativo offline) e no
 * servidor (Edge Function). Regras: CLAUDE.md, seção 5.
 */
export { applyAction, createTournament } from './engine.ts'
export { getLegalActions } from './betting.ts'
export { calculatePots, getLivePots, splitPot, type Contribution } from './pots.ts'
export { countChips } from './selectors.ts'
export { EngineInvariantError } from './errors.ts'
export * from './types.ts'
