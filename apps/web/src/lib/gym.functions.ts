import { api } from "./api";
import type {
  Catalog,
  Exercise,
  ExerciseMuscleGroup,
  MuscleGroup,
  Snapshot,
} from "@/features/gymtrack/types";

const decimalFields = new Set([
  "height_cm",
  "target_weight",
  "planned_weight",
  "weight_kg",
  "body_fat_percent",
  "waist_cm",
  "abdomen_cm",
  "chest_cm",
  "left_arm_cm",
  "right_arm_cm",
  "left_thigh_cm",
  "right_thigh_cm",
  "calf_cm",
]);
const dateOnlyFields = new Set(["birth_date", "measured_at"]);

function normalizeRow<T>(row: Record<string, unknown>): T {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => {
      const snakeKey = key.replace(
        /[A-Z]/g,
        (letter) => `_${letter.toLowerCase()}`,
      );
      const normalized =
        typeof value === "string" && decimalFields.has(snakeKey) && value !== ""
          ? Number(value)
          : typeof value === "string" && dateOnlyFields.has(snakeKey)
            ? value.slice(0, 10)
            : value;
      return [snakeKey, normalized];
    }),
  ) as T;
}

export async function getCatalog(): Promise<Catalog> {
  const { data } = await api.get<{
    exercises: Record<string, unknown>[];
    muscles: Record<string, unknown>[];
    exerciseMuscles: Record<string, unknown>[];
  }>("/catalog");
  return {
    exercises: data.exercises.map((row) => normalizeRow<Exercise>(row)),
    muscles: data.muscles.map((row) => normalizeRow<MuscleGroup>(row)),
    exerciseMuscles: data.exerciseMuscles.map((row) =>
      normalizeRow<ExerciseMuscleGroup>(row),
    ),
  };
}

export async function getSnapshot(): Promise<
  Snapshot & { customExercises: Exercise[] }
> {
  const { data } = await api.get<Record<string, unknown>>("/me/snapshot");
  const rows = <T>(key: string) =>
    (data[key] as Record<string, unknown>[]).map((row) => normalizeRow<T>(row));
  return {
    profile: data["profile"]
      ? normalizeRow<Snapshot["profile"]>(
          data["profile"] as Record<string, unknown>,
        )
      : null,
    plans: rows<Snapshot["plans"][number]>("plans"),
    planExercises: rows<Snapshot["planExercises"][number]>("planExercises"),
    exerciseMuscles:
      rows<Snapshot["exerciseMuscles"][number]>("exerciseMuscles"),
    sessions: rows<Snapshot["sessions"][number]>("sessions"),
    sessionExercises:
      rows<Snapshot["sessionExercises"][number]>("sessionExercises"),
    sets: rows<Snapshot["sets"][number]>("sets"),
    measurements: rows<Snapshot["measurements"][number]>("measurements"),
    customExercises: rows<Exercise>("customExercises"),
  };
}

export const catalogOptions = {
  queryKey: ["catalog"],
  queryFn: getCatalog,
  enabled: typeof window !== "undefined",
  staleTime: 3600000,
};
