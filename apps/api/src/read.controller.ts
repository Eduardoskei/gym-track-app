import {
  Controller,
  Get,
  Patch,
  Body,
  UseGuards,
  Req,
  NotFoundException,
} from "@nestjs/common";
import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  MaxLength,
} from "class-validator";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiPropertyOptional,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { PrismaService } from "./prisma.service";
import { JwtAuthGuard, AuthRequest } from "./security";

@Controller()
@ApiTags("Catálogo")
export class CatalogController {
  constructor(private readonly db: PrismaService) {}
  @Get("catalog")
  @ApiOperation({ summary: "Consultar catálogo público" })
  @ApiResponse({
    status: 200,
    description:
      "Exercícios públicos, grupos musculares e relações entre eles.",
  })
  async catalog() {
    const [exercises, muscles, links] = await Promise.all([
      this.db.exercise.findMany({
        where: { userId: null, archived: false },
        orderBy: { id: "asc" },
      }),
      this.db.muscleGroup.findMany({ orderBy: { name: "asc" } }),
      this.db.exerciseMuscleGroup.findMany({
        where: { exercise: { userId: null } },
      }),
    ]);
    return { exercises, muscles, exerciseMuscles: links };
  }
}
class ProfilePatch {
  @ApiPropertyOptional({ maxLength: 120, example: "Edu" })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;
  @ApiPropertyOptional({ type: String, format: "date", nullable: true })
  @IsOptional()
  @IsDateString()
  birthDate?: string | null;
  @ApiPropertyOptional({ minimum: 0.01, maximum: 299.99, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(299.99)
  heightCm?: number | null;
  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  objective?: string | null;
  @ApiPropertyOptional({ minimum: 1, maximum: 7, example: 4 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(7)
  weeklyGoal?: number;
  @ApiPropertyOptional({ minimum: 0.01, nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0.01)
  targetWeight?: number | null;
}
@Controller("me")
@UseGuards(JwtAuthGuard)
@ApiTags("Perfil")
@ApiBearerAuth()
export class ProfileController {
  constructor(private readonly db: PrismaService) {}
  @Get("profile")
  @ApiOperation({ summary: "Consultar perfil" })
  @ApiResponse({ status: 200, description: "Perfil do usuário autenticado." })
  @ApiResponse({
    status: 401,
    description: "Access token ausente ou inválido.",
  })
  async get(@Req() req: AuthRequest) {
    const profile = await this.db.profile.findUnique({
      where: { id: req.user.id },
    });
    if (!profile) throw new NotFoundException();
    return profile;
  }
  @Patch("profile")
  @ApiOperation({ summary: "Atualizar perfil" })
  @ApiResponse({ status: 200, description: "Perfil atualizado." })
  @ApiResponse({
    status: 401,
    description: "Access token ausente ou inválido.",
  })
  update(@Req() req: AuthRequest, @Body() body: ProfilePatch) {
    const { birthDate, ...rest } = body;
    return this.db.profile.update({
      where: { id: req.user.id },
      data: {
        ...rest,
        ...(birthDate === undefined
          ? {}
          : { birthDate: birthDate ? new Date(birthDate) : null }),
      },
    });
  }
  @Get("snapshot")
  @ApiOperation({ summary: "Consultar snapshot dos dados do usuário" })
  @ApiResponse({
    status: 200,
    description:
      "Dados do usuário no formato de compatibilidade da aplicação web.",
  })
  @ApiResponse({
    status: 401,
    description: "Access token ausente ou inválido.",
  })
  async snapshot(@Req() req: AuthRequest) {
    const [
      profile,
      plans,
      planExercises,
      exerciseMuscles,
      sessions,
      sessionExercises,
      sets,
      measurements,
      customExercises,
    ] = await Promise.all([
      this.db.profile.findUnique({ where: { id: req.user.id } }),
      this.db.workoutPlan.findMany({
        where: { userId: req.user.id },
        orderBy: { id: "asc" },
      }),
      this.db.workoutPlanExercise.findMany({
        where: { userId: req.user.id },
        orderBy: { id: "asc" },
      }),
      this.db.exerciseMuscleGroup.findMany({
        where: {
          exercise: { OR: [{ userId: null }, { userId: req.user.id }] },
        },
      }),
      this.db.workoutSession.findMany({
        where: { userId: req.user.id },
        orderBy: [{ startedAt: "desc" }, { id: "asc" }],
      }),
      this.db.workoutSessionExercise.findMany({
        where: { userId: req.user.id },
        orderBy: { id: "asc" },
      }),
      this.db.exerciseSet.findMany({
        where: { userId: req.user.id },
        orderBy: { id: "asc" },
      }),
      this.db.bodyMeasurement.findMany({
        where: { userId: req.user.id },
        orderBy: [{ measuredAt: "desc" }, { createdAt: "desc" }],
      }),
      this.db.exercise.findMany({
        where: { userId: req.user.id },
        orderBy: { id: "asc" },
      }),
    ]);
    const snake = (row: object) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
          value,
        ]),
      );
    return {
      profile: profile ? snake(profile) : null,
      plans: plans.map(snake),
      planExercises: planExercises.map(snake),
      exerciseMuscles: exerciseMuscles.map(snake),
      sessions: sessions.map(snake),
      sessionExercises: sessionExercises.map(snake),
      sets: sets.map(snake),
      measurements: measurements.map(snake),
      customExercises: customExercises.map(snake),
    };
  }
}
