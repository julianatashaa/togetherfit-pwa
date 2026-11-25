// Answers the app's Supabase requests from in-memory fixture tables, inside
// Playwright -- so screenshots need no real project and send nothing to one.
// Implements just enough of PostgREST for the app's read queries:
//   filters  eq. neq. in.(…) is.null gt. gte. lt. lte.
//   order=<col>.<asc|desc>[,…]  limit  offset
//   "exactly one row" (Accept: application/vnd.pgrst.object+json) -> object
//   everything else -> array (maybeSingle() takes the first itself)
// Writes (POST/PATCH to tables) are acknowledged and ignored.

function parseValue(raw) {
  if (raw === 'null') return null
  if (raw === 'true') return true
  if (raw === 'false') return false
  return raw
}

function matches(row, column, expr) {
  const dot = expr.indexOf('.')
  const op = expr.slice(0, dot)
  const arg = expr.slice(dot + 1)
  const v = row[column]

  switch (op) {
    case 'eq':
      return String(v) === arg
    case 'neq':
      return String(v) !== arg
    case 'is':
      return arg === 'null' ? v === null || v === undefined : v === parseValue(arg)
    case 'in': {
      const list = arg.replace(/^\(|\)$/g, '').split(',').map((s) => s.replace(/^"|"$/g, ''))
      return list.includes(String(v))
    }
    case 'gt':
      return v != null && String(v) > arg
    case 'gte':
      return v != null && String(v) >= arg
    case 'lt':
      return v != null && String(v) < arg
    case 'lte':
      return v != null && String(v) <= arg
    default:
      return true
  }
}

function sortRows(rows, order) {
  const keys = order.split(',').map((part) => {
    const [col, dir] = part.split('.')
    return { col, desc: dir === 'desc' }
  })
  return [...rows].sort((a, b) => {
    for (const { col, desc } of keys) {
      if (a[col] === b[col]) continue
      const cmp = a[col] == null ? -1 : b[col] == null ? 1 : a[col] < b[col] ? -1 : 1
      return desc ? -cmp : cmp
    }
    return 0
  })
}

export function queryTable(rows, searchParams) {
  let result = rows ?? []
  for (const [key, value] of searchParams) {
    if (['select', 'order', 'limit', 'offset'].includes(key)) continue
    result = result.filter((row) => matches(row, key, value))
  }
  if (searchParams.get('order')) result = sortRows(result, searchParams.get('order'))
  const offset = Number(searchParams.get('offset') ?? 0)
  const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined
  return result.slice(offset, limit === undefined ? undefined : offset + limit)
}

// Installs the mock on a Playwright page. `fixture` = { tables, rpc, user }.
export async function mockSupabase(page, fixture) {
  // Realtime: accept the socket but never answer, so the app's channel never
  // connects and it falls back to its 60 s check. Nothing reaches a server.
  await page.routeWebSocket(/supabase\.co\/realtime/, () => {})

  await page.route(/https:\/\/[a-z0-9]+\.supabase\.co\//, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const json = (status, body) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    // Simulate a slow or broken backend for the requests a screen makes
    // after it has opened (paths matched by substring).
    const hits = (list) => (list ?? []).some((part) => url.pathname.includes(part))
    if (hits(fixture.delayPaths)) await new Promise((r) => setTimeout(r, 60000))
    if (hits(fixture.failPaths)) return json(500, { code: 'XX000', message: 'internal server error: connection reset' })

    if (url.pathname.startsWith('/auth/v1/user')) return json(200, fixture.user)
    if (url.pathname.startsWith('/auth/v1/')) return json(200, {})

    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const fn = url.pathname.split('/').pop()
      const handler = fixture.rpc?.[fn]
      const args = request.postDataJSON?.() ?? {}
      return json(200, handler ? handler(args) : null)
    }

    if (url.pathname.startsWith('/rest/v1/')) {
      if (request.method() !== 'GET' && request.method() !== 'HEAD') return json(200, [])
      const table = url.pathname.slice('/rest/v1/'.length)
      const rows = queryTable(fixture.tables[table], url.searchParams)
      const wantsObject = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object')
      if (wantsObject) return rows.length === 1 ? json(200, rows[0]) : json(406, { code: 'PGRST116', message: 'not one row' })
      return json(200, rows)
    }

    // Storage or anything else on Supabase: never let it through.
    return route.abort()
  })
}
