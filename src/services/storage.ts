import { z } from 'zod'
import {
  defaults,
  demoGrounds,
  groundSchema,
  preferencesSchema,
  type Ground,
  type Preferences,
} from '../../shared/grounds'
export type Snapshot = { grounds: Ground[]; preferences: Preferences }
export interface StorageAdapter {
  request?: import('../components/Planner').RequestPlan
  load(): Promise<Snapshot>
  save(ground: Ground): Promise<string>
  remove(id: string): Promise<void>
  configure(settings: Preferences): Promise<void>
}

const key = 'clearair.demo.v1'
const schema = z.object({ grounds: z.array(groundSchema), preferences: preferencesSchema })
const read = (): Snapshot => {
  const raw = localStorage.getItem(key)
  return raw ? schema.parse(JSON.parse(raw)) : { grounds: demoGrounds, preferences: defaults }
}
const write = (data: Snapshot) => localStorage.setItem(key, JSON.stringify(schema.parse(data)))
export const local: StorageAdapter = {
  async load() {
    return read()
  },
  async save(ground) {
    const { grounds, preferences } = read()
    const i = grounds.findIndex((g) => g.id === ground.id)
    const next = grounds.slice()
    if (i < 0) next.push(ground)
    else next[i] = ground
    write({ grounds: next, preferences })
    return ground.id
  },
  async remove(id) {
    const data = read()
    write({ ...data, grounds: data.grounds.filter((g) => g.id !== id) })
  },
  async configure(preferences) {
    write({ ...read(), preferences })
  },
}
