import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { number } from "./metrics";
type Point = { label: string; value: number };
function Tip({
  active,
  payload,
  label,
  unit,
}: {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
  unit: string;
}) {
  if (!active || !payload?.[0]) return null;
  return (
    <div className="chart-tooltip">
      <div className="text-muted-foreground mb-1">{label}</div>
      <strong>
        {number(payload[0].value, 1)} {unit}
      </strong>
    </div>
  );
}
export function Chart({
  data,
  unit,
  kind = "line",
  empty = "Sem registros suficientes no período.",
}: {
  data: Point[];
  unit: string;
  kind?: "line" | "bar";
  empty?: string;
}) {
  const common = (
    <>
      <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
      <XAxis dataKey="label" tickLine={false} axisLine={false} />
      <YAxis tickLine={false} axisLine={false} width={42} />
      <Tooltip
        content={<Tip unit={unit} />}
        cursor={{ fill: "var(--muted)" }}
      />
    </>
  );
  return (
    <div className="chart-wrap">
      {data.length < (kind === "line" ? 2 : 1) ? (
        <div className="chart-empty">
          <strong>Dados insuficientes</strong>
          <p>{empty}</p>
        </div>
      ) : (
        <ResponsiveContainer width="100%" height="100%">
          {kind === "line" ? (
            <LineChart data={data}>
              {common}
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--primary)"
                strokeWidth={2}
                dot={{ r: 3, fill: "var(--primary)" }}
              />
            </LineChart>
          ) : (
            <BarChart data={data}>
              {common}
              <Bar
                dataKey="value"
                fill="var(--primary)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
      )}
    </div>
  );
}
