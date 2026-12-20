import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  ScanCommand,
  PutCommand,
} from '@aws-sdk/lib-dynamodb'
import { config as c } from '../../shared/config'
import { type Station, type Forecast, pointKey } from '../../shared/engine'
import type { Ground, Point } from '../../shared/grounds'
import { iso, H, floorHour } from '../../shared/time'

const db = DynamoDBDocumentClient.from(new DynamoDBClient({ maxAttempts: 3 }), {
  marshallOptions: { removeUndefinedValues: true },
})
const tables = {
  ground: process.env.GROUND_TABLE!,
  station: process.env.STATION_TABLE!,
  reading: process.env.READING_TABLE!,
  forecast: process.env.FORECAST_TABLE!,
  run: process.env.INGESTIONRUN_TABLE!,
}
type Store = keyof typeof tables
export async function all<T>(name: 'ground' | 'station') {
  const result: T[] = []
  let cursor: Record<string, unknown> | undefined
  do {
    const page = await db.send(
      new ScanCommand({
        TableName: tables[name],
        ExclusiveStartKey: cursor,
        ProjectionExpression: name === 'ground' ? 'lat,lon' : undefined,
      }),
    )
    result.push(...((page.Items ?? []) as T[]))
    cursor = page.LastEvaluatedKey
  } while (cursor)
  return result
}

export async function put(name: Store, Item: Record<string, unknown>, newer?: string) {
  try {
    await db.send(
      new PutCommand({
        TableName: tables[name],
        Item,
        ...(newer && {
          ConditionExpression: 'attribute_not_exists(#stamp) OR #stamp <= :stamp',
          ExpressionAttributeNames: { '#stamp': newer },
          ExpressionAttributeValues: { ':stamp': Item[newer] },
        }),
      }),
    )
  } catch (e) {
    if ((e as Error).name !== 'ConditionalCheckFailedException') throw e
  }
}

async function query<T>(name: Store, pk: string, range?: [string, string]) {
  const r = await db.send(
    new QueryCommand({
      TableName: tables[name],
      KeyConditionExpression: 'pk = :pk' + (range ? ' AND sk BETWEEN :a AND :b' : ''),
      ExpressionAttributeValues: { ':pk': pk, ...(range && { ':a': range[0], ':b': range[1] }) },
      ScanIndexForward: false,
      Limit: range ? undefined : 1,
    }),
  )
  return (r.Items ?? []) as T[]
}
export function history(s: Station) {
  const end = Date.parse(s.at)
  return query<Station>('reading', 'STATION#' + s.id, [
    'TS#' + iso(end - c.flatHours * H),
    'TS#' + iso(end),
  ])
}
export async function models(p: Point, now: number) {
  const hour = floorHour(now)
  const data = await query<Forecast & { fetchedAt: string }>('forecast', 'POINT#' + pointKey(p), [
    'HOUR#' + iso(hour - (c.maxAge + 1) * H),
    'HOUR#' + iso(hour + 2 * c.horizon * H),
  ])
  return data.filter((f) => Date.parse(f.fetchedAt) >= now - c.maxForecastAge * H)
}
export const cityKey = 'CITY#' + c.city.toLowerCase()
export const lastRun = () => query<{ at: string; issues: string[] }>('run', cityKey)
export function owns(owner: string, sub: string, username: string) {
  return !!sub && (owner === sub || owner === sub + '::' + username)
}
export async function privateGround(id: string, sub: string, username: string) {
  const { Item } = await db.send(
    new GetCommand({ TableName: tables.ground, Key: { id }, ConsistentRead: true }),
  )
  if (!Item || !owns(Item.owner, sub, username)) throw Error('Ground access denied')
  const { name, lat, lon, notes } = Item
  return { id, name, lat, lon, notes: notes ?? '' } as Ground
}
