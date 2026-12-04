import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";

@Catch()
export class HttpErrorsFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    if (error instanceof HttpException) {
      const status = error.getStatus();
      const body = error.getResponse();
      const payload =
        typeof body === "object" && body !== null
          ? (body as Record<string, unknown>)
          : { message: body };
      const rawMessage = payload.message;
      const message = Array.isArray(rawMessage)
        ? "Dados inválidos"
        : String(rawMessage ?? "Falha na solicitação");
      const fields = Array.isArray(rawMessage)
        ? Object.fromEntries(
            rawMessage.map((value) => [
              String(value).split(" ")[0],
              String(value),
            ]),
          )
        : undefined;
      return response.status(status).json({
        statusCode: status,
        code: payload.code ?? this.code(status),
        message,
        ...(fields ? { fields } : {}),
        path: request.url,
      });
    }
    return response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      code: "INTERNAL_ERROR",
      message: "Erro interno",
      path: request.url,
    });
  }

  private code(status: number) {
    if (status === 400) return "VALIDATION_ERROR";
    if (status === 401) return "UNAUTHORIZED";
    if (status === 403) return "FORBIDDEN";
    if (status === 404) return "NOT_FOUND";
    if (status === 409) return "CONFLICT";
    if (status === 422) return "VALIDATION_ERROR";
    return "REQUEST_ERROR";
  }
}
