import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
  BadRequestException,
  Query,
} from "@nestjs/common";
import {
  IsDateString,
  IsNumber,
  IsOptional,
  IsUUID,
  Min,
  Max,
} from "class-validator";
import type { Response } from "express";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiPropertyOptional,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { PrismaService } from "./prisma.service";
import { AuthRequest, JwtAuthGuard } from "./security";

class MeasurementDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "Identificador do cliente para criação idempotente.",
  })
  @IsOptional()
  @IsUUID()
  clientId?: string;
  @ApiPropertyOptional({ type: String, format: "date", example: "2026-12-02" })
  @IsOptional()
  @IsDateString()
  measuredAt?: string;
  @ApiPropertyOptional({ minimum: 0.01, maximum: 600 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(600)
  weightKg?: number;
  @ApiPropertyOptional({ minimum: 0.01, maximum: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(100)
  bodyFatPercent?: number;
  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  waistCm?: number;
  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  abdomenCm?: number;
  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  chestCm?: number;
  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  leftArmCm?: number;
  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  rightArmCm?: number;
  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  leftThighCm?: number;
  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  rightThighCm?: number;
  @ApiPropertyOptional({ minimum: 0.01 })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  calfCm?: number;
}
const fields = [
  "weightKg",
  "bodyFatPercent",
  "waistCm",
  "abdomenCm",
  "chestCm",
  "leftArmCm",
  "rightArmCm",
  "leftThighCm",
  "rightThighCm",
  "calfCm",
] as const;
@Controller("body-measurements")
@UseGuards(JwtAuthGuard)
@ApiTags("Medidas corporais")
@ApiBearerAuth()
export class MeasurementsController {
  constructor(private readonly db: PrismaService) {}
  @Get()
  @ApiOperation({ summary: "Listar medidas corporais" })
  @ApiQuery({ name: "cursor", required: false, format: "uuid" })
  @ApiQuery({
    name: "limit",
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    description: "Padrão: 30; limitado entre 1 e 100.",
  })
  @ApiResponse({
    status: 200,
    description:
      "Página de medidas ordenada pela data da medição, com nextCursor.",
  })
  @ApiResponse({ status: 400, description: "Cursor inválido." })
  async list(
    @Req() req: AuthRequest,
    @Query("cursor") cursor?: string,
    @Query("limit") limit = "30",
  ) {
    const take = Math.min(100, Math.max(1, Number(limit) || 30));
    if (
      cursor &&
      !(await this.db.bodyMeasurement.findFirst({
        where: { id: cursor, userId: req.user.id },
      }))
    )
      throw new BadRequestException({
        code: "INVALID_CURSOR",
        message: "Cursor inválido",
      });
    const rows = await this.db.bodyMeasurement.findMany({
      where: { userId: req.user.id },
      orderBy: [{ measuredAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: take + 1,
    });
    const hasMore = rows.length > take;
    const items = hasMore ? rows.slice(0, take) : rows;
    return { items, nextCursor: hasMore ? items.at(-1)?.id : null };
  }
  @Get("export.csv")
  @ApiOperation({ summary: "Exportar medidas corporais como CSV" })
  @ApiResponse({
    status: 200,
    description:
      "Arquivo CSV UTF-8 com BOM, separado por ponto e vírgula; máximo de 10.000 registros.",
    content: { "text/csv": { schema: { type: "string", format: "binary" } } },
  })
  async exportCsv(@Req() req: AuthRequest, @Res() res: Response) {
    const rows = await this.db.bodyMeasurement.findMany({
      where: { userId: req.user.id },
      orderBy: { measuredAt: "asc" },
      take: 10000,
    });
    const headers = ["measuredAt", ...fields];
    const quote = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    res.setHeader("content-type", "text/csv; charset=utf-8");
    res.setHeader(
      "content-disposition",
      'attachment; filename="body-measurements.csv"',
    );
    return res.send(
      "\uFEFF" +
        [
          headers.map(quote).join(";"),
          ...rows.map((r) =>
            headers.map((k) => quote((r as any)[k])).join(";"),
          ),
        ].join("\r\n"),
    );
  }
  @Get(":id")
  @ApiOperation({ summary: "Consultar medida corporal por ID" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Registro de medida corporal." })
  @ApiResponse({ status: 404, description: "Registro não encontrado." })
  async get(@Req() req: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    const row = await this.db.bodyMeasurement.findFirst({
      where: { id, userId: req.user.id },
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  @Post()
  @ApiOperation({ summary: "Registrar medida corporal" })
  @ApiResponse({
    status: 201,
    description: "Registro criado ou atualizado com clientId idempotente.",
  })
  @ApiResponse({
    status: 400,
    description: "Informe pelo menos uma medida física.",
  })
  create(@Req() req: AuthRequest, @Body() dto: MeasurementDto) {
    return this.save(req.user.id, dto);
  }
  @Patch(":id")
  @ApiOperation({ summary: "Atualizar medida corporal" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Registro atualizado." })
  @ApiResponse({
    status: 400,
    description: "Informe pelo menos uma medida física.",
  })
  @ApiResponse({ status: 404, description: "Registro não encontrado." })
  async update(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: MeasurementDto,
  ) {
    if (
      !(await this.db.bodyMeasurement.findFirst({
        where: { id, userId: req.user.id },
      }))
    )
      throw new NotFoundException();
    return this.save(req.user.id, dto, id);
  }
  @Delete(":id")
  @ApiOperation({ summary: "Excluir medida corporal" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Retorna { deleted: true }." })
  @ApiResponse({ status: 404, description: "Registro não encontrado." })
  async delete(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const r = await this.db.bodyMeasurement.deleteMany({
      where: { id, userId: req.user.id },
    });
    if (!r.count) throw new NotFoundException();
    return { deleted: true };
  }
  private async save(userId: string, dto: MeasurementDto, id?: string) {
    if (!fields.some((k) => dto[k] !== undefined && dto[k] !== null))
      throw new BadRequestException({
        code: "EMPTY_MEASUREMENT",
        message: "Informe pelo menos uma medida",
      });
    const { clientId, measuredAt, ...data } = dto;
    const values = {
      ...data,
      ...(measuredAt
        ? { measuredAt: new Date(`${measuredAt}T00:00:00.000Z`) }
        : {}),
    };
    if (id)
      return this.db.bodyMeasurement
        .updateMany({ where: { id, userId }, data: values })
        .then(async (r) => {
          if (!r.count) throw new NotFoundException();
          return this.db.bodyMeasurement.findUnique({ where: { id } });
        });
    if (!clientId)
      return this.db.bodyMeasurement.create({ data: { userId, ...values } });
    return this.db.bodyMeasurement.upsert({
      where: { userId_clientId: { userId, clientId } },
      create: { userId, clientId, ...values },
      update: values,
    });
  }
}
