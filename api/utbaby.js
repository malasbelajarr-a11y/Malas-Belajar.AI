const SESSION_ID = "mls-utbk-full-2026-11-11";
const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SERVICE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "");

async function db(path, init = {}) {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    throw new Error("Database UTBABY belum terhubung di Vercel.");
  }
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    throw new Error(String(data?.message || data?.details || data?.hint || `Database gagal (HTTP ${response.status}).`));
  }
  return data;
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return req.body;
}

function parseDescription(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return null; }
  }
  return null;
}

async function getPackage() {
  const rows = await db(
    `wacawaci_resources?kind=eq.mentor_tryout&id=eq.${encodeURIComponent(SESSION_ID)}&select=id,title,description,level&limit=1`
  );
  if (!Array.isArray(rows) || rows.length !== 1) {
    const error = new Error("Paket UTBABY #1 belum ditemukan di database.");
    error.status = 404;
    throw error;
  }
  const row = rows[0];
  const payload = parseDescription(row.description);
  if (String(row.level || "").toLowerCase() !== "mandor" ||
      !payload || !Array.isArray(payload.questions) ||
      payload.questions.length !== 160) {
    const error = new Error("Paket UTBABY #1 belum valid: harus level MANDOR dan berisi 160 soal.");
    error.status = 422;
    throw error;
  }
  const badQuestion = payload.questions.find((question) =>
    !Array.isArray(question.options) || question.options.length !== 5 ||
    !Number.isInteger(Number(question.correct_option)) ||
    Number(question.correct_option) < 0 || Number(question.correct_option) > 4 ||
    String(question.answer ?? "") !== String(question.options[Number(question.correct_option)])
  );
  if (badQuestion) {
    const error = new Error(`Validasi bank soal gagal pada ${badQuestion.id || "salah satu soal"}.`);
    error.status = 422;
    throw error;
  }
  return {
    row,
    payload,
    summary: {
      id: SESSION_ID,
      title: String(row.title || payload.title || "UTBABY #1 — ADVANCED"),
      description: "Simulasi UTBK 7 subtes · 160 soal · paket latihan orisinal MalBel.",
      duration_minutes: Number(payload.duration_minutes || 195),
      question_count: 160,
      status: String(payload.status || "active"),
      max_score: Number(payload.max_score || 800),
      level: "mandor",
    },
  };
}

function calculateAbility(questions, answers) {
  let correct = 0;
  const responseItems = questions.map((question) => {
    const isCorrect =
      answers && Object.prototype.hasOwnProperty.call(answers, question.id) &&
      Number(answers[question.id]) === Number(question.correct_option);
    if (isCorrect) correct += 1;
    return {
      a: Math.max(0.5, Math.min(2.5, Number(question.irt_discrimination) || 1.2)),
      b: Math.max(-2, Math.min(2, Number(question.irt_difficulty) || 0)),
      u: isCorrect ? 1 : 0,
    };
  });

  let theta = 0;
  for (let iteration = 0; iteration < 40; iteration += 1) {
    let gradient = -theta;
    let information = 1;
    for (const item of responseItems) {
      const z = 1.7 * item.a * (theta - item.b);
      const probability = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
      gradient += 1.7 * item.a * (item.u - probability);
      information += (1.7 * item.a) ** 2 * probability * (1 - probability);
    }
    const step = gradient / information;
    theta = Math.max(-3, Math.min(3, theta + step));
    if (Math.abs(step) < 0.00001) break;
  }

  return {
    correct,
    theta: Number(theta.toFixed(3)),
    score: Math.max(200, Math.min(800, Math.round(500 + 100 * theta))),
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const action = String(req.query?.action || "");
  try {
    if (req.method === "GET" && action === "sessions") {
      if (String(req.query?.level || "").toLowerCase() !== "mandor") {
        return res.status(200).json([]);
      }
      const { summary } = await getPackage();
      return res.status(200).json([summary]);
    }

    if (req.method === "GET" && action === "detail") {
      if (String(req.query?.level || "mandor").toLowerCase() !== "mandor") {
        return res.status(403).json({ detail: "UTBABY #1 khusus level MANDOR." });
      }
      if (String(req.query?.id || "") !== SESSION_ID) {
        return res.status(404).json({ detail: "Paket UTBABY tidak ditemukan." });
      }
      const { payload, summary } = await getPackage();
      return res.status(200).json({ ...summary, questions: payload.questions });
    }

    if (req.method === "GET" && action === "leaderboard") {
      const sessionId = String(req.query?.session_id || "");
      if (sessionId !== SESSION_ID) return res.status(400).json({ detail: "ID sesi UTBABY tidak valid." });
      const rows = await db(
        `utbaby_attempts?session_id=eq.${encodeURIComponent(SESSION_ID)}&select=id,participant,score,correct,total,created_at&order=score.desc,created_at.asc&limit=50`
      );
      return res.status(200).json((Array.isArray(rows) ? rows : []).map((row, index) => ({
        rank: index + 1,
        participant: row.participant,
        score: row.score,
        correct: row.correct,
        total: row.total,
        submitted_at: row.created_at,
      })));
    }

    if (req.method === "POST" && action === "submit") {
      if (String(req.query?.id || "") !== SESSION_ID) {
        return res.status(404).json({ detail: "Paket UTBABY tidak ditemukan." });
      }
      const { payload } = await getPackage();
      const body = parseBody(req);
      const answers = body.answers && typeof body.answers === "object" ? body.answers : {};
      const { correct, theta, score } = calculateAbility(payload.questions, answers);
      const participant = String(body.participant || "Siswa Malas Belajar").slice(0, 80);

      const saved = await db("utbaby_attempts", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify([{
          session_id: SESSION_ID,
          participant,
          score,
          correct,
          total: payload.questions.length,
          theta_estimate: theta,
        }]),
      });
      const savedId = saved?.[0]?.id;
      const board = await db(
        `utbaby_attempts?session_id=eq.${encodeURIComponent(SESSION_ID)}&select=id,score,created_at&order=score.desc,created_at.asc`
      );
      const rankIndex = (Array.isArray(board) ? board : []).findIndex((row) => row.id === savedId);
      const rank = rankIndex >= 0 ? rankIndex + 1 : 0;
      const percentile = rankIndex >= 0 && board.length > 1
        ? Math.round(((board.length - rank) / (board.length - 1)) * 100)
        : 100;

      return res.status(200).json({
        session_id: SESSION_ID,
        participant,
        score,
        correct,
        total: payload.questions.length,
        percentile,
        rank,
        theta_estimate: theta,
        irt_note: "Estimasi 2PL-MAP memakai parameter butir sementara. Ini skor simulasi MalBel, bukan skor resmi atau prediksi SNPMB.",
      });
    }

    return res.status(400).json({ detail: "Action UTBABY tidak dikenal." });
  } catch (error) {
    console.error("UTBABY_API_ERROR", error);
    return res.status(Number(error?.status) || 500).json({
      detail: error instanceof Error ? error.message : "UTBABY gagal memproses permintaan.",
    });
  }
}
