import { z } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const { formErrors, fieldErrors } = z.flattenError(result.error);
    throw new HttpError(400, "validation", "Requête invalide.", formErrors.length ? { ...fieldErrors, _form: formErrors } : fieldErrors);
  }
  return result.data;
}
