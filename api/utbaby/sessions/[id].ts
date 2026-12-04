import type { VercelRequest, VercelResponse } from "@vercel/node";
import { supabaseConfigured, supabaseRequest } from "../../_lib/supabase.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") return res.status(405).json({ detail: "Method not allowed" });
  if (!supabaseConfigured()) return res.status(503).json({ detail: "Koneksi database UTBABY belum aktif di Vercel." });
  const id = String(req.query.id || "");
  if (!id) return res.status(400).json({ detail: "ID sesi UTBABY tidak ditemukan." });
  try {
    const rows = await supabaseRequest<any[]>(`wacawaci_resources?kind=eq.mentor_tryout&id=eq.${encodeURIComponent(id)}&select=*&limit=1`);
    if (!rows.length) return res.status(404).json({ detail: "Paket UTBABY tidak ditemukan di database.", session_id: id });
    const data = JSON.parse(String(rows[0].description || "{}"));
    if (!Array.isArray(data.questions)) return res.status(422).json({ detail: "Paket UTBABY belum memiliki daftar soal yang valid." });
    return res.status(200).json({ ...data, id: rows[0].id, title: rows[0].title || data.title, question_count: data.questions.length });
  } catch (error) {
    console.error("UTBABY_DETAIL_ERROR", error);
    return res.status(500).json({ detail: error instanceof Error ? error.message : "Gagal mengambil paket UTBABY." });
  }
}
