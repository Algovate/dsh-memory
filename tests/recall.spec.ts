import { expect, it, onTestFinished } from 'vitest'
import { MemoryRepository } from '../src/repository.ts'

it('matches unspaced Chinese questions without confusing named projects', () => {
  const db = new MemoryRepository()
  onTestFinished(() => db.close())
  const write = (content: string) => db.write({ scope: 'project', type: 'fact', content })
  const first = write('青栎项目的发布代号是雾灯-731，验收时间为每周四北京时间16:20')
  write('红杉项目的发布代号是东风-333')
  expect(db.recall('青栎项目的发布代号和验收时间是什么？仅根据已有记忆简短回答。')).toEqual([first])
  expect(db.recall('青栎的代号？')[0]?.id).toBe(first.id)
  expect(db.recall('紫竹项目的发布代号是什么？')).toEqual([])
  expect(db.recall('最近天气怎么样？')).toEqual([])
  db.update(first.id, { status: 'archived' })
  expect(db.recall('青栎项目的发布时间？')).toEqual([])
})

it('ignores boilerplate, expired records and deleted records', () => {
  const db = new MemoryRepository()
  onTestFinished(() => db.close())
  const entry = db.write({ scope: 'user', type: 'fact', content: 'Juniper uses pnpm' })
  expect(db.recall('What does Juniper use?')).toEqual([entry])
  expect(db.recall('What does it use?')).toEqual([])
  db.update(entry.id, { expiresAt: '2000-01-01T00:00:00.000Z' })
  expect(db.recall('Juniper')).toEqual([])
  db.update(entry.id, { expiresAt: null })
  db.forget(entry.id)
  expect(db.recall('Juniper')).toEqual([])
})
