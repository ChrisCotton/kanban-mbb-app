type QueryResult = { data: unknown; error: { message: string } | null }

export interface RecordedCall {
  table: string
  op: string
  payload?: unknown
  filters: unknown[][]
}

export function createInsightsSupabase(queues: Record<string, QueryResult[]>) {
  const calls: RecordedCall[] = []

  const supabase = {
    auth: {
      getUser: jest.fn(async () => ({
        data: { user: { id: 'test-user-id' } },
        error: null,
      })),
    },
    from(table: string) {
      const filters: unknown[][] = []
      let op = 'select'
      let payload: unknown

      const finish = () => {
        calls.push({ table, op, payload, filters: [...filters] })
        const queue = queues[table] || []
        const next = queue.shift() || { data: null, error: null }
        return Promise.resolve(next)
      }

      const chain: Record<string, unknown> = {
        select: () => chain,
        insert: (row: unknown) => {
          op = 'insert'
          payload = row
          return chain
        },
        update: (row: unknown) => {
          op = 'update'
          payload = row
          return chain
        },
        delete: () => {
          op = 'delete'
          return chain
        },
        eq: (...args: unknown[]) => {
          filters.push(args)
          return chain
        },
        gte: (...args: unknown[]) => {
          filters.push(['gte', ...args])
          return chain
        },
        order: () => chain,
        limit: () => chain,
        single: () => finish(),
        maybeSingle: () => finish(),
        then: (onFulfilled?: (value: QueryResult) => unknown, onRejected?: (reason: unknown) => unknown) =>
          finish().then(onFulfilled, onRejected),
      }

      return chain
    },
  }

  return { supabase, calls }
}
