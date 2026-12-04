import "reflect-metadata";
import "dotenv/config";
import { UnprocessableEntityException, ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { HttpErrorsFilter } from "./http-errors";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(cookieParser());
  app.enableCors({
    origin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      exceptionFactory: (errors) =>
        new UnprocessableEntityException({
          code: "VALIDATION_ERROR",
          message: "Dados inválidos",
          fields: Object.fromEntries(
            errors.map((error) => [
              error.property,
              Object.values(error.constraints ?? {}).join(", "),
            ]),
          ),
        }),
    }),
  );
  app.useGlobalFilters(new HttpErrorsFilter());
  await app.listen(Number(process.env.PORT ?? 3001));
}
void bootstrap();
