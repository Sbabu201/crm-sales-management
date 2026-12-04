const ApiError = require('../utils/ApiError');

const formatZodIssues = (issues) =>
  issues.map((issue) => ({
    field: issue.path.join('.') || 'request',
    message: issue.message,
  }));

const validate = (schemas = {}) => (req, res, next) => {
  const errors = [];

  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part]);
    if (!result.success) {
      errors.push(
        ...formatZodIssues(result.error.issues).map((err) => ({
          ...err,
          location: part,
        }))
      );
    } else {
      req[part] = result.data;
    }
  }

  if (errors.length > 0) {
    return next(ApiError.badRequest('Validation failed', errors));
  }

  return next();
};

module.exports = validate;
