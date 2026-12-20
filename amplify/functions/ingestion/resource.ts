import { defineFunction, secret } from '@aws-amplify/backend'
export const ingestion = defineFunction({
  name: 'clear-air-ingestion',
  resourceGroupName: 'data',
  runtime: 22,
  schedule: 'every 30m',
  timeoutSeconds: 180,
  memoryMB: 512,
  environment: {
    DATA_GOV_IN_API_KEY: secret('DATA_GOV_IN_API_KEY'),
    OPENAQ_API_KEY: secret('OPENAQ_API_KEY'),
  },
})
