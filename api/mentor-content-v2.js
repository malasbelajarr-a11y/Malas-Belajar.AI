const ROOT="1hUF0G01PZkzRcONhLFRAywGi_qD8AUdsloh";
const S=[["pu","Penalaran Umum",30],["ppu","Pengetahuan & Pemahaman Umum",20],["pbm","Pemahaman Bacaan & Menulis",20],["pk","Pengetahuan Kuantitatif",20],["lit_indo","Literasi Bahasa Indonesia",30],["lit_inggris","Literasi Bahasa Inggris",20],["pm","Penalaran Matematika",20]];
const OK=new Set(["MENTOR-MLS","RODI2026","MALASBELAJAR","MLS2026","123456","ADMIN","MENTOR","CECEKOKOMLS"]);
const cfg=()=>!!(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY);
const LEVEL_RANK={nguli:0,mandor:1,supervisor:2};
const canSeeLevel=(resourceLevel,studentLevel)=>{
 const resource=String(resourceLevel||"all").toLowerCase(),student=String(studentLevel||"").toLowerCase();
 if(!student||resource==="all"||!resource)return true;
 return Object.prototype.hasOwnProperty.call(LEVEL_RANK,resource)&&Object.prototype.hasOwnProperty.call(LEVEL_RANK,student)&&LEVEL_RANK[resource]<=LEVEL_RANK[student];
};
async function db(path,init={}){if(!cfg())throw Error("Supabase belum aktif");const k=process.env.SUPABASE_SERVICE_ROLE_KEY,r=await fetch(String(process.env.SUPABASE_URL).replace(/\/$/,"")+"/rest/v1/"+path,{...init,headers:{apikey:k,Authorization:"Bearer "+k,"Content-Type":"application/json",...(init.headers||{})}}),t=await r.text();let x={};try{x=t?JSON.parse(t):{}}catch{}if(!r.ok)throw Error(String(x.message||x.details||x.hint||"Supabase error"));return x}
const body=req=>{if(!req.body)return{};if(typeof req.body==="string"){try{return JSON.parse(req.body)}catch{return{}}}return req.body};
const norm=v=>String(v||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function sub(v){const n=norm(v),c=n.replace(/\\s+/g,"");if(["litind","litindo","literasiindo","literasiindonesia"].includes(c))return"lit_indo";if(["liting","litinggris","literasiing","literasiinggris"].includes(c))return"lit_inggris";const a=[["pu","penalaran umum"],["ppu","pengetahuan pemahaman umum"],["pbm","pemahaman bacaan"],["pk","pengetahuan kuantitatif"],["lit_indo","literasi bahasa indonesia"],["lit_inggris","literasi bahasa inggris"],["pm","penalaran matematika"]];for(const [id,x] of a)if(n===id||n.includes(x)||n.split(" ").includes(id))return id;return""}
function qrow(r){if(r?.prompt)return r;try{return JSON.parse(String(r?.description||""))}catch{return null}}
function wrow(r){let d=String(r?.description||""),s=String(r?.subtest||"");try{const m=JSON.parse(d);if(m?.__mls_wacawaci){d=String(m.description||"");s=String(m.subtest||s)}}catch{}return{id:String(r.id),kind:String(r.kind||"module"),title:String(r.title||""),description:d,url:String(r.url||""),is_public:r.is_public!==false,created_by:String(r.created_by||""),level:String(r.level||"nguli"),subtest:s,created_at:r.created_at}}
async function drive(){
 const key=String(process.env.GOOGLE_DRIVE_API_KEY||"").trim();
 if(!key)throw Error("GOOGLE_DRIVE_API_KEY belum diatur pada deployment produksi.");
 const out=[],seen=new Set();
 const rootUrl=new URL("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(ROOT));
 rootUrl.searchParams.set("fields","id,name,mimeType");
 rootUrl.searchParams.set("supportsAllDrives","true");
 rootUrl.searchParams.set("key",key);
 const rootResponse=await fetch(rootUrl.toString());
 const rootData=await rootResponse.json().catch(()=>({}));
 if(!rootResponse.ok){
  const detail=String(rootData?.error?.message||"Google Drive tidak dapat membaca folder utama.");
  if(rootResponse.status===404)throw Error("Folder utama WACAWACI tidak terlihat oleh Google Drive API. Periksa ID folder dan izin berbagi. Untuk API key, folder harus dapat diakses publik (Anyone with the link: Viewer); jika folder harus privat, gunakan OAuth atau service account. Detail: "+detail);
  throw Error(detail+" (HTTP "+rootResponse.status+")");
 }
 if(rootData?.mimeType!=="application/vnd.google-apps.folder")throw Error("Link WACAWACI bukan folder Google Drive.");
 async function walk(p,inherit="",kind="",level="nguli"){
  if(seen.has(p))return;
  seen.add(p);
  let token="";
  do{
   const params=new URLSearchParams({
    q:"'"+p+"' in parents and trashed = false",
    pageSize:"1000",
    fields:"nextPageToken,files(id,name,mimeType,webViewLink,webContentLink,createdTime,modifiedTime)",
    includeItemsFromAllDrives:"true",
    supportsAllDrives:"true",
    corpora:"allDrives",
    key
   });
   if(token)params.set("pageToken",token);
   let r=await fetch("https://www.googleapis.com/drive/v3/files?"+params.toString());
   let x=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(String(x?.error?.message||"Google Drive gagal membaca isi folder")+" (HTTP "+r.status+"; folder "+p+")");
   for(const f of Array.isArray(x.files)?x.files:[]){
    const name=String(f.name||""),fn=norm(name),nextLevel=fn.includes("supervisor")?"supervisor":fn.includes("mandor")?"mandor":fn.includes("nguli")?"nguli":level,s=sub(name)||inherit,m=String(f.mimeType||"");
    if(m==="application/vnd.google-apps.folder")await walk(String(f.id),s,norm(name).includes("video")?"video":kind,nextLevel);
    else if(s){const isVideo=m.startsWith("video/")||kind==="video"||/\\.(mp4|mov|m4v|webm|avi|mkv)$/i.test(name);out.push({id:"drive-"+f.id,kind:isVideo?"video":"module",title:name||"Materi Wacawaci",description:"Materi Wacawaci dari Google Drive",url:String(f.webViewLink||f.webContentLink||"https://drive.google.com/file/d/"+f.id+"/view"),is_public:true,created_by:"Google Drive",level:nextLevel,subtest:s,created_at:f.createdTime})}
   }
   token=String(x.nextPageToken||"");
  }while(token);
 }
 await walk(ROOT);
 return out;
}
export default async function handler(req,res){res.setHeader("Cache-Control","no-store");if(!["GET","POST","DELETE"].includes(req.method))return res.status(405).json({detail:"Method not allowed"});const b=body(req),a=String(req.query?.action||"");try{
if(a==="student-questions"&&req.method==="GET"){const requestedLevel=["nguli","mandor","supervisor"].includes(String(req.query?.level||""))?String(req.query.level):"";const m=new Map();if(cfg())for(const p of ["mentor_questions?select=*&order=created_at.desc","wacawaci_resources?kind=eq.mentor_question&select=*&order=created_at.desc"]){const rows=await db(p);for(const r of Array.isArray(rows)?rows:[]){const q=qrow(r);if(q)m.set(String(q.id),q)}}return res.status(200).json([...m.values()].filter(q=>!requestedLevel||!q.level||q.level==="all"||q.level===requestedLevel))}
if(a==="wacawaci"&&req.method==="GET"){const requestedLevel=["nguli","mandor","supervisor"].includes(String(req.query?.level||""))?String(req.query.level):"";let a=[];if(cfg()){const rows=await db("wacawaci_resources?kind=in.(video,module,pdf,ringkasan,cheatsheet)&is_public=eq.true&select=*&order=created_at.desc");a=(Array.isArray(rows)?rows:[]).map(wrow).filter(x=>x.subtest)}let d=[];try{d=await drive()}catch(e){console.error("WACAWACI_DRIVE_READ_FAILED",e);return res.status(502).json({detail:e instanceof Error?e.message:"Google Drive gagal dibaca."})}const m=new Map();[...d,...a].forEach(x=>m.set(x.id,x));return res.status(200).json([...m.values()].filter(x=>canSeeLevel(x.level,requestedLevel)))}
if((a==="delete-question"||a==="delete-wacawaci")&&req.method==="DELETE"){if(!OK.has(String(req.query?.mentor_code||"").trim().toUpperCase()))return res.status(401).json({detail:"Kode mentor tidak cocok"});const id=String(req.query?.id||"").trim();if(!id)return res.status(400).json({detail:"ID wajib diisi"});if(a==="delete-question")await db("mentor_questions?id=eq."+encodeURIComponent(id),{method:"DELETE",headers:{Prefer:"return=minimal"}});else await db("wacawaci_resources?id=eq."+encodeURIComponent(id),{method:"DELETE",headers:{Prefer:"return=minimal"}});return res.status(200).json({ok:true,id});}
if(a==="question"&&req.method==="POST"){if(!OK.has(String(b.mentor_code||"").trim().toUpperCase()))return res.status(401).json({detail:"Kode mentor tidak cocok"});const c=String(b.subtest||"pu"),meta=S.find(x=>x[0]===c),o=Array.isArray(b.options)?b.options.map(String).filter(Boolean).slice(0,5):[];if(!meta||!String(b.prompt||"").trim()||o.length<4)return res.status(400).json({detail:"Subtes, soal, dan minimal 4 opsi wajib diisi"});const k=Math.max(0,Math.min(o.length-1,Number(b.correct_option)||0)),q={id:"mentor-v2-"+Date.now(),chapter:c,chapter_label:meta[1],number:1,difficulty:String(b.difficulty||"Sedang"),topic:String(b.topic||"Soal Mentor"),prompt:String(b.prompt).trim(),answer:o[k],steps:Array.isArray(b.steps)?b.steps.map(String).filter(Boolean):[],is_final:false,options:o,correct_option:k,irt_difficulty:Number(b.irt_difficulty)||0,irt_discrimination:Number(b.irt_discrimination)||1.2,level:String(b.level||"nguli"),trap_tip:String(b.trap_tip||""),video_url:String(b.video_url||""),file_url:String(b.file_url||"")};await db("mentor_questions",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(q)});return res.status(201).json(q)}
if(a==="wacawaci"&&req.method==="POST"){if(!OK.has(String(b.mentor_code||"").trim().toUpperCase()))return res.status(401).json({detail:"Kode mentor tidak cocok"});const t=String(b.title||"").trim(),u=String(b.url||"").trim();if(!t||!u)return res.status(400).json({detail:"Judul dan URL wajib diisi"});const x={id:"waca-v2-"+Date.now(),kind:["video","module"].includes(String(b.kind))?String(b.kind):"module",title:t,description:String(b.description||""),url:u,is_public:true,created_by:"Mentor Control V2",level:String(b.level||"all"),subtest:String(b.subtest||"pu")};await db("wacawaci_resources",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify(x)});return res.status(201).json(x)}
return res.status(400).json({detail:"Action tidak dikenal"})}catch(e){console.error("MENTOR_CONTENT_V2",e);return res.status(500).json({detail:e instanceof Error?e.message:"Gagal memproses"})}}