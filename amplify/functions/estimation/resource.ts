import { defineFunction } from '@aws-amplify/backend'
export const estimation = defineFunction({
  name: 'clear-air-estimation',
  resourceGroupName: 'data',
  runtime: 22,
  timeoutSeconds: 25,
  memoryMB: 512,
})
