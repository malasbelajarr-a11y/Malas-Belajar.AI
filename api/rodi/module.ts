import { listStudents } from "../_lib/studentStore.js";
import { supabaseConfigured, supabaseRequest } from "../_lib/supabase.js";

function readSession(req: any) {
  const raw = String(req.headers?.cookie || "");
  const match = raw.match(/(?:^|;\\s*)mls_session=([^;]+)/);
  if (!match) return null;
  try {
    return JSON.parse(decodeURIComponent(match[1]));
  } catch {
    return null;
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ detail: "Method not allowed." });
  }

  const session = readSession(req);
  if (!session?.id) {
    return res.status(401).json({ detail: "Silakan login untuk membuka RODI." });
  }

  try {
    const student = (await listStudents()).find(
      (item: any) => item.id === String(session.id),
    );
    if (!student) {
      return res.status(401).json({ detail: "Sesi siswa tidak ditemukan. Silakan login ulang." });
    }
    if (!supabaseConfigured()) {
      return res.status(503).json({ detail: "Database RODI belum terhubung." });
    }

    const level = String(student.level || "nguli").toLowerCase();
    const rows = await supabaseRequest<any[]>(
      `wacawaci_resources?kind=eq.rodi_question&level=eq.${encodeURIComponent(level)}&is_public=eq.true&select=*&order=subtest.asc,created_at.asc`,
    );

    const questions = rows
      .map((row: any) => {
        try {
          return JSON.parse(String(row.description || "{}"));
        } catch {
          return null;
        }
      })
      .filter(
        (question: any) =>
          question &&
          question.level === level &&
          Array.isArray(question.options) &&
          question.options.length >= 4 &&
          Number.isInteger(Number(question.correct_option)) &&
          question.correct_option >= 0 &&
          question.correct_option < question.options.length,
      );

    return res.status(200).json({
      title: "RODI · Routine Drilling",
      subtitle: `Bank soal khusus ${level.toUpperCase()}`,
      level,
      total_questions: questions.length,
      questions,
    });
  } catch (error) {
    console.error("RODI_MODULE_LOAD_ERROR", error);
    return res.status(500).json({
      detail: error instanceof Error ? error.message : "Gagal memuat bank soal RODI.",
    });
  }
}
