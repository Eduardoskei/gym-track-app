import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import * as bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";

const email = "demo@gymtrack.app";
const password = "GymTrackDemo2026!";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

function weeksAgoMonday(weeksAgo: number) {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  date.setUTCDate(date.getUTCDate() - weeksAgo * 7);
  return date;
}

function dateAtWeekday(weeksAgo: number, weekday: number, hour = 15) {
  const date = weeksAgoMonday(weeksAgo);
  date.setUTCDate(date.getUTCDate() + weekday);
  date.setUTCHours(hour, 0, 0, 0);
  return date;
}

async function seed() {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`A conta ${email} já existe; nenhum dado foi alterado.`);
    return;
  }

  const exercises = await prisma.exercise.findMany({
    where: {
      userId: null,
      name: { in: ["Supino reto", "Agachamento livre", "Remada curvada"] },
    },
    select: { id: true, name: true, muscleGroup: { select: { name: true } } },
  });
  const exerciseByName = new Map(
    exercises.map((exercise) => [exercise.name, exercise]),
  );
  for (const name of ["Supino reto", "Agachamento livre", "Remada curvada"])
    if (!exerciseByName.has(name))
      throw new Error(
        `Exercício de catálogo ausente: ${name}. Aplique as migrações primeiro.`,
      );

  const userId = randomUUID();
  await prisma.$transaction(async (tx) => {
    await tx.user.create({
      data: {
        id: userId,
        email,
        passwordHash: await bcrypt.hash(password, 12),
        profile: {
          create: {
            displayName: "Marina Costa",
            heightCm: 168,
            birthDate: new Date("1998-06-15T00:00:00.000Z"),
            objective: "Ganhar força e reduzir gordura corporal",
            weeklyGoal: 4,
            targetWeight: 75,
          },
        },
      },
    });

    const plan = await tx.workoutPlan.create({
      data: {
        userId,
        name: "Treino A/B — demonstração",
        description:
          "Ficha de exemplo para explorar histórico, volume e recordes.",
        days: [1, 2, 4, 5],
      },
    });
    for (const exercise of exercises) {
      await tx.workoutPlanExercise.create({
        data: {
          userId,
          workoutPlanId: plan.id,
          exerciseId: exercise.id,
          plannedSets: 3,
          plannedReps: 10,
          plannedWeight:
            exercise.name === "Agachamento livre"
              ? 60
              : exercise.name === "Supino reto"
                ? 40
                : 35,
          restSeconds: 90,
        },
      });
    }

    const weeklyPattern = [
      { week: 7, days: [1, 4] },
      { week: 6, days: [0, 3] },
      { week: 5, days: [1, 4] },
      { week: 4, days: [0, 3] },
      { week: 3, days: [1, 4] },
      { week: 2, days: [0, 3] },
      { week: 1, days: [0, 2] },
      { week: 0, days: [0, 2, 4] },
    ];
    let sessionNumber = 0;
    for (const { week, days } of weeklyPattern) {
      for (const weekday of days) {
        const startedAt = dateAtWeekday(week, weekday, 9);
        const session = await tx.workoutSession.create({
          data: {
            userId,
            workoutPlanId: plan.id,
            name:
              sessionNumber % 2 === 0
                ? "Treino A — superiores"
                : "Treino B — inferiores",
            status: "completed",
            startedAt,
            endedAt: new Date(startedAt.getTime() + 58 * 60_000),
            elapsedSeconds: 58 * 60,
            resumedAt: null,
            notes: "Treino de demonstração com séries concluídas.",
          },
        });
        const progression = 1 + (7 - week) * 0.035;
        for (const [position, exerciseName] of [
          "Supino reto",
          "Agachamento livre",
          "Remada curvada",
        ].entries()) {
          const exercise = exerciseByName.get(exerciseName)!;
          const sessionExercise = await tx.workoutSessionExercise.create({
            data: {
              userId,
              workoutSessionId: session.id,
              exerciseId: exercise.id,
              name: exercise.name,
              muscleGroup: exercise.muscleGroup?.name ?? "",
              position,
              recordingType: "load",
              restSeconds: 90,
            },
          });
          const initialWeight =
            exerciseName === "Agachamento livre"
              ? 55
              : exerciseName === "Supino reto"
                ? 35
                : 30;
          for (let setPosition = 0; setPosition < 3; setPosition++) {
            await tx.exerciseSet.create({
              data: {
                userId,
                workoutSessionExerciseId: sessionExercise.id,
                position: setPosition,
                weightKg: Math.round(initialWeight * progression * 2) / 2,
                reps: setPosition === 2 ? 8 : 10,
                completed: true,
                warmup: false,
                rir: setPosition === 2 ? 1 : 2,
              },
            });
          }
        }
        sessionNumber++;
      }
    }

    const measurementRows = [
      { week: 7, weightKg: 82.4, bodyFatPercent: 24.8, waistCm: 86 },
      { week: 6, weightKg: 81.8, bodyFatPercent: 24.5, waistCm: 85.5 },
      { week: 5, weightKg: 81.2, bodyFatPercent: 24.1, waistCm: 85 },
      { week: 4, weightKg: 80.6, bodyFatPercent: 23.7, waistCm: 84 },
      { week: 3, weightKg: 79.9, bodyFatPercent: 23.4, waistCm: 83.5 },
      { week: 2, weightKg: 79.3, bodyFatPercent: 23.0, waistCm: 83 },
      { week: 1, weightKg: 78.8, bodyFatPercent: 22.7, waistCm: 82.5 },
      { week: 0, weightKg: 78.2, bodyFatPercent: 22.3, waistCm: 82 },
    ];
    for (const row of measurementRows) {
      const measuredAt = dateAtWeekday(row.week, 6, 12);
      await tx.bodyMeasurement.create({
        data: {
          userId,
          measuredAt,
          weightKg: row.weightKg,
          bodyFatPercent: row.bodyFatPercent,
          waistCm: row.waistCm,
          abdomenCm: row.waistCm + 4,
          chestCm: 96,
          leftArmCm: 30.5 + (7 - row.week) * 0.15,
          rightArmCm: 30.5 + (7 - row.week) * 0.15,
          leftThighCm: 55,
          rightThighCm: 55,
          calfCm: 36,
        },
      });
    }

    await tx.goal.createMany({
      data: [
        {
          userId,
          name: "Chegar aos 75 kg",
          kind: "weight",
          initialValue: 82.4,
          targetValue: 75,
          deadline: dateAtWeekday(0, 6),
        },
        {
          userId,
          name: "Supino reto: 50 kg",
          kind: "load",
          exerciseId: exerciseByName.get("Supino reto")!.id,
          initialValue: 35,
          targetValue: 50,
          deadline: dateAtWeekday(0, 6),
        },
      ],
    });
  });

  console.log(`Conta demo criada: ${email} / ${password}`);
}

seed()
  .catch((error: unknown) => {
    console.error("Não foi possível criar a conta demo.", error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
