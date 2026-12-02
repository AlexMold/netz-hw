// Typed service errors: routes map status + generic message to the response.
// Messages are client-safe generics — never internals (D007).
export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = () => new AppError(404, "not found");
export const conflict = () => new AppError(409, "conflict");
export const badRequest = () => new AppError(400, "invalid request");
export const forbidden = () => new AppError(403, "forbidden");
