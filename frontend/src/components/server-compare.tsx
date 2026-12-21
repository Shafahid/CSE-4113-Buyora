"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import { useWorkspace, download } from "@/lib/store";
import { simulationApi } from "@/lib/simulation-api";
import { useRemote } from "@/lib/use-remote";
import { score } from "@/lib/analytics-view";
import { ButtonLink, EmptyState, Field, Notice, PageHeading } from "./ui";
import { FeatureError, TextList } from "./analysis-ui";

function ComparisonResult({ first, second }: { first: string; second: string }) {
  const load = useCallback(() => simulationApi.compareReports(first, second), [first, second]);
  const remote = useRemote(`${first}/${second}`, load); const data = remote.data;
  return <><FeatureError message={remote.error} retry={remote.refresh} />{remote.loading && <p role="status">Comparing completed reports…</p>}{data && <>
    <Notice>{data.simulation_label}<br />{data.score_definition}</Notice><TextList title="Comparison notes" items={data.comparison_notes} />
    <div className="feature-grid">{data.reports.map((report, index) => <section className="panel" key={report.id}><h2>{report.title}</h2><p>{report.persona_count} selected · {data.completed_counts[index]} completed perspectives</p><p>Scoring: {data.rules_versions[index]}<br />Prompt: {data.prompt_versions[index] || "Not recorded"}</p><p>Overall score: {score(report.overall_score)} / 100</p><Link href={`/reports/${report.id}`} className="text-link">Open saved report</Link></section>)}</div>
    <section className="panel feature-section"><h2>Score comparison</h2><p>Persona count difference: {data.persona_count_difference}. Overall score change: {score(data.overall_score_difference)} points.</p><div className="feature-table-wrap" role="region" aria-label="Scrollable results table" tabIndex={0}><table className="feature-table"><caption>Second report minus first report. Different audiences or scoring versions can affect scores.</caption><thead><tr><th>Dimension</th><th>First</th><th>Second</th><th>Change (points)</th></tr></thead><tbody>{data.dimensions.map((dimension) => <tr key={dimension.dimension}><th scope="row">{dimension.dimension}</th><td>{score(dimension.values[first])}</td><td>{score(dimension.values[second])}</td><td>{score(dimension.difference)}</td></tr>)}</tbody></table></div></section>
    <button className="button secondary" onClick={() => download("buyora-comparison.json", JSON.stringify(data, null, 2))}>Export comparison</button>
  </>}</>;
}
export function ServerCompare() {
  const { data: { reports }, runs } = useWorkspace(); const [firstId, setFirst] = useState(""); const [secondId, setSecond] = useState("");
  const complete = reports.filter((report) => report.source === "server" && runs.some((run) => run.id === report.id && run.status === "completed"));
  const first = complete.find((report) => report.id === firstId)?.id ?? complete[0]?.id;
  const second = complete.find((report) => report.id === secondId)?.id ?? complete[1]?.id;
  return <><PageHeading eyebrow="Compare reports" title="See how your simulations differ." description="Compare saved results with their persona counts and scoring methodology." />
    {complete.length < 2 ? <EmptyState title="Two completed reports are needed" description="Only fully completed reports can be compared. Partial and failed reports remain available in history."><ButtonLink href="/history">View simulation history</ButtonLink></EmptyState> : <>
      <div className="feature-grid feature-section">{[{ label: "First simulation", value: first, set: setFirst }, { label: "Second simulation", value: second, set: setSecond }].map((field) => <Field key={field.label} label={field.label}><select value={field.value} onChange={(event) => field.set(event.target.value)}>{complete.map((report) => <option key={report.id} value={report.id}>{report.title} — {new Date(report.createdAt).toLocaleString()} — {report.id.slice(0, 8)}</option>)}</select></Field>)}</div>
      {first && second && (first === second ? <Notice tone="warning">Choose two different simulations.</Notice> : <ComparisonResult key={`${first}/${second}`} first={first} second={second} />)}
    </>}
  </>;
}
