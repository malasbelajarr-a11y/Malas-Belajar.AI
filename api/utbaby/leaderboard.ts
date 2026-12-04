const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "");

async function db<T = any>(path: string): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error("Database UTBABY belum dikonfigurasi di server.");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json" },
  });
  const raw = await response.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) throw new Error(String(data?.message || data?.details || data?.hint || `Database mengembalikan HTTP ${response.status}.`));
  return data as T;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).json({ detail: "Method tidak diizinkan." });
  try {
    const sessionId = String(req.query?.session_id || "");
    if (sessionId !== "mls-utbk-full-2026-11-11") return res.status(400).json({ detail: "session_id tidak valid." });
    const rows = await db<any[]>(
      `utbaby_attempts?session_id=eq.${encodeURIComponent(sessionId)}&select=participant,score,correct,total,created_at&order=score.desc,created_at.asc&limit=50`
    );
    return res.status(200).json(rows.map((row: any, index: number) => ({
      rank: index + 1, participant: row.participant, score: row.score, correct: row.correct, total: row.total,
      submitted_at: row.created_at,
    })));
  } catch (error) {
    console.error("UTBABY_LEADERBOARD_ERROR", error);
    return res.status(500).json({ detail: error instanceof Error ? error.message : "Peringkat UTBABY gagal dimuat." });
  }
}
