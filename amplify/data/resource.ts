import { a, defineData, type ClientSchema } from '@aws-amplify/backend'
import { estimation } from '../functions/estimation/resource'

const schema = a.schema({
  getRecommendation: a
    .query()
    .arguments({
      groundIds: a.id().required().array().required(),
      date: a.string().required(),
      slots: a.string().required(),
    })
    .returns(a.json())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(estimation)),
  Ground: a
    .model({
      name: a.string().required(),
      lat: a.float().required(),
      lon: a.float().required(),
      notes: a.string(),
      owner: a.string().authorization((allow) => [allow.owner().to(['read', 'delete'])]),
    })
    .authorization((allow) => [allow.owner()]),
  PracticePreference: a
    .model({
      settings: a.string().required(),
      owner: a.string().authorization((allow) => [allow.owner().to(['read', 'delete'])]),
    })
    .authorization((allow) => [allow.owner()]),
})

export type Schema = ClientSchema<typeof schema>
export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: 'userPool' },
})
