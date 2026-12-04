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
import { PrismaService } from "./prisma.service";
import { AuthRequest, JwtAuthGuard } from "./security";

class MeasurementDto {
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsDateString() measuredAt?: string;
  @IsOptional() @IsNumber() @Min(0.01) @Max(600) weightKg?: number;
  @IsOptional() @IsNumber() @Min(0.01) @Max(100) bodyFatPercent?: number;
  @IsOptional() @IsNumber() @Min(0.01) waistCm?: number;
  @IsOptional() @IsNumber() @Min(0.01) abdomenCm?: number;
  @IsOptional() @IsNumber() @Min(0.01) chestCm?: number;
  @IsOptional() @IsNumber() @Min(0.01) leftArmCm?: number;
  @IsOptional() @IsNumber() @Min(0.01) rightArmCm?: number;
  @IsOptional() @IsNumber() @Min(0.01) leftThighCm?: number;
  @IsOptional() @IsNumber() @Min(0.01) rightThighCm?: number;
  @IsOptional() @IsNumber() @Min(0.01) calfCm?: number;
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
export class MeasurementsController {
  constructor(private readonly db: PrismaService) {}
  @Get() async list(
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
  @Get("export.csv") async exportCsv(
    @Req() req: AuthRequest,
    @Res() res: Response,
  ) {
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
  @Get(":id") async get(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const row = await this.db.bodyMeasurement.findFirst({
      where: { id, userId: req.user.id },
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  @Post() create(@Req() req: AuthRequest, @Body() dto: MeasurementDto) {
    return this.save(req.user.id, dto);
  }
  @Patch(":id") async update(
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
  @Delete(":id") async delete(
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
