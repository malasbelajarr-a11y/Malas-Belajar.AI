import { supabaseConfigured, supabaseRequest } from "../../_lib/supabase.ts";

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).json({ detail: "Method tidak diizinkan." });
  try {
    if (!supabaseConfigured()) return res.status(503).json({ detail: "Database UTBABY belum terhubung." });
    const rows = await supabaseRequest<any[]>("wacawaci_resources?kind=eq.mentor_tryout&select=id,title,description,url,is_public,created_at,level&order=created_at.desc");
    const sessions = rows.map((row: any) => {
      let data: any = {};
      try { data = JSON.parse(String(row.description || "{}")); } catch {}
      return {
        id: String(data.id || row.id),
        title: String(data.title || row.title || "UTBABY"),
        description: String(data.description || ""),
        duration_minutes: Number(data.duration_minutes || 195),
        question_count: Number(data.question_count || (Array.isArray(data.questions) ? data.questions.length : 0)),
        status: String(data.status || "active"),
        max_score: Number(data.max_score || 1000),
        level: String(data.level || row.level || "all"),
      };
    });
    const requestedLevel = String(req.query?.level || "").toLowerCase();
    const visibleSessions = requestedLevel
      ? sessions.filter((session: any) => session.level === requestedLevel || session.level === "all")
      : sessions;
    return res.status(200).json(visibleSessions);
  } catch (error) {
    console.error("UTBABY_SESSIONS_LIST_ERROR", error);
    return res.status(500).json({ detail: error instanceof Error ? error.message : "Daftar UTBABY gagal dimuat." });
  }
}
