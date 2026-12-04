import { api } from "@/lib/api";
import type {
  Exercise,
  Measurement,
  Plan,
  Row,
  Session,
  SetRecord,
  Snapshot,
} from "./types";

export type PlannedExercise = {
  exercise_id: string;
  planned_sets: number;
  planned_reps: number;
  planned_weight: number | null;
  rest_seconds: number;
};

export type ExerciseInput = {
  name: string;
  description: string;
  muscle_group_id: string | null;
  secondary_muscle_ids: string[];
  equipment: string;
  exercise_type: string;
  recording_type: "load" | "bodyweight" | "duration";
};

export async function savePlan(
  input: {
    name: string;
    description: string;
    days: number[];
    notes: string;
    exercises: PlannedExercise[];
  },
  planId?: string,
) {
  const payload = {
    name: input.name,
    description: input.description,
    days: input.days,
    notes: input.notes,
    exercises: input.exercises.map((exercise) => ({
      exerciseId: exercise.exercise_id,
      plannedSets: exercise.planned_sets,
      plannedReps: exercise.planned_reps,
      plannedWeight: exercise.planned_weight,
      restSeconds: exercise.rest_seconds,
    })),
  };
  const { data } = planId
    ? await api.put(`/workout-plans/${planId}`, payload)
    : await api.post("/workout-plans", payload);
  return data;
}

export async function saveExercise(
  _userId: string,
  input: ExerciseInput,
  exerciseId?: string,
) {
  const payload = {
    name: input.name.trim(),
    description: input.description.trim(),
    primaryMuscleGroupId: input.muscle_group_id,
    secondaryMuscleGroupIds: input.secondary_muscle_ids,
    equipment: input.equipment.trim(),
    exerciseType: input.exercise_type.trim(),
    recordingType: input.recording_type,
  };
  const { data } = exerciseId
    ? await api.patch(`/exercises/${exerciseId}`, payload)
    : await api.post("/exercises", payload);
  return data;
}

export async function archiveExercise(exerciseId: string, _userId: string) {
  await api.delete(`/exercises/${exerciseId}`);
}

export async function archivePlan(planId: string, _userId: string) {
  await api.delete(`/workout-plans/${planId}`);
}

export async function startSession(
  _userId: string,
  _data: Snapshot,
  _catalog: Exercise[],
  _muscles: { id: string; name: string }[],
  plan?: Plan,
) {
  const { data } = await api.post<Session>("/workout-sessions", {
    ...(plan ? { planId: plan.id } : { name: "Treino livre", planId: null }),
  });
  return data;
}

export async function addSessionExercise(
  _userId: string,
  session: Session,
  exercise: Exercise,
  _muscle: string,
  position: number,
) {
  const { data } = await api.post(`/workout-sessions/${session.id}/exercises`, {
    exerciseId: exercise.id,
    position,
  });
  return data;
}

export async function updateSession(
  session: Session,
  status: Session["status"],
) {
  const transition = {
    active: "resume",
    paused: "pause",
    completed: "complete",
    cancelled: "cancel",
  }[status];
  await api.post(`/workout-sessions/${session.id}/${transition}`);
}

export async function saveSessionDetails(
  sessionId: string,
  name: string,
  notes: string,
) {
  await api.patch(`/workout-sessions/${sessionId}`, {
    name: name.trim(),
    notes,
  });
}

export async function deleteSession(sessionId: string) {
  await api.delete(`/workout-sessions/${sessionId}`);
}

export async function createSet(
  sessionId: string,
  exerciseId: string,
  position: number,
) {
  const clientId = crypto.randomUUID();
  await api.post(
    `/workout-sessions/${sessionId}/exercises/${exerciseId}/sets`,
    { clientId, position },
    { headers: { "Idempotency-Key": clientId } },
  );
}

export async function removeSessionExercise(
  sessionId: string,
  exerciseId: string,
) {
  await api.delete(`/workout-sessions/${sessionId}/exercises/${exerciseId}`);
}

export async function deleteSet(
  sessionId: string,
  exerciseId: string,
  setId: string,
) {
  await api.delete(
    `/workout-sessions/${sessionId}/exercises/${exerciseId}/sets/${setId}`,
  );
}

export async function saveSet(
  set: SetRecord,
  sessionId: string,
  exerciseId: string,
) {
  await api.put(
    `/workout-sessions/${sessionId}/exercises/${exerciseId}/sets/${set.id}`,
    {
      clientId: set.client_id ?? undefined,
      position: set.position,
      weightKg: set.weight_kg,
      reps: set.reps,
      durationSeconds: set.duration_seconds,
      warmup: set.warmup,
      completed: set.completed,
      rir: set.rir,
      notes: set.notes,
    },
  );
}

export async function saveProfile(profile: Row<"profiles">) {
  await api.patch("/me/profile", {
    displayName: profile.display_name,
    birthDate: profile.birth_date,
    heightCm: profile.height_cm,
    objective: profile.objective,
    weeklyGoal: profile.weekly_goal,
    targetWeight: profile.target_weight,
  });
}

export async function saveMeasurement(
  measurement: Pick<Measurement, "id" | "measured_at"> &
    Partial<Omit<Measurement, "id" | "measured_at">>,
  existing = false,
) {
  const payload = {
    clientId: measurement.id,
    measuredAt: measurement.measured_at,
    weightKg: measurement.weight_kg,
    bodyFatPercent: measurement.body_fat_percent,
    waistCm: measurement.waist_cm,
    abdomenCm: measurement.abdomen_cm,
    chestCm: measurement.chest_cm,
    leftArmCm: measurement.left_arm_cm,
    rightArmCm: measurement.right_arm_cm,
    leftThighCm: measurement.left_thigh_cm,
    rightThighCm: measurement.right_thigh_cm,
    calfCm: measurement.calf_cm,
  };
  if (existing)
    await api.patch(`/body-measurements/${measurement.id}`, payload);
  else await api.post<Measurement>("/body-measurements", payload);
}

export async function deleteMeasurement(measurementId: string) {
  await api.delete(`/body-measurements/${measurementId}`);
}
