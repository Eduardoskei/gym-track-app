export interface Profile {
  id: string;
  display_name: string;
  birth_date: string | null;
  height_cm: number | null;
  objective: string | null;
  weekly_goal: number;
  target_weight: number | null;
  created_at: string;
}

export interface MuscleGroup {
  id: string;
  name: string;
}

export interface Exercise {
  id: string;
  user_id: string | null;
  name: string;
  description: string | null;
  muscle_group_id: string | null;
  equipment: string;
  exercise_type: string;
  recording_type: "load" | "bodyweight" | "duration";
  archived: boolean;
  created_at: string;
}

export interface ExerciseMuscleGroup {
  exercise_id: string;
  muscle_group_id: string;
}

export interface Plan {
  id: string;
  user_id: string;
  name: string;
  description: string;
  days: number[];
  notes: string;
  archived: boolean;
  created_at: string;
}

export interface PlanExercise {
  id: string;
  user_id: string;
  workout_plan_id: string;
  exercise_id: string;
  position: number;
  planned_sets: number;
  planned_reps: number;
  planned_weight: number | null;
  rest_seconds: number;
}

export type SessionStatus = "active" | "paused" | "completed" | "cancelled";

export interface Session {
  id: string;
  user_id: string;
  workout_plan_id: string | null;
  name: string;
  status: SessionStatus;
  notes: string;
  started_at: string;
  ended_at: string | null;
  elapsed_seconds: number;
  resumed_at: string | null;
}

export interface SessionExercise {
  id: string;
  user_id: string;
  workout_session_id: string;
  exercise_id: string | null;
  name: string;
  muscle_group: string;
  recording_type: "load" | "bodyweight" | "duration";
  position: number;
  rest_seconds: number;
}

export interface SetRecord {
  id: string;
  user_id: string;
  workout_session_exercise_id: string;
  client_id: string | null;
  position: number;
  weight_kg: number;
  reps: number;
  duration_seconds: number;
  warmup: boolean;
  completed: boolean;
  rir: number | null;
  notes: string;
}

export interface Measurement {
  id: string;
  user_id: string;
  client_id: string | null;
  measured_at: string;
  weight_kg: number | null;
  body_fat_percent: number | null;
  waist_cm: number | null;
  abdomen_cm: number | null;
  chest_cm: number | null;
  left_arm_cm: number | null;
  right_arm_cm: number | null;
  left_thigh_cm: number | null;
  right_thigh_cm: number | null;
  calf_cm: number | null;
  created_at: string;
}

export interface TableRows {
  profiles: Profile;
  muscle_groups: MuscleGroup;
  exercises: Exercise;
  exercise_muscle_groups: ExerciseMuscleGroup;
  workout_plans: Plan;
  workout_plan_exercises: PlanExercise;
  workout_sessions: Session;
  workout_session_exercises: SessionExercise;
  exercise_sets: SetRecord;
  body_measurements: Measurement;
}

export type TableName = keyof TableRows;
export type Row<T extends TableName> = TableRows[T];
export type Insert<T extends TableName> = Omit<Row<T>, "id"> & { id?: string };

export interface Snapshot {
  profile: Profile | null;
  plans: Plan[];
  planExercises: PlanExercise[];
  exerciseMuscles: ExerciseMuscleGroup[];
  sessions: Session[];
  sessionExercises: SessionExercise[];
  sets: SetRecord[];
  measurements: Measurement[];
}

export interface Catalog {
  exercises: Exercise[];
  muscles: MuscleGroup[];
  exerciseMuscles: ExerciseMuscleGroup[];
}

export const emptySnapshot: Snapshot = {
  profile: null,
  plans: [],
  planExercises: [],
  exerciseMuscles: [],
  sessions: [],
  sessionExercises: [],
  sets: [],
  measurements: [],
};
