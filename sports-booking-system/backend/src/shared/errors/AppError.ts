export class AppError extends Error {
  statusCode: number;
  code: string;
  fieldErrors?: Record<string, string[]>;

  constructor(statusCode: number, code: string, message: string, fieldErrors?: Record<string, string[]>) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Dữ liệu không hợp lệ", fieldErrors?: Record<string, string[]>) {
    super(400, "VALIDATION_ERROR", message, fieldErrors);
  }
}

export class AuthError extends AppError {
  constructor(message = "Vui lòng đăng nhập") {
    super(401, "AUTH_ERROR", message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Bạn không có quyền thực hiện thao tác này") {
    super(403, "FORBIDDEN", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Không tìm thấy dữ liệu") {
    super(404, "NOT_FOUND", message);
  }
}

export class ConflictError extends AppError {
  constructor(message = "Dữ liệu đã tồn tại", code = "CONFLICT") {
    super(409, code, message);
  }
}

export class DatabaseError extends AppError {
  constructor(message = "Lỗi cơ sở dữ liệu") {
    super(500, "DATABASE_ERROR", message);
  }
}
