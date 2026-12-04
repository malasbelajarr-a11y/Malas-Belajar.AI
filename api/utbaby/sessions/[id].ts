const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "");

async function db<T = any>(path: string): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Database UTBABY belum dikonfigurasi di server.");
  }
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      "Content-Type": "application/json",
    },
  });
  const raw = await response.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    throw new Error(String(data?.message || data?.details || data?.hint || `Database mengembalikan HTTP ${response.status}.`));
  }
  return data as T;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).json({ detail: "Method tidak diizinkan." });
  try {
    const id = String(req.query?.id || "");
    if (id !== "mls-utbk-full-2026-11-11") return res.status(404).json({ detail: "Paket UTBABY tidak ditemukan." });
    const rows = await db<any[]>(
      `wacawaci_resources?kind=eq.mentor_tryout&level=eq.mandor&id=eq.${encodeURIComponent(id)}&select=id,title,description,level&limit=1`
    );
    if (!rows.length) return res.status(404).json({ detail: "Paket UTBABY #1 tidak ditemukan pada level MANDOR." });
    const data = JSON.parse(String(rows[0].description || "{}"));
    if (!Array.isArray(data.questions) || data.questions.length !== 160) {
      return res.status(422).json({ detail: "Bank soal UTBABY #1 tidak lengkap. Paket harus berisi 160 soal." });
    }
    return res.status(200).json({
      id: String(data.id || rows[0].id),
      title: String(data.title || rows[0].title || "UTBABY #1"),
      description: String(data.description || ""),
      duration_minutes: Number(data.duration_minutes || 195),
      question_count: 160,
      status: String(data.status || "active"),
      max_score: Number(data.max_score || 800),
      level: "mandor",
      questions: data.questions,
    });
  } catch (error) {
    console.error("UTBABY_SESSION_DETAIL_ERROR", error);
    return res.status(500).json({ detail: error instanceof Error ? error.message : "Paket soal UTBABY gagal dimuat." });
  }
}
