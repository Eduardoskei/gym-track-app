import "reflect-metadata";

import {
  ValidationPipe,
  UnprocessableEntityException,
  type INestApplication,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { AppModule } from "../app.module";
import { HttpErrorsFilter } from "../http-errors";
import { PrismaService } from "../prisma.service";

const userId = "11111111-1111-4111-8111-111111111111";
const exerciseId = "22222222-2222-4222-8222-222222222222";
const planId = "33333333-3333-4333-8333-333333333333";
const sessionId = "44444444-4444-4444-8444-444444444444";

function prismaDelegate() {
  return {
    findMany: vi.fn().mockResolvedValue([]),
    findFirst: vi.fn().mockResolvedValue(null),
    findUnique: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({}),
    createMany: vi.fn().mockResolvedValue({ count: 0 }),
    update: vi.fn().mockResolvedValue({}),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    count: vi.fn().mockResolvedValue(0),
    upsert: vi.fn().mockResolvedValue({}),
  };
}

const prisma = {
  user: prismaDelegate(),
  refreshToken: prismaDelegate(),
  profile: prismaDelegate(),
  exercise: prismaDelegate(),
  muscleGroup: prismaDelegate(),
  exerciseMuscleGroup: prismaDelegate(),
  workoutPlan: prismaDelegate(),
  workoutPlanExercise: prismaDelegate(),
  workoutSession: prismaDelegate(),
  workoutSessionExercise: prismaDelegate(),
  exerciseSet: prismaDelegate(),
  bodyMeasurement: prismaDelegate(),
  $queryRaw: vi.fn().mockResolvedValue([{ value: 1 }]),
  $transaction: vi.fn(),
};

describe("GymTrack API application", () => {
  const previousSecret = process.env.JWT_ACCESS_SECRET;
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET =
      "vitest-application-secret-with-enough-entropy";
    prisma.$transaction.mockImplementation(
      async (work: (transaction: typeof prisma) => Promise<unknown>) =>
        work(prisma),
    );

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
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
    await app.init();

    token = await app
      .get(JwtService)
      .signAsync(
        { sub: userId, email: "gymtrack@example.com" },
        { secret: process.env.JWT_ACCESS_SECRET },
      );
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterAll(async () => {
    await app.close();
    if (previousSecret === undefined) delete process.env.JWT_ACCESS_SECRET;
    else process.env.JWT_ACCESS_SECRET = previousSecret;
  });

  it("reports liveness without querying the database", async () => {
    await request(app.getHttpServer())
      .get("/health")
      .expect(200, { status: "ok" });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("serves the public catalog from the catalog tables", async () => {
    const exercise = {
      id: exerciseId,
      name: "Supino reto",
      userId: null,
      archived: false,
    };
    prisma.exercise.findMany.mockResolvedValueOnce([exercise]);
    prisma.muscleGroup.findMany.mockResolvedValueOnce([
      { id: "muscle-1", name: "Peitoral" },
    ]);
    prisma.exerciseMuscleGroup.findMany.mockResolvedValueOnce([
      { exerciseId, muscleGroupId: "muscle-1" },
    ]);

    const response = await request(app.getHttpServer())
      .get("/catalog")
      .expect(200);

    expect(response.body).toEqual({
      exercises: [exercise],
      muscles: [{ id: "muscle-1", name: "Peitoral" }],
      exerciseMuscles: [{ exerciseId, muscleGroupId: "muscle-1" }],
    });
    expect(prisma.exercise.findMany).toHaveBeenCalledWith({
      where: { userId: null, archived: false },
      orderBy: { id: "asc" },
    });
  });

  it("requires a bearer token for private profile routes", async () => {
    await request(app.getHttpServer())
      .get("/me/profile")
      .expect(401)
      .expect(({ body }) => expect(body.code).toBe("UNAUTHORIZED"));
  });

  it("scopes the compatibility snapshot to the authenticated user", async () => {
    prisma.profile.findUnique.mockResolvedValueOnce({
      id: userId,
      displayName: "Edu",
    });

    const response = await request(app.getHttpServer())
      .get("/me/snapshot")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);

    expect(response.body.profile).toMatchObject({
      id: userId,
      display_name: "Edu",
    });
    expect(response.body).toMatchObject({
      plans: [],
      planExercises: [],
      sessions: [],
      sessionExercises: [],
      sets: [],
      measurements: [],
      customExercises: [],
    });
    expect(prisma.workoutSession.findMany).toHaveBeenCalledWith({
      where: { userId },
      orderBy: [{ startedAt: "desc" }, { id: "asc" }],
    });
    expect(prisma.bodyMeasurement.findMany).toHaveBeenCalledWith({
      where: { userId },
      orderBy: [{ measuredAt: "desc" }, { createdAt: "desc" }],
    });
  });

  it("updates profile data for the token owner and rejects invalid weekly goals", async () => {
    await request(app.getHttpServer())
      .patch("/me/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ displayName: "Edu", weeklyGoal: 4, heightCm: 180 })
      .expect(200);

    expect(prisma.profile.update).toHaveBeenCalledWith({
      where: { id: userId },
      data: { displayName: "Edu", weeklyGoal: 4, heightCm: 180 },
    });

    await request(app.getHttpServer())
      .patch("/me/profile")
      .set("Authorization", `Bearer ${token}`)
      .send({ weeklyGoal: 8 })
      .expect(422)
      .expect(({ body }) => expect(body.code).toBe("VALIDATION_ERROR"));
  });

  it("creates a workout plan and its exercises in one transaction for the token owner", async () => {
    prisma.exercise.count.mockResolvedValueOnce(1);
    prisma.workoutPlan.create.mockResolvedValueOnce({ id: planId });
    prisma.workoutPlan.findUnique.mockResolvedValueOnce({
      id: planId,
      name: "Treino A",
    });

    const response = await request(app.getHttpServer())
      .post("/workout-plans")
      .set("Authorization", `Bearer ${token}`)
      .send({
        name: "Treino A",
        days: [1, 4],
        exercises: [
          {
            exerciseId,
            plannedSets: 4,
            plannedReps: 8,
            plannedWeight: 60,
            restSeconds: 90,
          },
        ],
      })
      .expect(201);

    expect(response.body).toMatchObject({ id: planId, name: "Treino A" });
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.workoutPlan.create).toHaveBeenCalledWith({
      data: {
        name: "Treino A",
        description: "",
        days: [1, 4],
        notes: "",
        userId,
      },
    });
    expect(prisma.workoutPlanExercise.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId,
          workoutPlanId: planId,
          exerciseId,
          position: 0,
          plannedSets: 4,
          plannedReps: 8,
          plannedWeight: 60,
          restSeconds: 90,
        },
      ],
    });
  });

  it("starts a free workout session and prevents a second active session", async () => {
    prisma.workoutSession.create.mockResolvedValueOnce({ id: sessionId });
    prisma.workoutSession.findUnique.mockResolvedValueOnce({
      id: sessionId,
      userId,
      name: "Treino livre",
      status: "active",
    });

    const response = await request(app.getHttpServer())
      .post("/workout-sessions")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Treino livre", planId: null })
      .expect(201);

    expect(response.body).toMatchObject({ id: sessionId, status: "active" });
    expect(prisma.workoutSession.create).toHaveBeenCalledWith({
      data: { userId, workoutPlanId: null, name: "Treino livre" },
    });
    expect(prisma.$transaction).toHaveBeenCalledOnce();

    prisma.workoutSession.findFirst.mockResolvedValueOnce({
      id: sessionId,
      status: "active",
    });
    await request(app.getHttpServer())
      .post("/workout-sessions")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Outro treino", planId: null })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe("ACTIVE_SESSION_EXISTS"));
  });

  it("creates a measurement idempotently under the token owner", async () => {
    prisma.bodyMeasurement.upsert.mockResolvedValueOnce({
      id: "measurement-1",
      userId,
      measuredAt: new Date("2026-12-02T00:00:00.000Z"),
      weightKg: 82.5,
    });

    const response = await request(app.getHttpServer())
      .post("/body-measurements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        clientId: "55555555-5555-4555-8555-555555555555",
        measuredAt: "2026-12-02",
        weightKg: 82.5,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      id: "measurement-1",
      userId,
      weightKg: 82.5,
    });
    expect(prisma.bodyMeasurement.upsert).toHaveBeenCalledWith({
      where: {
        userId_clientId: {
          userId,
          clientId: "55555555-5555-4555-8555-555555555555",
        },
      },
      create: {
        userId,
        clientId: "55555555-5555-4555-8555-555555555555",
        measuredAt: new Date("2026-12-02T00:00:00.000Z"),
        weightKg: 82.5,
      },
      update: {
        measuredAt: new Date("2026-12-02T00:00:00.000Z"),
        weightKg: 82.5,
      },
    });
  });

  it("registers an account and issues an access token plus an HttpOnly refresh cookie", async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    prisma.user.create.mockResolvedValueOnce({
      id: userId,
      email: "gymtrack@example.com",
    });

    const response = await request(app.getHttpServer())
      .post("/auth/register")
      .send({
        displayName: " Edu ",
        email: "EDU@EXAMPLE.COM",
        password: "secure-pass-123",
      })
      .expect(201);

    expect(response.body).toMatchObject({
      user: { id: userId, email: "gymtrack@example.com" },
    });
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: "edu@example.com",
          profile: { create: { displayName: "Edu" } },
        }),
      }),
    );
    expect(prisma.refreshToken.create).toHaveBeenCalledOnce();
    expect(response.headers["set-cookie"][0]).toContain("HttpOnly");
    expect(response.headers["set-cookie"][0]).toContain("Path=/auth");
  });
});
