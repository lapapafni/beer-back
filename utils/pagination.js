const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function parsePagination(query = {}) {
  const rawPage = Number.parseInt(query.page, 10);
  const rawLimit = Number.parseInt(query.limit, 10);

  const page = Number.isNaN(rawPage) || rawPage < 1 ? DEFAULT_PAGE : rawPage;
  const limit =
    Number.isNaN(rawLimit) || rawLimit < 1
      ? DEFAULT_LIMIT
      : Math.min(rawLimit, MAX_LIMIT);

  return {
    page,
    limit,
    offset: (page - 1) * limit,
  };
}

function buildPaginationResponse({ count, page, limit, items }) {
  return {
    totalItems: count,
    totalPages: Math.ceil(count / limit),
    currentPage: page,
    items,
  };
}

module.exports = {
  parsePagination,
  buildPaginationResponse,
};
