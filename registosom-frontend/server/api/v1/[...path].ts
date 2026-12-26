import {
  deleteCookie,
  getCookie,
  getQuery,
  getRequestHeaders,
  getRouterParam,
  readBody,
  readRawBody,
  setCookie,
  setResponseHeader,
  setResponseStatus,
} from 'h3'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const path = getRouterParam(event, 'path') || ''
  const method = event.method
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(getQuery(event))) {
    if (Array.isArray(value))
      value.forEach((item) => search.append(key, String(item)))
    else if (value !== undefined && value !== null)
      search.set(key, String(value))
  }
  const incoming = getRequestHeaders(event)
  const headers = new Headers()
  if (incoming['content-type'])
    headers.set('content-type', incoming['content-type'])
  if (incoming['idempotency-key'])
    headers.set('idempotency-key', incoming['idempotency-key'])
  const token = getCookie(event, 'registosom_session')
  if (token) headers.set('authorization', `Bearer ${token}`)
  const hasBody = method !== 'GET' && method !== 'HEAD'
  const contentType = incoming['content-type'] || ''
  let body: BodyInit | undefined
  if (hasBody && contentType.includes('application/json')) {
    body = JSON.stringify((await readBody(event)) ?? {})
  } else if (hasBody) {
    const raw = await readRawBody(event, false)
    if (raw && raw.length) body = raw
  }
  const response = await fetch(
    `${config.domainUrl}/api/v1/${path}${search.size ? `?${search}` : ''}`,
    {
      method,
      headers,
      body,
    },
  )
  if (method === 'DELETE' && path === 'sessions') {
    deleteCookie(event, 'registosom_session', { path: '/' })
  }
  const responseType = response.headers.get('content-type')
  const disposition = response.headers.get('content-disposition')
  setResponseStatus(event, response.status)
  if (responseType) setResponseHeader(event, 'content-type', responseType)
  if (disposition) setResponseHeader(event, 'content-disposition', disposition)
  const binary =
    Boolean(responseType) &&
    !responseType?.includes('application/json') &&
    (!responseType?.includes('text/') || responseType.includes('text/csv'))
  if (binary) {
    const bytes = Buffer.from(await response.arrayBuffer())
    return bytes.length ? bytes : null
  }
  const text = await response.text()
  if (!text) return null
  const parsed = responseType?.includes('application/json')
    ? JSON.parse(text)
    : text
  if (
    method === 'POST' &&
    path === 'sessions' &&
    response.ok &&
    parsed &&
    typeof parsed === 'object' &&
    'token' in parsed
  ) {
    const session = parsed as { token: string }
    setCookie(event, 'registosom_session', session.token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 12,
    })
    const { token: _token, ...rest } = session
    return rest
  }
  return parsed
})
