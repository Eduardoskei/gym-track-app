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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiPropertyOptional,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { PrismaService } from "./prisma.service";
import { AuthRequest, JwtAuthGuard } from "./security";

class ExerciseDto {
  @ApiPropertyOptional({ maxLength: 120, example: "Supino com pausa" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
  @ApiPropertyOptional({ example: "Pausa de dois segundos" })
  @IsOptional()
  @IsString()
  description?: string;
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  primaryMuscleGroupId?: string;
  @ApiPropertyOptional({ type: [String], items: { format: "uuid" } })
  @IsOptional()
  @IsArray()
  @IsUUID("4", { each: true })
  secondaryMuscleGroupIds?: string[];
  @ApiPropertyOptional({ example: "Barra" })
  @IsOptional()
  @IsString()
  equipment?: string;
  @ApiPropertyOptional({ example: "Composto" })
  @IsOptional()
  @IsString()
  exerciseType?: string;
  @ApiPropertyOptional({ enum: ["load", "bodyweight", "duration"] })
  @IsOptional()
  @IsIn(["load", "bodyweight", "duration"])
  recordingType?: "load" | "bodyweight" | "duration";
}
class PlanExerciseDto {
  @ApiProperty({ format: "uuid" })
  @IsUUID()
  exerciseId!: string;
  @ApiProperty({ minimum: 1, maximum: 20 })
  @IsInt()
  @Min(1)
  @Max(20)
  plannedSets!: number;
  @ApiProperty({ minimum: 1, maximum: 100 })
  @IsInt()
  @Min(1)
  @Max(100)
  plannedReps!: number;
  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  plannedWeight?: number;
  @ApiProperty({ minimum: 0, maximum: 600 })
  @IsInt()
  @Min(0)
  @Max(600)
  restSeconds!: number;
}
class PlanDto {
  @ApiProperty({ maxLength: 120, example: "Treino A — Peito e tríceps" })
  @IsString()
  @MaxLength(120)
  name!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
  @ApiPropertyOptional({ type: [Number], items: { minimum: 0, maximum: 6 } })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  days?: number[];
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
  @ApiProperty({ type: [PlanExerciseDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlanExerciseDto)
  exercises!: PlanExerciseDto[];
}

@Controller("muscle-groups")
@UseGuards(JwtAuthGuard)
@ApiTags("Exercícios")
@ApiBearerAuth()
export class MuscleGroupsController {
  constructor(private readonly db: PrismaService) {}
  @Get()
  @ApiOperation({ summary: "Listar grupos musculares" })
  @ApiResponse({
    status: 200,
    description: "Grupos musculares ordenados por nome.",
  })
  @ApiResponse({
    status: 401,
    description: "Access token ausente ou inválido.",
  })
  list() {
    return this.db.muscleGroup.findMany({ orderBy: { name: "asc" } });
  }
}

@Controller("exercises")
@UseGuards(JwtAuthGuard)
@ApiTags("Exercícios")
@ApiBearerAuth()
export class ExercisesController {
  constructor(private readonly db: PrismaService) {}
  @Get()
  @ApiOperation({ summary: "Listar exercícios públicos e personalizados" })
  @ApiQuery({
    name: "search",
    required: false,
    description: "Busca por nome (parcial e sem diferenciar maiúsculas).",
  })
  @ApiQuery({ name: "muscleGroupId", required: false, format: "uuid" })
  @ApiQuery({
    name: "recordingType",
    required: false,
    enum: ["load", "bodyweight", "duration"],
  })
  @ApiQuery({
    name: "scope",
    required: false,
    enum: ["all", "public", "custom"],
    description: "Padrão: all.",
  })
  @ApiQuery({
    name: "archived",
    required: false,
    type: Boolean,
    description: "Padrão: false.",
  })
  @ApiResponse({
    status: 200,
    description: "Até 200 exercícios com seus grupos musculares relacionados.",
  })
  @ApiResponse({
    status: 400,
    description: "Filtro scope ou recordingType inválido.",
  })
  @ApiResponse({
    status: 401,
    description: "Access token ausente ou inválido.",
  })
  list(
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
  @Get(":id")
  @ApiOperation({ summary: "Consultar exercício por ID" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({
    status: 200,
    description: "Exercício com seus grupos musculares.",
  })
  @ApiResponse({
    status: 404,
    description: "Exercício não encontrado ou indisponível.",
  })
  async get(@Req() req: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    const row = await this.db.exercise.findFirst({
      where: { id, OR: [{ userId: null }, { userId: req.user.id }] },
      include: { muscles: true },
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  @Post()
  @ApiOperation({ summary: "Criar exercício personalizado" })
  @ApiResponse({
    status: 201,
    description: "Exercício criado com grupos musculares relacionados.",
  })
  @ApiResponse({
    status: 400,
    description: "Nome/tipo ausente ou grupo muscular inválido.",
  })
  create(@Req() req: AuthRequest, @Body() dto: ExerciseDto) {
    if (!dto.name || !dto.recordingType)
      throw new BadRequestException({
        code: "INVALID_EXERCISE",
        message: "Nome e tipo de registro são obrigatórios",
      });
    return this.save(req.user.id, dto);
  }
  @Patch(":id")
  @ApiOperation({ summary: "Atualizar exercício personalizado" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Exercício atualizado." })
  @ApiResponse({
    status: 404,
    description: "Exercício personalizado não encontrado.",
  })
  async update(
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
  @Delete(":id")
  @ApiOperation({ summary: "Arquivar exercício personalizado" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Retorna { archived: true }." })
  @ApiResponse({
    status: 404,
    description: "Exercício personalizado não encontrado.",
  })
  async archive(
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
  @Post(":id/restore")
  @ApiOperation({ summary: "Restaurar exercício arquivado" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 201, description: "Retorna { archived: false }." })
  @ApiResponse({
    status: 404,
    description: "Exercício personalizado não encontrado.",
  })
  async restore(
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
@ApiTags("Fichas de treino")
@ApiBearerAuth()
export class WorkoutPlansController {
  constructor(private readonly db: PrismaService) {}
  @Get()
  @ApiOperation({ summary: "Listar fichas de treino" })
  @ApiQuery({
    name: "archived",
    required: false,
    type: Boolean,
    description: "Padrão: false.",
  })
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
      "Página com items e nextCursor (null quando não há próxima página).",
  })
  @ApiResponse({ status: 400, description: "Cursor inválido." })
  async list(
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
  @Get(":id")
  @ApiOperation({ summary: "Consultar ficha por ID" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Ficha com exercícios ordenados." })
  @ApiResponse({ status: 404, description: "Ficha não encontrada." })
  async get(@Req() req: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    const row = await this.db.workoutPlan.findFirst({
      where: { id, userId: req.user.id },
      include: { exercises: { orderBy: { position: "asc" } } },
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  @Post()
  @ApiOperation({ summary: "Criar ficha de treino" })
  @ApiResponse({
    status: 201,
    description: "Ficha e exercícios criados em transação.",
  })
  @ApiResponse({
    status: 400,
    description: "Ficha sem exercícios ou com exercício indisponível.",
  })
  create(@Req() req: AuthRequest, @Body() dto: PlanDto) {
    return this.save(req.user.id, dto);
  }
  @Put(":id")
  @ApiOperation({ summary: "Substituir configuração da ficha" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Ficha atualizada em transação." })
  @ApiResponse({
    status: 400,
    description: "Ficha sem exercícios ou com exercício indisponível.",
  })
  @ApiResponse({ status: 404, description: "Ficha não encontrada." })
  async update(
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
  @Post(":id/duplicate")
  @ApiOperation({ summary: "Duplicar ficha de treino" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({
    status: 201,
    description: "Cópia da ficha criada, incluindo os exercícios.",
  })
  @ApiResponse({ status: 404, description: "Ficha não encontrada." })
  async duplicate(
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
  @Delete(":id")
  @ApiOperation({ summary: "Arquivar ficha de treino" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 200, description: "Retorna { archived: true }." })
  @ApiResponse({ status: 404, description: "Ficha não encontrada." })
  async archive(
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
  @Post(":id/restore")
  @ApiOperation({ summary: "Restaurar ficha arquivada" })
  @ApiParam({ name: "id", format: "uuid" })
  @ApiResponse({ status: 201, description: "Retorna { archived: false }." })
  @ApiResponse({ status: 404, description: "Ficha não encontrada." })
  async restore(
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
