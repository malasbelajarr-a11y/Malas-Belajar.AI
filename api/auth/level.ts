const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SERVICE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "");
const ORDER = ["nguli", "mandor", "supervisor"];

async function db(path: string, init: RequestInit = {}) {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    const error: any = new Error("Database belum terhubung. Coba lagi setelah admin memeriksa konfigurasi.");
    error.status = 503;
    throw error;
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
  const raw = await response.text();
  let data: any = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    const error: any = new Error(String(data?.message || data?.details || data?.hint || `Database gagal (HTTP ${response.status}).`));
    error.status = response.status >= 500 ? 502 : response.status;
    throw error;
  }
  return data;
}

function bodyOf(req: any) {
  if (!req.body) return {};
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return req.body;
}

function sessionFromRequest(req: any) {
  const header = String(req.headers?.cookie || "");
  const match = header.match(/(?:^|;\s*)mls_session=([^;]+)/);
  if (!match) return null;
  try { return JSON.parse(decodeURIComponent(match[1])); } catch { return null; }
}

function setSessionCookie(res: any, student: any) {
  const publicUser = {
    id: String(student.id),
    name: String(student.name || ""),
    email: String(student.email || "").toLowerCase(),
    level: String(student.level || ""),
    active: student.active !== false,
  };
  res.setHeader("Set-Cookie", `mls_session=${encodeURIComponent(JSON.stringify(publicUser))}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax; Secure`);
}

function fail(res: any, status: number, detail: string) {
  return res.status(status).json({ detail });
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "PATCH") return fail(res, 405, "Metode tidak diizinkan.");

  try {
    const session = sessionFromRequest(req);
    if (!session?.id) return fail(res, 401, "Sesi tidak ditemukan. Silakan login ulang.");

    const students = await db(`students?id=eq.${encodeURIComponent(String(session.id))}&select=id,name,email,level,active,used_access_codes&limit=1`);
    const student = Array.isArray(students) ? students[0] : null;
    if (!student || student.active === false) return fail(res, 401, "Akun siswa tidak ditemukan atau tidak aktif. Silakan login ulang.");

    const body = bodyOf(req);
    const target = String(body.level || "").trim().toLowerCase();
    if (!ORDER.includes(target)) return fail(res, 400, "Level tujuan tidak valid.");

    const currentIndex = ORDER.indexOf(String(student.level || "").toLowerCase());
    const targetIndex = ORDER.indexOf(target);
    if (currentIndex < 0) return fail(res, 400, "Level akun saat ini tidak valid.");
    if (targetIndex === currentIndex) {
      setSessionCookie(res, student);
      return res.status(200).json({
        id: String(student.id), name: String(student.name), email: String(student.email).toLowerCase(),
        level: String(student.level), active: student.active !== false,
      });
    }

    let consumedCode: any = null;
    if (targetIndex < currentIndex) {
      // Downgrade: no code required; previously consumed codes remain consumed.
    } else {
      if (targetIndex !== currentIndex + 1) {
        return fail(res, 400, "Kenaikan level harus bertahap: NGULI → MANDOR → SUPERVISOR.");
      }
      const code = String(body.access_code || body.accessCode || body.code || "").trim().toUpperCase();
      if (!code) return fail(res, 400, "Untuk naik level, masukkan kode akses dari mentor.");
      const codes = await db(`access_codes?code=eq.${encodeURIComponent(code)}&select=id,code,level,used&limit=1`);
      const access = Array.isArray(codes) ? codes[0] : null;
      if (!access || String(access.level || "").toLowerCase() !== target) {
        return fail(res, 400, "Kode akses tidak valid untuk level tujuan.");
      }
      if (access.used === true || (Array.isArray(student.used_access_codes) && student.used_access_codes.includes(code))) {
        return fail(res, 409, "Kode akses ini sudah pernah digunakan.");
      }
      // Claim the code atomically so two accounts cannot consume the same code.
      const claimed = await db(`access_codes?id=eq.${encodeURIComponent(String(access.id))}&used=eq.false&select=id,code,level,used`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ used: true, used_by: String(student.id), used_at: new Date().toISOString() }),
      });
      if (!Array.isArray(claimed) || claimed.length !== 1) {
        return fail(res, 409, "Kode akses baru saja digunakan. Minta kode lain dari mentor.");
      }
      consumedCode = claimed[0];
    }

    const usedCodes = Array.isArray(student.used_access_codes) ? student.used_access_codes.map(String) : [];
    const nextUsedCodes = consumedCode
      ? Array.from(new Set([...usedCodes, String(consumedCode.code)]))
      : usedCodes;
    let updatedRows: any[] = [];
    try {
      updatedRows = await db(`students?id=eq.${encodeURIComponent(String(student.id))}&select=id,name,email,level,active,used_access_codes`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          level: target,
          used_access_codes: nextUsedCodes,
          updated_at: new Date().toISOString(),
        }),
      });
    } catch (error) {
      if (consumedCode) {
        await db(`access_codes?id=eq.${encodeURIComponent(String(consumedCode.id))}`, {
          method: "PATCH",
          body: JSON.stringify({ used: false, used_by: null, used_at: null }),
        }).catch((rollbackError) => console.error("LEVEL_CODE_ROLLBACK_ERROR", rollbackError));
      }
      throw error;
    }

    const updated = Array.isArray(updatedRows) ? updatedRows[0] : null;
    if (!updated) {
      if (consumedCode) {
        await db(`access_codes?id=eq.${encodeURIComponent(String(consumedCode.id))}`, {
          method: "PATCH",
          body: JSON.stringify({ used: false, used_by: null, used_at: null }),
        }).catch((rollbackError) => console.error("LEVEL_CODE_ROLLBACK_ERROR", rollbackError));
      }
      return fail(res, 500, "Level tidak tersimpan. Coba lagi; kode akses belum dipakai.");
    }

    setSessionCookie(res, updated);
    return res.status(200).json({
      id: String(updated.id),
      name: String(updated.name || ""),
      email: String(updated.email || "").toLowerCase(),
      level: String(updated.level),
      active: updated.active !== false,
    });
  } catch (error) {
    console.error("STUDENT_LEVEL_CHANGE_ERROR", error);
    return fail(res, Number((error as any)?.status) || 500,
      error instanceof Error ? error.message : "Gagal mengganti level belajar.");
  }
}
