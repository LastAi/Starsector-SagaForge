/**
 * #97 M6: identical warnings grouped on the Problems page. Two problems are alike when their level,
 * area and message match once the names in them are taken out (quoted names, $keys, ids with _ or
 * digits, numbers): "$global.ctl_b1 is read (visual The table) but nothing sets it" ×18 is one row.
 */
import type { Problem } from './api'

/** The message without what names its subject. */
export function messageShape(m: string): string {
  return m
    .replace(/"[^"]*"/g, '"…"')
    .replace(/\$[A-Za-z0-9_.]+/g, '$…')
    .replace(/\b[A-Za-z][\w.]*_[\w.]*\b/g, '…')
    .replace(/\d+(\.\d+)?/g, '#')
}

export type ProblemRow = { kind: 'one'; p: Problem } | { kind: 'group'; shape: string; items: Problem[] }

/** Rows in order of each one's first problem; groups of `min` or more alike problems. */
export function groupProblems(list: Problem[], min = 3): ProblemRow[] {
  const by = new Map<string, Problem[]>()
  const order: string[] = []
  const keyOf = (p: Problem) => `${p.level}|${p.area}|${messageShape(p.message)}`
  for (const p of list) {
    const k = keyOf(p)
    if (!by.has(k)) { by.set(k, []); order.push(k) }
    by.get(k)!.push(p)
  }
  const rows: ProblemRow[] = []
  for (const k of order) {
    const items = by.get(k)!
    if (items.length >= min) rows.push({ kind: 'group', shape: messageShape(items[0].message), items })
    else for (const p of items) rows.push({ kind: 'one', p })
  }
  return rows
}
