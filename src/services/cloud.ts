import { Amplify } from 'aws-amplify'
import type { Plan } from '../../shared/engine'
import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../amplify/data/resource'
import { defaults, groundSchema, preferencesSchema, type Ground } from '../../shared/grounds'
import type { StorageAdapter } from './storage'

export {
  signIn,
  signUp,
  confirmSignUp,
  signOut,
  getCurrentUser,
  resetPassword,
  confirmResetPassword,
  resendSignUpCode,
} from 'aws-amplify/auth'

function check(result: { errors?: readonly { message: string }[] }) {
  if (result.errors?.length) throw new Error(result.errors[0].message)
}
export const connect = (outputs: Parameters<typeof Amplify.configure>[0]): StorageAdapter => {
  Amplify.configure(outputs)
  const client = generateClient<Schema>()
  const { Ground, PracticePreference } = client.models
  let ids = new Set<string>()
  let preferenceId: string | undefined
  return {
    async request(groundIds, date, slots) {
      const result = await client.queries.getRecommendation({
        groundIds,
        date,
        slots: JSON.stringify(slots),
      })
      check(result)
      const value = typeof result.data === 'string' ? JSON.parse(result.data) : result.data
      if (!value || typeof value !== 'object' || !('rows' in value))
        throw Error('No recommendation returned')
      return value as Plan
    },
    async load() {
      const grounds: Ground[] = []
      let nextToken: string | null | undefined
      do {
        const page = await Ground.list({ nextToken })
        check(page)
        for (const item of page.data)
          grounds.push(groundSchema.parse({ ...item, notes: item.notes ?? '' }))
        nextToken = page.nextToken
      } while (nextToken)
      ids = new Set(grounds.map((g) => g.id))
      // AppSync applies the owner rule on every page. A page may be empty before filtering ends.
      let latest: { id: string; settings: string; updatedAt: string } | undefined
      do {
        const page = await PracticePreference.list({ nextToken })
        check(page)
        for (const item of page.data) {
          if (!latest || item.updatedAt > latest.updatedAt) latest = item
        }
        nextToken = page.nextToken
      } while (nextToken)
      preferenceId = latest?.id
      return {
        grounds,
        preferences: latest ? preferencesSchema.parse(JSON.parse(latest.settings)) : defaults,
      }
    },
    async save(ground) {
      const { id, ...fields } = ground
      const result = ids.has(id) ? await Ground.update(ground) : await Ground.create(fields)
      check(result)
      if (!result.data) throw Error('Unable to save this ground.')
      return result.data.id
    },
    async remove(id) {
      check(await Ground.delete({ id }))
    },
    async configure(settings) {
      const input = { settings: JSON.stringify(settings) }
      const result = preferenceId
        ? await PracticePreference.update({ id: preferenceId, ...input })
        : await PracticePreference.create(input)
      check(result)
      if (!result.data) throw Error('Unable to save these settings.')
      preferenceId = result.data.id
    },
  }
}
