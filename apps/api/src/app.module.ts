import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PrismaService } from "./prisma.service";
import { AuthController, AuthService } from "./auth";
import { HealthController } from "./health";
import { CatalogController, ProfileController } from "./read.controller";
import { JwtAuthGuard } from "./security";
import {
  ExercisesController,
  MuscleGroupsController,
  WorkoutPlansController,
} from "./training.controller";
import { SessionsController } from "./sessions.controller";
import { MeasurementsController } from "./measurements.controller";
import { AnalyticsController } from "./analytics.controller";

@Module({
  imports: [JwtModule.register({})],
  controllers: [
    AuthController,
    HealthController,
    CatalogController,
    ProfileController,
    ExercisesController,
    MuscleGroupsController,
    WorkoutPlansController,
    SessionsController,
    MeasurementsController,
    AnalyticsController,
  ],
  providers: [PrismaService, AuthService, JwtAuthGuard],
})
export class AppModule {}
