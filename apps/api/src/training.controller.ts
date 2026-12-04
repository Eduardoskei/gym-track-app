import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  NotFoundException,
  BadRequestException,
} from "@nestjs/common";
import {
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { PrismaService } from "./prisma.service";
import { AuthRequest, JwtAuthGuard } from "./security";

class ExerciseDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() primaryMuscleGroupId?: string;
  @IsOptional()
  @IsArray()
  @IsUUID("4", { each: true })
  secondaryMuscleGroupIds?: string[];
  @IsOptional() @IsString() equipment?: string;
  @IsOptional() @IsString() exerciseType?: string;
  @IsOptional() @IsIn(["load", "bodyweight", "duration"]) recordingType?:
    | "load"
    | "bodyweight"
    | "duration";
}
class PlanExerciseDto {
  @IsUUID() exerciseId!: string;
  @IsInt() @Min(1) @Max(20) plannedSets!: number;
  @IsInt() @Min(1) @Max(100) plannedReps!: number;
  @IsOptional() @IsNumber() @Min(0) plannedWeight?: number;
  @IsInt() @Min(0) @Max(600) restSeconds!: number;
}
class PlanDto {
  @IsString() @MaxLength(120) name!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  days?: number[];
  @IsOptional() @IsString() notes?: string;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlanExerciseDto)
  exercises!: PlanExerciseDto[];
}

@Controller("muscle-groups")
@UseGuards(JwtAuthGuard)
export class MuscleGroupsController {
  constructor(private readonly db: PrismaService) {}
  @Get() list() {
    return this.db.muscleGroup.findMany({ orderBy: { name: "asc" } });
  }
}

@Controller("exercises")
@UseGuards(JwtAuthGuard)
export class ExercisesController {
  constructor(private readonly db: PrismaService) {}
  @Get() list(
    @Req() req: AuthRequest,
    @Query("search") search?: string,
    @Query("muscleGroupId") muscleGroupId?: string,
    @Query("recordingType") recordingType?: string,
    @Query("scope") scope = "all",
    @Query("archived", new ParseBoolPipe({ optional: true })) archived = false,
  ) {
    if (!["all", "public", "custom"].includes(scope))
      throw new BadRequestException({
        code: "INVALID_SCOPE",
        message: "Scope inválido",
      });
    if (
      recordingType &&
      !["load", "bodyweight", "duration"].includes(recordingType)
    )
      throw new BadRequestException({
        code: "INVALID_RECORDING_TYPE",
        message: "Tipo de registro inválido",
      });
    const ownerFilter =
      scope === "public"
        ? { userId: null }
        : scope === "custom"
          ? { userId: req.user.id }
          : { OR: [{ userId: null }, { userId: req.user.id }] };
    return this.db.exercise.findMany({
      where: {
        archived,
        AND: [
          ownerFilter,
          ...(muscleGroupId
            ? [
                {
                  OR: [
                    { muscleGroupId },
                    { muscles: { some: { muscleGroupId } } },
                  ],
                },
              ]
            : []),
        ],
        ...(search
          ? { name: { contains: search, mode: "insensitive" as const } }
          : {}),
        ...(recordingType ? { recordingType: recordingType as any } : {}),
      },
      include: { muscles: true },
      orderBy: { name: "asc" },
      take: 200,
    });
  }
  @Get(":id") async get(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const row = await this.db.exercise.findFirst({
      where: { id, OR: [{ userId: null }, { userId: req.user.id }] },
      include: { muscles: true },
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  @Post() create(@Req() req: AuthRequest, @Body() dto: ExerciseDto) {
    if (!dto.name || !dto.recordingType)
      throw new BadRequestException({
        code: "INVALID_EXERCISE",
        message: "Nome e tipo de registro são obrigatórios",
      });
    return this.save(req.user.id, dto);
  }
  @Patch(":id") async update(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ExerciseDto,
  ) {
    if (
      !(await this.db.exercise.findFirst({
        where: { id, userId: req.user.id },
      }))
    )
      throw new NotFoundException();
    return this.save(req.user.id, dto, id);
  }
  @Delete(":id") async archive(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const changed = await this.db.exercise.updateMany({
      where: { id, userId: req.user.id },
      data: { archived: true },
    });
    if (!changed.count) throw new NotFoundException();
    return { archived: true };
  }
  @Post(":id/restore") async restore(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const changed = await this.db.exercise.updateMany({
      where: { id, userId: req.user.id },
      data: { archived: false },
    });
    if (!changed.count) throw new NotFoundException();
    return { archived: false };
  }
  private async save(userId: string, dto: ExerciseDto, id?: string) {
    const current = id
      ? await this.db.exercise.findFirst({ where: { id, userId } })
      : null;
    if (id && !current) throw new NotFoundException();
    const muscles = [
      ...new Set(
        [
          dto.primaryMuscleGroupId ?? current?.muscleGroupId,
          ...(dto.secondaryMuscleGroupIds ?? []),
        ].filter((x): x is string => !!x),
      ),
    ];
    if (
      muscles.length &&
      (await this.db.muscleGroup.count({ where: { id: { in: muscles } } })) !==
        muscles.length
    )
      throw new BadRequestException({
        code: "INVALID_MUSCLE_GROUP",
        message: "Grupo muscular inválido",
      });
    return this.db.$transaction(async (tx) => {
      const data = {
        name: dto.name?.trim() ?? current?.name ?? "",
        description: dto.description ?? current?.description ?? "",
        muscleGroupId:
          dto.primaryMuscleGroupId ?? current?.muscleGroupId ?? null,
        equipment: dto.equipment ?? current?.equipment ?? "Barra",
        exerciseType: dto.exerciseType ?? current?.exerciseType ?? "Composto",
        recordingType: dto.recordingType ?? current?.recordingType ?? "load",
        archived: false,
      };
      const row = id
        ? await tx.exercise.update({ where: { id }, data })
        : await tx.exercise.create({ data: { ...data, userId } });
      if (
        dto.primaryMuscleGroupId !== undefined ||
        dto.secondaryMuscleGroupIds !== undefined
      ) {
        await tx.exerciseMuscleGroup.deleteMany({
          where: { exerciseId: row.id },
        });
        if (muscles.length)
          await tx.exerciseMuscleGroup.createMany({
            data: muscles.map((muscleGroupId) => ({
              exerciseId: row.id,
              muscleGroupId,
            })),
          });
      }
      return tx.exercise.findUnique({
        where: { id: row.id },
        include: { muscles: true },
      });
    });
  }
}

@Controller("workout-plans")
@UseGuards(JwtAuthGuard)
export class WorkoutPlansController {
  constructor(private readonly db: PrismaService) {}
  @Get() async list(
    @Req() req: AuthRequest,
    @Query("archived", new ParseBoolPipe({ optional: true })) archived = false,
    @Query("cursor") cursor?: string,
    @Query("limit") limit = "30",
  ) {
    const take = Math.min(100, Math.max(1, Number(limit) || 30));
    if (
      cursor &&
      !(await this.db.workoutPlan.findFirst({
        where: { id: cursor, userId: req.user.id, archived },
      }))
    )
      throw new BadRequestException({
        code: "INVALID_CURSOR",
        message: "Cursor inválido",
      });
    const rows = await this.db.workoutPlan.findMany({
      where: { userId: req.user.id, archived },
      include: { exercises: { orderBy: { position: "asc" } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: take + 1,
    });
    const hasMore = rows.length > take;
    const items = hasMore ? rows.slice(0, take) : rows;
    return { items, nextCursor: hasMore ? items.at(-1)?.id : null };
  }
  @Get(":id") async get(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const row = await this.db.workoutPlan.findFirst({
      where: { id, userId: req.user.id },
      include: { exercises: { orderBy: { position: "asc" } } },
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  @Post() create(@Req() req: AuthRequest, @Body() dto: PlanDto) {
    return this.save(req.user.id, dto);
  }
  @Put(":id") async update(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: PlanDto,
  ) {
    if (
      !(await this.db.workoutPlan.findFirst({
        where: { id, userId: req.user.id },
      }))
    )
      throw new NotFoundException();
    return this.save(req.user.id, dto, id);
  }
  @Post(":id/duplicate") async duplicate(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const original = await this.db.workoutPlan.findFirst({
      where: { id, userId: req.user.id },
      include: { exercises: true },
    });
    if (!original) throw new NotFoundException();
    return this.db.$transaction(async (tx) => {
      const duplicate = await tx.workoutPlan.create({
        data: {
          userId: req.user.id,
          name: `${original.name} (cópia)`,
          description: original.description,
          days: original.days,
          notes: original.notes,
        },
      });
      if (original.exercises.length)
        await tx.workoutPlanExercise.createMany({
          data: original.exercises.map((e) => ({
            userId: req.user.id,
            workoutPlanId: duplicate.id,
            exerciseId: e.exerciseId,
            position: e.position,
            plannedSets: e.plannedSets,
            plannedReps: e.plannedReps,
            plannedWeight: e.plannedWeight,
            restSeconds: e.restSeconds,
          })),
        });
      return tx.workoutPlan.findUnique({
        where: { id: duplicate.id },
        include: { exercises: { orderBy: { position: "asc" } } },
      });
    });
  }
  @Delete(":id") async archive(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const r = await this.db.workoutPlan.updateMany({
      where: { id, userId: req.user.id },
      data: { archived: true },
    });
    if (!r.count) throw new NotFoundException();
    return { archived: true };
  }
  @Post(":id/restore") async restore(
    @Req() req: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    const r = await this.db.workoutPlan.updateMany({
      where: { id, userId: req.user.id },
      data: { archived: false },
    });
    if (!r.count) throw new NotFoundException();
    return { archived: false };
  }
  private async save(userId: string, dto: PlanDto, id?: string) {
    if (!dto.exercises.length)
      throw new BadRequestException({
        code: "PLAN_REQUIRES_EXERCISES",
        message: "Adicione pelo menos um exercício",
      });
    const ids = [...new Set(dto.exercises.map((e) => e.exerciseId))];
    const owned = await this.db.exercise.count({
      where: {
        id: { in: ids },
        archived: false,
        OR: [{ userId: null }, { userId }],
      },
    });
    if (owned !== ids.length)
      throw new BadRequestException({
        code: "INVALID_EXERCISE",
        message: "Um ou mais exercícios não estão disponíveis",
      });
    return this.db.$transaction(async (tx) => {
      const data = {
        name: dto.name.trim(),
        description: dto.description ?? "",
        days: dto.days ?? [],
        notes: dto.notes ?? "",
      };
      const plan = id
        ? await tx.workoutPlan.update({ where: { id }, data })
        : await tx.workoutPlan.create({ data: { ...data, userId } });
      await tx.workoutPlanExercise.deleteMany({
        where: { workoutPlanId: plan.id, userId },
      });
      await tx.workoutPlanExercise.createMany({
        data: dto.exercises.map((e, position) => ({
          userId,
          workoutPlanId: plan.id,
          exerciseId: e.exerciseId,
          position,
          plannedSets: e.plannedSets,
          plannedReps: e.plannedReps,
          plannedWeight: e.plannedWeight,
          restSeconds: e.restSeconds,
        })),
      });
      return tx.workoutPlan.findUnique({
        where: { id: plan.id },
        include: { exercises: { orderBy: { position: "asc" } } },
      });
    });
  }
}
