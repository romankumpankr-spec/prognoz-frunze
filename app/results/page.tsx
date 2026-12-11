"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../../lib/supabase/client";

type Participant = { id: string; display_name: string; role: "player" | "admin" };
type Round = { id: string; name: string; sort_order: number };
type Match = { id: string; round_id: string; result_confirmed: boolean };
type SubmittedPrediction = { match_id: string; user_id: string; submitted_at: string | null };
type PredictionPoints = { match_id: string; user_id: string; points: number | null };

type RoundScore = { userId: string; name: string; points: number; place: number };
type RoundSummary = { complete: boolean; matchCount: number; scores: RoundScore[] };

function placeLabel(place: number) {
  if (place === 1) return "1 место";
  if (place === 2) return "2 место";
  if (place === 3) return "3 место";
  return `${place} место`;
}

export default function ResultsPage() {
  const supabase = createClient();
  const router = useRouter();
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [summaries, setSummaries] = useState<Record<string, RoundSummary>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }

    const [profilesQ, roundsQ, matchesQ, predictionsQ, resultsQ] = await Promise.all([
      supabase.from("profiles").select("id,display_name,role").order("display_name"),
      supabase.from("rounds").select("id,name,sort_order").order("sort_order"),
      supabase.from("matches").select("id,round_id,result_confirmed"),
      supabase.from("predictions").select("match_id,user_id,submitted_at").not("submitted_at", "is", null),
      supabase.from("prediction_results").select("match_id,user_id,points"),
    ]);

    const problems = [profilesQ.error, roundsQ.error, matchesQ.error, predictionsQ.error, resultsQ.error].filter(Boolean);
    if (problems.length) {
      setError(problems.map(item => item?.message).join(" · "));
      setLoading(false);
      return;
    }

    const submittedRows = (predictionsQ.data ?? []) as SubmittedPrediction[];
    const activeParticipantIds = new Set(submittedRows.map(row => row.user_id));
    const players = (profilesQ.data ?? []).filter((item: Participant) => activeParticipantIds.has(item.id)) as Participant[];
    const roundList = (roundsQ.data ?? []) as Round[];
    const matchList = (matchesQ.data ?? []) as Match[];
    const submitted = (predictionsQ.data ?? []) as SubmittedPrediction[];
    const pointRows = (resultsQ.data ?? []) as PredictionPoints[];
    const pointsByPrediction = new Map(pointRows.map(row => [row.match_id + ":" + row.user_id, row.points]));
    const board = submitted.map(row => ({ ...row, points: pointsByPrediction.get(row.match_id + ":" + row.user_id) ?? null }));
    const nextSummaries: Record<string, RoundSummary> = {};

    for (const round of roundList) {
      const roundMatches = matchList.filter(match => match.round_id === round.id);
      const matchIds = new Set(roundMatches.map(match => match.id));
      const complete = roundMatches.length > 0 && roundMatches.every(match => match.result_confirmed);
      const scores: RoundScore[] = [];

      if (complete) {
        for (const player of players) {
          const playerRows = board.filter(row => matchIds.has(row.match_id) && row.user_id === player.id);
          const uniqueRows = new Map(playerRows.map(row => [row.match_id, row]));
          if (uniqueRows.size !== roundMatches.length) continue;
          const rows = Array.from(uniqueRows.values());
          if (rows.some(row => row.points === null || row.points === undefined)) continue;
          scores.push({
            userId: player.id,
            name: player.display_name,
            points: rows.reduce((sum, row) => sum + Number(row.points), 0),
            place: 0,
          });
        }
        scores.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "ru"));
        let previousPoints: number | null = null;
        let currentPlace = 0;
        scores.forEach((score, index) => {
          if (previousPoints !== score.points) currentPlace = index + 1;
          score.place = currentPlace;
          previousPoints = score.points;
        });
      }
      nextSummaries[round.id] = { complete, matchCount: roundMatches.length, scores };
    }

    setParticipants(players);
    setRounds(roundList);
    setSummaries(nextSummaries);
    setLoading(false);
  }

  useEffect(() => { load(); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totals = participants.map(player => {
    const completedScores = rounds.flatMap(round => (summaries[round.id]?.scores ?? []).filter(score => score.userId === player.id));
    return { ...player, total: completedScores.reduce((sum, score) => sum + score.points, 0), counted: completedScores.length };
  }).sort((a, b) => Number(b.counted > 0) - Number(a.counted > 0) || b.total - a.total || a.display_name.localeCompare(b.display_name, "ru"));

  let overallPlace = 0;
  let previousTotal: number | null = null;
  const rankedTotals = totals.map((player, index) => {
    if (player.counted > 0) {
      if (previousTotal !== player.total) overallPlace = index + 1;
      previousTotal = player.total;
    }
    return { ...player, place: player.counted > 0 ? overallPlace : null };
  });

  return (
    <main className="page">
      <div className="container">
        <header className="header">
          <div className="logo">ПРОГНОЗ<span>-ФРУНЗЕ</span></div>
          <button className="text-button" onClick={() => router.push("/dashboard")}>← К прогнозам</button>
        </header>

        <section className="card results-intro">
          <span className="eyebrow">🏆 СТАТИСТИКА СЕЗОНА</span>
          <h1>Итоги всех туров</h1>
          <p>В одной таблице — место каждого участника и набранные очки за каждый завершённый тур. Победители отмечены кубком.</p>
          <button className="results-refresh" onClick={load} disabled={loading}>{loading ? "Обновляем…" : "↻ Обновить таблицу"}</button>
        </section>

        {error && <section className="card results-message">Не удалось загрузить результаты: {error}</section>}
        {loading ? <section className="card results-message">Загружаем итоги туров…</section> : !rounds.length ? <section className="card results-message">Туры ещё не добавлены.</section> : (
          <section className="card results-table-card">
            <div className="results-table-hint">На телефоне таблицу можно прокручивать по горизонтали.</div>
            <div className="results-table-scroll">
              <table className="results-table">
                <thead>
                  <tr>
                    <th className="results-sticky-col results-player-head">Участник</th>
                    {rounds.map(round => {
                      const summary = summaries[round.id];
                      const winners = summary?.scores.filter(score => score.place === 1).map(score => score.name) ?? [];
                      return <th key={round.id}>
                        <span>{round.name}</span>
                        {summary?.complete ? <small>🏆 {winners.length ? winners.join(", ") : "Нет победителя"}</small> : <small>Ещё идёт</small>}
                      </th>;
                    })}
                    <th className="results-total-head">Итого</th>
                  </tr>
                </thead>
                <tbody>
                  {rankedTotals.map(player => (
                    <tr key={player.id}>
                      <th className="results-sticky-col results-player-name">
                        <span>{player.place ? `#${player.place}` : "—"}</span>
                        <b>{player.display_name}</b>
                      </th>
                      {rounds.map(round => {
                        const summary = summaries[round.id];
                        const score = summary?.scores.find(item => item.userId === player.id);
                        return <td key={round.id}>
                          {!summary?.complete ? <span className="results-pending">—</span> : score ? (
                            <span className={score.place === 1 ? "results-cell-winner" : "results-cell-score"}>
                              {score.place === 1 && <strong>🏆 </strong>}
                              <b>{placeLabel(score.place)}</b>
                              <small>{score.points} очк.</small>
                            </span>
                          ) : <span className="results-pending">Не участвовал</span>}
                        </td>;
                      })}
                      <td className="results-total-cell">
                        <b>{player.counted ? player.total : "—"}</b>
                        <small>{player.counted ? "очков" : "нет итогов"}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="results-legend"><span>🏆 — победитель тура</span><span>Место рассчитывается по сумме очков за все матчи тура.</span><span>При равенстве очков участники делят место.</span></div>
          </section>
        )}
      </div>
    </main>
  );
}
