import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Activity, BarChart3, ChevronDown } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, XAxis, YAxis } from "recharts";
import { Button, Checkbox } from "@movcues/ui";
import { getGeoAgentMetrics } from "@/api/geoAgent";
import { AnalyticsMetricCard } from "@/components/analytics/AnalyticsMetricCard";
import { DateRangePicker } from "@/components/DateRangePicker";
import { PageHeader } from "@/components/PageHeader";
import { ErrorNotice } from "@/components/PageSurface";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { chartAxisTick, chartMargin, getResponsiveDateAxisProps, formatTooltipDate } from "@/lib/chartFormatting";
import { resolveDateRange, type DateRangePreset } from "@/lib/dateRange";
import type { GeoAgentActivityPoint, GeoAgentGranularity, GeoAgentMetrics, GeoAgentMetricsResult, GeoAgentQuestionCount } from "@/types/geoAgent";

const day = 86_400_000;
const blue = "#2563eb";
const slate = "#94a3b8";
const panel = "min-w-0 rounded-xl border bg-card p-4 sm:p-5";
const integer = new Intl.NumberFormat();
const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const hourlyLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", timeZone: "UTC" });
const rate = (count: number, total: number) => total > 0 ? 100 * count / total : null;
const feedbackRate = ({ helpful, unhelpful }: { helpful: number; unhelpful: number }) => rate(helpful, helpful + unhelpful);
const percent = (value: number | null) => value === null ? "Unavailable" : `${decimal.format(value)}%`;
const latency = (value: number | null) => value === null ? "Unavailable" : `${integer.format(value)} ms`;
const metrics = [
  { label: "Conversations", get: (row: GeoAgentActivityPoint) => row.conversations, format: integer.format, hint: "New conversations" },
  { label: "Unique visitors", get: (row: GeoAgentActivityPoint) => row.visitors, format: integer.format, hint: "Distinct conversation owners" },
  { label: "Positive feedback", get: feedbackRate, format: percent, hint: "Share of recorded votes" },
  { label: "Average response time", get: (row: GeoAgentActivityPoint) => row.averageLatencyMs, format: latency, hint: "Mean recorded response latency" },
];

type Filters = { preset: DateRangePreset; start?: string; end?: string; granularity: GeoAgentGranularity; compare: boolean };
type Result = { key: string; data?: GeoAgentMetricsResult; error?: true };

export default function GeoAgentActivity({ orgId, siteId, experienceId, editable }: {
  orgId: string; siteId: string; experienceId: string; editable: boolean;
}) {
  const [filters, setFilters] = useState<Filters>({ preset: "7d", granularity: "day", compare: false });
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const range = useMemo(() => {
    const resolved = resolveDateRange(filters.preset, filters.start, filters.end);
    if (resolved && filters.preset === "custom") {
      resolved.until = new Date(Date.parse(resolved.until) + day).toISOString();
    }
    return resolved;
  }, [filters.preset, filters.start, filters.end, attempt]);
  const duration = range ? Date.parse(range.until) - Date.parse(range.since) : 0;
  const valid = duration > 0 && duration <= day * 90;
  const granularity = filters.granularity === "hour" && duration > day * 7 ? "day" : filters.granularity;
  const query = useMemo(() => range && valid ? { ...range, granularity, compare: filters.compare ? "true" as const : "false" as const } : null,
    [range, valid, granularity, filters.compare]);
  const requestKey = JSON.stringify([query, attempt]);
  const current = result?.key === requestKey ? result : undefined;

  useEffect(() => {
    if (!editable || !query) return;
    const controller = new AbortController();
    getGeoAgentMetrics(orgId, siteId, experienceId, query, controller.signal)
      .then(data => { if (!controller.signal.aborted) setResult({ key: requestKey, data }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ key: requestKey, error: true }); });
    return () => controller.abort();
  }, [editable, orgId, siteId, experienceId, query, requestKey]);

  const data = current?.data;
  return <section className="@container min-w-0 space-y-4" aria-label="Geo Agent activity">
    <PageHeader section="Adoption Agent" title="Activity" description="Track how visitors use your agent and follow its guidance." className="mb-0" />
    {!editable ? <Empty>Workspace administrators can view agent activity.</Empty> : <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border bg-card p-3">
        <DateRangePicker preset={filters.preset} customSince={filters.start} customUntil={filters.end}
          onChange={(preset, start, end) => setFilters(previous => ({ ...previous, preset, start, end }))} />
        <select aria-label="Time granularity" className="h-8 rounded-md border bg-background px-2 text-sm" value={granularity}
          onChange={event => setFilters(previous => ({ ...previous, granularity: event.target.value as GeoAgentGranularity }))}>
          <option value="hour" disabled={duration > day * 7}>Hourly</option><option value="day">Daily</option><option value="week">Weekly</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Checkbox checked={filters.compare} onCheckedChange={checked => setFilters(previous => ({ ...previous, compare: checked === true }))} />
          Compare previous period
        </label>
      </div>
      {!query ? <Empty>{range ? "Choose a date range of 1 to 90 days." : "Select a start and end date."}</Empty>
        : current?.error ? <><ErrorNotice>Agent activity couldn’t be loaded.</ErrorNotice><Button variant="outline" onClick={() => setAttempt(value => value + 1)}>Try again</Button></>
        : !data ? <Loading />
        : "outsideRetention" in data ? <Empty>Activity is unavailable outside the {data.retentionDays}-day retention window.</Empty>
        : <>
          {(data.partialHistory || filters.compare && !data.previous) && <p role="status" className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
            {data.partialHistory && `This range extends beyond the ${data.retentionDays}-day retention window. Results reflect retained records. `}
            {filters.compare && !data.previous && "Previous-period comparison is unavailable for this range."}
          </p>}
          <Dashboard data={data} granularity={granularity} />
        </>}
    </>}
  </section>;
}

function Loading() {
  return <div role="status" aria-label="Loading agent activity" className="space-y-4">
    <div className="grid gap-3 @sm:grid-cols-2 @4xl:grid-cols-4">{metrics.map(metric =>
      <div key={metric.label} className={`${panel} h-36 motion-safe:animate-pulse`}><div className="h-3 w-24 rounded bg-muted" /><div className="mt-4 h-7 w-16 rounded bg-muted" /></div>
    )}</div>
    <div className={`${panel} h-80 motion-safe:animate-pulse`}><div className="h-4 w-28 rounded bg-muted" /><div className="mt-6 h-56 rounded-lg bg-muted/60" /></div>
  </div>;
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="grid min-h-28 place-items-center rounded-lg border border-dashed bg-muted/20 px-4 py-5 text-center text-sm text-muted-foreground">
    <div><BarChart3 className="mx-auto mb-2 size-4 opacity-70" aria-hidden="true" />{children}</div>
  </div>;
}

function Panel({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return <section className={panel} aria-label={title}><h2 className="text-base font-semibold">{title}</h2>
    <p className="mb-4 mt-1 text-sm text-muted-foreground">{description}</p>{children}</section>;
}

function Dashboard({ data, granularity }: { data: GeoAgentMetrics; granularity: GeoAgentGranularity }) {
  const trend = data.trend ?? [];
  const current = { ...data, date: "" };
  const prior = data.previous ? { ...data.previous, date: "" } : null;
  const funnel = [
    { label: "Recommended", count: data.guidanceRecommendations },
    { label: "Accepted", count: data.guidance?.accepted },
    { label: "Started", count: data.guidance?.started },
    { label: "Completed", count: data.guidance?.completed },
  ];
  const acceptance = rate(data.guidance?.accepted ?? 0, data.guidanceRecommendations ?? 0);
  const completion = rate(data.guidance?.completed ?? 0, data.guidance?.started ?? 0);
  const unattributedSkills = (data.guidanceRecommendations ?? 0) - (data.skills?.reduce((sum, skill) => sum + skill.recommendations, 0) ?? 0);
  return <>
    <div className="grid gap-3 @sm:grid-cols-2 @4xl:grid-cols-4" aria-label="Agent activity summary">
      {metrics.map(metric => {
        const value = metric.get(current);
        const previous = prior ? metric.get(prior) : null;
        const change = value !== null && previous !== null && previous !== 0 ? 100 * (value - previous) / previous : null;
        const points = trend.map(point => ({ value: metric.get(point) }));
        const hasSparkline = points.filter(point => point.value !== null).length > 1 && points.some(point => point.value);
        return <AnalyticsMetricCard key={metric.label} label={metric.label}
          value={value === null ? "Unavailable" : metric.format(value)}
          description={change === null ? (prior ? "No comparable prior value" : metric.hint) : `${change > 0 ? "+" : ""}${decimal.format(change)}% vs previous period`}
          trend={hasSparkline ? <Sparkline points={points} /> : undefined} />;
      })}
    </div>
    <Panel title="Agent usage" description="New conversations and distinct owners per interval · UTC">
      {trend.some(point => point.conversations) ? <>
        <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted-foreground"><LegendKey color={blue}>Conversations</LegendKey><LegendKey color={slate}>Unique visitors</LegendKey></div>
        <TimeChart data={trend} granularity={granularity} />
      </> : <Empty>{data.trend ? "No conversations in this date range." : "Usage history is unavailable."}</Empty>}
    </Panel>
    <div className="grid gap-4 @3xl:grid-cols-2">
      <Panel title="Guidance conversion" description="Published guide offers by recommendation date and their latest outcomes.">
        {funnel.some(stage => stage.count) ? <>
          <HorizontalChart data={funnel.map(stage => ({ label: stage.label, count: stage.count ?? null }))} labelWidth={100} />
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {funnel.map(stage => <div key={stage.label} className="rounded-md bg-muted/40 px-2 py-1.5">
              <dt className="text-xs text-muted-foreground">{stage.label}</dt>
              <dd className="text-sm font-semibold tabular-nums">{stage.count === undefined ? "Unavailable" : integer.format(stage.count)}</dd>
            </div>)}
          </dl>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
            <span>Acceptance <strong className="ml-1 text-foreground">{data.guidance ? percent(acceptance) : "Unavailable"}</strong></span>
            <span>Completion of starts <strong className="ml-1 text-foreground">{percent(completion)}</strong></span>
          </div>
        </> : <Empty>{data.guidance ? "No guide recommendations in this date range." : "Guidance data is unavailable."}</Empty>}
      </Panel>
      <Panel title="Visitor feedback" description="Latest vote on each response in the selected period.">
        {data.helpful + data.unhelpful ? <FeedbackChart positive={data.helpful} negative={data.unhelpful} /> : <Empty>No votes in this date range.</Empty>}
      </Panel>
      <Panel title="Response performance" description="Average recorded response latency by message date · UTC">
        {trend.some(point => point.averageLatencyMs !== null) ? <TimeChart data={trend} granularity={granularity} response />
          : <Empty>No response latency recorded in this date range.</Empty>}
      </Panel>
      <QuestionPanel title="Popular questions" description="Most repeated questions by message count." rows={data.questions} />
      <QuestionPanel title="Knowledge gaps" description="Repeated questions where responses retrieved no knowledge." rows={data.knowledgeGaps} />
    </div>
    <Panel title="Skill performance" description="Published guide recommendations and outcomes for each recorded skill.">
      {data.skills?.length ? <div className="overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label="Skill performance table">
        <table className="w-full min-w-[630px] text-left text-sm">
          <thead className="bg-muted/50 text-xs font-medium text-muted-foreground"><tr>
            {["Skill", "Recommended", "Accepted", "Started", "Completed", "Completion rate"].map((label, index) =>
              <th key={label} scope="col" className={`px-3 py-3 ${index ? "text-right" : ""}`}>{label}</th>)}
          </tr></thead>
          <tbody>{data.skills.map(skill => <tr key={skill.id} className="border-t">
            <th scope="row" className="px-3 py-3 font-medium">{skill.name ?? "Unavailable skill"}</th>
            {[skill.recommendations, skill.accepted, skill.started, skill.completed, percent(rate(skill.completed, skill.started))].map((value, index) =>
              <td key={index} className="px-3 py-3 text-right tabular-nums">{typeof value === "number" ? integer.format(value) : value}</td>)}
          </tr>)}</tbody>
        </table>
      </div> : <Empty>{data.skills ? "No skill activity recorded in this date range." : "Skill performance is unavailable."}</Empty>}
      {data.skills && unattributedSkills > 0 && <p className="mt-3 text-xs text-muted-foreground">
        Guide recommendations without recorded skill attribution · {integer.format(unattributedSkills)}
      </p>}
    </Panel>
    <details className={`${panel} group`}>
      <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <Activity className="size-4 text-muted-foreground" aria-hidden="true" /> Advanced performance metrics
        <ChevronDown className="ml-auto size-4 text-muted-foreground group-open:rotate-180" aria-hidden="true" />
      </summary>
      <dl className="mt-4 grid gap-4 border-t pt-4 @sm:grid-cols-2 @3xl:grid-cols-3">
        {([
          ["Messages", data.messages], ["Responses", data.responses], ["Failed responses", data.failed],
          ["Helpful votes", data.helpful], ["Unhelpful votes", data.unhelpful],
          ["Responses with retrieved knowledge", data.answeredWithKnowledge], ["AI tokens", data.tokens],
          ["Average time to first output", latency(data.averageFirstDeltaMs)], ["Walkthroughs cancelled", data.guidance?.cancelled],
          ["Walkthroughs failed", data.guidance?.failed], ["Missing targets", data.guidance?.missingTargets],
          ["Recoveries", data.guidance?.recoveries], ["Step advances", data.guidance?.stepAdvances],
          ["Launch rate", data.guidance ? percent(rate(data.guidance.started, data.guidance.accepted)) : undefined],
        ] as const).map(([name, value]) => <div key={name}><dt className="text-xs text-muted-foreground">{name}</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums">{typeof value === "number" ? integer.format(value) : value ?? "Unavailable"}</dd></div>)}
      </dl>
    </details>
  </>;
}

function LegendKey({ color, children }: { color: string; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />{children}</span>;
}

function Sparkline({ points }: { points: { value: number | null }[] }) {
  return <div aria-hidden="true" className="pointer-events-none mt-2">
    <ChartContainer className="h-7" config={{ value: { color: blue } }}>
      <LineChart data={points} accessibilityLayer={false}>
        <Line dataKey="value" stroke={blue} strokeWidth={1.5} dot={false} isAnimationActive={false} />
      </LineChart>
    </ChartContainer>
  </div>;
}

function TimeChart({ data, granularity, response = false }: { data: GeoAgentActivityPoint[]; granularity: GeoAgentGranularity; response?: boolean }) {
  const config: ChartConfig = response ? { averageLatencyMs: { label: "Average response time", color: blue } } : {
    conversations: { label: "Conversations", color: blue }, visitors: { label: "Unique visitors", color: slate },
  };
  const formatDate = (value?: string | number) => granularity === "hour" && typeof value === "string"
    ? hourlyLabel.format(new Date(value)) : formatTooltipDate(value);
  return <ChartContainer className={response ? "h-52" : "h-56 sm:h-72"} config={config}>
    {({ width }) => <AreaChart data={data} margin={chartMargin} accessibilityLayer>
      <CartesianGrid vertical={false} strokeDasharray="2 6" stroke="currentColor" className="text-muted-foreground/20" />
      <XAxis dataKey="date" tickLine={false} axisLine={false} {...getResponsiveDateAxisProps(data.map(point => point.date), width)}
        {...(granularity === "hour" ? { tickFormatter: formatDate } : {})} />
      <YAxis tickLine={false} axisLine={false} tick={chartAxisTick} width={response ? 66 : 42} allowDecimals={false}
        tickFormatter={value => response ? latency(value) : integer.format(value)} />
      <ChartTooltip content={<ChartTooltipContent labelFormatter={formatDate} valueFormatter={response ? latency : integer.format} />} />
      {Object.entries(config).map(([key, series]) => <Area key={key} dataKey={key} stroke={series.color}
        fill={series.color} fillOpacity={0.1} strokeWidth={2} dot={response || data.length === 1 ? { r: 2 } : false} isAnimationActive={false} />)}
    </AreaChart>}
  </ChartContainer>;
}

function HorizontalChart({ data, labelWidth }: { data: { label: string; count: number | null }[]; labelWidth: number }) {
  return <ChartContainer className="h-52" config={{ count: { label: "Count", color: blue } }}>
    <BarChart data={data} layout="vertical" margin={chartMargin} accessibilityLayer>
      <CartesianGrid horizontal={false} strokeDasharray="2 6" stroke="currentColor" className="text-muted-foreground/20" />
      <XAxis type="number" axisLine={false} tickLine={false} allowDecimals={false} tick={chartAxisTick} />
      <YAxis type="category" dataKey="label" width={labelWidth} axisLine={false} tickLine={false} tick={chartAxisTick}
        tickFormatter={(value: string) => value.length > 20 ? `${value.slice(0, 19)}…` : value} />
      <ChartTooltip content={<ChartTooltipContent labelFormatter={label => <span className="block max-w-56 break-words">{label}</span>} />} />
      <Bar dataKey="count" fill={blue} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false} />
    </BarChart>
  </ChartContainer>;
}

function FeedbackChart({ positive, negative }: { positive: number; negative: number }) {
  const data = [{ label: "Positive", count: positive, color: blue }, { label: "Negative", count: negative, color: slate }];
  return <>
    <ChartContainer className="h-48" config={{ count: { label: "Votes", color: blue } }}>
      <PieChart accessibilityLayer>
        <ChartTooltip content={<ChartTooltipContent labelFormatter={() => "Feedback votes"} />} />
        <Pie data={data} dataKey="count" nameKey="label" innerRadius="57%" outerRadius="88%" stroke="none" isAnimationActive={false}>
          {data.map(item => <Cell key={item.label} fill={item.color} />)}
        </Pie>
      </PieChart>
    </ChartContainer>
    <div className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
      {data.map(item => <LegendKey key={item.label} color={item.color}>{item.label} <strong className="text-foreground">{integer.format(item.count)}</strong></LegendKey>)}
    </div>
  </>;
}

function QuestionPanel({ title, description, rows }: { title: string; description: string; rows?: GeoAgentQuestionCount[] }) {
  return <Panel title={title} description={description}>
    {rows?.length ? <HorizontalChart data={rows} labelWidth={128} />
      : <Empty>{rows ? "No repeated questions for this chart in the selected range." : "Question rankings are unavailable."}</Empty>}
  </Panel>;
}
