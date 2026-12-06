import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
  Query,
  Res,
  BadRequestException,
  Headers,
} from "@nestjs/common";
import {
  IsOptional,
  IsString,
  MaxLength,
  IsUUID,
  IsInt,
  IsNumber,
  IsBoolean,
  Min,
  Max,
} from "class-validator";
import { PrismaService } from "./prisma.service";
import { AuthRequest, JwtAuthGuard } from "./security";
import type { Response } from "express";
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiPropertyOptional,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";

class StartSessionDto {
  @ApiPropertyOptional({ format: "uuid", nullable: true })
  @IsOptional()
  @IsUUID()
  planId?: string | null;
  @ApiPropertyOptional({ maxLength: 120, example: "Treino livre" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
}
class SessionPatchDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
class SetDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "ID do cliente usado para idempotência.",
  })
  @IsOptional()
  @IsUUID()
  clientId?: string;
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
  @ApiPropertyOptional({ minimum: 0, maximum: 1500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1500)
  weightKg?: number;
  @ApiPropertyOptional({ minimum: 0, maximum: 1000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  reps?: number;
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  durationSeconds?: number;
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  warmup?: boolean;
  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  completed?: boolean;
  @ApiPropertyOptional({ minimum: 0, maximum: 10, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  rir?: number | null;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}
class AddSessionExerciseDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  exerciseId!: string;
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
  @ApiPropertyOptional({ minimum: 0, maximum: 600, default: 60 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  restSeconds?: number;
}
class SessionExercisePatchDto {
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
  @ApiPropertyOptional({ minimum: 0, maximum: 600 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(600)
  restSeconds?: number;
}
function includeCurrentElapsed<
  T extends { status: string; elapsedSeconds: number; resumedAt: Date | null },
>(session: T | null) {
  if (!session) return null;
  const elapsedSeconds =
    session.elapsedSeconds +
    (session.status === "active" && session.resumedAt
      ? Math.max(
          0,
          Math.floor((Date.now() - session.resumedAt.getTime()) / 1000),
        )
      : 0);
  return { ...session, elapsedSeconds };
}

@Controller("workout-sessions")
@UseGuards(JwtAuthGuard)
@ApiTags("Sessões de treino")
@ApiBearerAuth()
export class SessionsController {
  constructor(private readonly db: PrismaService) {}
  @Get()
  @ApiOperation({ summary: "Listar histórico de sessões" })
  @ApiQuery({
    name: "status",
    required: false,
    enum: ["active", "paused", "completed", "cancelled"],
  })
  @ApiQuery({
    name: "search",
    required: false,
    description: "Busca no nome da sessão e dos exercícios.",
  })
  @ApiQuery({ name: "planId", required: false, format: "uuid" })
  @ApiQuery({ name: "from", required: false, format: "date-time" })
  @ApiQuery({ name: "to", required: false, format: "date-time" })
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
    description: "Página de sessões com exercícios, séries e nextCursor.",
  })
  @ApiResponse({ status: 400, description: "Status, data ou cursor inválido." })
  async list(
    @Req() req: AuthRequest,
    @Query("status") status?: string,
    @Query("search") search?: string,
    @Query("planId") planId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("cursor") cursor?: string,
    @Query("limit") limit = "30",
  ) {
    const take = Math.min(100, Math.max(1, Number(limit) || 30));
    if (
      status &&
      !["active", "paused", "completed", "cancelled"].includes(status)
    )
      throw new BadRequestException({
        code: "INVALID_STATUS",
        message: "Status inválido",
      });
    if (
      (from && Number.isNaN(Date.parse(from))) ||
      (to && Number.isNaN(Date.parse(to)))
    )
      throw new BadRequestException({
        code: "INVALID_DATE",
        message: "Data inválida",
      });
    const where: any = {
      userId: req.user.id,
      ...(status ? { status: status as any } : {}),
      ...(planId ? { workoutPlanId: planId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              {
                exercises: {
                  some: { name: { contains: search, mode: "insensitive" } },
                },
              },
            ],
          }
        : {}),
      ...(from || to
        ? {
            startedAt: {
              ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}),
              ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
            },
          }
        : {}),
    };
    const cursorRow = cursor
      ? await this.db.workoutSession.findFirst({
          where: { id: cursor, userId: req.user.id },
          select: { id: true, startedAt: true },
        })
      : null;
    if (cursor && !cursorRow)
      throw new BadRequestException({
        code: "INVALID_CURSOR",
        message: "Cursor inválido",
      });
    if (cursorRow)
      where.AND = [
        ...(where.AND ?? []),
        {
          OR: [
            { startedAt: { lt: cursorRow.startedAt } },
            { startedAt: cursorRow.startedAt, id: { lt: cursorRow.id } },
          ],
        },
      ];
    const rows = await this.db.workoutSession.findMany({
      where,
      include: { exercises: { include: { sets: true } } },
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      take: take + 1,
    });
    const hasMore = rows.length > take;
    const items = hasMore ? rows.slice(0, take) : rows;
    return { items, nextCursor: hasMore ? items.at(-1)?.id : null };
  }
  @Get("active")
  @ApiOperation({ summary: "Consultar sessão ativa ou pausada" })
  @ApiResponse({
    status: 200,
    description:
      "Sessão completa com duração atualizada, ou null se não houver sessão aberta.",
  })
  async active(@Req() req: AuthRequest) {
    const session = await this.db.workoutSession.findFirst({
      where: { userId: req.user.id, status: { in: ["active", "paused"] } },
      include: {
        exercises: { include: { sets: true }, orderBy: { position: "asc" } },
      },
    });
    return includeCurrentElapsed(session);
  }
  @Post()
  @ApiOperation({ summary: "Iniciar sessão livre ou baseada em ficha" })
  @ApiResponse({
    status: 201,
    description:
      "Sessão criada com snapshot dos exercícios da ficha, quando informada.",
  })
  @ApiResponse({
    status: 404,
    description: "Ficha não encontrada ou não disponível.",
  })
  @ApiResponse({
    status: 409,
    description: "Já existe uma sessão ativa ou pausada.",
  })
  async start(@Req() req: AuthRequest, @Body() dto: StartSessionDto) {
    if (
      await this.db.workoutSession.findFirst({
        where: { userId: req.user.id, status: { in: ["active", "paused"] } },
      })
    )
      throw new ConflictException({
        code: "ACTIVE_SESSION_EXISTS",
        message: "Já existe uma sessão ativa",
      });
    const plan = dto.planId
      ? await this.db.workoutPlan.findFirst({
          where: { id: dto.planId, userId: req.user.id, archived: false },
          include: {
            exercises: {
              include: { exercise: { include: { muscleGroup: true } } },
              orderBy: { position: "asc" },
            },
          },
        })
      : null;
    if (dto.planId && !plan)
      throw new NotFoundException("Ficha não encontrada");
    return this.db.$transaction(async (tx) => {
      const session = await tx.workoutSession.create({
        data: {
          userId: req.user.id,
          workoutPlanId: plan?.id ?? null,
          name: dto.name ?? plan?.name ?? "Treino livre",
        },
      });
      for (const [position, item] of (plan?.exercises ?? []).entries()) {
        const se = await tx.workoutSessionExercise.create({
          data: {
            userId: req.user.id,
            workoutSessionId: session.id,
            exerciseId: item.exerciseId,
            name: item.exercise.name,
            muscleGroup: item.exercise.muscleGroup?.name ?? "",
            recordingType: item.exercise.recordingType,
            position,
            restSeconds: item.restSeconds,
          },
        });
        for (let i = 0; i < item.plannedSets; i++) {
          const previous = await tx.exerciseSet.findFirst({
            where: {
              userId: req.user.id,
              position: i,
              completed: true,
              exercise: {
                exerciseId: item.exerciseId,
                session: { status: "completed" },
              },
            },
            orderBy: { exercise: { session: { startedAt: "desc" } } },
          });
          await tx.exerciseSet.create({
            data: {
              userId: req.user.id,
              workoutSessionExerciseId: se.id,
              position: i,
              weightKg: previous?.weightKg ?? item.plannedWeight ?? 0,
              reps: previous?.reps ?? item.plannedReps,
            },
          });
        }
      }
      return tx.workoutSession.findUnique({
        where: { id: session.id },
        include: { exercises: { include: { sets: true } } },
      });
    });
  }
  @Get(":id")
  @ApiOperation({ summary: "Consultar sessão e detalhes das séries" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({
    status: 200,
    description:
      "Sessão com exercícios, séries e duração atualizada quando ativa.",
  })
  @ApiResponse({ status: 404, description: "Sessão não encontrada." })
  async get(@Req() req: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    const s = await this.db.workoutSession.findFirst({
      where: { id, userId: req.user.id },
      include: {
        exercises: { include: { sets: true }, orderBy: { position: "asc" } },
      },
    });
    if (!s) throw new NotFoundException();
    return includeCurrentElapsed(s);
  }
  @Patch(":id")
  @ApiOperation({ summary: "Editar nome e observações da sessão" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Sessão atualizada." })
  @ApiResponse({ status: 404, description: "Sessão não encontrada." })
  async update(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: SessionPatchDto,
  ) {
    const r = await this.db.workoutSession.updateMany({
      where: { id, userId: req.user.id },
      data: dto,
    });
    if (!r.count) throw new NotFoundException();
    return this.db.workoutSession.findUnique({ where: { id } });
  }
  @Delete(":id")
  @ApiOperation({ summary: "Excluir sessão definitivamente" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Retorna { deleted: true }." })
  @ApiResponse({ status: 404, description: "Sessão não encontrada." })
  async delete(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const r = await this.db.workoutSession.deleteMany({
      where: { id, userId: req.user.id },
    });
    if (!r.count) throw new NotFoundException();
    return { deleted: true };
  }
  @Get(":id/summary")
  @ApiOperation({ summary: "Consultar resumo pós-treino" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({
    status: 200,
    description:
      "Resumo com duração, exercícios, séries, repetições, volume e comparação com sessão anterior da mesma ficha.",
  })
  @ApiResponse({ status: 404, description: "Sessão não encontrada." })
  async summary(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const session = await this.db.workoutSession.findFirst({
      where: { id, userId: req.user.id },
      include: { exercises: { include: { sets: true } } },
    });
    if (!session) throw new NotFoundException();
    const completed = session.exercises
      .flatMap((e) => e.sets)
      .filter((s) => s.completed);
    const volume = session.exercises.reduce(
      (sum, e) =>
        sum +
        (e.recordingType === "duration"
          ? 0
          : e.sets.reduce(
              (n, s) =>
                n +
                (s.completed && !s.warmup ? Number(s.weightKg) * s.reps : 0),
              0,
            )),
      0,
    );
    const previous = session.workoutPlanId
      ? await this.db.workoutSession.findFirst({
          where: {
            userId: req.user.id,
            workoutPlanId: session.workoutPlanId,
            status: "completed",
            startedAt: { lt: session.startedAt },
          },
          include: { exercises: { include: { sets: true } } },
          orderBy: { startedAt: "desc" },
        })
      : null;
    const previousVolume =
      previous?.exercises.reduce(
        (sum, e) =>
          sum +
          (e.recordingType === "duration"
            ? 0
            : e.sets.reduce(
                (n, s) =>
                  n +
                  (s.completed && !s.warmup ? Number(s.weightKg) * s.reps : 0),
                0,
              )),
        0,
      ) ?? null;
    return {
      sessionId: id,
      name: session.name,
      startedAt: session.startedAt,
      elapsedSeconds: session.elapsedSeconds,
      exercises: session.exercises.filter((e) =>
        e.sets.some((s) => s.completed),
      ).length,
      completedSets: completed.length,
      repetitions: completed.reduce((sum, s) => sum + s.reps, 0),
      volume,
      notes: session.notes,
      comparison: previous
        ? {
            sessionId: previous.id,
            volume: previousVolume,
            volumeDelta: volume - (previousVolume ?? 0),
          }
        : null,
    };
  }
  @Get("calendar")
  @ApiOperation({ summary: "Consultar frequência diária no calendário" })
  @ApiQuery({
    name: "month",
    required: true,
    example: "2026-12",
    description: "Mês no formato YYYY-MM.",
  })
  @ApiQuery({
    name: "timeZone",
    required: false,
    example: "America/Fortaleza",
    description: "Fuso IANA; padrão: UTC.",
  })
  @ApiResponse({
    status: 200,
    description: "Lista de datas e contagens de sessões concluídas.",
  })
  @ApiResponse({ status: 400, description: "Mês ou fuso horário inválido." })
  async calendar(
    @Req() req: AuthRequest,
    @Query("month") month: string,
    @Query("timeZone") timeZone = "UTC",
  ) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month ?? ""))
      throw new BadRequestException({
        code: "INVALID_MONTH",
        message: "Informe o mês no formato YYYY-MM",
      });
    let formatter: Intl.DateTimeFormat;
    try {
      formatter = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      });
    } catch {
      throw new BadRequestException({
        code: "INVALID_TIME_ZONE",
        message: "Fuso horário inválido",
      });
    }
    const [year, m] = month.split("-").map(Number);
    const from = new Date(Date.UTC(year, m - 1, 1) - 86400000),
      to = new Date(Date.UTC(year, m, 1) + 86400000);
    const rows = await this.db.workoutSession.findMany({
      where: {
        userId: req.user.id,
        status: "completed",
        startedAt: { gte: from, lt: to },
      },
      select: { startedAt: true },
    });
    const counts = new Map<string, number>();
    for (const row of rows) {
      const day = formatter.format(row.startedAt);
      if (day.startsWith(month)) counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    return [...counts].map(([date, count]) => ({ date, count }));
  }
  @Get("export.csv")
  @ApiOperation({ summary: "Exportar sessões como CSV" })
  @ApiQuery({ name: "from", required: false, format: "date" })
  @ApiQuery({ name: "to", required: false, format: "date" })
  @ApiQuery({ name: "planId", required: false, format: "uuid" })
  @ApiResponse({
    status: 200,
    description:
      "Arquivo CSV UTF-8 com BOM, separado por ponto e vírgula; máximo de 10.000 sessões.",
    content: { "text/csv": { schema: { type: "string", format: "binary" } } },
  })
  async exportCsv(
    @Req() req: AuthRequest,
    @Res() res: Response,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("planId") planId?: string,
  ) {
    const sessions = await this.db.workoutSession.findMany({
      where: {
        userId: req.user.id,
        ...(planId ? { workoutPlanId: planId } : {}),
        ...(from || to
          ? {
              startedAt: {
                ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}),
                ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}),
              },
            }
          : {}),
      },
      include: {
        exercises: { include: { sets: true }, orderBy: { position: "asc" } },
      },
      orderBy: { startedAt: "asc" },
      take: 10000,
    });
    const q = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
    const rows = [
      [
        "session_id",
        "started_at",
        "status",
        "session_name",
        "exercise",
        "position",
        "set_position",
        "weight_kg",
        "reps",
        "duration_seconds",
        "completed",
        "warmup",
      ],
      ...sessions.flatMap((s) =>
        s.exercises.flatMap((e) =>
          e.sets.map((set) => [
            s.id,
            s.startedAt.toISOString(),
            s.status,
            s.name,
            e.name,
            e.position,
            set.position,
            set.weightKg,
            set.reps,
            set.durationSeconds,
            set.completed,
            set.warmup,
          ]),
        ),
      ),
    ];
    res.setHeader("content-type", "text/csv; charset=utf-8");
    res.setHeader(
      "content-disposition",
      'attachment; filename="workout-sessions.csv"',
    );
    return res.send(
      "\uFEFF" + rows.map((row) => row.map(q).join(";")).join("\r\n"),
    );
  }
  @Post(":id/:transition")
  @ApiOperation({ summary: "Alterar estado da sessão" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiParam({
    name: "transition",
    enum: ["pause", "resume", "complete", "cancel"],
  })
  @ApiResponse({ status: 201, description: "Sessão com estado atualizado." })
  @ApiResponse({ status: 404, description: "Sessão não encontrada." })
  @ApiResponse({
    status: 409,
    description: "Transição incompatível com o estado atual.",
  })
  async transition(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("transition") transition: string,
  ) {
    const row = await this.db.workoutSession.findFirst({
      where: { id, userId: req.user.id },
    });
    if (!row) throw new NotFoundException();
    const now = new Date();
    let data: any;
    if (transition === "pause" && row.status === "active")
      data = {
        status: "paused",
        elapsedSeconds:
          row.elapsedSeconds +
          Math.max(
            0,
            Math.floor(
              (now.getTime() - (row.resumedAt?.getTime() ?? now.getTime())) /
                1000,
            ),
          ),
        resumedAt: null,
      };
    else if (transition === "resume" && row.status === "paused")
      data = { status: "active", resumedAt: now };
    else if (
      ["complete", "cancel"].includes(transition) &&
      ["active", "paused"].includes(row.status)
    ) {
      data = {
        status: transition === "complete" ? "completed" : "cancelled",
        endedAt: now,
        ...(row.status === "active"
          ? {
              elapsedSeconds:
                row.elapsedSeconds +
                Math.max(
                  0,
                  Math.floor(
                    (now.getTime() -
                      (row.resumedAt?.getTime() ?? now.getTime())) /
                      1000,
                  ),
                ),
            }
          : {}),
      };
    } else
      throw new ConflictException({
        code: "INVALID_SESSION_TRANSITION",
        message: "Transição de estado inválida",
      });
    return this.db.workoutSession.update({ where: { id }, data });
  }
  @Post(":sessionId/exercises/:exerciseId/sets")
  @ApiOperation({ summary: "Adicionar série à sessão" })
  @ApiParam({ name: "sessionId", format: "uuid" })
  @ApiParam({
    name: "exerciseId",
    format: "uuid",
    description: "ID do exercício dentro da sessão.",
  })
  @ApiHeader({
    name: "Idempotency-Key",
    required: false,
    description: "UUID opcional para criação idempotente da série.",
  })
  @ApiResponse({
    status: 201,
    description: "Série criada ou atualizada pela chave de idempotência.",
  })
  @ApiResponse({ status: 400, description: "Idempotency-Key inválida." })
  @ApiResponse({
    status: 404,
    description: "Exercício da sessão não encontrado ou sessão encerrada.",
  })
  @ApiResponse({
    status: 409,
    description: "Chave de idempotência usada para outra série.",
  })
  async createSet(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Param("exerciseId", ParseUUIDPipe) exerciseId: string,
    @Body() dto: SetDto,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    const exercise = await this.db.workoutSessionExercise.findFirst({
      where: {
        id: exerciseId,
        workoutSessionId: sessionId,
        userId: req.user.id,
        session: { status: { in: ["active", "paused"] } },
      },
    });
    if (!exercise) throw new NotFoundException();
    if (idempotencyKey && !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(idempotencyKey))
      throw new BadRequestException({
        code: "INVALID_IDEMPOTENCY_KEY",
        message: "Idempotency-Key deve ser um UUID",
      });
    const clientId = dto.clientId ?? idempotencyKey;
    const data = {
      userId: req.user.id,
      workoutSessionExerciseId: exerciseId,
      position: dto.position ?? 0,
      weightKg: dto.weightKg ?? 0,
      reps: dto.reps ?? 0,
      durationSeconds: dto.durationSeconds ?? 0,
      warmup: dto.warmup ?? false,
      completed: dto.completed ?? false,
      rir: dto.rir,
      notes: dto.notes ?? "",
    };
    if (clientId) {
      const existing = await this.db.exerciseSet.findUnique({
        where: { userId_clientId: { userId: req.user.id, clientId } },
      });
      if (existing && existing.workoutSessionExerciseId !== exerciseId)
        throw new ConflictException({
          code: "IDEMPOTENCY_KEY_REUSED",
          message: "chave já foi usada para outra série",
        });
      return this.db.exerciseSet.upsert({
        where: { userId_clientId: { userId: req.user.id, clientId } },
        create: { ...data, clientId },
        update: data,
      });
    }
    return this.db.exerciseSet.create({ data });
  }
  @Put(":sessionId/exercises/:exerciseId/sets/:setId")
  @ApiOperation({ summary: "Salvar série (autosave)" })
  @ApiParam({ name: "sessionId", format: "uuid" })
  @ApiParam({ name: "exerciseId", format: "uuid" })
  @ApiParam({ name: "setId", format: "uuid" })
  @ApiResponse({ status: 200, description: "Série atualizada." })
  @ApiResponse({
    status: 404,
    description: "Série não encontrada ou sessão encerrada.",
  })
  async saveSetRoute(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Param("exerciseId", ParseUUIDPipe) exerciseId: string,
    @Param("setId", ParseUUIDPipe) setId: string,
    @Body() dto: SetDto,
  ) {
    return this.saveSet(req, sessionId, exerciseId, setId, dto);
  }
  @Delete(":sessionId/exercises/:exerciseId/sets/:setId")
  @ApiOperation({ summary: "Remover série" })
  @ApiParam({ name: "sessionId", format: "uuid" })
  @ApiParam({ name: "exerciseId", format: "uuid" })
  @ApiParam({ name: "setId", format: "uuid" })
  @ApiResponse({ status: 200, description: "Retorna { deleted: true }." })
  @ApiResponse({
    status: 404,
    description: "Série não encontrada ou sessão encerrada.",
  })
  async deleteSet(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Param("exerciseId", ParseUUIDPipe) exerciseId: string,
    @Param("setId", ParseUUIDPipe) setId: string,
  ) {
    const r = await this.db.exerciseSet.deleteMany({
      where: {
        id: setId,
        userId: req.user.id,
        workoutSessionExerciseId: exerciseId,
        exercise: {
          workoutSessionId: sessionId,
          session: { status: { in: ["active", "paused"] } },
        },
      },
    });
    if (!r.count) throw new NotFoundException();
    return { deleted: true };
  }
  @Patch(":sessionId/exercises/:exerciseId/sets/:setId")
  @ApiOperation({ summary: "Atualizar parcialmente uma série" })
  @ApiParam({ name: "sessionId", format: "uuid" })
  @ApiParam({ name: "exerciseId", format: "uuid" })
  @ApiParam({ name: "setId", format: "uuid" })
  @ApiResponse({ status: 200, description: "Série atualizada." })
  @ApiResponse({
    status: 404,
    description: "Série não encontrada ou sessão encerrada.",
  })
  async patchSet(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Param("exerciseId", ParseUUIDPipe) exerciseId: string,
    @Param("setId", ParseUUIDPipe) setId: string,
    @Body() dto: SetDto,
  ) {
    return this.saveSet(req, sessionId, exerciseId, setId, dto);
  }
  @Post(":sessionId/exercises")
  @ApiOperation({ summary: "Adicionar exercício à sessão" })
  @ApiParam({ name: "sessionId", format: "uuid" })
  @ApiResponse({
    status: 201,
    description: "Exercício copiado para a sessão com três séries vazias.",
  })
  @ApiResponse({
    status: 404,
    description: "Sessão ou exercício não encontrado.",
  })
  async addExercise(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Body() dto: AddSessionExerciseDto,
  ) {
    const session = await this.db.workoutSession.findFirst({
      where: {
        id: sessionId,
        userId: req.user.id,
        status: { in: ["active", "paused"] },
      },
    });
    if (!session) throw new NotFoundException();
    const exercise = await this.db.exercise.findFirst({
      where: {
        id: dto.exerciseId,
        archived: false,
        OR: [{ userId: null }, { userId: req.user.id }],
      },
      include: { muscleGroup: true },
    });
    if (!exercise) throw new NotFoundException("Exercício não encontrado");
    return this.db.$transaction(async (tx) => {
      const row = await tx.workoutSessionExercise.create({
        data: {
          userId: req.user.id,
          workoutSessionId: sessionId,
          exerciseId: exercise.id,
          name: exercise.name,
          muscleGroup: exercise.muscleGroup?.name ?? "",
          recordingType: exercise.recordingType,
          position: dto.position ?? 0,
          restSeconds: dto.restSeconds ?? 60,
        },
      });
      await tx.exerciseSet.createMany({
        data: [0, 1, 2].map((position) => ({
          userId: req.user.id,
          workoutSessionExerciseId: row.id,
          position,
        })),
      });
      return tx.workoutSessionExercise.findUnique({
        where: { id: row.id },
        include: { sets: true },
      });
    });
  }
  @Patch(":sessionId/exercises/:exerciseId")
  @ApiOperation({ summary: "Atualizar posição ou descanso do exercício" })
  @ApiParam({ name: "sessionId", format: "uuid" })
  @ApiParam({ name: "exerciseId", format: "uuid" })
  @ApiResponse({ status: 200, description: "Exercício da sessão atualizado." })
  @ApiResponse({
    status: 404,
    description: "Exercício não encontrado ou sessão encerrada.",
  })
  async updateExercise(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Param("exerciseId", ParseUUIDPipe) exerciseId: string,
    @Body() dto: SessionExercisePatchDto,
  ) {
    const r = await this.db.workoutSessionExercise.updateMany({
      where: {
        id: exerciseId,
        userId: req.user.id,
        workoutSessionId: sessionId,
        session: { status: { in: ["active", "paused"] } },
      },
      data: dto,
    });
    if (!r.count) throw new NotFoundException();
    return this.db.workoutSessionExercise.findUnique({
      where: { id: exerciseId },
    });
  }
  @Delete(":sessionId/exercises/:exerciseId")
  @ApiOperation({ summary: "Remover exercício e suas séries da sessão" })
  @ApiParam({ name: "sessionId", format: "uuid" })
  @ApiParam({ name: "exerciseId", format: "uuid" })
  @ApiResponse({ status: 200, description: "Retorna { deleted: true }." })
  @ApiResponse({
    status: 404,
    description: "Exercício não encontrado ou sessão encerrada.",
  })
  async removeExercise(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Param("exerciseId", ParseUUIDPipe) exerciseId: string,
  ) {
    const r = await this.db.workoutSessionExercise.deleteMany({
      where: {
        id: exerciseId,
        userId: req.user.id,
        workoutSessionId: sessionId,
        session: { status: { in: ["active", "paused"] } },
      },
    });
    if (!r.count) throw new NotFoundException();
    return { deleted: true };
  }
  private async saveSet(
    req: AuthRequest,
    sessionId: string,
    exerciseId: string,
    setId: string,
    dto: SetDto,
  ) {
    const r = await this.db.exerciseSet.updateMany({
      where: {
        id: setId,
        userId: req.user.id,
        workoutSessionExerciseId: exerciseId,
        exercise: {
          workoutSessionId: sessionId,
          session: { status: { in: ["active", "paused"] } },
        },
      },
      data: {
        position: dto.position,
        weightKg: dto.weightKg,
        reps: dto.reps,
        durationSeconds: dto.durationSeconds,
        warmup: dto.warmup,
        completed: dto.completed,
        rir: dto.rir,
        notes: dto.notes,
      },
    });
    if (!r.count) throw new NotFoundException();
    return this.db.exerciseSet.findUnique({ where: { id: setId } });
  }
}
