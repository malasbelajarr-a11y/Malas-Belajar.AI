import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabaseConfigured, supabaseRequest } from "../../_lib/supabase.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return res.status(405).json({ detail: "Method not allowed" });
  if (!supabaseConfigured()) return res.status(503).json({ detail: "Koneksi database UTBABY belum aktif di Vercel." });
  try {
    const rows = await supabaseRequest<any[]>("wacawaci_resources?kind=eq.mentor_tryout&select=id,title,description,level,created_at&order=created_at.desc");
    const sessions = rows.map((row) => {
      try {
        const data = JSON.parse(String(row.description || "{}"));
        const { questions, ...summary } = data;
        return { ...summary, id: row.id, title: row.title || data.title, question_count: Array.isArray(questions) ? questions.length : Number(data.question_count || 0) };
      } catch { return null; }
    }).filter(Boolean);
    return res.status(200).json(sessions);
  } catch (error) {
    console.error("UTBABY_SESSIONS_LIST_ERROR", error);
    return res.status(500).json({ detail: error instanceof Error ? error.message : "Gagal mengambil daftar UTBABY." });
  }
}
