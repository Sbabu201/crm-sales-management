class ApiResponse {
  constructor(statusCode, message, data = null, meta = null) {
    this.statusCode = statusCode;
    this.success = statusCode < 400;
    this.message = message;
    if (data !== undefined) {
      this.data = data;
    }
    if (meta) {
      this.meta = meta;
    }
  }

  send(res) {
    const payload = {
      success: this.success,
      message: this.message,
    };

    if (this.data !== undefined) {
      payload.data = this.data;
    }

    if (this.meta) {
      payload.meta = this.meta;
    }

    return res.status(this.statusCode).json(payload);
  }

  static ok(res, message, data = null, meta = null) {
    return new ApiResponse(200, message, data, meta).send(res);
  }

  static created(res, message, data = null, meta = null) {
    return new ApiResponse(201, message, data, meta).send(res);
  }
}

module.exports = ApiResponse;
