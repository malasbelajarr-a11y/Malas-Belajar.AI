import { supabaseConfigured, supabaseRequest } from "../../_lib/supabase.ts";

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).json({ detail: "Method tidak diizinkan." });
  try {
    const id = String(req.query?.id || "");
    if (!id) return res.status(400).json({ detail: "ID paket wajib diisi." });
    if (!supabaseConfigured()) return res.status(503).json({ detail: "Database UTBABY belum terhubung." });
    const rows = await supabaseRequest<any[]>(`wacawaci_resources?kind=eq.mentor_tryout&id=eq.${encodeURIComponent(id)}&select=id,title,description,level&limit=1`);
    if (!rows.length) return res.status(404).json({ detail: "Paket UTBABY tidak ditemukan." });
    let data: any = {};
    try { data = JSON.parse(String(rows[0].description || "{}")); } catch {}
    if (!Array.isArray(data.questions)) return res.status(422).json({ detail: "Data soal UTBABY tidak valid." });
    return res.status(200).json({
      id: String(data.id || rows[0].id),
      title: String(data.title || rows[0].title || "UTBABY"),
      description: String(data.description || ""),
      duration_minutes: Number(data.duration_minutes || 195),
      question_count: Number(data.question_count || data.questions.length),
      status: String(data.status || "active"),
      max_score: Number(data.max_score || 1000),
      level: String(data.level || rows[0].level || "all"),
      questions: data.questions,
    });
  } catch (error) {
    console.error("UTBABY_SESSION_DETAIL_ERROR", error);
    return res.status(500).json({ detail: error instanceof Error ? error.message : "Paket soal UTBABY gagal dimuat." });
  }
}
