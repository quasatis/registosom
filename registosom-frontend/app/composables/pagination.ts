export const PAGE_SIZES = [10, 25, 50]
export const DEFAULT_PAGE_SIZE = 10
export const LOOKUP_LIMIT = 100

export function queryText(value: unknown) {
  return typeof value === 'string' ? value : ''
}

export function queryPage(value: unknown) {
  const parsed = Number(queryText(value) || 1)
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1
}

export function queryPageSize(value: unknown) {
  const parsed = Number(queryText(value) || DEFAULT_PAGE_SIZE)
  return PAGE_SIZES.includes(parsed) ? parsed : DEFAULT_PAGE_SIZE
}

export function slicePage<T>(items: T[], page: number, pageSize: number) {
  const total = items.length
  const pageCount = total === 0 ? 0 : Math.max(1, Math.ceil(total / pageSize))
  const current =
    pageCount === 0 ? 1 : Math.min(Math.max(1, page), pageCount)
  const start = (current - 1) * pageSize
  return {
    data: items.slice(start, start + pageSize),
    page: current,
    total,
    pageCount,
  }
}
