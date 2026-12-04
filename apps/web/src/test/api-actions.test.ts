import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import {
  saveMeasurement,
  savePlan,
  saveSet,
} from "@/features/gymtrack/actions";
import type { SetRecord } from "@/features/gymtrack/types";

afterEach(() => vi.restoreAllMocks());

describe("GymTrack API actions", () => {
  it("maps a workout plan to the API's camelCase contract", async () => {
    const post = vi
      .spyOn(api, "post")
      .mockResolvedValue({ data: { id: "plan-1" } } as never);

    await savePlan({
      name: "Treino A",
      description: "Força",
      days: [1, 4],
      notes: "Progredir com calma",
      exercises: [
        {
          exercise_id: "exercise-1",
          planned_sets: 4,
          planned_reps: 8,
          planned_weight: 60,
          rest_seconds: 90,
        },
      ],
    });

    expect(post).toHaveBeenCalledWith("/workout-plans", {
      name: "Treino A",
      description: "Força",
      days: [1, 4],
      notes: "Progredir com calma",
      exercises: [
        {
          exerciseId: "exercise-1",
          plannedSets: 4,
          plannedReps: 8,
          plannedWeight: 60,
          restSeconds: 90,
        },
      ],
    });
  });

  it("saves a set through its owning session and workout-session exercise", async () => {
    const put = vi.spyOn(api, "put").mockResolvedValue({ data: {} } as never);
    const set: SetRecord = {
      id: "set-1",
      user_id: "user-1",
      workout_session_exercise_id: "session-exercise-1",
      client_id: null,
      position: 2,
      weight_kg: 70,
      reps: 8,
      duration_seconds: 0,
      warmup: false,
      completed: true,
      rir: 2,
      notes: "",
    };

    await saveSet(set, "session-1", "session-exercise-1");

    expect(put).toHaveBeenCalledWith(
      "/workout-sessions/session-1/exercises/session-exercise-1/sets/set-1",
      {
        clientId: undefined,
        position: 2,
        weightKg: 70,
        reps: 8,
        durationSeconds: 0,
        warmup: false,
        completed: true,
        rir: 2,
        notes: "",
      },
    );
  });

  it("creates a measurement with a client id for safe request retries", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({ data: {} } as never);

    await saveMeasurement({
      id: "client-measurement-1",
      measured_at: "2026-12-02",
      weight_kg: 82.5,
      waist_cm: 84,
    });

    expect(post).toHaveBeenCalledWith("/body-measurements", {
      clientId: "client-measurement-1",
      measuredAt: "2026-12-02",
      weightKg: 82.5,
      bodyFatPercent: undefined,
      waistCm: 84,
      abdomenCm: undefined,
      chestCm: undefined,
      leftArmCm: undefined,
      rightArmCm: undefined,
      leftThighCm: undefined,
      rightThighCm: undefined,
      calfCm: undefined,
    });
  });
});
