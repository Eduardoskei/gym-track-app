import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { AuthRequest, JwtAuthGuard } from "./security";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";

function zonedMidnightUtc(date: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(new Date(target));
  const values = Object.fromEntries(
    parts.map((part) => [part.type, Number(part.value)]),
  );
  const represented = Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    values.hour,
    values.minute,
    values.second,
  );
  return new Date(target - (represented - target));
}

@Controller("analytics")
@UseGuards(JwtAuthGuard)
@ApiTags("Analytics")
@ApiBearerAuth()
export class AnalyticsController {
  constructor(private readonly db: PrismaService) {}
  @Get("dashboard")
  @ApiOperation({ summary: "Consultar KPIs do dashboard" })
  @ApiQuery({
    name: "at",
    required: false,
    format: "date",
    example: "2026-12-02",
    description: "Data de referência no fuso selecionado; padrão: data atual.",
  })
  @ApiQuery({
    name: "timeZone",
    required: false,
    example: "America/Fortaleza",
    description: "Fuso IANA; padrão: UTC.",
  })
  @ApiResponse({
    status: 200,
    description:
      "KPIs da semana atual e comparação com o período equivalente anterior, peso/IMC, meta e intervalo.",
  })
  @ApiResponse({ status: 400, description: "Data ou fuso horário inválido." })
  async dashboard(
    @Req() req: AuthRequest,
    @Query("at") at?: string,
    @Query("timeZone") timeZone = "UTC",
  ) {
    let formatter: Intl.DateTimeFormat;
    try {
      formatter = new Intl.DateTimeFormat("en-US", { timeZone });
    } catch {
      throw new BadRequestException({
        code: "INVALID_TIME_ZONE",
        message: "Fuso horário inválido",
      });
    }
    void formatter;
    const localDate =
      at ?? new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate))
      throw new BadRequestException({
        code: "INVALID_DATE",
        message: "Data inválida",
      });
    const dayStart = zonedMidnightUtc(localDate, timeZone);
    if (Number.isNaN(dayStart.getTime()))
      throw new BadRequestException({
        code: "INVALID_DATE",
        message: "Data inválida",
      });
    const date = new Date(dayStart.getTime() + 86400000 - 1);
    const start = new Date(dayStart);
    const weekday = new Date(`${localDate}T00:00:00Z`).getUTCDay();
    start.setUTCDate(start.getUTCDate() - ((weekday + 6) % 7));
    const previousStart = new Date(start);
    previousStart.setUTCDate(previousStart.getUTCDate() - 7);
    const previousEnd = new Date(date);
    previousEnd.setUTCDate(previousEnd.getUTCDate() - 7);
    const [sessions, previous, profile, measurement] = await Promise.all([
      this.db.workoutSession.findMany({
        where: {
          userId: req.user.id,
          status: "completed",
          startedAt: { gte: start, lte: date },
        },
        include: { exercises: { include: { sets: true } } },
      }),
      this.db.workoutSession.findMany({
        where: {
          userId: req.user.id,
          status: "completed",
          startedAt: { gte: previousStart, lte: previousEnd },
        },
        include: { exercises: { include: { sets: true } } },
      }),
      this.db.profile.findUnique({ where: { id: req.user.id } }),
      this.db.bodyMeasurement.findFirst({
        where: { userId: req.user.id, weightKg: { not: null } },
        orderBy: [{ measuredAt: "desc" }, { createdAt: "desc" }],
      }),
    ]);
    const stats = (rows: typeof sessions) => ({
      sessions: rows.length,
      seconds: rows.reduce((n, s) => n + s.elapsedSeconds, 0),
      volume: rows.reduce(
        (n, s) =>
          n +
          s.exercises.reduce(
            (m, e) =>
              m +
              (e.recordingType === "duration"
                ? 0
                : e.sets.reduce(
                    (x, set) =>
                      x +
                      (set.completed && !set.warmup && Number(set.weightKg) > 0
                        ? Number(set.weightKg) * set.reps
                        : 0),
                    0,
                  )),
            0,
          ),
        0,
      ),
    });
    const current = stats(sessions),
      prior = stats(previous),
      pct = (value: number, old: number) =>
        old === 0 ? null : ((value - old) / old) * 100;
    const bmi =
      measurement?.weightKg && profile?.heightCm
        ? Number(measurement.weightKg) / (Number(profile.heightCm) / 100) ** 2
        : null;
    const records = await this.records(req);
    const currentSessionIds = new Set(sessions.map((session) => session.id));
    const weeklyRecords = records.filter((record: any) =>
      currentSessionIds.has(record.sessionId),
    ).length;
    return {
      week: {
        sessions: current.sessions,
        minutes: current.seconds / 60,
        averageMinutes: current.sessions
          ? current.seconds / current.sessions / 60
          : 0,
        volume: current.volume,
        personalRecords: weeklyRecords,
        comparison: {
          sessions: current.sessions - prior.sessions,
          minutes: current.seconds / 60 - prior.seconds / 60,
          volume: current.volume - prior.volume,
          sessionsPercent: pct(current.sessions, prior.sessions),
          minutesPercent: pct(current.seconds, prior.seconds),
          volumePercent: pct(current.volume, prior.volume),
        },
      },
      body: { weightKg: measurement?.weightKg ?? null, bmi },
      goal: {
        weekly: profile?.weeklyGoal ?? null,
        completion: profile?.weeklyGoal
          ? (current.sessions / profile.weeklyGoal) * 100
          : null,
      },
      period: {
        from: start.toISOString(),
        to: date.toISOString(),
        previousFrom: previousStart.toISOString(),
        previousTo: previousEnd.toISOString(),
      },
    };
  }
  @Get("records")
  @ApiOperation({ summary: "Listar recordes pessoais" })
  @ApiResponse({
    status: 200,
    description:
      "Recordes identificados em sessões concluídas, incluindo carga, repetições, volume e estimativa de 1RM.",
  })
  async records(@Req() req: AuthRequest) {
    const sessions = await this.db.workoutSession.findMany({
      where: { userId: req.user.id, status: "completed" },
      include: { exercises: { include: { sets: true } } },
      orderBy: { startedAt: "asc" },
    });
    const best = new Map<
      string,
      { load: number; volume: number; oneRm: number; reps: Map<number, number> }
    >();
    const results: any[] = [];
    for (const session of sessions)
      for (const ex of session.exercises) {
        if (ex.recordingType === "duration") continue;
        const key = ex.exerciseId ?? ex.name;
        const old = best.get(key);
        const repsMap = old?.reps ?? new Map<number, number>();
        let award: any = null;
        let total = 0;
        const effective = ex.sets.filter(
          (x) =>
            x.completed && !x.warmup && Number(x.weightKg) > 0 && x.reps > 0,
        );
        for (const s of effective) {
          const w = Number(s.weightKg);
          total += w * s.reps;
          const one = s.reps <= 10 ? w * (1 + s.reps / 30) : 0;
          if (old && w > old.load)
            award = {
              sessionId: session.id,
              name: ex.name,
              type: "load",
              weightKg: w,
              reps: s.reps,
            };
          else if (old && one > old.oneRm)
            award ??= {
              sessionId: session.id,
              name: ex.name,
              type: "estimated1rm",
              weightKg: w,
              reps: s.reps,
              value: one,
            };
          else if (old && repsMap.has(w) && s.reps > (repsMap.get(w) ?? 0))
            award ??= {
              sessionId: session.id,
              name: ex.name,
              type: "reps",
              weightKg: w,
              reps: s.reps,
            };
          repsMap.set(w, Math.max(repsMap.get(w) ?? 0, s.reps));
        }
        if (old && total > old.volume)
          award ??= {
            sessionId: session.id,
            name: ex.name,
            type: "volume",
            value: total,
          };
        if (award) results.push(award);
        best.set(key, {
          load: Math.max(
            old?.load ?? 0,
            ...effective.map((s) => Number(s.weightKg)),
          ),
          volume: Math.max(old?.volume ?? 0, total),
          oneRm: Math.max(
            old?.oneRm ?? 0,
            ...effective
              .filter((s) => s.reps <= 10)
              .map((s) => Number(s.weightKg) * (1 + s.reps / 30)),
          ),
          reps: repsMap,
        });
      }
    return results;
  }
  @Get("insights")
  @ApiOperation({ summary: "Listar insights automáticos" })
  @ApiResponse({
    status: 200,
    description: "Até dez mensagens derivadas dos recordes pessoais.",
  })
  async insights(@Req() req: AuthRequest) {
    const records = await this.records(req);
    return records.slice(-10).map((r: any) => ({
      type: "record",
      message: `Novo recorde de ${r.type} em ${r.name}`,
      sessionId: r.sessionId,
    }));
  }
  @Get("exercises/:id/last-performance")
  @ApiOperation({
    summary: "Consultar última execução concluída de um exercício",
  })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({
    status: 200,
    description: "Exercício na sessão mais recente, incluindo séries e sessão.",
  })
  @ApiResponse({
    status: 404,
    description: "Não há execução concluída para esse exercício.",
  })
  async last(@Req() req: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    const item = await this.db.workoutSessionExercise.findFirst({
      where: {
        exerciseId: id,
        userId: req.user.id,
        session: { status: "completed" },
      },
      include: { sets: true, session: true },
      orderBy: { session: { startedAt: "desc" } },
    });
    if (!item) throw new NotFoundException();
    return item;
  }
  @Get("evolution")
  @ApiOperation({ summary: "Consultar série temporal de uma métrica" })
  @ApiQuery({
    name: "metric",
    required: true,
    enum: [
      "volume",
      "load",
      "estimated1rm",
      "weight",
      "bmi",
      "bodyMeasurement",
      "frequency",
      "duration",
      "muscleVolume",
    ],
  })
  @ApiQuery({
    name: "from",
    required: true,
    format: "date",
    example: "2026-09-01",
  })
  @ApiQuery({
    name: "to",
    required: true,
    format: "date",
    example: "2026-12-02",
  })
  @ApiQuery({ name: "exerciseId", required: false, format: "uuid" })
  @ApiQuery({ name: "muscleGroupId", required: false, format: "uuid" })
  @ApiQuery({ name: "planId", required: false, format: "uuid" })
  @ApiQuery({
    name: "measurement",
    required: false,
    enum: [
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
    ],
  })
  @ApiResponse({
    status: 200,
    description:
      "Métrica selecionada, pontos do período e resumo quando aplicável.",
  })
  @ApiResponse({
    status: 400,
    description: "Métrica, medida ou intervalo inválido.",
  })
  async evolution(
    @Req() req: AuthRequest,
    @Query("metric") metric: string,
    @Query("from") from: string,
    @Query("to") to: string,
    @Query("exerciseId") exerciseId?: string,
    @Query("muscleGroupId") muscleGroupId?: string,
    @Query("planId") planId?: string,
    @Query("measurement") measurement?: string,
  ) {
    const allowed = [
      "volume",
      "load",
      "estimated1rm",
      "weight",
      "bmi",
      "bodyMeasurement",
      "frequency",
      "duration",
      "muscleVolume",
    ];
    if (!allowed.includes(metric))
      throw new BadRequestException({
        code: "INVALID_METRIC",
        message: "Métrica inválida",
      });
    const start = new Date(`${from}T00:00:00Z`),
      end = new Date(`${to}T23:59:59.999Z`);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      start > end
    )
      throw new BadRequestException({
        code: "INVALID_DATE_RANGE",
        message: "Período inválido",
      });
    const measurementKeys = [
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
    ];
    if (["weight", "bmi", "bodyMeasurement"].includes(metric)) {
      const key =
        metric === "weight"
          ? "weightKg"
          : metric === "bmi"
            ? "weightKg"
            : (measurement ?? "waistCm");
      if (!measurementKeys.includes(key))
        throw new BadRequestException({
          code: "INVALID_MEASUREMENT",
          message: "Medida inválida",
        });
      const rows = await this.db.bodyMeasurement.findMany({
        where: { userId: req.user.id, measuredAt: { gte: start, lte: end } },
        orderBy: { measuredAt: "asc" },
      });
      const profile =
        metric === "bmi"
          ? await this.db.profile.findUnique({ where: { id: req.user.id } })
          : null;
      return {
        metric,
        points: rows
          .filter(
            (r) =>
              (r as any)[key] != null &&
              (metric !== "bmi" ||
                (Number(r.weightKg) > 0 && Number(profile?.heightCm) > 0)),
          )
          .map((r) => ({
            date: r.measuredAt,
            value:
              metric === "bmi" && profile?.heightCm
                ? Number(r.weightKg) / (Number(profile.heightCm) / 100) ** 2
                : Number((r as any)[key]),
          })),
      };
    }
    const exerciseFilter = exerciseId ? { exerciseId } : undefined;
    const muscleFilter = muscleGroupId
      ? { exercise: { muscleGroupId } }
      : undefined;
    const sessions = await this.db.workoutSession.findMany({
      where: {
        userId: req.user.id,
        status: "completed",
        ...(planId ? { workoutPlanId: planId } : {}),
        startedAt: { gte: start, lte: end },
        ...(exerciseId || muscleGroupId
          ? { exercises: { some: { ...exerciseFilter, ...muscleFilter } } }
          : {}),
      },
      include: {
        exercises: {
          where: { ...exerciseFilter, ...muscleFilter },
          include: { sets: true },
        },
      },
      orderBy: { startedAt: "asc" },
    });
    let points = sessions.map((s) => {
      const sets = s.exercises
        .flatMap((e) => e.sets)
        .filter((x) => x.completed && !x.warmup);
      const weighted = sets.filter((x) => Number(x.weightKg) > 0);
      const value =
        metric === "duration"
          ? s.elapsedSeconds
          : metric === "frequency"
            ? 1
            : metric === "load"
              ? Math.max(0, ...weighted.map((x) => Number(x.weightKg)))
              : metric === "estimated1rm"
                ? Math.max(
                    0,
                    ...weighted
                      .filter((x) => x.reps <= 10 && x.reps > 0)
                      .map((x) => Number(x.weightKg) * (1 + x.reps / 30)),
                  )
                : weighted.reduce(
                    (sum, x) => sum + Number(x.weightKg) * x.reps,
                    0,
                  );
      return { date: s.startedAt, value };
    });
    if (metric === "frequency") {
      const weeks = new Map<string, number>();
      for (const point of points) {
        const monday = new Date(point.date);
        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
        const key = monday.toISOString().slice(0, 10);
        weeks.set(key, (weeks.get(key) ?? 0) + 1);
      }
      points = [...weeks].map(([date, value]) => ({
        date: new Date(`${date}T00:00:00Z`),
        value,
      }));
    }
    return {
      metric,
      points,
      summary: {
        count: points.length,
        total: points.reduce((sum, p) => sum + p.value, 0),
        average: points.length
          ? points.reduce((sum, p) => sum + p.value, 0) / points.length
          : 0,
        from: start,
        to: end,
      },
    };
  }
}
