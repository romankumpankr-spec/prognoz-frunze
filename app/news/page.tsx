"use client";

import { FormEvent, useEffect, useState } from "react";
import { createClient } from "../../lib/supabase/client";
import { useRouter } from "next/navigation";

type Article = {
  id: string; title: string; category: string; excerpt: string | null; content: string;
  round_number: number | null; winner_name: string | null; published: boolean; created_at: string;
  author_id: string | null; author_name: string | null;
};

const empty = { title: "", category: "Итоги тура", excerpt: "", content: "", round_number: "", winner_name: "" };

export default function NewsPage() {
  const supabase = createClient();
  const router = useRouter();
  const [articles, setArticles] = useState<Article[]>([]);
  const [admin, setAdmin] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [authorName, setAuthorName] = useState("Участник");
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [status, setStatus] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [voterId, setVoterId] = useState("");
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [likedArticles, setLikedArticles] = useState<Set<string>>(new Set());

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    setUserId(user?.id ?? null);
    if (user) {
      const { data: profile } = await supabase.from("profiles").select("role, display_name").eq("id", user.id).single();
      setAdmin(profile?.role === "admin");
      setAuthorName(profile?.display_name || user.email?.split("@")[0] || "Участник");
    } else {
      setAdmin(false);
    }
    const { data, error } = await supabase.from("prognosticator_news").select("*").order("created_at", { ascending: false });
    if (error) setStatus("Не удалось загрузить публикации.");
    else setArticles((data ?? []) as Article[]);
  }

  useEffect(() => {
    let id = window.localStorage.getItem("prognoz-frunze-news-voter");
    if (!id) {
      id = window.crypto.randomUUID();
      window.localStorage.setItem("prognoz-frunze-news-voter", id);
    }
    setVoterId(id);
  }, []);

  async function loadLikes(id: string) {
    const { data } = await supabase.from("prognosticator_news_likes").select("article_id, voter_id");
    const counts: Record<string, number> = {};
    const liked = new Set<string>();
    for (const row of data ?? []) {
      counts[row.article_id] = (counts[row.article_id] ?? 0) + 1;
      if (row.voter_id === id) liked.add(row.article_id);
    }
    setLikeCounts(counts);
    setLikedArticles(liked);
  }

  useEffect(() => {
    if (!voterId) return;
    load();
    loadLikes(voterId);
  }, [voterId]);

  async function likeArticle(articleId: string) {
    if (!voterId || likedArticles.has(articleId)) return;
    const { error } = await supabase.from("prognosticator_news_likes").insert({ article_id: articleId, voter_id: voterId });
    if (!error) {
      setLikedArticles(previous => new Set(previous).add(articleId));
      setLikeCounts(previous => ({ ...previous, [articleId]: (previous[articleId] ?? 0) + 1 }));
    } else {
      await loadLikes(voterId);
    }
  }

  function editArticle(a: Article) {
    setEditing(a.id);
    setForm({ title: a.title, category: a.category, excerpt: a.excerpt ?? "", content: a.content, round_number: a.round_number?.toString() ?? "", winner_name: a.winner_name ?? "" });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form.title.trim() || !form.content.trim() || !userId) return;
    const payload = {
      title: form.title.trim(), category: form.category, excerpt: form.excerpt.trim() || null,
      content: form.content.trim(), round_number: form.round_number ? Number(form.round_number) : null,
      winner_name: form.winner_name.trim() || null, updated_at: new Date().toISOString()
    };
    const result = editing
      ? await supabase.from("prognosticator_news").update(payload).eq("id", editing)
      : await supabase.from("prognosticator_news").insert({ ...payload, author_id: userId, author_name: authorName, published: false });
    setStatus(result.error ? "Не удалось сохранить. Проверьте права доступа." : (editing ? "Изменения сохранены." : "Публикация отправлена на модерацию администратору."));
    if (!result.error) { setForm(empty); setEditing(null); setShowForm(false); await load(); }
  }

  async function remove(id: string) {
    if (!confirm("Удалить эту публикацию?")) return;
    const { error } = await supabase.from("prognosticator_news").delete().eq("id", id);
    setStatus(error ? "Не удалось удалить публикацию." : "Публикация удалена.");
    await load();
  }

  async function togglePublished(a: Article) {
    const { error } = await supabase.from("prognosticator_news").update({ published: !a.published, updated_at: new Date().toISOString() }).eq("id", a.id);
    setStatus(error ? "Не удалось изменить статус." : (a.published ? "Публикация скрыта." : "Публикация опубликована."));
    await load();
  }

  return <main className="page"><div className="container">
    <header className="header"><div className="logo">ПРОГНОЗ<span>-ФРУНЗЕ</span></div><button className="badge" onClick={() => router.push("/dashboard")} style={{ background: "none", border: 0, cursor: "pointer" }}>← В кабинет</button></header>
    <section style={{ padding: "26px 0 18px" }}>
      <div className="badge">📰 ГОЛОС НАШЕГО КОНКУРСА</div>
      <h1 style={{ margin: "10px 0 8px" }}>Пресс-центр прогнозистов</h1>
      <p className="badge" style={{ maxWidth: 720, lineHeight: 1.7 }}>Здесь живёт жизнь нашего турнира: итоги туров, поздравления победителям, громкие сенсации, прогнозы и новости из-за кулис.</p>
      {userId && <button className="cta" onClick={() => { setShowForm(!showForm); setEditing(null); setForm(empty); }} style={{ border: 0, cursor: "pointer", marginTop: 16 }}>{showForm ? "Закрыть редактор" : "＋ Предложить публикацию"}</button>}
      {!userId && <p className="badge" style={{ marginTop: 12 }}>Войдите в аккаунт, чтобы предложить свою публикацию.</p>}
    </section>

    {userId && showForm && <form className="card form" onSubmit={save} style={{ margin: "10px 0 24px", display: "grid", gap: 12 }}>
      <h2 style={{ margin: 0 }}>{editing ? "Редактировать публикацию" : "Новая публикация"}</h2>
      <p className="badge" style={{ margin: 0 }}>Автор: {authorName}. После отправки материал попадёт администратору на проверку.</p>
      <select className="input" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
        <option>Итоги тура</option><option>Победитель тура</option><option>Новости конкурса</option><option>Поздравление</option><option>Анонс</option><option>Особое мнение</option>
      </select>
      <input className="input" placeholder="Заголовок публикации" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} required />
      <input className="input" placeholder="Краткий анонс (появится в карточке)" value={form.excerpt} onChange={e => setForm({ ...form, excerpt: e.target.value })} />
      <textarea className="input" rows={8} placeholder="Текст публикации. Можно писать абзацами." value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} required style={{ resize: "vertical", minHeight: 170 }} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <input className="input" type="number" min="1" placeholder="Номер тура (необязательно)" value={form.round_number} onChange={e => setForm({ ...form, round_number: e.target.value })} />
        <input className="input" placeholder="Победитель тура (необязательно)" value={form.winner_name} onChange={e => setForm({ ...form, winner_name: e.target.value })} />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="cta" type="submit" style={{ border: 0, cursor: "pointer", marginTop: 0 }}>{editing ? "Сохранить изменения" : "Отправить на модерацию"}</button>
        <button type="button" className="badge" onClick={() => { setShowForm(false); setEditing(null); setForm(empty); }} style={{ background: "none", cursor: "pointer" }}>Отмена</button>
      </div>
    </form>}

    {status && <p className="badge" style={{ marginBottom: 16 }}>{status}</p>}
    {articles.length === 0 ? <section className="card" style={{ textAlign: "center", padding: 36 }}><div style={{ fontSize: 38 }}>📰</div><h2>Первый выпуск скоро выйдет!</h2><p className="badge">Здесь появятся новости турнира, итоги туров и поздравления победителям.</p></section> :
      <section style={{ display: "grid", gap: 14 }}>
        {articles.map((a, i) => {
          const isOwner = !!userId && a.author_id === userId;
          const canEdit = admin || (isOwner && !a.published);
          return <article className="card" key={a.id} style={{ padding: 20, opacity: a.published ? 1 : .72, border: i === 0 ? "1px solid var(--accent, #b88a42)" : undefined }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
              <span className="badge">{a.category}{a.round_number ? ` · ${a.round_number} тур` : ""}</span>
              <span className="badge">{new Date(a.created_at).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" })}</span>
            </div>
            <h2 style={{ margin: "14px 0 8px", fontSize: 22 }}>{a.title}</h2>
            {a.author_name && <p className="badge" style={{ margin: "0 0 8px" }}>Автор: {a.author_name}</p>}
            {a.winner_name && <div style={{ padding: "10px 12px", borderRadius: 12, background: "rgba(210,170,90,.12)", margin: "10px 0", fontWeight: 700 }}>🏆 Герой тура: {a.winner_name}</div>}
            {a.excerpt && <p style={{ lineHeight: 1.65, opacity: .85 }}>{a.excerpt}</p>}
            {a.title.includes("6-й тур Лиги чемпионов") && <img src="https://github.com/user-attachments/assets/40811909-caf0-48d9-88d6-111a966637d3" alt="6-й тур Лиги чемпионов: битва прогнозистов" style={{ display: "block", width: "100%", height: "auto", borderRadius: 14, margin: "14px 0", objectFit: "contain" }} />}
            {expanded === a.id && <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.8, marginTop: 14 }}>{a.content}</div>}
            {a.published && <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16 }}>
              <button
                className="badge"
                onClick={() => likeArticle(a.id)}
                disabled={likedArticles.has(a.id)}
                aria-label={likedArticles.has(a.id) ? "Вам нравится эта статья" : "Нравится эта статья"}
                style={{ cursor: likedArticles.has(a.id) ? "default" : "pointer", background: likedArticles.has(a.id) ? "rgba(210,170,90,.18)" : "none", border: "1px solid var(--accent, #b88a42)", padding: "8px 14px", opacity: likedArticles.has(a.id) ? 1 : .9 }}
              >{likedArticles.has(a.id) ? "♥ Нравится" : "♡ Нравится"} · {likeCounts[a.id] ?? 0}</button>
            </div>}
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 14 }}>
              <button className="badge" onClick={() => setExpanded(expanded === a.id ? null : a.id)} style={{ cursor: "pointer", background: "none" }}>{expanded === a.id ? "Свернуть ↑" : "Читать полностью →"}</button>
              {canEdit && <><button className="badge" onClick={() => editArticle(a)} style={{ cursor: "pointer", background: "none" }}>✎ Изменить</button>{admin && <><button className="badge" onClick={() => togglePublished(a)} style={{ cursor: "pointer", background: "none" }}>{a.published ? "Скрыть" : "Опубликовать"}</button><button className="badge" onClick={() => remove(a.id)} style={{ cursor: "pointer", background: "none" }}>Удалить</button></>}{!a.published && <span className="badge">{admin ? "Ожидает модерации" : "На модерации"}</span>}</>}
            </div>
          </article>;
        })}
      </section>}
    <p className="badge" style={{ marginTop: 26, textAlign: "center" }}>ПРОГНОЗ-ФРУНЗЕ · Здесь пишется история нашего турнира ⚽</p>
  </div></main>;
}
