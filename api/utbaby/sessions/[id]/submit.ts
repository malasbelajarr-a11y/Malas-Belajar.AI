const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_SERVICE_ROLE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "");

async function db<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new Error("Database UTBABY belum dikonfigurasi di server.");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const raw = await response.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) throw new Error(String(data?.message || data?.details || data?.hint || `Database mengembalikan HTTP ${response.status}.`));
  return data as T;
}

function bodyOf(req: any) {
  if (!req.body) return {};
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  return req.body;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") return res.status(405).json({ detail: "Method tidak diizinkan." });
  try {
    const id = String(req.query?.id || "");
    if (id !== "mls-utbk-full-2026-11-11") return res.status(404).json({ detail: "Paket UTBABY tidak ditemukan." });
    const rows = await db<any[]>(
      `wacawaci_resources?kind=eq.mentor_tryout&level=eq.mandor&id=eq.${encodeURIComponent(id)}&select=id,title,description,level&limit=1`
    );
    if (!rows.length) return res.status(404).json({ detail: "Paket UTBABY #1 tidak ditemukan." });
    const test = JSON.parse(String(rows[0].description || "{}"));
    if (!Array.isArray(test.questions) || test.questions.length !== 160) return res.status(422).json({ detail: "Bank soal tidak lengkap." });
    const body = bodyOf(req);
    const answers = body.answers && typeof body.answers === "object" ? body.answers : {};
    const total = test.questions.length;
    let correct = 0;
    const responses = test.questions.map((question: any) => {
      const isCorrect = answers[question.id] !== undefined && Number(answers[question.id]) === Number(question.correct_option);
      if (isCorrect) correct++;
      return {
        a: Math.max(0.5, Math.min(2.5, Number(question.irt_discrimination) || 1.2)),
        b: Math.max(-2, Math.min(2, Number(question.irt_difficulty) || 0)),
        u: isCorrect ? 1 : 0,
      };
    });
    let theta = 0;
    for (let iteration = 0; iteration < 40; iteration++) {
      let gradient = -theta, information = 1;
      for (const item of responses) {
        const z = 1.7 * item.a * (theta - item.b);
        const probability = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
        gradient += 1.7 * item.a * (item.u - probability);
        information += (1.7 * item.a) * (1.7 * item.a) * probability * (1 - probability);
      }
      const step = gradient / information;
      theta = Math.max(-3, Math.min(3, theta + step));
      if (Math.abs(step) < 0.00001) break;
    }
    const score = Math.max(200, Math.min(800, Math.round(500 + 100 * theta)));
    const participant = String(body.participant || "Siswa Malas Belajar").slice(0, 80);
    const saved = await db<any[]>("utbaby_attempts", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify([{ session_id: id, participant, score, correct, total, theta_estimate: Number(theta.toFixed(3)) }]),
    });
    const savedId = saved?.[0]?.id;
    const board = await db<any[]>(
      `utbaby_attempts?session_id=eq.${encodeURIComponent(id)}&select=id,score,created_at&order=score.desc,created_at.asc`
    );
    const index = board.findIndex((row: any) => row.id === savedId);
    return res.status(200).json({
      session_id: id, participant, score, correct, total,
      percentile: 0, rank: index >= 0 ? index + 1 : 0,
      theta_estimate: Number(theta.toFixed(3)),
      irt_note: "Estimasi kemampuan 2PL-MAP menggunakan parameter butir sementara. Skor ini simulasi MalBel, bukan skor resmi atau prediksi SNPMB.",
    });
  } catch (error) {
    console.error("UTBABY_SUBMIT_ERROR", error);
    return res.status(500).json({ detail: error instanceof Error ? error.message : "Jawaban UTBABY gagal dinilai." });
  }
}
