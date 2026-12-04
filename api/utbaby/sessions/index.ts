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
    const rows = await db<any[]>(
      "wacawaci_resources?kind=eq.mentor_tryout&level=eq.mandor&select=id,title,description,level&order=created_at.desc"
    );
    const sessions = rows.map((row: any) => {
      const data = JSON.parse(String(row.description || "{}"));
      if (!Array.isArray(data.questions)) throw new Error(`Paket ${row.id} tidak memiliki daftar soal yang valid.`);
      return {
        id: String(data.id || row.id),
        title: String(data.title || row.title || "UTBABY"),
        description: String(data.description || ""),
        duration_minutes: Number(data.duration_minutes || 195),
        question_count: Number(data.question_count || data.questions.length),
        status: String(data.status || "active"),
        max_score: Number(data.max_score || 800),
        level: "mandor",
      };
    }).filter((session: any) => session.id === "mls-utbk-full-2026-11-11");
    return res.status(200).json(sessions);
  } catch (error) {
    console.error("UTBABY_SESSIONS_LIST_ERROR", error);
    return res.status(500).json({ detail: error instanceof Error ? error.message : "Daftar UTBABY gagal dimuat." });
  }
}
