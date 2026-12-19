"use client";
import { Bar, BarChart, CartesianGrid, Cell, ErrorBar, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ReportChart } from "@/lib/types";
import { chartColors as colors } from "@/components/ui";

export function ReportChartView({ chart, className = "chart" }: { chart: Pick<ReportChart, "type" | "labels" | "values" | "series" | "errors" | "metricLabel">; className?: string }) {
  const type = chart.type.toLowerCase();
  const grouped = Boolean(chart.series?.length) || type === "groupedbar";
  const points = chart.labels.map((label, i) => {
    const point: Record<string, string | number> = { label, value: chart.values[i] ?? 0 };
    if (chart.errors?.[i] !== undefined) point.error = chart.errors[i];
    chart.series?.forEach(series => {
      point[series.name] = series.values[i] ?? 0;
      if (series.errors?.[i] !== undefined) point[`${series.name}Error`] = series.errors[i];
    });
    return point;
  });
  return <div className={className} aria-label={chart.metricLabel ? `${chart.metricLabel} chart` : "Chart"}>
    <ResponsiveContainer width="100%" height="100%">
      {type === "doughnut" || type === "pie"
        ? <PieChart><Pie data={points} dataKey="value" nameKey="label" innerRadius={45} outerRadius={85}>{points.map((_, j) => <Cell key={j} fill={colors[j % colors.length]} />)}</Pie><Tooltip /></PieChart>
        : type === "line"
          ? <LineChart data={points}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" /><YAxis /><Tooltip /><Line dataKey="value" stroke={colors[0]} /></LineChart>
          : grouped
            ? <BarChart data={points}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" /><YAxis /><Tooltip /><Legend />{(chart.series?.length ? chart.series : [{ name: "value", values: chart.values, errors: chart.errors }]).map((series, i) => <Bar key={series.name} dataKey={series.name === "value" && !chart.series?.length ? "value" : series.name} fill={colors[i % colors.length]}>{series.errors && <ErrorBar dataKey={chart.series?.length ? `${series.name}Error` : "error"} width={4} stroke="#334155" />}</Bar>)}</BarChart>
            : <BarChart data={points}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="label" /><YAxis /><Tooltip /><Bar dataKey="value" fill={colors[0]}>{chart.errors && <ErrorBar dataKey="error" width={4} stroke="#334155" />}</Bar></BarChart>}
    </ResponsiveContainer>
  </div>;
}
