import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { subDays, startOfWeek, format } from "date-fns";
import {
  BarChart3,
  CalendarRange,
  ChartNoAxesCombined,
  Filter,
  TrendingUp,
} from "lucide-react";
import { useGym } from "@/features/gymtrack/context";
import { Chart } from "@/features/gymtrack/charts";
import { Empty, Loading, PageHead, pageMeta } from "@/features/gymtrack/ui";
import {
  bmi,
  dateLabel,
  epley,
  exerciseSets,
  number,
  sessionStats,
} from "@/features/gymtrack/metrics";

export const Route = createFileRoute("/evolucao")({
  head: () =>
    pageMeta(
      "Evolução",
      "Gráficos e comparações calculados a partir do seu histórico.",
    ),
  component: Evolution,
});

type Indicator =
  | "volume"
  | "load"
  | "oneRm"
  | "weight"
  | "bmi"
  | "measure"
  | "frequency"
  | "duration"
  | "muscles";
const measureOptions = [
  ["waist_cm", "Cintura"],
  ["abdomen_cm", "Abdômen"],
  ["chest_cm", "Peitoral"],
  ["left_arm_cm", "Braço esquerdo"],
  ["right_arm_cm", "Braço direito"],
  ["left_thigh_cm", "Coxa esquerda"],
  ["right_thigh_cm", "Coxa direita"],
  ["calf_cm", "Panturrilha"],
] as const;

function Evolution() {
  const gym = useGym();
  const [range, setRange] = useState("90");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [exerciseId, setExerciseId] = useState("");
  const [muscle, setMuscle] = useState("");
  const [planId, setPlanId] = useState("");
  const [indicator, setIndicator] = useState<Indicator>("volume");
  const [measure, setMeasure] =
    useState<(typeof measureOptions)[number][0]>("waist_cm");

  const result = useMemo(() => {
    const end =
      range === "custom" && customEnd
        ? new Date(`${customEnd}T23:59:59`)
        : new Date();
    const days = range === "custom" ? 90 : Number(range);
    const start =
      range === "custom" && customStart
        ? new Date(`${customStart}T00:00:00`)
        : subDays(end, days);
    const sessions = gym.data.sessions
      .filter(
        (session) =>
          session.status === "completed" &&
          new Date(session.started_at) >= start &&
          new Date(session.started_at) <= end,
      )
      .filter((session) => !planId || session.workout_plan_id === planId)
      .filter((session) => {
        const exercises = gym.data.sessionExercises.filter(
          (item) => item.workout_session_id === session.id,
        );
        return (
          (!exerciseId ||
            exercises.some((item) => item.exercise_id === exerciseId)) &&
          (!muscle || exercises.some((item) => item.muscle_group === muscle))
        );
      })
      .sort((a, b) => a.started_at.localeCompare(b.started_at));
    const sessionIds = new Set(sessions.map((session) => session.id));
    const sessionExercises = gym.data.sessionExercises.filter((item) =>
      sessionIds.has(item.workout_session_id),
    );
    const selectedExercises = sessionExercises.filter(
      (item) =>
        (!exerciseId || item.exercise_id === exerciseId) &&
        (!muscle || item.muscle_group === muscle),
    );
    const measurements = gym.data.measurements
      .filter(
        (item) =>
          new Date(`${item.measured_at}T12:00:00`) >= start &&
          new Date(`${item.measured_at}T12:00:00`) <= end,
      )
      .sort((a, b) => a.measured_at.localeCompare(b.measured_at));

    const volume = sessions.map((session) => ({
      label: dateLabel(session.started_at).slice(0, 5),
      value: sessionStats(gym.data, session).volume,
    }));
    const duration = sessions.map((session) => ({
      label: dateLabel(session.started_at).slice(0, 5),
      value: sessionStats(gym.data, session).minutes,
    }));
    const load = selectedExercises.flatMap((item) => {
      const session = sessions.find(
        (candidate) => candidate.id === item.workout_session_id,
      );
      const values = exerciseSets(gym.data, item).filter(
        (set) => set.completed && !set.warmup,
      );
      return session && values.length
        ? [
            {
              label: dateLabel(session.started_at).slice(0, 5),
              value: Math.max(...values.map((set) => set.weight_kg)),
            },
          ]
        : [];
    });
    const oneRm = selectedExercises.flatMap((item) => {
      const session = sessions.find(
        (candidate) => candidate.id === item.workout_session_id,
      );
      const estimates = exerciseSets(gym.data, item)
        .filter((set) => set.completed && !set.warmup)
        .map((set) => epley(set.weight_kg, set.reps))
        .filter((value): value is number => value !== null);
      return session && estimates.length
        ? [
            {
              label: dateLabel(session.started_at).slice(0, 5),
              value: Math.max(...estimates),
            },
          ]
        : [];
    });
    const weight = measurements
      .filter((item) => item.weight_kg)
      .map((item) => ({
        label: dateLabel(item.measured_at).slice(0, 5),
        value: item.weight_kg!,
      }));
    const bmiPoints = measurements.flatMap((item) => {
      const value = bmi(item.weight_kg, gym.data.profile?.height_cm);
      return value
        ? [{ label: dateLabel(item.measured_at).slice(0, 5), value }]
        : [];
    });
    const measurePoints = measurements
      .filter((item) => item[measure])
      .map((item) => ({
        label: dateLabel(item.measured_at).slice(0, 5),
        value: item[measure]!,
      }));
    const weeks = new Map<string, number>();
    sessions.forEach((session) => {
      const key = format(
        startOfWeek(new Date(session.started_at), { weekStartsOn: 1 }),
        "dd/MM",
      );
      weeks.set(key, (weeks.get(key) ?? 0) + 1);
    });
    const frequency = [...weeks].map(([label, value]) => ({ label, value }));
    const muscleTotals = new Map<string, number>();
    sessionExercises.forEach((item) => {
      const value = exerciseSets(gym.data, item)
        .filter((set) => set.completed && !set.warmup)
        .reduce((sum, set) => sum + set.weight_kg * set.reps, 0);
      if (value)
        muscleTotals.set(
          item.muscle_group || "Outros",
          (muscleTotals.get(item.muscle_group || "Outros") ?? 0) + value,
        );
    });
    const muscles = [...muscleTotals]
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({ label, value }));
    return {
      start,
      end,
      sessions,
      points: {
        volume,
        load,
        oneRm,
        weight,
        bmi: bmiPoints,
        measure: measurePoints,
        frequency,
        duration,
        muscles,
      },
    };
  }, [
    customEnd,
    customStart,
    exerciseId,
    gym.data,
    measure,
    muscle,
    planId,
    range,
  ]);

  if (gym.loading) return <Loading />;
  if (!gym.user)
    return (
      <div className="page-body">
        <PageHead
          title="Evolução"
          subtitle="Visualize tendências reais do seu desempenho."
        />
        <Empty
          icon={ChartNoAxesCombined}
          title="Entre para ver sua evolução"
          description="Os gráficos são construídos somente com os seus registros."
        />
      </div>
    );

  const configs: Record<
    Indicator,
    { label: string; unit: string; kind?: "line" | "bar"; note: string }
  > = {
    volume: {
      label: "Volume por sessão",
      unit: "kg",
      kind: "bar",
      note: "Soma de carga × repetições das séries efetivas concluídas.",
    },
    load: {
      label: "Maior carga por exercício",
      unit: "kg",
      note: "Selecione um exercício para uma comparação equivalente.",
    },
    oneRm: {
      label: "Estimativa de 1RM",
      unit: "kg",
      note: "Fórmula de Epley aplicada somente a séries de até 10 repetições.",
    },
    weight: {
      label: "Peso corporal",
      unit: "kg",
      note: "Apenas datas com peso informado.",
    },
    bmi: {
      label: "IMC",
      unit: "",
      note: "Indicador limitado: não diferencia massa muscular de gordura.",
    },
    measure: {
      label: `Medida: ${measureOptions.find(([key]) => key === measure)?.[1]}`,
      unit: "cm",
      note: "Apenas datas em que esta medida foi informada.",
    },
    frequency: {
      label: "Frequência semanal",
      unit: "treinos",
      kind: "bar",
      note: "Quantidade de sessões concluídas por semana.",
    },
    duration: {
      label: "Tempo por sessão",
      unit: "min",
      note: "Duração registrada, sem classificar treinos curtos ou longos.",
    },
    muscles: {
      label: "Volume por grupo muscular",
      unit: "kg",
      kind: "bar",
      note: "Distribuição baseada no grupo principal de cada exercício.",
    },
  };
  const config = configs[indicator];
  const points = result.points[indicator];
  const totalVolume = result.sessions.reduce(
    (sum, session) => sum + sessionStats(gym.data, session).volume,
    0,
  );
  const totalMinutes = result.sessions.reduce(
    (sum, session) => sum + sessionStats(gym.data, session).minutes,
    0,
  );

  return (
    <div className="page-body">
      <PageHead
        title="Evolução"
        subtitle="Analise períodos, exercícios e grupos sem preencher lacunas com dados inventados."
      />
      <section className="filter-panel">
        <div className="filter-title">
          <Filter />
          <span>Filtros da análise</span>
        </div>
        <div className="evolution-filters">
          <label>
            <span className="field-label">Período</span>
            <select
              className="field"
              value={range}
              onChange={(event) => setRange(event.target.value)}
            >
              <option value="7">Últimos 7 dias</option>
              <option value="30">Últimos 30 dias</option>
              <option value="90">Últimos 90 dias</option>
              <option value="180">Últimos 6 meses</option>
              <option value="365">Último ano</option>
              <option value="custom">Personalizado</option>
            </select>
          </label>
          <label>
            <span className="field-label">Exercício</span>
            <select
              className="field"
              value={exerciseId}
              onChange={(event) => setExerciseId(event.target.value)}
            >
              <option value="">Todos</option>
              {gym.exercises.map((exercise) => (
                <option key={exercise.id} value={exercise.id}>
                  {exercise.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="field-label">Grupo muscular</span>
            <select
              className="field"
              value={muscle}
              onChange={(event) => setMuscle(event.target.value)}
            >
              <option value="">Todos</option>
              {gym.muscles.map((item) => (
                <option key={item.id} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="field-label">Ficha</span>
            <select
              className="field"
              value={planId}
              onChange={(event) => setPlanId(event.target.value)}
            >
              <option value="">Todas</option>
              {gym.data.plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {range === "custom" && (
          <div className="custom-range">
            <label>
              <span className="field-label">Início</span>
              <input
                className="field"
                type="date"
                value={customStart}
                onChange={(event) => setCustomStart(event.target.value)}
              />
            </label>
            <label>
              <span className="field-label">Fim</span>
              <input
                className="field"
                type="date"
                value={customEnd}
                onChange={(event) => setCustomEnd(event.target.value)}
              />
            </label>
          </div>
        )}
      </section>

      <div className="analysis-summary">
        <div>
          <CalendarRange />
          <span>
            <strong>{result.sessions.length}</strong>
            <small>sessões no período</small>
          </span>
        </div>
        <div>
          <BarChart3 />
          <span>
            <strong>{number(totalVolume)}</strong>
            <small>kg de volume</small>
          </span>
        </div>
        <div>
          <TrendingUp />
          <span>
            <strong>{number(totalMinutes)}</strong>
            <small>minutos acumulados</small>
          </span>
        </div>
      </div>

      <section className="panel evolution-chart">
        <div className="panel-head">
          <div>
            <h2 className="panel-title">{config.label}</h2>
            <p className="panel-subtitle">
              {dateLabel(result.start)} a {dateLabel(result.end)} ·{" "}
              {config.note}
            </p>
          </div>
          <div className="chart-controls">
            <select
              className="field"
              value={indicator}
              onChange={(event) =>
                setIndicator(event.target.value as Indicator)
              }
            >
              <option value="volume">Volume</option>
              <option value="load">Carga</option>
              <option value="oneRm">1RM estimado</option>
              <option value="weight">Peso corporal</option>
              <option value="bmi">IMC</option>
              <option value="measure">Medidas corporais</option>
              <option value="frequency">Frequência</option>
              <option value="duration">Duração</option>
              <option value="muscles">Grupos musculares</option>
            </select>
            {indicator === "measure" && (
              <select
                className="field"
                value={measure}
                onChange={(event) =>
                  setMeasure(event.target.value as typeof measure)
                }
              >
                {measureOptions.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <Chart
          data={points}
          unit={config.unit}
          kind={config.kind ?? "line"}
          empty={
            indicator === "load" && !exerciseId
              ? "Selecione um exercício ou registre mais sessões no período."
              : "Não há registros suficientes para este indicador e período."
          }
        />
      </section>
    </div>
  );
}
