import crypto from "node:crypto";
import { supabaseConfigured, supabaseRequest } from "./supabase.js";

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  const [salt, storedHash] = String(stored || "").split(":");
  if (!salt || !storedHash) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(derived, "hex"), b = Buffer.from(storedHash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const memoryStudents = new Map();
for (const student of [
  {id:"usr-demo-1",name:"Pejuang SNBT 2026",email:"siswa@malasbelajar.id",level:"nguli"},
  {id:"usr-mandor-1",name:"Siti Rahma",email:"siti@malasbelajar.id",level:"mandor"},
  {id:"usr-spv-1",name:"Budi Santoso",email:"budi@malasbelajar.id",level:"supervisor"},
]) {
  memoryStudents.set(student.email, {
    ...student, active:true, password_hash:hashPassword("demo123"), used_access_codes:[]
  });
}
function rowToStudent(row) {
  return {
    id:String(row.id), name:String(row.name || ""), email:String(row.email || "").toLowerCase(),
    level:row.level, active:row.active !== false, password_hash:String(row.password_hash || ""),
    used_access_codes:Array.isArray(row.used_access_codes) ? row.used_access_codes.map(String) : []
  };
}
export function publicStudent(student) {
  return {id:student.id,name:student.name,email:student.email,level:student.level,active:student.active};
}
export function passwordMatches(student, password) {
  return verifyPassword(password, student.password_hash);
}
export async function listStudents() {
  if (!supabaseConfigured()) return Array.from(memoryStudents.values());
  try {
    const rows = await supabaseRequest("students?select=*&order=created_at.asc");
    const students = rows.map(rowToStudent);
    for (const student of students) memoryStudents.set(student.email, student);
    return students.length ? students : Array.from(memoryStudents.values());
  } catch (error) {
    console.error("STUDENT_LIST_ERROR", error);
    return Array.from(memoryStudents.values());
  }
}
export async function findStudent(email) {
  const clean = String(email || "").trim().toLowerCase();
  const local = memoryStudents.get(clean);
  if (local) return local;
  return (await listStudents()).find(student => student.email === clean) || null;
}
export async function saveStudent(input) {
  const normalizedCode = input.accessCode.trim().toUpperCase();
  const student = {
    id:crypto.randomUUID(), name:input.name, email:input.email.toLowerCase(), level:input.level,
    active:true, password_hash:hashPassword(input.password), used_access_codes:[normalizedCode]
  };
  if (!supabaseConfigured()) {
    memoryStudents.set(student.email, student);
    return student;
  }
  try {
    const rows = await supabaseRequest("rpc/register_student_with_code", {
      method:"POST", headers:{Prefer:"return=representation"},
      body:JSON.stringify({
        p_id:student.id,p_name:student.name,p_email:student.email,p_level:student.level,
        p_password_hash:student.password_hash,p_access_code:normalizedCode
      })
    });
    const row = Array.isArray(rows) ? rows[0] : rows;
    const saved = row ? rowToStudent(row) : student;
    if (!row) throw new Error("Server tidak mengembalikan data siswa setelah pendaftaran.");
    memoryStudents.set(saved.email, saved);
    return saved;
  } catch (error) {
    throw new Error(`Pendaftaran siswa gagal: ${error instanceof Error ? error.message : String(error)}`);
  }
}
export async function accessCodeAlreadyUsed(code) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) return false;
  const students = await listStudents();
  return students.some(student => student.used_access_codes.includes(normalized));
}
export async function markAccessCodeUsed(student, code, newLevel) {
  const normalized = String(code || "").trim().toUpperCase();
  const updated = {
    ...student, level:newLevel || student.level,
    used_access_codes:Array.from(new Set([...student.used_access_codes, normalized]))
  };
  memoryStudents.set(updated.email, updated);
  if (supabaseConfigured()) {
    await supabaseRequest(`students?id=eq.${encodeURIComponent(updated.id)}`, {
      method:"PATCH", body:JSON.stringify({
        level:updated.level, used_access_codes:updated.used_access_codes,
        updated_at:new Date().toISOString()
      })
    });
    await supabaseRequest(`access_codes?code=eq.${encodeURIComponent(normalized)}`, {
      method:"PATCH", body:JSON.stringify({used:true,used_by:updated.id})
    });
  }
  return updated;
}
export async function setStudentLevel(student, level) {
  const updated = { ...student, level };
  memoryStudents.set(updated.email, updated);
  if (supabaseConfigured()) {
    await supabaseRequest(`students?id=eq.${encodeURIComponent(updated.id)}`, {
      method: "PATCH",
      body: JSON.stringify({ level, updated_at: new Date().toISOString() }),
    });
  }
  return updated;
}
export async function setStudentActive(student, active) {
  const updated = {...student,active};
  memoryStudents.set(updated.email,updated);
  if (supabaseConfigured()) {
    await supabaseRequest(`students?id=eq.${encodeURIComponent(updated.id)}`, {
      method:"PATCH", body:JSON.stringify({active})
    });
  }
  return updated;
}
