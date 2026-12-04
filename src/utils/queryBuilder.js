const env = require('../config/env');

const escapeRegex = (str = '') =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildPagination = (query = {}) => {
  const rawPage = Number(query.page);
  const rawLimit = Number(query.limit);

  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit =
    Number.isInteger(rawLimit) && rawLimit >= 1
      ? Math.min(rawLimit, env.maxPageSize)
      : env.defaultPageSize;

  const skip = (page - 1) * limit;
  return { page, limit, skip };
};

const buildSort = (query = {}, allowedFields = ['createdAt'], defaultSort = { createdAt: -1 }) => {
  const { sortBy, sortOrder } = query;
  if (!sortBy || !allowedFields.includes(sortBy)) {
    return defaultSort;
  }
  const order = String(sortOrder).toLowerCase() === 'asc' ? 1 : -1;
  return { [sortBy]: order };
};

const buildDateRangeFilter = (startDate, endDate) => {
  if (!startDate && !endDate) return null;

  const range = {};
  if (startDate) {
    const start = new Date(startDate);
    if (!Number.isNaN(start.getTime())) {
      range.$gte = start;
    }
  }
  if (endDate) {
    const end = new Date(endDate);
    if (!Number.isNaN(end.getTime())) {
      // If date-only string (YYYY-MM-DD), include the entire end day
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(endDate).trim())) {
        end.setUTCHours(23, 59, 59, 999);
      }
      range.$lte = end;
    }
  }
  return Object.keys(range).length > 0 ? range : null;
};

const formatPaginatedResult = ({ items, total, page, limit }) => {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    items,
    pagination: {
      currentPage: page,
      pageSize: limit,
      totalRecords: total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

module.exports = {
  escapeRegex,
  buildPagination,
  buildSort,
  buildDateRangeFilter,
  formatPaginatedResult,
};
