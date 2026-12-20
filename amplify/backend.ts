import { defineBackend } from '@aws-amplify/backend'
import { auth } from './auth/resource'
import { data } from './data/resource'

import { Stack } from 'aws-cdk-lib'
import { Table, AttributeType, BillingMode } from 'aws-cdk-lib/aws-dynamodb'
import { ingestion } from './functions/ingestion/resource'
import { estimation } from './functions/estimation/resource'

const backend = defineBackend({ auth, data, ingestion, estimation })
const stack = Stack.of(backend.data.resources.graphqlApi)
const ingest = backend.ingestion
const estimate = backend.estimation
const ground = backend.data.resources.tables.Ground
ground.grant(ingest.resources.lambda, 'dynamodb:Scan')
ground.grant(estimate.resources.lambda, 'dynamodb:GetItem')
ingest.addEnvironment('GROUND_TABLE', ground.tableName)
estimate.addEnvironment('GROUND_TABLE', ground.tableName)

for (const name of ['Station', 'Reading', 'Forecast', 'IngestionRun']) {
  const history = name !== 'Station'
  const table = new Table(stack, name + 'Store', {
    billingMode: BillingMode.PAY_PER_REQUEST,
    partitionKey: { name: history ? 'pk' : 'stationId', type: AttributeType.STRING },
    ...(history && {
      sortKey: { name: 'sk', type: AttributeType.STRING },
      timeToLiveAttribute: 'expiresAt',
    }),
  })
  const key = name.toUpperCase() + '_TABLE'
  ingest.addEnvironment(key, table.tableName)
  table.grant(ingest.resources.lambda, 'dynamodb:PutItem')
  if (name === 'Station') table.grant(ingest.resources.lambda, 'dynamodb:Scan')
  if (name === 'Reading') table.grant(ingest.resources.lambda, 'dynamodb:Query')
  if (name !== 'Reading') {
    estimate.addEnvironment(key, table.tableName)
    table.grant(estimate.resources.lambda, name === 'Station' ? 'dynamodb:Scan' : 'dynamodb:Query')
  }
}
