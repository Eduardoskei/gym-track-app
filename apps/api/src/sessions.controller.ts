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

class StartSessionDto {
  @IsOptional() @IsUUID() planId?: string | null;
  @IsOptional() @IsString() @MaxLength(120) name?: string;
}
class SessionPatchDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() notes?: string;
}
class SetDto {
  @IsOptional() @IsUUID() clientId?: string;
  @IsOptional() @IsInt() @Min(0) position?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1500) weightKg?: number;
  @IsOptional() @IsInt() @Min(0) @Max(1000) reps?: number;
  @IsOptional() @IsInt() @Min(0) durationSeconds?: number;
  @IsOptional() @IsBoolean() warmup?: boolean;
  @IsOptional() @IsBoolean() completed?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(10) rir?: number | null;
  @IsOptional() @IsString() notes?: string;
}
class AddSessionExerciseDto {
  @IsUUID() exerciseId!: string;
  @IsOptional() @IsInt() @Min(0) position?: number;
  @IsOptional() @IsInt() @Min(0) @Max(600) restSeconds?: number;
}
class SessionExercisePatchDto {
  @IsOptional() @IsInt() @Min(0) position?: number;
  @IsOptional() @IsInt() @Min(0) @Max(600) restSeconds?: number;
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
export class SessionsController {
  constructor(private readonly db: PrismaService) {}
  @Get() async list(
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
  @Get("active") async active(@Req() req: AuthRequest) {
    const session = await this.db.workoutSession.findFirst({
      where: { userId: req.user.id, status: { in: ["active", "paused"] } },
      include: {
        exercises: { include: { sets: true }, orderBy: { position: "asc" } },
      },
    });
    return includeCurrentElapsed(session);
  }
  @Post() async start(@Req() req: AuthRequest, @Body() dto: StartSessionDto) {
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
  @Get(":id") async get(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const s = await this.db.workoutSession.findFirst({
      where: { id, userId: req.user.id },
      include: {
        exercises: { include: { sets: true }, orderBy: { position: "asc" } },
      },
    });
    if (!s) throw new NotFoundException();
    return includeCurrentElapsed(s);
  }
  @Patch(":id") async update(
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
  @Delete(":id") async delete(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const r = await this.db.workoutSession.deleteMany({
      where: { id, userId: req.user.id },
    });
    if (!r.count) throw new NotFoundException();
    return { deleted: true };
  }
  @Get(":id/summary") async summary(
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
  @Get("calendar") async calendar(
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
  @Get("export.csv") async exportCsv(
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
  @Post(":id/:transition") async transition(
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
  @Post(":sessionId/exercises/:exerciseId/sets") async createSet(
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
  @Put(":sessionId/exercises/:exerciseId/sets/:setId") async saveSetRoute(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Param("exerciseId", ParseUUIDPipe) exerciseId: string,
    @Param("setId", ParseUUIDPipe) setId: string,
    @Body() dto: SetDto,
  ) {
    return this.saveSet(req, sessionId, exerciseId, setId, dto);
  }
  @Delete(":sessionId/exercises/:exerciseId/sets/:setId") async deleteSet(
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
  @Patch(":sessionId/exercises/:exerciseId/sets/:setId") async patchSet(
    @Req() req: AuthRequest,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Param("exerciseId", ParseUUIDPipe) exerciseId: string,
    @Param("setId", ParseUUIDPipe) setId: string,
    @Body() dto: SetDto,
  ) {
    return this.saveSet(req, sessionId, exerciseId, setId, dto);
  }
  @Post(":sessionId/exercises") async addExercise(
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
  @Patch(":sessionId/exercises/:exerciseId") async updateExercise(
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
  @Delete(":sessionId/exercises/:exerciseId") async removeExercise(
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
