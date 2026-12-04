import { startOfWeek, addDays, format, isWithinInterval } from "date-fns";
import type { SetRecord, Session, Snapshot, SessionExercise } from "./types";
export const number = (value: number, digits = 0) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(
    value,
  );
export const dateLabel = (value: string | Date) =>
  format(
    new Date(
      typeof value === "string" && value.length === 10
        ? `${value}T12:00:00`
        : value,
    ),
    "dd/MM/yyyy",
  );
export function volume(
  sets: Pick<SetRecord, "weight_kg" | "reps" | "completed" | "warmup">[],
  recordingType = "load",
) {
  if (recordingType === "duration") return 0;
  return sets.reduce(
    (sum, set) =>
      sum +
      (set.completed && !set.warmup && set.weight_kg > 0
        ? set.weight_kg * set.reps
        : 0),
    0,
  );
}
export function epley(weight: number, reps: number) {
  return weight > 0 && reps >= 1 && reps <= 10
    ? weight * (1 + reps / 30)
    : null;
}
export function bmi(
  weight: number | null | undefined,
  height: number | null | undefined,
) {
  return weight && height && weight > 0 && height > 0
    ? weight / (height / 100) ** 2
    : null;
}
export function variation(current: number, previous: number) {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}
export function elapsed(session: Session, now = Date.now()) {
  return (
    session.elapsed_seconds +
    (session.status === "active" && session.resumed_at
      ? Math.max(
          0,
          Math.floor((now - new Date(session.resumed_at).getTime()) / 1000),
        )
      : 0)
  );
}
export function clock(seconds: number) {
  return `${Math.floor(seconds / 3600)
    .toString()
    .padStart(2, "0")}:${Math.floor((seconds % 3600) / 60)
    .toString()
    .padStart(2, "0")}:${Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0")}`;
}
export function exerciseSets(data: Snapshot, exercise: SessionExercise) {
  return data.sets
    .filter((s) => s.workout_session_exercise_id === exercise.id)
    .sort((a, b) => a.position - b.position);
}
export function sessionStats(data: Snapshot, session: Session) {
  const exercises = data.sessionExercises.filter(
    (e) => e.workout_session_id === session.id,
  );
  const sets = exercises
    .flatMap((e) => exerciseSets(data, e))
    .filter((s) => s.completed);
  return {
    volume: exercises.reduce(
      (sum, e) => sum + volume(exerciseSets(data, e), e.recording_type),
      0,
    ),
    sets: sets.length,
    reps: sets.reduce((sum, s) => sum + s.reps, 0),
    exercises: exercises.filter((e) =>
      exerciseSets(data, e).some((s) => s.completed),
    ).length,
    minutes: elapsed(session) / 60,
  };
}
export function periodStats(data: Snapshot, start: Date, end: Date) {
  const sessions = data.sessions.filter(
    (s) =>
      s.status === "completed" &&
      isWithinInterval(new Date(s.started_at), { start, end }),
  );
  return {
    sessions,
    count: sessions.length,
    volume: sessions.reduce((n, s) => n + sessionStats(data, s).volume, 0),
    minutes: sessions.reduce((n, s) => n + elapsed(s) / 60, 0),
  };
}
export function weekStats(data: Snapshot, now = new Date()) {
  const start = startOfWeek(now, { weekStartsOn: 1 });
  const current = periodStats(data, start, now);
  // Compare the same elapsed portion of each week, never a partial week with a complete week.
  const previous = periodStats(data, addDays(start, -7), addDays(now, -7));
  return {
    current,
    previous,
    start,
    end: now,
    previousStart: addDays(start, -7),
    previousEnd: addDays(now, -7),
  };
}
export function records(data: Snapshot) {
  const result: {
    sessionId: string;
    name: string;
    weight: number;
    reps: number;
    type: string;
  }[] = [];
  const best = new Map<
    string,
    { weight: number; oneRm: number; volume: number; reps: Map<number, number> }
  >();
  for (const session of data.sessions
    .filter((s) => s.status === "completed")
    .sort((a, b) => a.started_at.localeCompare(b.started_at))) {
    for (const exercise of data.sessionExercises.filter(
      (e) =>
        e.workout_session_id === session.id && e.recording_type !== "duration",
    )) {
      const key = exercise.exercise_id ?? exercise.name;
      const prior = best.get(key);
      const sets = exerciseSets(data, exercise).filter(
        (s) => s.completed && !s.warmup && s.weight_kg > 0 && s.reps > 0,
      );
      const next = {
        weight: prior?.weight ?? 0,
        oneRm: prior?.oneRm ?? 0,
        volume: prior?.volume ?? 0,
        reps: new Map(prior?.reps),
      };
      const total = volume(sets, exercise.recording_type);
      let award: (typeof result)[number] | undefined;
      for (const set of sets) {
        if (prior && set.weight_kg > prior.weight)
          award = {
            sessionId: session.id,
            name: exercise.name,
            weight: set.weight_kg,
            reps: set.reps,
            type: "Carga",
          };
        else if (
          prior?.reps.has(set.weight_kg) &&
          set.reps > (prior.reps.get(set.weight_kg) ?? 0)
        )
          award ??= {
            sessionId: session.id,
            name: exercise.name,
            weight: set.weight_kg,
            reps: set.reps,
            type: "Repetições",
          };
        const estimate = epley(set.weight_kg, set.reps);
        if (prior && estimate && estimate > prior.oneRm)
          award ??= {
            sessionId: session.id,
            name: exercise.name,
            weight: set.weight_kg,
            reps: set.reps,
            type: "1RM estimado",
          };
        next.weight = Math.max(next.weight, set.weight_kg);
        next.oneRm = Math.max(next.oneRm, estimate ?? 0);
        next.reps.set(
          set.weight_kg,
          Math.max(next.reps.get(set.weight_kg) ?? 0, set.reps),
        );
      }
      if (prior && total > prior.volume && sets[0])
        award ??= {
          sessionId: session.id,
          name: exercise.name,
          weight: sets[0].weight_kg,
          reps: sets[0].reps,
          type: "Volume",
        };
      next.volume = Math.max(next.volume, total);
      if (sets.length) best.set(key, next);
      if (award) result.push(award);
    }
  }
  return result;
}
export function downloadCsv(
  filename: string,
  rows: (string | number | null)[][],
) {
  const text =
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`)
          .join(";"),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/csv;charset=utf-8;" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
